'use client';

import { CardElement, Elements, useElements, useStripe } from '@stripe/react-stripe-js';
import type { StripeCardElementOptions } from '@stripe/stripe-js';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Schema } from '@/api/types';
import { useApi } from '@/api/useApi';
import { usePollBooking, type BookingType } from '@/api/usePollBooking';
import { ApiError, api } from '@/lib/api';
import { toFriendlyError } from '@/lib/apiError';
import {
  PaymentStillSettlingError,
  apiBookingType,
  bookingStatusPath,
  classifyPaymentRefusal,
  describeCardFailure,
  retryFailedPayment,
  type PaymentRecord,
} from '@/lib/checkout';
import { formatMoney } from '@/lib/formatMoney';
import { getStripe } from '@/lib/stripe';
import { Alert } from './Alert';
import { Card } from './Card';
import { useConfirm } from './ConfirmProvider';
import { Countdown } from './Countdown';
import { FormActions } from './FormActions';
import { PageHeader } from './PageHeader';
import { PolicySummary } from './PolicySummary';
import { Skeleton } from './Skeleton';
import { Spinner } from './Spinner';

export interface CheckoutProps {
  type: BookingType;
  bookingId: string;
}

interface Problem {
  message: string;
  hint?: string;
  /** Show a link to the booking status page under the message. */
  statusLink?: boolean;
}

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

/**
 * PAY-01 / PAY-02: one checkout for a flight booking or a hotel reservation. The traveller reads the provider's
 * policies and accepts them, then pays with Stripe's card form. A declined card can be retried until the hold expires;
 * an expired hold shows a clear message. The booking is confirmed by Stripe's webhook, not by this page, so after a
 * successful payment the traveller is sent to the booking's status page.
 */
export function Checkout({ type, bookingId }: CheckoutProps) {
  const stripePromise = getStripe();
  // The page's one h1 is shown in every state (loading, expired, errors), not only once the booking has loaded.
  const header = (
    <PageHeader
      title="Checkout"
      description={type === 'flight' ? 'Read the policies, then pay to confirm your flight.' : 'Read the policies, then pay to confirm your stay.'}
    />
  );
  if (!stripePromise) {
    // NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY (a pk_test_ key) is missing from this build. Travellers see a plain message.
    return (
      <>
        {header}
        <Alert variant="error" hint="Please try again later. Nothing was charged.">
          Card payments are unavailable right now.
        </Alert>
      </>
    );
  }
  return (
    <>
      {header}
      <Elements stripe={stripePromise}>
        <CheckoutBody type={type} bookingId={bookingId} />
      </Elements>
    </>
  );
}

