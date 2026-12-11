'use client';

import { CardElement, Elements, useElements, useStripe } from '@stripe/react-stripe-js';
import { useState, type FormEvent } from 'react';
import { Alert } from '@/components/Alert';
import { readCardOptions } from '@/components/BookingPayment';
import { Countdown } from '@/components/Countdown';
import { FormActions } from '@/components/FormActions';
import { describeCardFailure } from '@/lib/checkout';
import { formatMoney } from '@/lib/formatMoney';
import { getStripe } from '@/lib/stripe';

export interface FlightChangePaymentProps {
  clientSecret: string;
  amountCents: number;
  currency: string;
  /** The replacement seats are held until then; afterwards the change is released and nothing is charged. */
  expiresAt: string;
  flightNumber?: string;
  /** Stripe took the payment (or is processing it). The booking moves when Stripe's webhook confirms it. */
  onPaid: () => void;
  onClose: () => void;
}

/**
 * FLT-27: pay the fare difference of a flight change with Stripe's card form. Only the difference is charged, and the
 * booking stays on its flight until Stripe confirms the payment to the backend; this form never moves it itself.
 */
export function FlightChangePayment(props: FlightChangePaymentProps) {
  const stripePromise = getStripe();
  if (!stripePromise) {
    return (
      <Alert variant="error" hint="Your booking was not changed and nothing was charged. Please try again later.">
        Card payments are unavailable right now.
      </Alert>
    );
  }
  return (
    <Elements stripe={stripePromise}>
      <PayDifference {...props} />
    </Elements>
  );
}

function PayDifference({ clientSecret, amountCents, currency, expiresAt, flightNumber, onPaid, onClose }: FlightChangePaymentProps) {
  const stripe = useStripe();
  const elements = useElements();
  const [cardOptions] = useState(readCardOptions);
  const [cardComplete, setCardComplete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [timeOver, setTimeOver] = useState(false);
  const [problem, setProblem] = useState<{ message: string; hint?: string } | null>(null);
  const amount = formatMoney(amountCents, currency);
  const testMode = (process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? '').startsWith('pk_test_');

  async function pay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!stripe || !elements) return;
    const card = elements.getElement(CardElement);
    if (!card) return;
    if (timeOver || Date.now() >= Date.parse(expiresAt)) {
      setTimeOver(true);
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const result = await stripe.confirmCardPayment(clientSecret, { payment_method: { card } });
      if (result.error) {
        if (result.error.type !== 'card_error' && result.error.type !== 'validation_error') {
          // Not a card problem (for example the connection dropped): the payment may still have gone through.
          const settled = await stripe.retrievePaymentIntent(clientSecret).catch(() => undefined);
          const status = settled?.paymentIntent?.status;
          if (status === 'succeeded' || status === 'processing') {
            onPaid();
            return;
          }
        }
        setProblem(describeCardFailure(result.error));
        return;
      }
      onPaid();
    } finally {
      setBusy(false);
    }
  }

  if (timeOver) {
    return (
      <Alert variant="info" hint="Nothing was charged and your booking stays on its current flight. You can start the change again.">
        The time to pay for this change has run out.
      </Alert>
    );
  }

  return (
    <form onSubmit={(event) => void pay(event)} aria-label="Pay the fare difference">
      <p>
        {flightNumber ? `${flightNumber} costs more than your current flight. ` : ''}
        Pay the difference of <strong>{amount}</strong> to finish the change. Your booking stays on its current flight until
        the payment is confirmed.
      </p>
      <p>
        <Countdown expiresAt={expiresAt} label="New seats kept for:" onExpire={() => setTimeOver(true)} />
      </p>
      <div className="field">
        <span className="field-label" id="change-card-label">Card details</span>
        <div className="field-input" role="group" aria-labelledby="change-card-label">
          <CardElement options={cardOptions} onChange={(event) => setCardComplete(event.complete)} />
        </div>
        {testMode ? <p className="field-hint">Test mode: use card 4242 4242 4242 4242, any future date and any 3-digit code.</p> : null}
      </div>
      {problem ? <Alert variant="error" hint={problem.hint}>{problem.message}</Alert> : null}
      <FormActions
        primaryLabel={`Pay ${amount}`}
        submitting={busy}
        submittingLabel="Paying…"
        disabled={!stripe || !cardComplete}
        cancelLabel="Not now"
        onCancel={onClose}
      />
    </form>
  );
}
