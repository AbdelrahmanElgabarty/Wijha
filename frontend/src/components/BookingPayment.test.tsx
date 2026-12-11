import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { swrDefaults } from '@/api/useApi';

const stripe = { confirmCardPayment: vi.fn(), retrievePaymentIntent: vi.fn() };
const getStripe = vi.fn();

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));
vi.mock('@/lib/stripe', () => ({ getStripe: () => getStripe() }));
vi.mock('@stripe/react-stripe-js', () => ({
  Elements: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  CardElement: ({ onChange }: { onChange: (event: { complete: boolean }) => void }) => (
    <button type="button" onClick={() => onChange({ complete: true })}>
      fill card
    </button>
  ),
  useStripe: () => stripe,
  useElements: () => ({ getElement: () => ({ card: true }) }),
}));

import { BookingPayment } from './BookingPayment';
import { ConfirmProvider } from './ConfirmProvider';

const reply = (body: object, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));
const failure = (statusCode: number, message: string) => reply({ statusCode, message }, statusCode);

const policies = { bookingType: 'FLIGHT', bookingId: 'b1', cancellationTiers: [{ daysBeforeThreshold: 7, refundPercent: 50 }], baggagePolicy: null };
let paymentReply: () => Promise<Response>;
const calls: Array<{ method: string; path: string }> = [];

function fakeBackend(input: string, init: RequestInit = {}) {
  const method = init.method ?? 'GET';
  calls.push({ method, path: input });
  if (input.endsWith('/policies')) return reply(policies);
  if (input.endsWith('/accept-policies')) return reply({ acceptedAt: new Date().toISOString() }, 201);
  if (input === '/api/payments' && method === 'POST') return paymentReply();
  return failure(404, 'unexpected ' + input);
}

const paymentPosts = () => calls.filter((call) => call.method === 'POST' && call.path === '/api/payments');

/** Stands in for a booking page: shows the panel while the booking waits for payment, the confirmation once it is paid. */
function Page({ confirmAfter = Infinity, onRefresh }: { confirmAfter?: number; onRefresh?: () => void }) {
  const [refreshes, setRefreshes] = useState(0);
  const [holdExpiresAt] = useState(() => new Date(Date.now() + 8 * 60_000).toISOString());
  if (refreshes >= confirmAfter) return <p>Your booking is confirmed</p>;
  return (
    <BookingPayment
      type="flight"
      bookingId="b1"
      holdExpiresAt={holdExpiresAt}
      amountLabel="$1,250.50"
      onRefresh={() => {
        onRefresh?.();
        setRefreshes((count) => count + 1);
      }}
    />
  );
}

function renderPage(props: Parameters<typeof Page>[0] = {}) {
  return render(
    <SWRConfig value={{ ...swrDefaults, provider: () => new Map(), dedupingInterval: 0 }}>
      <ConfirmProvider>
        <Page {...props} />
      </ConfirmProvider>
    </SWRConfig>,
  );
}

async function openAndFill(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Pay now' }));
  await screen.findByText(/Cancelling 7 days or more before/);
  await user.click(screen.getByRole('checkbox'));
  await user.click(screen.getByRole('button', { name: 'fill card' }));
}

