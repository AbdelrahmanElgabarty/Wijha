import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import Stripe from 'stripe';
import { AuthenticatedUser, BookingType, PaymentStatus, RefundStatus, Role } from '../common';
import { NotificationsService, NotifyInput } from '../notifications';
import { FakeStripeGateway } from '../payments/fake-stripe-gateway';
import { Payment, PaymentSchema } from '../payments/schemas/payment.schema';
import { dropLegacyRefundIndex, RefundsService } from './refunds.service';
import { LEGACY_REFUND_INDEX, Refund, RefundSchema, changeRefundKey } from './schemas/refund.schema';

class FakeNotificationsService {
  readonly sent: NotifyInput[] = [];
  async notify(input: NotifyInput): Promise<void> {
    this.sent.push(input);
  }
}

function refundUpdatedEvent(refundId: string, status: string): Stripe.Event {
  return { type: 'refund.updated', data: { object: { id: refundId, status } } } as unknown as Stripe.Event;
}

function user(userId: string): AuthenticatedUser {
  return { userId, role: Role.USER };
}

/** PAY-03 + FLT-27 refund model, on a real (in-memory) MongoDB so the indexes are the real ones. */
describe('RefundsService', () => {
  let mongo: MongoMemoryServer;
  let conn: Connection;
  let refundModel: Model<Refund>;
  let paymentModel: Model<Payment>;
  let stripe: FakeStripeGateway;
  let notifications: FakeNotificationsService;
  let service: RefundsService;
  let BOOKING_ID: Types.ObjectId;
  const USER_ID = new Types.ObjectId();
  let piSeq = 0;
  let clock = Date.parse('2030-01-01T00:00:00Z');

  const flight = (amountCents: number, extra: Record<string, unknown> = {}) => ({
    bookingType: BookingType.FLIGHT,
    bookingId: BOOKING_ID.toString(),
    amountCents,
    ...extra,
  });

  async function paid(amountCents: number, bookingId = BOOKING_ID): Promise<string> {
    const pi = `pi_test_${++piSeq}`;
    clock += 60_000;
    await paymentModel.create({
      bookingType: BookingType.FLIGHT,
      bookingId,
      userId: USER_ID,
      stripePaymentIntentId: pi,
      amountCents,
      currency: 'USD',
      status: PaymentStatus.SUCCEEDED,
      createdAt: new Date(clock),
    });
    return pi;
  }

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    conn = await mongoose.createConnection(mongo.getUri()).asPromise();
    refundModel = conn.model(Refund.name, RefundSchema);
    paymentModel = conn.model(Payment.name, PaymentSchema);
    await refundModel.init();
    await paymentModel.init();
  });

  afterAll(async () => {
    await conn?.close();
    await mongo?.stop();
  });

  beforeEach(async () => {
    await refundModel.deleteMany({});
    await paymentModel.deleteMany({});
    BOOKING_ID = new Types.ObjectId();
    stripe = new FakeStripeGateway();
    notifications = new FakeNotificationsService();
    service = new RefundsService(refundModel, paymentModel, stripe, notifications as unknown as NotificationsService);
  });

  afterEach(() => jest.restoreAllMocks());

  describe('issue', () => {
    it('rejects a zero or negative amount without calling Stripe', async () => {
      await expect(service.issue(flight(0))).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.issue(flight(-500))).rejects.toBeInstanceOf(BadRequestException);
      expect(stripe.refunds.size).toBe(0);
    });

    it('rejects when no SUCCEEDED payment exists for the booking', async () => {
      await expect(service.issue(flight(5_000))).rejects.toBeInstanceOf(ConflictException);
    });

    it('rejects a refund amount above what was paid, before calling Stripe', async () => {
      await paid(10_000);
      await expect(service.issue(flight(10_001))).rejects.toThrow('Refund amount exceeds the amount paid');
      expect(stripe.refunds.size).toBe(0);
    });

    it('rejects a second cancellation refund for the same booking', async () => {
      await paid(10_000);
      await service.issue(flight(5_000));
      await expect(service.issue(flight(5_000))).rejects.toThrow('A refund has already been issued for this booking');
      expect(stripe.refunds.size).toBe(1);
    });

    it('records REFUNDED immediately when Stripe returns succeeded, and notifies the user', async () => {
      await paid(10_000);
      const result = await service.issue(flight(5_000, { reason: 'Cancelled per tier 2' }));

      expect(result).toMatchObject({ status: RefundStatus.REFUNDED, amountCents: 5_000, reason: 'Cancelled per tier 2' });
      expect(notifications.sent).toHaveLength(1);
      expect(notifications.sent[0].type).toBe('REFUND_UPDATE');
      expect(notifications.sent[0].link).toBe(`/bookings/flights/${BOOKING_ID.toString()}`);
      expect(notifications.sent[0].details).toEqual([
        { label: 'Booking', value: 'Flight booking' },
        { label: 'Amount', value: '50.00 USD' },
        { label: 'Paid back to', value: 'The card you paid with' },
        { label: 'When', value: 'Sent. Your bank may take a few days to show it.' },
      ]);
    });

    it('records PENDING when Stripe does not settle the refund immediately', async () => {
      await paid(10_000);
      stripe.queueNextRefundStatus('pending');
      const result = await service.issue(flight(5_000));
      expect(result.status).toBe(RefundStatus.PENDING);
      expect(notifications.sent[0].details).toContainEqual({ label: 'When', value: 'Usually within 5 to 10 business days' });
    });

    it('reuses the same Stripe refund on retry after a failed database write, instead of refunding twice', async () => {
      await paid(10_000);
      jest.spyOn(refundModel, 'create').mockRejectedValueOnce(new Error('database unavailable'));
      await expect(service.issue(flight(5_000))).rejects.toThrow('database unavailable');
      expect(stripe.refunds.size).toBe(1);

      const result = await service.issue(flight(5_000));
      expect(stripe.refunds.size).toBe(1);
      expect(result.amountCents).toBe(5_000);
      expect(await refundModel.countDocuments()).toBe(1);
    });

    it('uses the old idempotency key for a cancellation, so a cancellation started before this change retries safely', async () => {
      const pi = await paid(10_000);
      const spy = jest.spyOn(stripe, 'createRefund');
      await service.issue(flight(5_000));
      expect(spy).toHaveBeenCalledWith(pi, 5_000, undefined, `refund-${pi}`);
    });
  });

  describe('several payments and several refunds (FLT-27)', () => {
    it('splits a cancellation refund over the payments, newest first, each up to what it took', async () => {
      const original = await paid(10_000);
      const difference = await paid(3_000);

      const result = await service.issue(flight(12_000));

      expect(result).toMatchObject({ amountCents: 12_000, status: RefundStatus.REFUNDED });
      const rows = await refundModel.find({}).sort({ amountCents: 1 }).lean();
      expect(rows.map((r) => [r.stripePaymentIntentId, r.amountCents, r.refundKey])).toEqual([
        [difference, 3_000, 'cancellation'],
        [original, 9_000, 'cancellation'],
      ]);
      expect(stripe.refunds.size).toBe(2);
      expect(notifications.sent).toHaveLength(1);
      expect(notifications.sent[0].details).toContainEqual({ label: 'Amount', value: '120.00 USD' });
    });

    it('refunds a fare difference and still allows the cancellation refund of what is left', async () => {
      const pi = await paid(10_000);
      await service.issue(flight(2_000, { refundKey: changeRefundKey('c1'), reason: 'Flight change: lower fare' }));

      await expect(service.issue(flight(8_001))).rejects.toThrow('Refund amount exceeds the amount paid');
      const cancel = await service.issue(flight(8_000));

      expect(cancel.amountCents).toBe(8_000);
      const rows = await refundModel.find({ stripePaymentIntentId: pi }).lean();
      expect(rows.reduce((s, r) => s + r.amountCents, 0)).toBe(10_000);
      expect(new Set([...stripe.refunds.values()].map((r) => r.paymentIntentId))).toEqual(new Set([pi]));
    });

    it('refuses the same change refund twice', async () => {
      await paid(10_000);
      await service.issue(flight(2_000, { refundKey: changeRefundKey('c1') }));
      await expect(service.issue(flight(2_000, { refundKey: changeRefundKey('c1') }))).rejects.toThrow('already been issued');
      expect(stripe.refunds.size).toBe(1);
    });

    it('picks up a split refund where it stopped, without refunding the first part twice', async () => {
      await paid(10_000);
      await paid(3_000);
      const real = stripe.createRefund.bind(stripe);
      let calls = 0;
      jest.spyOn(stripe, 'createRefund').mockImplementation(async (...args) => {
        calls += 1;
        if (calls === 2) throw new Error('Stripe unavailable');
        return real(...args);
      });
      await expect(service.issue(flight(12_000))).rejects.toThrow('Stripe unavailable');
      expect(await refundModel.countDocuments()).toBe(1);

      const result = await service.issue(flight(12_000));
      expect(result.amountCents).toBe(12_000);
      expect(await refundModel.countDocuments()).toBe(2);
      expect(stripe.refunds.size).toBe(2);
    });

    it('refunds only the named payment for a payment that succeeded too late', async () => {
      const original = await paid(10_000);
      const late = await paid(3_000);
      await service.issue(flight(3_000, { refundKey: 'unconfirmed', paymentIntentId: late }));
      const rows = await refundModel.find({}).lean();
      expect(rows.map((r) => r.stripePaymentIntentId)).toEqual([late]);
      expect(rows[0].stripePaymentIntentId).not.toBe(original);
      await expect(service.issue(flight(3_001, { refundKey: 'unconfirmed', paymentIntentId: late }))).rejects.toBeInstanceOf(ConflictException);
    });

    it('the database refuses a second row with the same payment and reason', async () => {
      const pi = await paid(10_000);
      const row = { bookingType: BookingType.FLIGHT, bookingId: BOOKING_ID, userId: USER_ID, stripePaymentIntentId: pi, amountCents: 100, currency: 'USD' };
      await refundModel.create({ ...row, refundKey: 'cancellation', stripeRefundId: 're_a' });
      await expect(refundModel.create({ ...row, refundKey: 'cancellation', stripeRefundId: 're_b' })).rejects.toMatchObject({ code: 11000 });
      await expect(refundModel.create({ ...row, refundKey: changeRefundKey('x'), stripeRefundId: 're_c' })).resolves.toBeDefined();
    });
  });

  describe('getLatestForBooking / listForBooking / getById', () => {
    it('returns null when no refund exists for the booking', async () => {
      await expect(service.getLatestForBooking(BookingType.FLIGHT, BOOKING_ID.toString())).resolves.toBeNull();
    });

    it('leaves fare-difference refunds out of the latest refund, and lists them separately', async () => {
      await paid(10_000);
      await service.issue(flight(2_000, { refundKey: changeRefundKey('c1') }));
      await expect(service.getLatestForBooking(BookingType.FLIGHT, BOOKING_ID.toString())).resolves.toBeNull();

      await service.issue(flight(4_000));
      await expect(service.getLatestForBooking(BookingType.FLIGHT, BOOKING_ID.toString())).resolves.toMatchObject({ amountCents: 4_000 });
      const listed = await service.listForBooking(BookingType.FLIGHT, BOOKING_ID.toString());
      expect(listed.map((r) => [r.refundKey, r.amountCents])).toEqual([
        ['change-c1', 2_000],
        ['cancellation', 4_000],
      ]);
    });

    it('adds a split cancellation refund up into one', async () => {
      await paid(10_000);
      await paid(3_000);
      await service.issue(flight(12_000));
      await expect(service.getLatestForBooking(BookingType.FLIGHT, BOOKING_ID.toString())).resolves.toMatchObject({ amountCents: 12_000 });
    });

    it('still reads a refund written before refundKey existed', async () => {
      const pi = await paid(10_000);
      await refundModel.collection.insertOne({
        bookingType: BookingType.FLIGHT,
        bookingId: BOOKING_ID,
        userId: USER_ID,
        stripePaymentIntentId: pi,
        stripeRefundId: 're_old',
        amountCents: 7_000,
        currency: 'USD',
        status: RefundStatus.REFUNDED,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await expect(service.getLatestForBooking(BookingType.FLIGHT, BOOKING_ID.toString())).resolves.toMatchObject({ amountCents: 7_000 });
      // An old row counts as the cancellation refund: no second one.
      await expect(service.issue(flight(1_000))).rejects.toThrow('already been issued');
    });

    it('returns 404 for a refund belonging to another user', async () => {
      await paid(10_000);
      const issued = await service.issue(flight(5_000));
      await expect(service.getById(user(new Types.ObjectId().toString()), issued.id)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('applyStripeRefundEvent', () => {
    it('flips a PENDING refund to REFUNDED and notifies once', async () => {
      await paid(10_000);
      stripe.queueNextRefundStatus('pending');
      await service.issue(flight(5_000));
      const stored = await refundModel.findOne({}).lean();

      await service.applyStripeRefundEvent(refundUpdatedEvent(stored!.stripeRefundId, 'succeeded'));

      expect((await refundModel.findOne({}).lean())!.status).toBe(RefundStatus.REFUNDED);
      expect(notifications.sent).toHaveLength(2);
    });

    it('is a no-op for an unknown refund id', async () => {
      await expect(service.applyStripeRefundEvent(refundUpdatedEvent('re_unknown', 'succeeded'))).resolves.toBeUndefined();
      expect(notifications.sent).toHaveLength(0);
    });

    it('is idempotent for an already-terminal refund (no duplicate notification)', async () => {
      await paid(10_000);
      await service.issue(flight(5_000));
      const stored = await refundModel.findOne({}).lean();
      await service.applyStripeRefundEvent(refundUpdatedEvent(stored!.stripeRefundId, 'succeeded'));
      expect(notifications.sent).toHaveLength(1);
    });
  });

  describe('dropLegacyRefundIndex (index migration)', () => {
    it('drops the old unique index on stripePaymentIntentId once, and is a no-op afterwards', async () => {
      const legacyConn = conn.useDb(`legacy_${Date.now()}`);
      const raw = legacyConn.collection('refunds');
      await raw.createIndex({ stripePaymentIntentId: 1 }, { unique: true, name: LEGACY_REFUND_INDEX });
      const legacy = legacyConn.model(`${Refund.name}Legacy`, RefundSchema, 'refunds');

      await expect(dropLegacyRefundIndex(legacy)).resolves.toBe(true);
      expect((await raw.indexes()).map((i) => i.name)).not.toContain(LEGACY_REFUND_INDEX);
      await expect(dropLegacyRefundIndex(legacy)).resolves.toBe(false);
    });

    it('does nothing on a new database', async () => {
      const fresh = conn.useDb(`fresh_${Date.now()}`).model(`${Refund.name}Fresh`, RefundSchema, 'refunds');
      await expect(dropLegacyRefundIndex(fresh)).resolves.toBe(false);
    });
  });
});
