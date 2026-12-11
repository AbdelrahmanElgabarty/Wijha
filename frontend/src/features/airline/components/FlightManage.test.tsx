import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SWRConfig } from 'swr';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { swrDefaults } from '@/api/useApi';
import { cancelFlight } from '../api';
import { FlightManage } from './FlightManage';

vi.mock('../api', async (original) => ({ ...(await original<typeof import('../api')>()), cancelFlight: vi.fn() }));
const auth = vi.hoisted(() => ({ user: { id: 'u1', role: 'AIRLINE_MODERATOR', airlineId: 'a1' } }));
vi.mock('@/components/AuthProvider', () => ({ useAuth: () => auth }));
vi.mock('@/components/ToastProvider', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));
vi.mock('@/components/ConfirmProvider', () => ({
  useConfirm: () => async (options: { onConfirm?: () => Promise<void> }) => {
    await options.onConfirm?.();
    return true;
  },
}));

let status = 'SCHEDULED';
let airlineId = 'a1';
const flightJson = () => ({
  id: 'f1', flightNumber: 'MS777', status, currency: 'USD', airline: { id: airlineId, name: 'Nile Air', code: 'MS' },
  departureAirport: { iataCode: 'CAI', name: 'Cairo', timeZone: 'Africa/Cairo' },
  arrivalAirport: { iataCode: 'JFK', name: 'JFK', timeZone: 'America/New_York' },
  departureAt: '2026-12-01T12:30:00.000Z', departureLocal: '2026-12-01T14:30:00+02:00',
  arrivalAt: '2026-12-02T00:45:00.000Z', arrivalLocal: '2026-12-01T19:45:00-05:00',
  cabins: [], cancellationPolicy: { cancellationTiers: [] },
});

beforeEach(() => {
  status = 'SCHEDULED';
  airlineId = 'a1';
  vi.stubGlobal('fetch', vi.fn((url: string) => {
    const body = url.includes('/cabins') ? { items: [], page: 1, limit: 50, total: 0, totalPages: 0 } : url.includes('/airports') ? { items: [], page: 1, limit: 50, total: 0, totalPages: 0 } : flightJson();
    return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
  }));
});

describe('FlightManage (FLT-06)', () => {
  it("shows another airline's flight as not found, without its header or cabins", async () => {
    airlineId = 'other';
    render(
      <SWRConfig value={{ ...swrDefaults, provider: () => new Map() }}>
        <FlightManage flightId="f1" />
      </SWRConfig>,
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Flight not found' })).toBeInTheDocument();
    expect(screen.queryByText(/MS777/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Your flights' })).toHaveAttribute('href', '/airline/flights');
  });

  it('final test C2: offers to create the return flight on the reversed route', async () => {
    render(<SWRConfig value={{ ...swrDefaults, provider: () => new Map() }}><FlightManage flightId="f1" /></SWRConfig>);
    expect(await screen.findByRole('link', { name: 'Create the return flight' })).toHaveAttribute('href', '/airline/flights/new?from=JFK&to=CAI');
    expect(screen.getByText(/You don't link them/)).toBeVisible();
  });

  it('still shows the refund summary after the refetch turns the flight CANCELLED', async () => {
    vi.mocked(cancelFlight).mockImplementation(async () => {
      status = 'CANCELLED';
      return { flightId: 'f1', status: 'CANCELLED', bookingsCancelled: 3, holdsReleased: 1, refundsIssued: 3, refundedCents: 90000, passengersNotified: 3, complete: true, pending: [] } as never;
    });
    render(<SWRConfig value={{ ...swrDefaults, provider: () => new Map(), dedupingInterval: 0 }}><FlightManage flightId="f1" /></SWRConfig>);
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel this flight' }));
    expect(await screen.findByText(/3 bookings cancelled, 1 holds released, \$900.00 refunded/)).toBeInTheDocument();
    expect(await screen.findByText(/This flight is cancelled/)).toBeInTheDocument();
    expect(screen.getByText(/3 bookings cancelled/)).toBeInTheDocument();
  });
});
