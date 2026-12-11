import Stripe from 'stripe';

/**
 * How the evaluation seed pays a PaymentIntent the app created. The app never confirms a payment on the server
 * (the browser does it with Stripe Elements), so this is the one step the seed does itself: it confirms the
 * PaymentIntent in Stripe TEST mode with Stripe's own test payment method token `pm_card_visa` (never a typed card
 * number), then hands the real `payment_intent.succeeded` object to the app's webhook handler.
 */
export interface EvalPaymentConfirmer {
  /** Confirms the PaymentIntent and returns the object Stripe reports afterwards. */
  confirm(
    paymentIntentId: string,
  ): Promise<{ id: string; amount: number; currency: string; status: string }>;
}

export class EvalSeedStripeError extends Error {}

/** Refuses anything but a Stripe TEST secret key, before any call is made. */
export function assertStripeTestKey(key: string | undefined): string {
  if (!key || !key.startsWith('sk_test_')) {
    throw new EvalSeedStripeError(
      'STRIPE_SECRET_KEY must be a Stripe TEST key (it must start with sk_test_). Nothing was written.',
    );
  }
  return key;
}

export class StripeTestConfirmer implements EvalPaymentConfirmer {
  private readonly client: Stripe;

  constructor(key: string) {
    this.client = new Stripe(assertStripeTestKey(key));
  }

  async confirm(paymentIntentId: string) {
    const intent = await this.client.paymentIntents.confirm(paymentIntentId, {
      payment_method: 'pm_card_visa',
      // Only used by redirect-based methods; a card never redirects.
      return_url: process.env.FRONTEND_URL || 'http://localhost:3000',
    });
    if (intent.status !== 'succeeded') {
      throw new EvalSeedStripeError(
        `PaymentIntent ${intent.id} is ${intent.status} after confirming with pm_card_visa.`,
      );
    }
    return {
      id: intent.id,
      amount: intent.amount,
      currency: intent.currency,
      status: intent.status,
    };
  }
}
