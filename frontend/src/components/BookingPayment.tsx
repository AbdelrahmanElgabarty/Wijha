'use client';

import { CardElement, Elements, useElements, useStripe } from '@stripe/react-stripe-js';
import type { StripeCardElementOptions } from '@stripe/stripe-js';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Schema } from '@/api/types';
import { useApi } from '@/api/useApi';
import type { BookingType } from '@/api/usePollBooking';
import { usePhrase } from '@/i18n/phrases';
import { ApiError, api } from '@/lib/api';
import { useFriendlyError } from '@/lib/useFriendlyError';
import { apiBookingType, describeCardFailure, type PaymentRecord } from '@/lib/checkout';
import { getStripe } from '@/lib/stripe';
import { Alert } from './Alert';
import { useConfirm } from './ConfirmProvider';
import { Countdown } from './Countdown';
import { PolicySummary } from './PolicySummary';
import { Skeleton } from './Skeleton';
import { Spinner } from './Spinner';

/** The card field sits inside Stripe's iframe, which cannot read our CSS, so the theme's own token values are passed in. */
export function readCardOptions(): StripeCardElementOptions {
  const css = typeof document === 'undefined' ? null : getComputedStyle(document.documentElement);
  const token = (name: string) => css?.getPropertyValue(name).trim() || undefined;
  return {
    style: {
      base: {
        color: token('--foreground'),
        iconColor: token('--muted'),
        fontFamily: token('--font-sans'),
        fontSize: '16px',
        '::placeholder': { color: token('--muted') },
      },
      invalid: { color: token('--danger-text'), iconColor: token('--danger-text') },
    },
  };
}

/** While the payment is processing, ask for the booking this often until the webhook has confirmed it. */
export const PROCESSING_REFRESH_MS = 2000;

interface Problem {
  message: string;
  hint?: string;
}

export interface BookingPaymentProps {
  type: BookingType;
  bookingId: string;
  /** The hold's end (UTC ISO). The countdown runs to it; the backend refuses any payment after it. */
  holdExpiresAt: string;
  /** Total shown on the Pay button, already formatted. */
  amountLabel: string;
  /** Ask the backend for the booking again. The parent hides this panel once the booking is no longer PENDING_PAYMENT. */
  onRefresh: () => void;
  /** The countdown reached zero. */
  onExpire?: () => void;
  /** Row 17: the hold was released by the traveller. */
  onReleased?: () => void;
}

/**
 * The ONLY place in the app that asks for a card (payment flow, 2026-12-11). A booking waiting for payment shows its
 * countdown and "Pay now"; the card form (policies, acceptance, Stripe's card field) appears only after "Pay now".
 * Every Pay asks the backend for the booking's payment: it hands back the same unfinished Stripe PaymentIntent (after a
 * reload, a closed form or a declined card), so a card is never charged twice. After Stripe accepts the card the panel
 * shows "Processing" with no button and asks for the booking until the webhook has confirmed it; the parent then hides
 * the panel (countdown and Pay now go away without a reload).
 */
export function BookingPayment(props: BookingPaymentProps) {
  const { type, bookingId, holdExpiresAt, onRefresh, onExpire, onReleased } = props;
  const p = usePhrase();
  const toFriendlyError = useFriendlyError();
  const confirm = useConfirm();
  const [open, setOpen] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [holdOver, setHoldOver] = useState(() => Date.now() >= Date.parse(holdExpiresAt));
  const [problem, setProblem] = useState<Problem | null>(null);
  const [stripePromise] = useState(getStripe);
  const refreshRef = useRef(onRefresh);
  useEffect(() => {
    refreshRef.current = onRefresh;
  });

  useEffect(() => {
    if (!processing) return;
    refreshRef.current();
    const timer = setInterval(() => refreshRef.current(), PROCESSING_REFRESH_MS);
    return () => clearInterval(timer);
  }, [processing]);

  async function releaseHold() {
    setProblem(null);
    try {
      const done = await confirm({
        title: p('Cancel this booking?'),
        message: p(
          type === 'flight'
            ? 'Your seats will be released now and nothing will be charged. This cannot be undone.'
            : 'Your room will be released now and nothing will be charged. This cannot be undone.',
        ),
        confirmLabel: p('Cancel booking'),
        cancelLabel: p('Keep booking'),
        destructive: true,
        onConfirm: async () => {
          await api(`/api/bookings/${apiBookingType(type)}/${encodeURIComponent(bookingId)}/release-hold`, { method: 'POST' });
        },
      });
      if (done) {
        onReleased?.();
        onRefresh();
      }
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 409) {
        if (error.message.toLowerCase().includes('already being processed')) setProcessing(true);
        else onRefresh();
        return;
      }
      setProblem(toFriendlyError(error));
    }
  }

  if (processing) {
    return (
      <div className="booking-payment" aria-live="polite">
        <Spinner label={p('Processing payment')} />
        <p>
          <strong>{p('Processing your payment…')}</strong>
        </p>
        <p className="field-hint">{p('This page updates by itself once your payment is confirmed. You will not be charged twice.')}</p>
      </div>
    );
  }

  return (
    <div className="booking-payment">
      <div className="booking-payment-bar">
        <Countdown
          expiresAt={holdExpiresAt}
          onExpire={() => {
            setHoldOver(true);
            setOpen(false);
            onExpire?.();
            onRefresh();
          }}
        />
        {!open && !holdOver ? (
          <button type="button" className="btn btn-primary" onClick={() => setOpen(true)}>
            {p('Pay now')}
          </button>
        ) : null}
      </div>

      {holdOver ? (
        <Alert variant="warning" title={p('Time to pay ran out')} hint={p('This booking can no longer be paid. Nothing was charged.')}>
          {p('Checking the booking now.')}
        </Alert>
      ) : null}

      {problem && !open ? (
        <Alert variant="error" hint={problem.hint}>
          {problem.message}
        </Alert>
      ) : null}

      {open && !holdOver ? (
        stripePromise ? (
          <Elements stripe={stripePromise}>
            <PaymentForm
              {...props}
              onClose={() => setOpen(false)}
              onProcessing={() => {
                setOpen(false);
                setProcessing(true);
              }}
              onHoldOver={() => {
                setHoldOver(true);
                setOpen(false);
                onRefresh();
              }}
            />
          </Elements>
        ) : (
          <Alert variant="error" hint={p('Please try again later. Nothing was charged.')}>
            {p('Card payments are unavailable right now.')}
          </Alert>
        )
      ) : null}

      {!open && !holdOver ? (
        <p>
          <button type="button" className="btn btn-sm btn-quiet-danger" onClick={() => void releaseHold()}>
            {p('Cancel booking')}
          </button>
        </p>
      ) : null}
    </div>
  );
}

