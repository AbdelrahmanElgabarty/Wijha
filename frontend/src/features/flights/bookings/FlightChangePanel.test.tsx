import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FlightBookingDetails } from '@/api/flightBookings';
import type { FlightSearchItem } from '@/api/flights';
import { ApiError } from '@/lib/api';
import { flightBookingSummary } from './flightBookingTestData';
import { FlightChangePanel, splitCandidates } from './FlightChangePanel';

const mocks = vi.hoisted(() => ({
  useApi: vi.fn(),
  change: vi.fn(),
  confirm: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
  mutate: vi.fn(),
}));
vi.mock('@/api/useApi', () => ({ useApi: (...args: unknown[]) => mocks.useApi(...args) }));
vi.mock('@/api/flightBookings', () => ({ changeFlightBooking: (...args: unknown[]) => mocks.change(...args) }));
vi.mock('@/components/ConfirmProvider', () => ({ useConfirm: () => mocks.confirm }));
vi.mock('@/components/ToastProvider', () => ({ useToast: () => mocks.toast }));

const NOW = new Date('2026-12-09T10:00:00.000Z').getTime();

const flight = (id: string, number: string, priceCents: number, extra: Partial<FlightSearchItem> = {}): FlightSearchItem => ({
  id,
  flightNumber: number,
  airline: { id: 'airline-1', name: 'Zed Air' },
  departureAirport: 'CAI',
  arrivalAirport: 'JFK',
  departureAt: '2027-01-11T12:30:00.000Z',
  arrivalAt: '2027-01-11T20:45:00.000Z',
  departureLocal: '2027-01-11T14:30:00+02:00',
  arrivalLocal: '2027-01-11T15:45:00-05:00',
  departureTimeZone: 'Africa/Cairo',
  arrivalTimeZone: 'America/New_York',
  currency: 'USD',
  cabins: [{ cabinClass: 'ECONOMY', priceCents, availableSeats: 20 }],
  ...extra,
} as FlightSearchItem);

const results = [
  flight('flight-1', 'ZT100', 45000),
  flight('flight-2', 'ZT200', 45000),
  flight('flight-3', 'ZT300', 52000),
  flight('flight-4', 'XX400', 45000, { airline: { id: 'airline-9', name: 'Other Air' } } as Partial<FlightSearchItem>),
];

function answer(items: FlightSearchItem[] | undefined) {
  mocks.useApi.mockImplementation((key: string | null) => ({
    data: key && items ? { items, page: 1, limit: 50, total: items.length, totalPages: 1 } : undefined,
    error: undefined,
    mutate: mocks.mutate,
  }));
}

const onChanged = vi.fn();
function mount(booking: FlightBookingDetails = flightBookingSummary) {
  return render(<FlightChangePanel id="booking-1" booking={booking} onChanged={onChanged} now={NOW} />);
}

beforeEach(() => {
  answer(results);
  mocks.change.mockReset();
  mocks.confirm.mockReset().mockImplementation(async (options: { onConfirm?: () => Promise<void> }) => {
    await options.onConfirm?.();
    return true;
  });
  mocks.toast.success.mockReset();
  mocks.toast.error.mockReset();
  mocks.mutate.mockReset();
  onChanged.mockReset();
});

describe('splitCandidates (FLT-27)', () => {
  it('keeps other flights of the same airline with the same fare and enough seats', () => {
    const segment = flightBookingSummary.segments[0]!;
    const { allowed, otherFare } = splitCandidates(results, segment);
    expect(allowed.map((item) => item.flightNumber)).toEqual(['ZT200']);
    // ZT300 has another fare; the booked flight and the other airline are not counted.
    expect(otherFare).toBe(1);
    const full = flight('flight-5', 'ZT500', 45000, { cabins: [{ cabinClass: 'ECONOMY', priceCents: 45000, availableSeats: 0 }] });
    expect(splitCandidates([full], segment)).toEqual({ allowed: [], otherFare: 1 });
  });
});

