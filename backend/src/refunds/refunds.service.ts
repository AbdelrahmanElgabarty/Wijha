import { BadRequestException, ConflictException, Inject, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import Stripe from 'stripe';
import { AuthenticatedUser, BookingType, NotificationType, PaymentStatus, RefundStatus } from '../common';
import { assertOwner } from '../common/ownership';
import { NotificationsService } from '../notifications';
import { formatMoney } from '../payments/money';
import { Payment } from '../payments/schemas/payment.schema';
import { STRIPE_GATEWAY, StripeGateway } from '../payments/stripe-gateway';
import { RefundSummary } from './refund-summary';
import {
  CANCELLATION_REFUND_KEY,
  LEGACY_REFUND_INDEX,
  Refund,
  RefundLean,
  UNCONFIRMED_REFUND_KEY,
} from './schemas/refund.schema';

/**
 * FLT-27 index migration: before, `refunds.stripePaymentIntentId` had a unique index of its own
 * (one refund per payment, ever). A flight change now refunds part of a payment and the booking
 * may be cancelled later, so that index must go; the new unique index is (PaymentIntent,
 * refundKey). Mongoose creates new indexes but never drops old ones, so this runs at start-up.
 * Idempotent and safe on every start: nothing happens when the old index is not there (a new
 * database, or already dropped), and a failure is logged, not thrown (the app still starts;
 * only a second refund on the same payment would then be refused, as before).
 */
export async function dropLegacyRefundIndex(model: Model<Refund>, logger?: Logger): Promise<boolean> {
  const collection = (model as { collection?: Model<Refund>['collection'] }).collection;
  if (!collection?.indexes) return false;
  try {
    const indexes = await collection.indexes();
    const legacy = indexes.find((index) => index.name === LEGACY_REFUND_INDEX && index.unique);
    if (!legacy) return false;
    await collection.dropIndex(LEGACY_REFUND_INDEX);
    logger?.log(`Dropped the old unique index ${LEGACY_REFUND_INDEX} on refunds (FLT-27: several refunds per payment)`);
    return true;
  } catch (error) {
    if ((error as { codeName?: string })?.codeName === 'NamespaceNotFound') return false; // no refunds collection yet
    logger?.error(`Could not drop the old refunds index ${LEGACY_REFUND_INDEX}`, error instanceof Error ? error.stack : String(error));
    return false;
  }
}

export interface IssueRefundInput {
  bookingType: BookingType;
  bookingId: string;
  amountCents: number;
  reason?: string;
  /**
   * What the refund is for; at most one refund per key per booking (it may be split over several
   * payments). Default `cancellation`. FLT-27 uses `change-<changeId>`.
   */
  refundKey?: string;
  /** Refund only this payment (a payment that succeeded for a booking that will never be confirmed). */
  paymentIntentId?: string;
}

/** Maps a Stripe Refund's own status onto our domain enum; anything non-terminal stays PENDING. */
function toRefundStatus(stripeStatus: string): RefundStatus {
  if (stripeStatus === 'succeeded') return RefundStatus.REFUNDED;
  if (stripeStatus === 'failed' || stripeStatus === 'canceled') return RefundStatus.FAILED;
  return RefundStatus.PENDING;
}

/** One status for a refund split over several payments: failed wins, then pending, else refunded. */
function combinedStatus(statuses: RefundStatus[]): RefundStatus {
  if (statuses.includes(RefundStatus.FAILED)) return RefundStatus.FAILED;
  if (statuses.includes(RefundStatus.PENDING)) return RefundStatus.PENDING;
  return RefundStatus.REFUNDED;
}

/** Rows written before `refundKey` existed count as cancellation (or unconfirmed-payment) refunds. */
function keyFilter(key: string): string | { $in: (string | null)[] } {
  return key === CANCELLATION_REFUND_KEY || key === UNCONFIRMED_REFUND_KEY ? { $in: [key, null] } : key;
}

/**
 * PAY-03: issues a Stripe refund for a booking's SUCCEEDED payment(s), records its status, and
 * notifies the user. Published contract (docs/contracts.md section 7) for Flights/Hotels'
 * cancellation flows (FLT-26, HTL-21, FLT-06), which are not this module's to build — they call
 * `issue` right after their own `BookingLifecycle.transition(..., CANCELLED)`, and read
 * `getLatestForBooking` to show refund status on their own booking-details responses.
 * FLT-27: a flight change refunds a lower fare with its own key, so the booking can still be
 * cancelled (and refunded) later.
 */
@Injectable()
export class RefundsService implements OnModuleInit {
  private readonly logger = new Logger(RefundsService.name);

  constructor(
    @InjectModel(Refund.name) private readonly refunds: Model<Refund>,
    @InjectModel(Payment.name) private readonly payments: Model<Payment>,
    @Inject(STRIPE_GATEWAY) private readonly stripe: StripeGateway,
    private readonly notifications: NotificationsService,
  ) {}

  /** Index migration for databases made before FLT-27 (see refund.schema.ts). */
  async onModuleInit(): Promise<void> {
    await dropLegacyRefundIndex(this.refunds, this.logger);
  }

  /**
   * Called on every cancellation with a positive refund amount, and by FLT-27 for a lower fare.
   * `amountCents` is whatever the caller already computed (RefundCalculator tiers, 100% for a
   * provider-initiated cancellation, or the fare difference) — this method never recomputes it,
   * only validates it against what is left on the booking's payments.
   *
   * The refund is split over the booking's SUCCEEDED payments, newest first, each up to what is
   * left on it (its amount minus the refunds already on it). Nothing is sent to Stripe unless the
   * whole amount fits. The same key twice is a 409 ("never twice"); a call that stopped half way
   * (one part sent, the next failed) picks up where it stopped, and each Stripe call carries a
   * deterministic idempotency key, so a retry never refunds a part twice.
   */
  async issue(input: IssueRefundInput): Promise<RefundSummary> {
    if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) {
      throw new BadRequestException('Refund amount must be a positive integer number of cents');
    }
    const key = input.refundKey ?? CANCELLATION_REFUND_KEY;
    const bookingId = new Types.ObjectId(input.bookingId);

    const paid = await this.payments
      .find({
        bookingType: input.bookingType,
        bookingId,
        status: PaymentStatus.SUCCEEDED,
        ...(input.paymentIntentId ? { stripePaymentIntentId: input.paymentIntentId } : {}),
      })
      .sort({ createdAt: -1, _id: -1 })
      .exec();
    if (paid.length === 0) {
      throw new ConflictException(`No successful payment found for this ${input.bookingType} booking`);
    }

    const existing = await this.refunds
      .find({
        bookingType: input.bookingType,
        bookingId,
        refundKey: keyFilter(key),
        ...(input.paymentIntentId ? { stripePaymentIntentId: input.paymentIntentId } : {}),
      })
      .lean<RefundLean[]>()
      .exec();
    const alreadyCents = existing.reduce((sum, row) => sum + row.amountCents, 0);
    if (alreadyCents >= input.amountCents) {
      throw new ConflictException('A refund has already been issued for this booking');
    }

    // What is left on each payment: its amount minus every refund already on it (any reason).
    const refundedOn = new Map<string, number>();
    const onPayments = await this.refunds
      .find({ stripePaymentIntentId: { $in: paid.map((p) => p.stripePaymentIntentId) }, status: { $ne: RefundStatus.FAILED } })
      .lean<RefundLean[]>()
      .exec();
    for (const row of onPayments) {
      refundedOn.set(row.stripePaymentIntentId, (refundedOn.get(row.stripePaymentIntentId) ?? 0) + row.amountCents);
    }
    const done = new Set(existing.map((row) => row.stripePaymentIntentId));
    const plan: { payment: (typeof paid)[number]; cents: number }[] = [];
    let needed = input.amountCents - alreadyCents;
    for (const payment of paid) {
      if (needed === 0) break;
      if (done.has(payment.stripePaymentIntentId)) continue;
      const left = payment.amountCents - (refundedOn.get(payment.stripePaymentIntentId) ?? 0);
      if (left <= 0) continue;
      const cents = Math.min(left, needed);
      plan.push({ payment, cents });
      needed -= cents;
    }
    if (needed > 0) {
      throw new ConflictException('Refund amount exceeds the amount paid');
    }

    const created: RefundLean[] = [];
    for (const { payment, cents } of plan) {
      // Deterministic per payment and reason, not per call: two concurrent or retried calls reach
      // Stripe with the SAME key, so Stripe itself returns the one real refund instead of a second
      // one — the unique index below only stops a second local row. The cancellation key keeps
      // its old form, so a cancellation started before this change retries with the same key.
      const idempotencyKey =
        key === CANCELLATION_REFUND_KEY ? `refund-${payment.stripePaymentIntentId}` : `refund-${payment.stripePaymentIntentId}-${key}`;
      const stripeRefund = await this.stripe.createRefund(payment.stripePaymentIntentId, cents, input.reason, idempotencyKey);
      try {
        created.push(
          (await this.refunds.create({
            bookingType: input.bookingType,
            bookingId: payment.bookingId,
            userId: payment.userId,
            stripePaymentIntentId: payment.stripePaymentIntentId,
            refundKey: key,
            stripeRefundId: stripeRefund.id,
            amountCents: cents,
            currency: payment.currency,
            status: toRefundStatus(stripeRefund.status),
            reason: input.reason,
          })) as unknown as RefundLean,
        );
      } catch (err) {
        if ((err as { code?: number })?.code === 11000) {
          throw new ConflictException('A refund has already been issued for this booking');
        }
        throw err;
      }
    }

    const all = [...existing, ...created];
    const summary = this.combine(all);
    await this.notify(
      { userId: paid[0].userId, bookingType: input.bookingType, bookingId, amountCents: input.amountCents, currency: paid[0].currency },
      combinedStatus(created.map((row) => row.status)),
    );
    return summary;
  }

  /**
   * The most recent cancellation refund for a booking (a split one added up into one), or null if
   * none was ever issued. FLT-27 fare-difference refunds are left out on purpose: callers use this to
   * ask "was the cancellation refunded", and a lower fare refunded on a change is not that. Read
   * those through `listForBooking`.
   */
  async getLatestForBooking(bookingType: BookingType, bookingId: string): Promise<RefundSummary | null> {
    const latest = await this.refunds
      .findOne({ bookingType, bookingId: new Types.ObjectId(bookingId), refundKey: { $not: /^change-/ } })
      .sort({ createdAt: -1, _id: -1 })
      .lean<RefundLean>()
      .exec();
    if (!latest) return null;
    if (!latest.refundKey) return this.toSummary(latest);
    const rows = await this.refunds
      .find({ bookingType, bookingId: latest.bookingId, refundKey: latest.refundKey })
      .lean<RefundLean[]>()
      .exec();
    return this.combine(rows);
  }

  /** Every refund of a booking, one entry per reason (a split refund added up), oldest first. */
  async listForBooking(bookingType: BookingType, bookingId: string): Promise<(RefundSummary & { refundKey: string })[]> {
    const rows = await this.refunds
      .find({ bookingType, bookingId: new Types.ObjectId(bookingId) })
      .sort({ createdAt: 1, _id: 1 })
      .lean<RefundLean[]>()
      .exec();
    const groups = new Map<string, RefundLean[]>();
    for (const row of rows) {
      const key = row.refundKey ?? `${CANCELLATION_REFUND_KEY}:${row._id.toString()}`;
      groups.set(key, [...(groups.get(key) ?? []), row]);
    }
    return [...groups.values()].map((group) => ({ ...this.combine(group), refundKey: group[0].refundKey ?? CANCELLATION_REFUND_KEY }));
  }

  async getById(user: AuthenticatedUser, id: string): Promise<RefundSummary> {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Refund not found');
    const refund = await this.refunds.findById(id).lean<RefundLean>().exec();
    if (!refund) throw new NotFoundException('Refund not found');
    assertOwner(user, { ownerId: refund.userId }, 'Refund not found');
    return this.toSummary(refund);
  }

  /**
   * A refund left PENDING at creation (Stripe hasn't settled it yet) reaches a terminal state
   * later via a `refund.updated` event — delegated here from PaymentsService.handleWebhookEvent.
   * Idempotent: a refund that is already terminal, or an event for a refund we don't recognize,
   * is a safe no-op, and the user is only notified when the status actually changes.
   */
  async applyStripeRefundEvent(event: Stripe.Event): Promise<void> {
    const stripeRefund = event.data.object as Stripe.Refund;
    const refund = await this.refunds.findOne({ stripeRefundId: stripeRefund.id, status: RefundStatus.PENDING }).exec();
    if (!refund) return;

    const status = toRefundStatus(stripeRefund.status ?? 'pending');
    if (status === RefundStatus.PENDING) return;

    refund.status = status;
    await refund.save();
    await this.notify(refund, status);
  }

  /**
   * The refund itself (Stripe call + DB row) is already committed by the time this runs — a
   * notification failure must never surface as if the refund had failed, so this is caught and
   * logged rather than propagated. (`NotificationsService.notify` is documented to never throw on
   * its own, but this doesn't lean on that promise for something this consequential to get wrong.)
   */
  private async notify(
    refund: { userId: Types.ObjectId; bookingType: BookingType; bookingId: Types.ObjectId; amountCents: number; currency: string },
    status: RefundStatus,
  ): Promise<void> {
    const amount = formatMoney(refund.amountCents, refund.currency);
    const bookingReference = await this.bookingReferenceOf(refund.bookingType, refund.bookingId);
    // N9: the notification opens the booking, whose page shows the refund (same links as the cancellation notices).
    const link = `/bookings/${refund.bookingType === BookingType.HOTEL ? 'hotels' : 'flights'}/${refund.bookingId.toString()}`;
    try {
      await this.notifications.notify({
        userId: refund.userId.toString(),
        type: NotificationType.REFUND_UPDATE,
        title: status === RefundStatus.REFUNDED ? 'Refund completed' : status === RefundStatus.FAILED ? 'Refund failed' : 'Refund issued',
        message:
          status === RefundStatus.REFUNDED
            ? `Your refund of ${amount} has been completed.`
            : status === RefundStatus.FAILED
              ? `Your refund of ${amount} could not be completed. Please contact support.`
              : `Your refund of ${amount} is being processed.`,
        link,
        // Email only: what the refund is for, how much, and when to expect it.
        details: [
          ...(bookingReference ? [{ label: 'Booking reference', value: bookingReference }] : []),
          { label: 'Booking', value: refund.bookingType === BookingType.HOTEL ? 'Hotel reservation' : 'Flight booking' },
          { label: 'Amount', value: amount },
          { label: 'Paid back to', value: 'The card you paid with' },
          {
            label: 'When',
            value:
              status === RefundStatus.REFUNDED
                ? 'Sent. Your bank may take a few days to show it.'
                : status === RefundStatus.FAILED
                  ? 'Not sent. Please contact support.'
                  : 'Usually within 5 to 10 business days',
          },
        ],
      });
    } catch (error) {
      this.logger.error(`Failed to notify user ${refund.userId.toString()} of a ${status} refund`, error instanceof Error ? error.stack : String(error));
    }
  }

  /**
   * The booking reference of the refunded booking, for the email. Read straight from the booking's collection (the
   * Flights and Hotels modules depend on this one, not the other way round). Never throws: without it the email
   * simply leaves the row out.
   */
  private async bookingReferenceOf(bookingType: BookingType, bookingId: Types.ObjectId): Promise<string | null> {
    try {
      const collection = bookingType === BookingType.HOTEL ? 'hotelBookings' : 'flightBookings';
      const booking = await this.refunds.db
        ?.collection(collection)
        .findOne({ _id: bookingId }, { projection: { bookingReference: 1 } });
      return typeof booking?.bookingReference === 'string' ? booking.bookingReference : null;
    } catch {
      return null;
    }
  }

  /** One summary for one refund split over several payments: amounts added up, the latest row's id and date. */
  private combine(rows: RefundLean[]): RefundSummary {
    const latest = rows.reduce((a, b) => (b.createdAt > a.createdAt ? b : a));
    return {
      ...this.toSummary(latest),
      amountCents: rows.reduce((sum, row) => sum + row.amountCents, 0),
      status: combinedStatus(rows.map((row) => row.status)),
    };
  }

  private toSummary(refund: {
    _id: Types.ObjectId;
    bookingType: BookingType;
    bookingId: Types.ObjectId;
    status: RefundStatus;
    amountCents: number;
    currency: string;
    reason?: string;
    createdAt: Date;
  }): RefundSummary {
    return {
      id: refund._id.toString(),
      bookingType: refund.bookingType,
      bookingId: refund.bookingId.toString(),
      status: refund.status,
      amountCents: refund.amountCents,
      currency: refund.currency,
      reason: refund.reason,
      createdAt: refund.createdAt,
    };
  }
}
