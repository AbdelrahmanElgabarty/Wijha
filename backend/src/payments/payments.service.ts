import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import Stripe from 'stripe';
import { AuthenticatedUser, BookingStatus, BookingType, PaymentStatus } from '../common';
import { assertOwner } from '../common/ownership';
import { RefundsService } from '../refunds';
import { BookingLifecycle } from './booking-lifecycle.service';
import { Payable } from './booking-provider.interface';
import { BookingProviderRegistry } from './booking-provider.registry';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { PaymentResponseDto } from './dto/payment-response.dto';
import { ReleaseHoldResponseDto } from './dto/release-hold-response.dto';
import { PolicyAcceptanceService } from './policy-acceptance.service';
import { Payment, PaymentDocument, PaymentLean, PaymentPurpose } from './schemas/payment.schema';
import { CreatedIntent, STRIPE_GATEWAY, StripeGateway } from './stripe-gateway';
import { lateChangeRefundKey, UNCONFIRMED_REFUND_KEY } from '../refunds/schemas/refund.schema';

/**
 * PAY-01: create/retry a Stripe PaymentIntent for a PENDING_PAYMENT booking, read one back, and
 * turn a verified webhook event into a confirmed booking. Card data never reaches this service —
 * it only ever handles Stripe's own ids, amounts and statuses (docs/contracts.md "store only the
 * Stripe payment ID, amount, currency and status").
 */