describe('FlightChangePanel (FLT-27, row 30)', () => {
  it('is offered only for a confirmed one-way booking whose flight has not left', () => {
    const { container, rerender } = mount({ ...flightBookingSummary, status: 'CANCELLED' });
    expect(container).toBeEmptyDOMElement();
    const segment = flightBookingSummary.segments[0]!;
    rerender(<FlightChangePanel id="booking-1" booking={{ ...flightBookingSummary, segments: [segment, segment] }} onChanged={onChanged} now={NOW} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<FlightChangePanel id="booking-1" booking={flightBookingSummary} onChanged={onChanged} now={NOW} />);
    expect(screen.getByRole('heading', { name: 'Change flight' })).toBeVisible();
  });

  it('is not offered once the booked flight has left', () => {
    const { container } = render(
      <FlightChangePanel id="booking-1" booking={flightBookingSummary} onChanged={onChanged} now={new Date('2027-02-01').getTime()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('searches the same route and cabin from the booked date and lists only the flights it can change to', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Change flight' }));
    expect(screen.getByLabelText('New departure date')).toHaveValue('2027-01-10');
    fireEvent.change(screen.getByLabelText('New departure date'), { target: { value: '2027-01-11' } });
    fireEvent.click(screen.getByRole('button', { name: 'Find flights' }));
    const key = mocks.useApi.mock.calls.at(-1)?.[0] as string;
    expect(key).toBe('/api/flights/search?departureAirport=CAI&arrivalAirport=JFK&departureDate=2027-01-11&passengers=1&cabinClass=ECONOMY&limit=50');
    expect(screen.getByRole('button', { name: 'Change to ZT200' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Change to ZT300' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Change to XX400' })).toBeNull();
    expect(screen.getByText(/1 other flight of this airline that day has a/)).toBeVisible();
  });

  it('says so when no flight that day can take the booking', () => {
    answer([results[2]!]);
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Change flight' }));
    fireEvent.click(screen.getByRole('button', { name: 'Find flights' }));
    expect(screen.getByText(/No other flight of this airline on 2027-01-10/)).toBeVisible();
  });

  it('asks first, then moves the booking and hands back the updated booking', async () => {
    const updated = { ...flightBookingSummary, segments: [{ ...flightBookingSummary.segments[0]!, flightId: 'flight-2' }] };
    mocks.change.mockResolvedValue(updated);
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Change flight' }));
    fireEvent.click(screen.getByRole('button', { name: 'Find flights' }));
    fireEvent.click(screen.getByRole('button', { name: 'Change to ZT200' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(updated));
    const options = mocks.confirm.mock.calls[0]![0] as { title: string; message: string };
    expect(options.title).toBe('Move to ZT200?');
    expect(options.message).toMatch(/Seats chosen on the current flight are released/);
    expect(mocks.change).toHaveBeenCalledWith('booking-1', 'flight-2');
    expect(mocks.toast.success).toHaveBeenCalledWith('Your booking is now on ZT200.');
    expect(screen.queryByRole('button', { name: 'Change to ZT200' })).toBeNull();
  });

  it('changes nothing when the confirmation is cancelled', async () => {
    mocks.confirm.mockResolvedValue(false);
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Change flight' }));
    fireEvent.click(screen.getByRole('button', { name: 'Find flights' }));
    fireEvent.click(screen.getByRole('button', { name: 'Change to ZT200' }));
    await waitFor(() => expect(mocks.confirm).toHaveBeenCalled());
    expect(mocks.change).not.toHaveBeenCalled();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('shows the backend reason when the change is refused, and reloads the list', async () => {
    mocks.change.mockRejectedValue(new ApiError(409, 'The fare changed: the replacement costs 7000 more', []));
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Change flight' }));
    fireEvent.click(screen.getByRole('button', { name: 'Find flights' }));
    fireEvent.click(screen.getByRole('button', { name: 'Change to ZT200' }));
    await waitFor(() => expect(mocks.toast.error).toHaveBeenCalled());
    expect(mocks.toast.error.mock.calls[0]![0]).toMatch(/^We couldn’t change the flight\./);
    expect(mocks.mutate).toHaveBeenCalled();
    expect(onChanged).not.toHaveBeenCalled();
  });
});