function CheckoutBody({ type, bookingId }: CheckoutProps) {
  const router = useRouter();
  const confirm = useConfirm();
  const stripe = useStripe();
  const elements = useElements();
  const { phase, booking, error: bookingError, refresh } = usePollBooking(type, bookingId);
  const policies = useApi<Schema<'BookingPoliciesResponseDto'>>(`/api/bookings/${apiBookingType(type)}/${encodeURIComponent(bookingId)}/policies`);

  const [accepted, setAccepted] = useState(false);
  const [cardComplete, setCardComplete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [holdOver, setHoldOver] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [released, setReleased] = useState(false);
  const [cardOptions] = useState(readCardOptions);
  const policiesAccepted = useRef(false);
  /** The payment this page started. After a decline it is `failed`, and the next try asks the backend for a new attempt. */
  const attempt = useRef<{ id: string; clientSecret: string; failed: boolean } | null>(null);

  const statusPath = bookingStatusPath(type, bookingId);
  const backPath = type === 'flight' ? '/flights' : '/hotels';

  /** Checked when Pay is pressed: the countdown reached zero, or the hold's time has passed on this device's clock. The backend refuses a payment after that. */
  function holdIsOverNow(): boolean {
    return holdOver || (booking?.holdExpiresAt ? Date.now() >= Date.parse(booking.holdExpiresAt) : false);
  }

  useEffect(() => {
    if (phase === 'confirmed') router.replace(statusPath);
  }, [phase, router, statusPath]);

  async function settledStatus(clientSecret: string): Promise<string | undefined> {
    try {
      return (await stripe?.retrievePaymentIntent(clientSecret))?.paymentIntent?.status;
    } catch {
      return undefined;
    }
  }

  async function pay() {
    if (!stripe || !elements) return;
    const card = elements.getElement(CardElement);
    if (!card) return;
    if (holdIsOverNow()) {
      // Never confirm a card (even on a payment made earlier) after the hold ran out: the backend would refuse the booking and refund.
      setHoldOver(true);
      setProblem({ message: 'The time to pay this booking has run out.', hint: 'Nothing was charged. Checking your booking now.' });
      refresh();
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      if (!policiesAccepted.current) {
        await api(`/api/bookings/${apiBookingType(type)}/${encodeURIComponent(bookingId)}/accept-policies`, { method: 'POST' });
        policiesAccepted.current = true;
      }

      if (!attempt.current) {
        const created = await api<PaymentRecord>('/api/payments', { method: 'POST', body: { bookingType: apiBookingType(type), bookingId } });
        attempt.current = { id: created.id, clientSecret: created.clientSecret ?? '', failed: false };
      } else if (attempt.current.failed) {
        const retried = await retryFailedPayment(attempt.current.id, api);
        if (retried.kind === 'already-paid') {
          router.push(statusPath);
          return;
        }
        attempt.current = { id: retried.payment.id, clientSecret: retried.payment.clientSecret ?? '', failed: false };
      }

      const result = await stripe.confirmCardPayment(attempt.current.clientSecret, { payment_method: { card } });
      if (result.error) {
        // A decline leaves this attempt failed (the backend records it); a typo in the card leaves it usable as it is.
        if (result.error.type === 'card_error') attempt.current.failed = true;
        else if (result.error.type !== 'validation_error') {
          // Not a card problem (for example the connection dropped after Stripe got the request): the payment may have gone through.
          const settled = await settledStatus(attempt.current.clientSecret);
          if (settled === 'succeeded' || settled === 'processing') {
            router.push(statusPath);
            return;
          }
        }
        setProblem(describeCardFailure(result.error));
        return;
      }
      router.push(statusPath);
    } catch (error) {
      if (error instanceof PaymentStillSettlingError) {
        setProblem({ message: 'Your bank is still settling the previous attempt.', hint: 'Wait a few seconds and press Pay again. You have not been charged twice.' });
        return;
      }
      const kind = classifyPaymentRefusal(error);
      if (kind === 'hold-expired') {
        // The backend says "not awaiting payment or expired": it may also have just been paid. Ask again and let the page decide.
        setProblem({ message: 'This booking can no longer be paid.', hint: 'Its time may have run out, or it may already be paid. Checking your booking now.' });
        refresh();
        return;
      }
      if (kind === 'payment-in-progress') {
        // A payment still waiting for the card is handed back by the backend, and one Stripe cancelled is replaced,
        // so a 409 here means the bank is already processing (or has taken) the payment.
        setProblem({
          message: 'A payment for this booking is already being processed.',
          hint: 'Check your booking status: it changes to confirmed once your bank approves the payment. You will not be charged twice.',
          statusLink: true,
        });
        return;
      }
      const friendly = toFriendlyError(error);
      setProblem({ message: friendly.message, hint: friendly.hint });
    } finally {
      setBusy(false);
    }
  }

  /** Row 17: give the seats or room back now instead of waiting for the hold to run out. Nothing is charged. */
  async function cancelBooking() {
    setProblem(null);
    const what = type === 'flight' ? 'seats' : 'room';
    try {
      const done = await confirm({
        title: 'Cancel this booking?',
        message: `Your ${what} will be released now and nothing will be charged. This cannot be undone.`,
        confirmLabel: 'Cancel booking',
        cancelLabel: 'Keep booking',
        destructive: true,
        onConfirm: async () => {
          await api(`/api/bookings/${apiBookingType(type)}/${encodeURIComponent(bookingId)}/release-hold`, { method: 'POST' });
        },
      });
      if (done) setReleased(true);
    } catch (error) {
      const conflict = error instanceof ApiError && error.statusCode === 409;
      if (conflict && error.message.toLowerCase().includes('already being processed')) {
        setProblem({
          message: 'Your payment is already being processed, so this booking can no longer be cancelled here.',
          hint: 'Check your booking status. Once it is confirmed you can cancel it from your bookings, under the cancellation policy.',
          statusLink: true,
        });
        return;
      }
      if (conflict) {
        // Not waiting for payment any more (paid or expired meanwhile): let the page show what it is now.
        refresh();
        return;
      }
      const friendly = toFriendlyError(error);
      setProblem({ message: friendly.message, hint: friendly.hint });
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void pay();
  }

  if (released) {
    return (
      <>
        <Alert variant="success" title="Booking cancelled" hint={`Nothing was charged. The ${type === 'flight' ? 'seats are' : 'room is'} free again.`}>
          <p>This booking has been cancelled and can no longer be paid.</p>
        </Alert>
        <p>
          <Link className="btn btn-primary" href={backPath}>
            {type === 'flight' ? 'Search flights again' : 'Search hotels again'}
          </Link>
        </p>
      </>
    );
  }

  if (phase === 'loading' || phase === 'confirmed') {
    return (
      <div aria-busy="true">
        <Spinner label={phase === 'confirmed' ? 'Taking you to your booking' : 'Loading checkout'} />
        <Skeleton lines={4} />
      </div>
    );
  }

  if (phase === 'unavailable') {
    return (
      <>
        <Alert variant="warning" title="This booking is no longer open" hint="It has expired or been cancelled. Nothing was charged.">
          <p>It can no longer be paid.</p>
        </Alert>
        <p>
          <Link className="btn btn-primary" href={backPath}>
            {type === 'flight' ? 'Search flights again' : 'Search hotels again'}
          </Link>
        </p>
      </>
    );
  }

  if (phase === 'error' || !booking) {
    const friendly = toFriendlyError(bookingError);
    return (
      <Alert variant="error" hint={friendly.hint} onRetry={refresh}>
        {friendly.message}
      </Alert>
    );
  }

  if (phase === 'expired') {
    return (
      <>
        <Alert variant="warning" title="Time to pay ran out" hint="Nothing was charged. The hold on this booking was released.">
          <p>Start again to get a new hold.</p>
        </Alert>
        <p>
          <Link className="btn btn-primary" href={backPath}>
            {type === 'flight' ? 'Search flights again' : 'Search hotels again'}
          </Link>
        </p>
      </>
    );
  }

  if (phase === 'cancelled') {
    return (
      <Alert variant="warning" title="This booking was cancelled">
        <p>It can no longer be paid.</p>
      </Alert>
    );
  }

  const amount = formatMoney(booking.totalCents, booking.currency);
  const testMode = (process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? '').startsWith('pk_test_');

  return (
    <div className="checkout">
      <Card title="Amount due">
        <p>
          Total: <strong>{amount}</strong>
        </p>
        {booking.holdExpiresAt ? (
          <p>
            <Countdown
              expiresAt={booking.holdExpiresAt}
              onExpire={() => {
                setHoldOver(true);
                refresh();
              }}
            />
          </p>
        ) : null}
      </Card>

      {policies.isLoading ? <Skeleton lines={4} /> : null}
      {policies.error ? (
        <Alert variant="error" hint={toFriendlyError(policies.error).hint} onRetry={() => void policies.mutate()}>
          {toFriendlyError(policies.error).message}
        </Alert>
      ) : null}
      {policies.data ? <PolicySummary type={type} policies={policies.data} /> : null}

      <form onSubmit={onSubmit} noValidate>
        <div className="field">
          <label className="field-label">
            <input type="checkbox" checked={accepted} disabled={busy || !policies.data} onChange={(event) => setAccepted(event.target.checked)} /> I have read and accept
            these policies
          </label>
        </div>

        <div className="field">
          <span className="field-label" id="card-details-label">
            Card details
          </span>
          <div className="field-input" role="group" aria-labelledby="card-details-label">
            <CardElement options={cardOptions} onChange={(event) => setCardComplete(event.complete)} />
          </div>
          {testMode ? <p className="field-hint">Test mode: use card 4242 4242 4242 4242, any future date and any 3-digit code.</p> : null}
          <p className="field-hint">Your card details go straight to Stripe. They never reach this site or our servers.</p>
        </div>

        {problem ? (
          <Alert variant="error" hint={problem.hint}>
            {problem.message}
            {problem.statusLink ? (
              <>
                {' '}
                <Link href={statusPath}>View booking status</Link>
              </>
            ) : null}
          </Alert>
        ) : null}

        {!busy && (!accepted || !cardComplete) ? <p className="field-hint">To pay: accept the policies and enter your card details.</p> : null}

        <FormActions
          primaryLabel={`Pay ${amount}`}
          submitting={busy}
          submittingLabel="Processing payment…"
          disabled={!accepted || !cardComplete || !stripe || !policies.data || holdOver}
          cancelHref={backPath}
          cancelLabel="Back"
        />
      </form>

      <p className="field-hint">Changed your mind? Cancelling frees the {type === 'flight' ? 'seats' : 'room'} at once. Nothing is charged.</p>
      <p>
        <button type="button" className="btn btn-sm btn-quiet-danger" disabled={busy} onClick={() => void cancelBooking()}>
          Cancel booking
        </button>
      </p>
    </div>
  );
}