describe('BookingPayment (the only card form: booking page, after Pay now)', () => {
  beforeEach(() => {
    calls.length = 0;
    stripe.confirmCardPayment.mockReset();
    stripe.retrievePaymentIntent.mockReset().mockResolvedValue({ paymentIntent: { status: 'requires_payment_method' } });
    getStripe.mockReset().mockReturnValue(Promise.resolve({}));
    paymentReply = () => reply({ id: 'p1', status: 'REQUIRES_PAYMENT', clientSecret: 'secret_p1' }, 201);
    vi.stubGlobal('fetch', vi.fn((input: string, init?: RequestInit) => fakeBackend(input, init)));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the countdown and Pay now, and no card field until Pay now is pressed', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(screen.getByRole('timer')).toBeInTheDocument();
    expect(screen.queryByText('Card details')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'fill card' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Pay now' }));
    expect(screen.getByText('Card details')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pay now' })).not.toBeInTheDocument();
    const pay = screen.getByRole('button', { name: /Pay \$1,250\.50/ });
    expect(pay).toBeDisabled();
    expect(paymentPosts()).toHaveLength(0); // opening the form creates no payment

    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByText('Card details')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pay now' })).toBeInTheDocument();
  });

  it('pays, then shows Processing with no pay button, and disappears once the booking is confirmed (no reload)', async () => {
    stripe.confirmCardPayment.mockResolvedValue({ paymentIntent: { status: 'succeeded' } });
    const user = userEvent.setup();
    renderPage({ confirmAfter: 2 });
    await openAndFill(user);
    await user.click(screen.getByRole('button', { name: /Pay \$1,250\.50/ }));

    expect(await screen.findByText('Processing your payment…')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Pay/ })).not.toBeInTheDocument();
    expect(stripe.confirmCardPayment).toHaveBeenCalledWith('secret_p1', { payment_method: { card: { card: true } } });

    expect(await screen.findByText('Your booking is confirmed', undefined, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
  });

  it('shows a declined card and lets the traveller pay again on the same payment', async () => {
    stripe.confirmCardPayment
      .mockResolvedValueOnce({ error: { type: 'card_error', message: 'Your card was declined.' } })
      .mockResolvedValueOnce({ paymentIntent: { status: 'succeeded' } });
    const user = userEvent.setup();
    renderPage();
    await openAndFill(user);
    await user.click(screen.getByRole('button', { name: /Pay \$1,250\.50/ }));
    expect(await screen.findByText('Your card was declined.')).toBeInTheDocument();
    expect(screen.queryByText(/already being processed/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Pay \$1,250\.50/ }));
    expect(await screen.findByText('Processing your payment…')).toBeInTheDocument();
    // Both tries asked the backend, which hands back the same payment; both went to the same client secret.
    expect(paymentPosts()).toHaveLength(2);
    expect(stripe.confirmCardPayment.mock.calls.map((call) => call[0])).toEqual(['secret_p1', 'secret_p1']);
  });

  it('shows Processing without asking for a card when the backend says the payment is already processing', async () => {
    paymentReply = () => reply({ id: 'p1', status: 'PROCESSING' }, 201);
    const user = userEvent.setup();
    renderPage();
    await openAndFill(user);
    await user.click(screen.getByRole('button', { name: /Pay \$1,250\.50/ }));
    expect(await screen.findByText('Processing your payment…')).toBeInTheDocument();
    expect(stripe.confirmCardPayment).not.toHaveBeenCalled();
  });

  it('closes the form and says the time ran out when the backend refuses the payment after the hold', async () => {
    paymentReply = () => failure(409, 'This booking is not awaiting payment, or its hold has expired');
    const onRefresh = vi.fn();
    const user = userEvent.setup();
    renderPage({ onRefresh });
    await openAndFill(user);
    await user.click(screen.getByRole('button', { name: /Pay \$1,250\.50/ }));
    expect(await screen.findByText('Time to pay ran out')).toBeInTheDocument();
    expect(screen.queryByText('Card details')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pay now' })).not.toBeInTheDocument();
    expect(onRefresh).toHaveBeenCalled();
    expect(stripe.confirmCardPayment).not.toHaveBeenCalled();
  });

  it('offers no Pay now once the hold time has already passed', () => {
    render(
      <SWRConfig value={{ ...swrDefaults, provider: () => new Map() }}>
        <ConfirmProvider>
          <BookingPayment type="hotel" bookingId="b1" holdExpiresAt={new Date(Date.now() - 1000).toISOString()} amountLabel="$10.00" onRefresh={vi.fn()} />
        </ConfirmProvider>
      </SWRConfig>,
    );
    expect(screen.queryByRole('button', { name: 'Pay now' })).not.toBeInTheDocument();
    expect(screen.getByText('Time to pay ran out')).toBeInTheDocument();
  });

  it('can still pay after closing the form and opening it again', async () => {
    stripe.confirmCardPayment.mockResolvedValue({ paymentIntent: { status: 'succeeded' } });
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole('button', { name: 'Pay now' }));
    await user.click(screen.getByRole('button', { name: 'Close' }));
    await openAndFill(user);
    await user.click(screen.getByRole('button', { name: /Pay \$1,250\.50/ }));
    await waitFor(() => expect(screen.getByText('Processing your payment…')).toBeInTheDocument());
  });
});
