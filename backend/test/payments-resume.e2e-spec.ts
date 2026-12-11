import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { getConnectionToken, getModelToken, MongooseModule } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { Connection, Types } from 'mongoose';
import Stripe from 'stripe';
import { BookingStatus, BookingType, PaymentStatus, Role } from '../src/common';
import configuration from '../src/config/configuration';
import { AuthenticatedUser } from '../src/common/interfaces/authenticated-user';
import { BookingLifecycle, BookingProviderRegistry, PaymentsModule, PaymentsService, STRIPE_GATEWAY } from '../src/payments';
import { FakeBookingProvider } from '../src/payments/fake-booking-provider';
import { FakeStripeGateway } from '../src/payments/fake-stripe-gateway';
import { Payment } from '../src/payments/schemas/payment.schema';

/**
 * The booking page's "Pay now" (payment flow fix, 2026-12-11) against a real MongoDB, with the real BookingLifecycle,
 * StripePaymentActivity and the payments' unique in-flight index. Stripe itself is the in-memory fake.
 * - Pay now again (reload, closed form) resumes the SAME PaymentIntent; a decline reopens it; never a second intent.
 * - After the hold time the backend refuses the payment and expires the booking at once (intent cancelled at Stripe).
 * - A payment that succeeds after the booking expired is refunded automatically, and the booking stays expired.
 */
describe('Payments: resume, expiry and late success (payment flow)', () => {
  let app: INestApplication;
  let mongo: MongoMemoryReplSet;
  let db: Connection;
  let service: PaymentsService;
  let lifecycle: BookingLifecycle;
  let stripe: FakeStripeGateway;
  let flights: FakeBookingProvider;

  const USER_ID = new Types.ObjectId().toString();
  const user: AuthenticatedUser = { userId: USER_ID, role: Role.USER };

  function event(type: string, id: string, amount = 15_000): Stripe.Event {
    return { id: `evt_${type}_${id}`, type, data: { object: { id, amount, currency: 'usd' } } } as unknown as Stripe.Event;
  }

  async function newBooking(holdMs = 10 * 60_000): Promise<string> {
    const id = new Types.ObjectId().toString();
    flights.add(id, BookingStatus.PENDING_PAYMENT, new Date(Date.now() + holdMs));
    flights.setPayable(id, USER_ID, 15_000, 'USD');
    await db.collection('policyAcceptances').insertOne({
      bookingType: BookingType.FLIGHT,
      bookingId: new Types.ObjectId(id),
      userId: new Types.ObjectId(USER_ID),
      acceptedAt: new Date(),
    });
    return id;
  }

  const pay = (bookingId: string) => service.create(user, { bookingType: BookingType.FLIGHT, bookingId });
  const paymentRows = (bookingId: string) => db.collection('payments').find({ bookingId: new Types.ObjectId(bookingId) }).toArray();

  beforeAll(async () => {
    mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    stripe = new FakeStripeGateway();
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [configuration] }),
        MongooseModule.forRoot(mongo.getUri()),
        PaymentsModule,
      ],
    })
      .overrideProvider(STRIPE_GATEWAY)
      .useValue(stripe)
      .compile();

    app = moduleRef.createNestApplication();
    await app.init();
    db = app.get<Connection>(getConnectionToken());
    service = app.get(PaymentsService);
    lifecycle = app.get(BookingLifecycle);
    await app.get(getModelToken(Payment.name)).init();

    flights = new FakeBookingProvider();
    app.get(BookingProviderRegistry).register(BookingType.FLIGHT, flights);
  }, 180_000);

  afterAll(async () => {
    await app?.close();
    await mongo?.stop();
  });

  it('hands back the same PaymentIntent on every Pay now (reload, closed form) and never creates a second one', async () => {
    const bookingId = await newBooking();
    const first = await pay(bookingId);
    const second = await pay(bookingId);
    const third = await pay(bookingId);
    expect(first.clientSecret).toBeDefined();
    expect(second).toMatchObject({ id: first.id, clientSecret: first.clientSecret, status: PaymentStatus.REQUIRES_PAYMENT });
    expect(third.id).toBe(first.id);
    expect(await paymentRows(bookingId)).toHaveLength(1);
  });

  it('reopens the same intent after a decline, then confirms the booking once the second card succeeds', async () => {
    const bookingId = await newBooking();
    const first = await pay(bookingId);
    const [row] = await paymentRows(bookingId);
    const intentId = row.stripePaymentIntentId as string;

    await service.handleWebhookEvent(event('payment_intent.payment_failed', intentId));
    const retry = await pay(bookingId);
    expect(retry).toMatchObject({ id: first.id, clientSecret: first.clientSecret, status: PaymentStatus.REQUIRES_PAYMENT });
    expect(await paymentRows(bookingId)).toHaveLength(1);

    stripe.setStatus(intentId, 'succeeded');
    const whileWaiting = await pay(bookingId);
    expect(whileWaiting.status).toBe(PaymentStatus.PROCESSING);
    expect(whileWaiting.clientSecret).toBeUndefined();

    await service.handleWebhookEvent(event('payment_intent.succeeded', intentId));
    await service.handleWebhookEvent(event('payment_intent.succeeded', intentId)); // Stripe may deliver twice
    expect(flights.status(bookingId)).toBe(BookingStatus.CONFIRMED);
    const [after] = await paymentRows(bookingId);
    expect(after.status).toBe(PaymentStatus.SUCCEEDED);
    await expect(pay(bookingId)).rejects.toThrow(/not awaiting payment/);
  });

  it('refuses a payment after the hold time and expires the booking at once, cancelling the open intent at Stripe', async () => {
    const bookingId = await newBooking(1_500);
    await pay(bookingId);
    const [row] = await paymentRows(bookingId);
    await new Promise((resolve) => setTimeout(resolve, 1_700));

    await expect(pay(bookingId)).rejects.toThrow(/hold has expired/);
    expect(flights.status(bookingId)).toBe(BookingStatus.EXPIRED);
    expect(stripe.intents.get(row.stripePaymentIntentId as string)?.status).toBe('canceled');
    const [after] = await paymentRows(bookingId);
    expect(after.status).toBe(PaymentStatus.CANCELLED);
    await expect(pay(bookingId)).rejects.toThrow(/not awaiting payment/);
  });

  it('refunds a payment that succeeds after the booking expired, and the booking stays expired', async () => {
    const bookingId = await newBooking();
    await pay(bookingId);
    const [row] = await paymentRows(bookingId);
    const intentId = row.stripePaymentIntentId as string;

    // The hold ran out and the booking was expired while the card was being confirmed at Stripe.
    await lifecycle.transition(BookingType.FLIGHT, bookingId, BookingStatus.EXPIRED);
    stripe.setStatus(intentId, 'succeeded');
    await service.handleWebhookEvent(event('payment_intent.succeeded', intentId));

    expect(flights.status(bookingId)).toBe(BookingStatus.EXPIRED);
    const refunds = [...stripe.refunds.values()].filter((refund) => refund.paymentIntentId === intentId);
    expect(refunds).toHaveLength(1);
    expect(refunds[0].amountCents).toBe(15_000);

    // A repeated delivery of the same event does not refund twice.
    await service.handleWebhookEvent(event('payment_intent.succeeded', intentId));
    expect([...stripe.refunds.values()].filter((refund) => refund.paymentIntentId === intentId)).toHaveLength(1);
  });
});