function PaymentForm({
  type,
  bookingId,
  holdExpiresAt,
  amountLabel,
  onClose,
  onProcessing,
  onHoldOver,
}: BookingPaymentProps & { onClose: () => void; onProcessing: () => void; onHoldOver: () => void }) {
  const p = usePhrase();
  const toFriendlyError = useFriendlyError();
  const stripe = useStripe();
  const elements = useElements();
  const policies = useApi<Schema<'BookingPoliciesResponseDto'>>(`/api/bookings/${apiBookingType(type)}/${encodeURIComponent(bookingId)}/policies`);
  const [accepted, setAccepted] = useState(false);
  const [cardComplete, setCardComplete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [cardOptions] = useState(readCardOptions);
  const testMode = (process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? '').startsWith('pk_test_');

  async function pay() {
    if (!stripe || !elements) return;
    const card = elements.getElement(CardElement);
    if (!card) return;
    if (Date.now() >= Date.parse(holdExpiresAt)) {
      onHoldOver();
      return;
    }
    setBusy(true);
    setProblem(null);
    let clientSecret: string | undefined;
    try {
      await api(`/api/bookings/${apiBookingType(type)}/${encodeURIComponent(bookingId)}/accept-policies`, { method: 'POST' });
      // Always ask: the backend hands back this booking's unfinished payment (same PaymentIntent) or starts the first one.
      const payment = await api<PaymentRecord>('/api/payments', { method: 'POST', body: { bookingType: apiBookingType(type), bookingId } });
      if (payment.status === 'PROCESSING' || payment.status === 'SUCCEEDED' || !payment.clientSecret) {
        onProcessing();
        return;
      }
      clientSecret = payment.clientSecret;
      const result = await stripe.confirmCardPayment(clientSecret, { payment_method: { card } });
      if (result.error) {
        if (result.error.type !== 'card_error' && result.error.type !== 'validation_error') {
          // Not a card problem (the connection dropped, for example): the payment may still have gone through.
          const settled = await stripe.retrievePaymentIntent(clientSecret).catch(() => null);
          const status = settled?.paymentIntent?.status;
          if (status === 'succeeded' || status === 'processing') {
            onProcessing();
            return;
          }
        }
        const failure = describeCardFailure(result.error);
        setProblem({ message: p(failure.message), hint: p(failure.hint) });
        return;
      }
      onProcessing();
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 409) {
        const text = error.message.toLowerCase();
        if (text.includes('expired') || text.includes('not awaiting payment') || text.includes('not waiting for payment')) {
          onHoldOver();
          return;
        }
      }
      setProblem(toFriendlyError(error));
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void pay();
  }

  return (
    <form className="booking-payment-form card" onSubmit={onSubmit} noValidate aria-label={p('Pay for this booking')}>
      {policies.isLoading ? <Skeleton lines={3} /> : null}
      {policies.error ? (
        <Alert variant="error" hint={toFriendlyError(policies.error).hint} onRetry={() => void policies.mutate()}>
          {toFriendlyError(policies.error).message}
        </Alert>
      ) : null}
      {policies.data ? <PolicySummary type={type} policies={policies.data} /> : null}

      <div className="field">
        <label className="field-label">
          <input type="checkbox" checked={accepted} disabled={busy || !policies.data} onChange={(event) => setAccepted(event.target.checked)} /> {p('I have read and accept these policies')}
        </label>
      </div>

      <div className="field">
        <span className="field-label" id="card-details-label">
          {p('Card details')}
        </span>
        <div className="field-input" role="group" aria-labelledby="card-details-label">
          <CardElement options={cardOptions} onChange={(event) => setCardComplete(event.complete)} />
        </div>
        {testMode ? <p className="field-hint">{p('Test mode: use card 4242 4242 4242 4242, any future date and any 3-digit code.')}</p> : null}
        <p className="field-hint">{p('Your card details go straight to Stripe. They never reach this site or our servers.')}</p>
      </div>

      {problem ? (
        <Alert variant="error" hint={problem.hint}>
          {problem.message}
        </Alert>
      ) : null}

      <div className="form-actions booking-payment-actions">
        <button type="button" className="btn" onClick={onClose} disabled={busy}>
          {p('Close')}
        </button>
        <button type="submit" className="btn btn-primary" disabled={!accepted || !cardComplete || !stripe || !policies.data || busy} aria-busy={busy || undefined}>
          {busy ? <Spinner size="sm" label={p('Paying')} /> : null} {`${p('Pay')} ${amountLabel}`}
        </button>
      </div>
    </form>
  );
}