/** FLT-27: what Flights needs to show the traveler the payment step of a flight change. */
export interface FlightChangePaymentStart {
  paymentId: string;
  paymentIntentId: string;
  clientSecret: string;
  amountCents: number;
  currency: string;
}

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    @InjectModel(Payment.name) private readonly payments: Model<Payment>,
    private readonly registry: BookingProviderRegistry,
    private readonly policyAcceptance: PolicyAcceptanceService,
    private readonly lifecycle: BookingLifecycle,
    @Inject(STRIPE_GATEWAY) private readonly stripe: StripeGateway,
    private readonly refunds: RefundsService,
  ) {}

  /**
   * FLT-27: start (or pick up again) the payment for the higher fare of a flight change. The booking
   * stays CONFIRMED; the replacement seats are held by Flights while this payment is open. The same
   * `changeId` always gives the same PaymentIntent (Stripe idempotency key and the stored row), so a
   * retried request never charges twice. The partial unique index on in-flight payments still allows
   * only one open payment per booking.
   */
  async startFlightChangePayment(input: {
    userId: string;
    bookingId: string;
    changeId: string;
    amountCents: number;
    currency: string;
  }): Promise<FlightChangePaymentStart> {
    const bookingId = new Types.ObjectId(input.bookingId);
    const existing = await this.payments
      .findOne({ bookingType: BookingType.FLIGHT, bookingId, purpose: PaymentPurpose.FLIGHT_CHANGE, changeId: input.changeId })
      .exec();
    if (existing) {
      const intent = await this.stripe.retrievePaymentIntent(existing.stripePaymentIntentId).catch(() => null);
      const waiting = ['requires_payment_method', 'requires_confirmation', 'requires_action'];
      if (!intent?.clientSecret || !waiting.includes(intent.status)) {
        throw new ConflictException('The payment for this flight change is already being processed');
      }
      return this.toChangeStart(existing, intent.clientSecret);
    }

    const intent = await this.createPaymentIntentOrThrow(
      input.amountCents,
      input.currency,
      {
        bookingType: BookingType.FLIGHT,
        bookingId: input.bookingId,
        userId: input.userId,
        purpose: PaymentPurpose.FLIGHT_CHANGE,
        changeId: input.changeId,
      },
      `flight-change-${input.changeId}`,
    );
    const created = await this.savePayment(intent.id, {
      bookingType: BookingType.FLIGHT,
      bookingId,
      userId: new Types.ObjectId(input.userId),
      stripePaymentIntentId: intent.id,
      amountCents: input.amountCents,
      currency: input.currency,
      status: PaymentStatus.REQUIRES_PAYMENT,
      purpose: PaymentPurpose.FLIGHT_CHANGE,
      changeId: input.changeId,
    });
    return this.toChangeStart(created, intent.clientSecret);
  }

  /**
   * FLT-27: give up the payment of a flight change (it ran out of time, the traveler chose another
   * flight, or cancelled the booking). The PaymentIntent is cancelled at Stripe FIRST, so it can never
   * be paid afterwards. Throws 409 when Stripe already took the money (processing or succeeded): the
   * change then goes through when its webhook arrives, so the caller must leave it alone.
   */
  async abandonFlightChangePayment(bookingId: string, changeId: string): Promise<void> {
    const payment = await this.payments
      .findOne({ bookingType: BookingType.FLIGHT, bookingId: new Types.ObjectId(bookingId), purpose: PaymentPurpose.FLIGHT_CHANGE, changeId })
      .lean<PaymentLean>()
      .exec();
    if (!payment || payment.status === PaymentStatus.CANCELLED) return; // nothing was ever payable
    if (payment.status === PaymentStatus.SUCCEEDED) {
      throw new ConflictException('The payment for this flight change is already being processed');
    }
    const paymentIntentId = payment.stripePaymentIntentId;
    try {
      await this.stripe.cancelPaymentIntent(paymentIntentId);
    } catch {
      const intent = await this.stripe.retrievePaymentIntent(paymentIntentId).catch(() => null);
      if (intent?.status !== 'canceled') {
        throw new ConflictException('The payment for this flight change is already being processed');
      }
    }
    await this.payments
      .updateOne(
        {
          stripePaymentIntentId: paymentIntentId,
          status: { $in: [PaymentStatus.REQUIRES_PAYMENT, PaymentStatus.PROCESSING, PaymentStatus.FAILED] },
        },
        { $set: { status: PaymentStatus.CANCELLED } },
      )
      .exec();
  }

  /** FLT-27: true while Stripe is still processing a payment of this booking (no change or cancellation then). */
  async isPaymentProcessing(bookingType: BookingType, bookingId: string): Promise<boolean> {
    const found = await this.payments
      .exists({ bookingType, bookingId: new Types.ObjectId(bookingId), status: PaymentStatus.PROCESSING })
      .exec();
    return found !== null;
  }

  /** FLT-27: the fare-difference payments that went through, oldest first, for the booking's details. */
  async listFlightChangePayments(bookingId: string): Promise<{ amountCents: number; currency: string; createdAt: Date }[]> {
    const rows = await this.payments
      .find({
        bookingType: BookingType.FLIGHT,
        bookingId: new Types.ObjectId(bookingId),
        purpose: PaymentPurpose.FLIGHT_CHANGE,
        status: PaymentStatus.SUCCEEDED,
      })
      .sort({ createdAt: 1 })
      .lean<PaymentLean[]>()
      .exec();
    return rows.map((row) => ({ amountCents: row.amountCents, currency: row.currency, createdAt: row.createdAt }));
  }

  async create(user: AuthenticatedUser, dto: CreatePaymentDto): Promise<PaymentResponseDto> {
    const { bookingType, bookingId } = dto;
    // Ownership first: a stranger probing someone else's bookingId must see 404, never a 409 that
    // confirms the booking exists and has a payment in flight.
    const payable = await this.getPayableOrThrow(bookingType, bookingId, user.userId);
    await this.assertPayableOrExpire(bookingType, bookingId, payable);
    const unfinished = await this.resumeUnfinishedPayment(bookingType, bookingId, payable);
    if (unfinished) return unfinished;
    await this.policyAcceptance.assertAccepted(bookingType, bookingId);

    const intent = await this.createPaymentIntentOrThrow(payable.amountCents, payable.currency, {
      bookingType,
      bookingId,
      userId: user.userId,
    });

    const created = await this.savePayment(intent.id, {
      bookingType,
      bookingId: new Types.ObjectId(bookingId),
      userId: new Types.ObjectId(user.userId),
      stripePaymentIntentId: intent.id,
      amountCents: payable.amountCents,
      currency: payable.currency,
      status: PaymentStatus.REQUIRES_PAYMENT,
    });

    return this.toResponse(created, intent.clientSecret);
  }

  async retry(user: AuthenticatedUser, paymentId: string): Promise<PaymentResponseDto> {
    const previous = await this.findOwnedOrThrow(user, paymentId);
    if (previous.status !== PaymentStatus.FAILED && previous.status !== PaymentStatus.CANCELLED) {
      throw new ConflictException('This payment is not in a retryable state');
    }

    const payable = await this.getPayableOrThrow(previous.bookingType, previous.bookingId.toString(), user.userId);
    this.assertPayable(payable);

    // The previous intent may still be payable from the customer's side (e.g. a cached
    // clientSecret) even though we've marked it FAILED/CANCELLED locally — cancel it for real so
    // it can never be paid alongside the new one (double charge, with no refund until PAY-03).
    try {
      await this.stripe.cancelPaymentIntent(previous.stripePaymentIntentId);
    } catch {
      // Already terminal on Stripe's side — fine, that's the outcome we wanted anyway.
    }

    const intent = await this.createPaymentIntentOrThrow(payable.amountCents, payable.currency, {
      bookingType: previous.bookingType,
      bookingId: previous.bookingId.toString(),
      userId: user.userId,
    });

    const created = await this.savePayment(intent.id, {
      bookingType: previous.bookingType,
      bookingId: previous.bookingId,
      userId: new Types.ObjectId(user.userId),
      stripePaymentIntentId: intent.id,
      amountCents: payable.amountCents,
      currency: payable.currency,
      status: PaymentStatus.REQUIRES_PAYMENT,
    });

    return this.toResponse(created, intent.clientSecret);
  }

  /**
   * Row 17: the traveller presses Cancel on checkout. Frees the seats or room now instead of when the hold runs out.
   * A payment still waiting for the card is cancelled at Stripe FIRST, so it can never be paid afterwards; if Stripe
   * is already processing it (or it succeeded), the hold stays and this answers 409. The booking then moves
   * PENDING_PAYMENT -> EXPIRED through BookingLifecycle, which releases the inventory in the same write.
   */
  async releaseHold(user: AuthenticatedUser, bookingType: BookingType, bookingId: string): Promise<ReleaseHoldResponseDto> {
    const payable = await this.getPayableOrThrow(bookingType, bookingId, user.userId);
    if (payable.status !== BookingStatus.PENDING_PAYMENT) {
      throw new ConflictException('This booking is not waiting for payment, so there is no hold to release');
    }
    const objectId = new Types.ObjectId(bookingId);
    const processing = await this.payments.exists({ bookingType, bookingId: objectId, status: { $in: [PaymentStatus.PROCESSING] } }).exec();
    if (processing) throw new ConflictException('The payment for this booking is already being processed');

    const waiting = await this.payments.findOne({ bookingType, bookingId: objectId, status: PaymentStatus.REQUIRES_PAYMENT }).exec();
    if (waiting) {
      try {
        await this.stripe.cancelPaymentIntent(waiting.stripePaymentIntentId);
      } catch {
        // Cancelling fails when Stripe already took the card (processing or succeeded). Only an intent that is
        // cancelled already is safe to let go of; anything else (or Stripe not answering) keeps the hold.
        const intent = await this.stripe.retrievePaymentIntent(waiting.stripePaymentIntentId).catch(() => null);
        if (intent?.status !== 'canceled') {
          throw new ConflictException('The payment for this booking is already being processed');
        }
      }
      await this.payments
        .updateOne(
          { stripePaymentIntentId: waiting.stripePaymentIntentId, status: { $in: [PaymentStatus.REQUIRES_PAYMENT] } },
          { $set: { status: PaymentStatus.CANCELLED } },
        )
        .exec();
    }

    await this.lifecycle.transition(bookingType, bookingId, BookingStatus.EXPIRED);
    return { bookingType, bookingId, status: BookingStatus.EXPIRED };
  }

  async getById(user: AuthenticatedUser, paymentId: string): Promise<PaymentResponseDto> {
    const payment = await this.findOwnedOrThrow(user, paymentId);
    return this.toResponse(payment);
  }

  /**
   * The ONLY path that confirms a paid booking (docs/contracts.md "Confirmation rule"). Never
   * trusts the client — only a signature-verified Stripe event reaches here (PaymentsController).
   * Idempotent: a repeated `payment_intent.succeeded` for the same intent is a safe no-op.
   */
  async handleWebhookEvent(event: Stripe.Event): Promise<void> {
    switch (event.type) {
      case 'payment_intent.processing':
        await this.setNonSuccessStatus(event.data.object as Stripe.PaymentIntent, PaymentStatus.PROCESSING);
        return;
      case 'payment_intent.succeeded':
        await this.onSucceeded(event.data.object as Stripe.PaymentIntent);
        return;
      case 'payment_intent.payment_failed':
        await this.setNonSuccessStatus(event.data.object as Stripe.PaymentIntent, PaymentStatus.FAILED);
        return;
      case 'payment_intent.canceled':
        await this.setNonSuccessStatus(event.data.object as Stripe.PaymentIntent, PaymentStatus.CANCELLED);
        return;
      case 'refund.updated':
        await this.refunds.applyStripeRefundEvent(event);
        return;
      default:
        return; // unhandled event types are acknowledged, not errors (Stripe's own guidance)
    }
  }

  /**
   * Confirms the booking BEFORE marking the payment SUCCEEDED, not after. If `confirmPaid` throws
   * a transient error (e.g. a DB hiccup), this method also throws, the controller returns 500,
   * and Stripe retries the webhook — crucially, `payment.status` is still not SUCCEEDED at that
   * point, so the retry reaches `confirmPaid` again instead of short-circuiting on the idempotency
   * check below and leaving the booking stuck PENDING_PAYMENT while the customer was charged.
   */
  private async onSucceeded(intent: Stripe.PaymentIntent): Promise<void> {
    const payment = await this.payments.findOne({ stripePaymentIntentId: intent.id }).exec();
    if (!payment) return; // an intent we don't recognize — nothing to do
    if (payment.status === PaymentStatus.SUCCEEDED) return; // idempotent: already fully handled

    if (intent.amount !== payment.amountCents || intent.currency.toUpperCase() !== payment.currency.toUpperCase()) {
      // Stripe's own charged amount disagrees with what we recorded at creation — something is
      // wrong (integration bug, or the intent was tampered with outside our flow). The booking
      // must NOT be auto-confirmed for a mismatched amount, either way.
      this.logger.error(
        `PaymentIntent ${intent.id} succeeded with amount ${intent.amount} ${intent.currency}, expected ${payment.amountCents} ${payment.currency}`,
      );
      if (intent.currency.toUpperCase() === payment.currency.toUpperCase()) {
        // Same currency, only the amount disagrees: refund exactly what Stripe actually charged.
        // The amountCents correction is applied by the helper itself, alongside the status change
        // (and rolled back together with it on a transient failure) — never written here on its
        // own, or a failed-then-retried refund would see intent.amount === payment.amountCents on
        // the retry and wrongly take the normal confirm path instead of re-entering this branch.
        await this.issueRefundForUnconfirmedPayment(
          payment,
          intent.amount,
          'Charged amount did not match the expected amount for this booking',
          intent.amount,
        );
      } else {
        // The currency itself disagrees (PAY-04: this platform only ever uses one) — too unusual
        // to resolve automatically; stays visible for manual review rather than guessing.
        payment.status = PaymentStatus.SUCCEEDED;
        await payment.save();
      }
      return;
    }

    if (payment.purpose === PaymentPurpose.FLIGHT_CHANGE) {
      await this.onFlightChangePaid(payment);
      return;
    }

    try {
      await this.lifecycle.confirmPaid(payment.bookingType, payment.bookingId.toString(), payment.stripePaymentIntentId);
    } catch (error) {
      if (error instanceof ConflictException || error instanceof NotFoundException) {
        // The booking is no longer PENDING_PAYMENT (e.g. it already expired while this payment
        // was in flight). docs/contracts.md section 8: Payments refunds it automatically here and
        // never revives the booking.
        await this.issueRefundForUnconfirmedPayment(payment, payment.amountCents, 'Payment succeeded for a booking that had already expired');
        return;
      }
      throw error; // transient failure: stays non-SUCCEEDED so Stripe's retry tries confirmPaid again
    }

    payment.status = PaymentStatus.SUCCEEDED;
    await payment.save();
  }

  /**
   * FLT-27: the fare difference was paid, so Flights moves the booking to the replacement flight. When
   * the change is gone (it ran out and was released, or the booking was cancelled meanwhile), the
   * money goes straight back, like a payment for a booking that expired. A transient failure throws,
   * so the payment stays non-SUCCEEDED and Stripe's retry tries again.
   */
  private async onFlightChangePaid(payment: PaymentDocument): Promise<void> {
    const provider = this.registry.tryGet(payment.bookingType);
    const applied =
      payment.changeId && provider?.applyPaidChange
        ? await provider.applyPaidChange(payment.bookingId.toString(), payment.changeId, payment.stripePaymentIntentId)
        : false;
    if (!applied) {
      await this.issueRefundForUnconfirmedPayment(
        payment,
        payment.amountCents,
        'Payment succeeded for a flight change that was no longer waiting for it',
      );
      return;
    }
    payment.status = PaymentStatus.SUCCEEDED;
    await payment.save();
  }

  /**
   * Marks a payment SUCCEEDED (required for `RefundsService.issue`'s own "there's a SUCCEEDED
   * payment for this booking" lookup) and immediately refunds it, for the two cases where Stripe
   * genuinely charged the customer but the booking will never be confirmed from this payment. On
   * a transient refund failure, rolls the status back so Stripe's webhook retry re-enters
   * `onSucceeded` instead of short-circuiting on the SUCCEEDED idempotency check there and leaving
   * the booking paid but never refunded (the same class of bug fixed for confirmation itself in
   * PR #106). `RefundsService.issue` is itself idempotent — a retry after it already succeeded
   * throws `ConflictException`, which is treated as "already done", not an error.
   */
  private async issueRefundForUnconfirmedPayment(
    payment: PaymentDocument,
    refundAmountCents: number,
    reason: string,
    correctedAmountCents?: number,
  ): Promise<void> {
    const previousStatus = payment.status;
    const previousAmountCents = payment.amountCents;
    payment.status = PaymentStatus.SUCCEEDED;
    if (correctedAmountCents !== undefined) payment.amountCents = correctedAmountCents;
    await payment.save();
    try {
      await this.refunds.issue({
        bookingType: payment.bookingType,
        bookingId: payment.bookingId.toString(),
        amountCents: refundAmountCents,
        reason,
        // Only this payment: the booking may have older, confirmed payments (FLT-27 change payments).
        paymentIntentId: payment.stripePaymentIntentId,
        // A change payment's refund must never count as the booking's cancellation refund.
        refundKey:
          payment.purpose === PaymentPurpose.FLIGHT_CHANGE && payment.changeId
            ? lateChangeRefundKey(payment.changeId)
            : UNCONFIRMED_REFUND_KEY,
      });
    } catch (error) {
      if (error instanceof ConflictException) return; // already issued by a prior attempt — fine
      // Both fields roll back together: a stale corrected amountCents with a reverted status would
      // make a Stripe retry wrongly see intent.amount === payment.amountCents and take the normal
      // confirm path instead of re-entering the mismatch branch above.
      payment.status = previousStatus;
      payment.amountCents = previousAmountCents;
      await payment.save();
      throw error;
    }
  }

  private async setNonSuccessStatus(
    intent: Stripe.PaymentIntent,
    status: PaymentStatus.PROCESSING | PaymentStatus.FAILED | PaymentStatus.CANCELLED,
  ): Promise<void> {
    // PROCESSING only ever moves a payment forward from REQUIRES_PAYMENT. Without this restriction,
    // a `payment_intent.processing` event arriving out of order after a `payment_failed`/`canceled`
    // event had already landed would flip an already-terminal payment back to PROCESSING.
    const allowedFrom =
      status === PaymentStatus.PROCESSING
        ? [PaymentStatus.REQUIRES_PAYMENT]
        : [PaymentStatus.REQUIRES_PAYMENT, PaymentStatus.PROCESSING];
    await this.payments.updateOne({ stripePaymentIntentId: intent.id, status: { $in: allowedFrom } }, { $set: { status } }).exec();
  }

  /**
   * "Pay now" on the booking page asks for a payment every time: after a reload, after closing the card form, after a
   * declined card. A booking has at most ONE Stripe PaymentIntent that can still take money, and this hands it back
   * instead of answering 409 (the old "already being processed" dead end) or creating a second one:
   * - waiting for the card (requires_payment_method / requires_confirmation / requires_action): the SAME intent and
   *   its client secret, also when our record already says FAILED after a decline (Stripe lets the same intent be
   *   paid again, so it is reopened rather than replaced);
   * - processing or succeeded at Stripe (the webhook has not landed yet), or PROCESSING in our record: the payment with
   *   status PROCESSING and no client secret, so the page shows "Processing" and waits for the webhook;
   * - cancelled at Stripe, or waiting on an amount that no longer matches the booking: recorded as CANCELLED (cancelled
   *   at Stripe first in the second case) and a new intent is started.
   * Stripe not answering is a 503: guessing could create a second payable intent.
   */
  private async resumeUnfinishedPayment(
    bookingType: BookingType,
    bookingId: string,
    payable: { amountCents: number; currency: string },
  ): Promise<PaymentResponseDto | null> {
    const objectId = new Types.ObjectId(bookingId);
    const processing = await this.payments.findOne({ bookingType, bookingId: objectId, status: PaymentStatus.PROCESSING }).exec();
    if (processing) return { ...this.toResponse(processing), status: PaymentStatus.PROCESSING };

    const candidates = [
      await this.payments.findOne({ bookingType, bookingId: objectId, status: PaymentStatus.REQUIRES_PAYMENT }).exec(),
      await this.payments.findOne({ bookingType, bookingId: objectId, status: PaymentStatus.FAILED }).exec(),
    ];
    for (const payment of candidates) {
      if (!payment || payment.purpose === PaymentPurpose.FLIGHT_CHANGE) continue;
      const intentId = payment.stripePaymentIntentId;
      const intent = await this.stripe.retrievePaymentIntent(intentId).catch(() => null);
      if (!intent) {
        throw new ServiceUnavailableException('The payment provider is temporarily unavailable — please try again shortly');
      }
      if (intent.status === 'processing' || intent.status === 'succeeded') {
        return { ...this.toResponse(payment), status: PaymentStatus.PROCESSING };
      }
      if (intent.status === 'canceled') {
        await this.markCancelled(intentId);
        continue;
      }
      const waiting = ['requires_payment_method', 'requires_confirmation', 'requires_action'];
      if (!waiting.includes(intent.status) || !intent.clientSecret) {
        throw new ConflictException('A payment is already in progress for this booking');
      }
      if (payment.amountCents !== payable.amountCents || payment.currency !== payable.currency) {
        // The booking's price changed since this intent was made: it must never be paid any more.
        try {
          await this.stripe.cancelPaymentIntent(intentId);
        } catch {
          throw new ConflictException('A payment is already in progress for this booking');
        }
        await this.markCancelled(intentId);
        continue;
      }
      if (payment.status === PaymentStatus.FAILED) {
        // Reopen the declined intent so the next card goes on the SAME PaymentIntent (never a second charge). The
        // partial unique index refuses this when another payment is in flight, which is then a 409.
        try {
          await this.payments
            .updateOne(
              { stripePaymentIntentId: intentId, status: { $in: [PaymentStatus.FAILED] } },
              { $set: { status: PaymentStatus.REQUIRES_PAYMENT } },
            )
            .exec();
        } catch (error) {
          if ((error as { code?: number })?.code === 11000) {
            throw new ConflictException('A payment is already in progress for this booking');
          }
          throw error;
        }
      }
      return { ...this.toResponse(payment, intent.clientSecret), status: PaymentStatus.REQUIRES_PAYMENT };
    }
    return null;
  }

  private async markCancelled(stripePaymentIntentId: string): Promise<void> {
    await this.payments
      .updateOne(
        {
          stripePaymentIntentId,
          status: { $in: [PaymentStatus.REQUIRES_PAYMENT, PaymentStatus.PROCESSING, PaymentStatus.FAILED] },
        },
        { $set: { status: PaymentStatus.CANCELLED } },
      )
      .exec();
  }

  /**
   * Stripe's own createPaymentIntent call, with a network/outage error translated into a clear
   * 503 instead of escaping as a generic 500 (GitHub issue #114, fix 2) — the caller is told to
   * retry, not left with an unexplained server error.
   */
  private async createPaymentIntentOrThrow(
    amountCents: number,
    currency: string,
    metadata: Record<string, string>,
    idempotencyKey?: string,
  ): Promise<CreatedIntent> {
    try {
      return await this.stripe.createPaymentIntent(amountCents, currency, metadata, idempotencyKey);
    } catch (error) {
      this.logger.error('Stripe createPaymentIntent failed', error instanceof Error ? error.stack : String(error));
      throw new ServiceUnavailableException('The payment provider is temporarily unavailable — please try again shortly');
    }
  }

  /**
   * The actual atomic "only one in flight per booking" guarantee: `payment.schema.ts`'s unique
   * partial index rejects a second concurrent insert with Mongo error 11000, which becomes a 409
   * here. `resumeUnfinishedPayment` above is only a friendlier fast path for the common case —
   * two requests racing past it and both reaching this insert is exactly what the index prevents.
   * The losing request has already created a REAL Stripe PaymentIntent before reaching here (the
   * intent has to exist to even attempt this insert) — on a loss, cancel it so it isn't left
   * dangling in Stripe forever, untracked by any Payment row.
   */
  private async savePayment(
    stripePaymentIntentId: string,
    doc: {
      bookingType: BookingType;
      bookingId: Types.ObjectId;
      userId: Types.ObjectId;
      stripePaymentIntentId: string;
      amountCents: number;
      currency: string;
      status: PaymentStatus;
      purpose?: PaymentPurpose;
      changeId?: string;
    },
  ): Promise<PaymentLean> {
    try {
      return (await this.payments.create(doc)) as unknown as PaymentLean;
    } catch (err) {
      if ((err as { code?: number })?.code === 11000) {
        try {
          await this.stripe.cancelPaymentIntent(stripePaymentIntentId);
        } catch (cancelErr) {
          this.logger.error(`Failed to cancel orphaned PaymentIntent ${stripePaymentIntentId} after a lost race`, cancelErr as Error);
        }
        throw new ConflictException('A payment is already in progress for this booking');
      }
      throw err;
    }
  }

  private async getPayableOrThrow(bookingType: BookingType, bookingId: string, userId: string): Promise<Payable> {
    const provider = this.registry.tryGet(bookingType);
    if (!provider || !provider.getPayable) {
      throw new ConflictException(`Payments for ${bookingType} bookings are not available yet`);
    }
    const payable = await provider.getPayable(bookingId, userId);
    if (!payable) throw new NotFoundException(`${bookingType} booking not found`);
    return payable;
  }

  /**
   * The backend's own deadline (row 4 of the payment flow): once the hold time has passed, no payment is started or
   * resumed. The booking is expired at once (lazy expiry: an open intent is cancelled at Stripe and the seats or rooms
   * are released), not only at the next minute's sweep, so an old client secret can no longer be paid either.
   */
  private async assertPayableOrExpire(bookingType: BookingType, bookingId: string, payable: Payable): Promise<void> {
    try {
      this.assertPayable(payable);
    } catch (refusal) {
      if (payable.status === BookingStatus.PENDING_PAYMENT) {
        await this.lifecycle.expireIfDue(bookingType, bookingId).catch((error: unknown) => {
          this.logger.warn(`Lazy expiry of ${bookingType} ${bookingId} failed: ${error instanceof Error ? error.message : String(error)}`);
        });
      }
      throw refusal;
    }
  }

  private assertPayable(payable: Payable): void {
    if (payable.status !== BookingStatus.PENDING_PAYMENT || !payable.holdExpiresAt || payable.holdExpiresAt <= new Date()) {
      throw new ConflictException('This booking is not awaiting payment, or its hold has expired');
    }
  }

  private async findOwnedOrThrow(user: AuthenticatedUser, paymentId: string): Promise<PaymentLean> {
    if (!Types.ObjectId.isValid(paymentId)) throw new NotFoundException('Payment not found');
    const payment = await this.payments.findById(paymentId).lean<PaymentLean>().exec();
    if (!payment) throw new NotFoundException('Payment not found');
    assertOwner(user, { ownerId: payment.userId }, 'Payment not found');
    return payment;
  }

  private toChangeStart(
    payment: { _id: Types.ObjectId; stripePaymentIntentId: string; amountCents: number; currency: string },
    clientSecret: string,
  ): FlightChangePaymentStart {
    return {
      paymentId: payment._id.toString(),
      paymentIntentId: payment.stripePaymentIntentId,
      clientSecret,
      amountCents: payment.amountCents,
      currency: payment.currency,
    };
  }

  private toResponse(
    payment: { _id: Types.ObjectId; bookingType: BookingType; bookingId: Types.ObjectId; status: PaymentStatus; amountCents: number; currency: string },
    clientSecret?: string,
  ): PaymentResponseDto {
    return {
      id: payment._id.toString(),
      bookingType: payment.bookingType,
      bookingId: payment.bookingId.toString(),
      status: payment.status,
      amountCents: payment.amountCents,
      currency: payment.currency,
      ...(clientSecret ? { clientSecret } : {}),
    };
  }
}
