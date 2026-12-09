import Stripe from 'stripe';
import { CreatedIntent, CreatedRefund, RetrievedIntent, StripeGateway } from './stripe-gateway';

interface FakeIntent {
  status: string;
  amountCents: number;
  currency: string;
}

interface FakeRefund {
  status: string;
  amountCents: number;
  paymentIntentId: string;
}

/** In-memory stand-in for StripeGateway, in the style of FakeBookingProvider/FakeExchangeRateProvider. */
export class FakeStripeGateway implements StripeGateway {
  readonly intents = new Map<string, FakeIntent>();
  readonly refunds = new Map<string, FakeRefund>();
  private readonly refundsByIdempotencyKey = new Map<string, string>();
  private readonly intentsByIdempotencyKey = new Map<string, string>();
  /** Test helper: the metadata each fake PaymentIntent was created with. */
  readonly intentMetadata = new Map<string, Record<string, string>>();
  /** Test helper: makes the next `createPaymentIntent` call throw (Stripe unreachable). */
  failNextIntent = false;
  private nextId = 1;
  private nextRefundId = 1;
  /** Overrides the status the next `createRefund` call returns; default is 'succeeded'. */
  private nextRefundStatus: string | null = null;
  /** Queued event for the next `constructWebhookEvent` call; null = verify fails (bad signature). */
  private nextEvent: Stripe.Event | 'INVALID_SIGNATURE' | null = null;

  async createPaymentIntent(
    amountCents: number,
    currency: string,
    metadata: Record<string, string> = {},
    idempotencyKey?: string,
  ): Promise<CreatedIntent> {
    if (this.failNextIntent) {
      this.failNextIntent = false;
      throw new Error('Stripe unavailable');
    }
    // Mirrors real Stripe: a repeated idempotency key returns the SAME PaymentIntent.
    const known = idempotencyKey ? this.intentsByIdempotencyKey.get(idempotencyKey) : undefined;
    if (known) return { id: known, clientSecret: `${known}_secret`, status: this.intents.get(known)!.status };
    const id = `pi_fake_${this.nextId++}`;
    this.intents.set(id, { status: 'requires_payment_method', amountCents, currency });
    this.intentMetadata.set(id, metadata);
    if (idempotencyKey) this.intentsByIdempotencyKey.set(idempotencyKey, id);
    return { id, clientSecret: `${id}_secret`, status: 'requires_payment_method' };
  }

  async cancelPaymentIntent(id: string): Promise<void> {
    const intent = this.intents.get(id);
    if (!intent) return;
    // Real Stripe refuses to cancel a PaymentIntent that already succeeded — mirror that so
    // callers' try/catch-then-retrieve pattern can be tested the same way as against the real API.
    if (intent.status === 'succeeded') throw new Error('cannot cancel a succeeded PaymentIntent');
    intent.status = 'canceled';
  }

  async retrievePaymentIntent(id: string): Promise<RetrievedIntent> {
    const intent = this.intents.get(id);
    return intent ? { status: intent.status, clientSecret: `${id}_secret` } : { status: 'canceled' };
  }

  /** Test helper: move a fake PaymentIntent to any Stripe status without a real API call. */
  setStatus(id: string, status: string): void {
    const intent = this.intents.get(id);
    if (intent) intent.status = status;
  }

  async createRefund(paymentIntentId: string, amountCents: number, _reason?: string, idempotencyKey?: string): Promise<CreatedRefund> {
    // Mirrors real Stripe: a repeated idempotency key returns the SAME refund instead of a new one.
    if (idempotencyKey) {
      const existingId = this.refundsByIdempotencyKey.get(idempotencyKey);
      if (existingId) {
        const existing = this.refunds.get(existingId)!;
        return { id: existingId, status: existing.status };
      }
    }
    const id = `re_fake_${this.nextRefundId++}`;
    const status = this.nextRefundStatus ?? 'succeeded';
    this.nextRefundStatus = null;
    this.refunds.set(id, { status, amountCents, paymentIntentId });
    if (idempotencyKey) this.refundsByIdempotencyKey.set(idempotencyKey, id);
    return { id, status };
  }

  /** Test helper: makes the NEXT `createRefund` call return this status instead of 'succeeded'. */
  queueNextRefundStatus(status: string): void {
    this.nextRefundStatus = status;
  }

  /** Test helper: move a fake Refund to any Stripe status without a real API call. */
  setRefundStatus(id: string, status: string): void {
    const refund = this.refunds.get(id);
    if (refund) refund.status = status;
  }

  /** Test helper: what the next `constructWebhookEvent` call returns, or 'INVALID_SIGNATURE' to make it throw. */
  queueWebhookEvent(event: Stripe.Event | 'INVALID_SIGNATURE'): void {
    this.nextEvent = event;
  }

  constructWebhookEvent(): Stripe.Event {
    if (this.nextEvent === null || this.nextEvent === 'INVALID_SIGNATURE') {
      throw new Error('invalid signature');
    }
    const event = this.nextEvent;
    this.nextEvent = null;
    return event;
  }
}
