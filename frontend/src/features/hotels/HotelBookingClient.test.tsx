import type { PropsWithChildren } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { swrDefaults } from '@/api/useApi';
import type { HotelDetails } from '@/api/hotels';
import { HotelBookingClient } from './HotelBookingClient';

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  auth: { user: { email: 'ali@example.com', emailVerified: true } as { email: string; emailVerified: boolean } | null },
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock('@/components/AuthProvider', () => ({ useAuth: () => mocks.auth }));

const hotel: HotelDetails = {
  id: 'hotel-1',
  name: 'Nile View Hotel',
  address: '12 Corniche El Nil',
  cityId: 'CAI',
  countryCode: 'EG',
  description: 'A quiet stay beside the river.',
  photos: [],
  starRating: 4,
  amenities: ['wifi'],
  policies: {
    hotelId: 'hotel-1',
    checkInTime: '14:00',
    checkOutTime: '11:00',
    cancellationTiers: [],
  },
  averageRating: null,
  reviewCount: 0,
  reviews: [],
  rooms: null,
};

const rooms = [
  {
    roomId: 'room-1',
    name: '101',
    type: 'Double',
    beds: 2,
    maxOccupancy: 2,
    pricePerNightCents: 8500,
    totalCents: 25500,
    checkIn: '2027-03-10',
    checkOut: '2027-03-13',
    nights: 3,
    currency: 'USD',
  },
  {
    roomId: 'room-2',
    name: '102',
    type: 'Family',
    beds: 3,
    maxOccupancy: 3,
    pricePerNightCents: 10000,
    totalCents: 30000,
    checkIn: '2027-03-10',
    checkOut: '2027-03-13',
    nights: 3,
    currency: 'USD',
  },
];

let bookingResponse: Response;
let partlyFreeItems: unknown[] = [];

const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const path = String(input);
  if (path.startsWith('/api/hotels/hotel-1/rooms/partly-available')) {
    return Response.json({ items: partlyFreeItems, checkIn: '2027-03-10', checkOut: '2027-03-13' });
  }
  if (path.startsWith('/api/hotels/hotel-1/rooms/available')) {
    return Response.json({ items: rooms, page: 1, limit: 10, total: rooms.length, totalPages: 1 });
  }
  if (path === '/api/hotel-bookings' && init?.method === 'POST') return bookingResponse;
  return Response.json({ statusCode: 404, message: 'Not found' }, { status: 404 });
});

function wrapper({ children }: PropsWithChildren) {
  return <SWRConfig value={{ ...swrDefaults, provider: () => new Map(), dedupingInterval: 0 }}>{children}</SWRConfig>;
}

function renderBooking() {
  return render(
    <HotelBookingClient
      id="hotel-1"
      checkIn="2027-03-10"
      checkOut="2027-03-13"
      initialHotel={hotel}
    />,
    { wrapper },
  );
}

beforeEach(() => {
  mocks.auth.user = { email: 'ali@example.com', emailVerified: true };
  mocks.push.mockReset();
  fetchMock.mockClear();
  bookingResponse = Response.json({ id: 'booking-1' }, { status: 201 });
  partlyFreeItems = [];
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

describe('HotelBookingClient (HTL-16 / HTL-18)', () => {
  it('Q4: lists a partly free room under the bookable ones, without a checkbox, linking to its free dates on this page', async () => {
    partlyFreeItems = [
      {
        roomId: 'room-9',
        name: '301',
        type: 'Family',
        beds: 3,
        maxOccupancy: 4,
        pricePerNightCents: 15000,
        currency: 'USD',
        freeRanges: [
          { startDate: '2027-03-10', endDate: '2027-03-11' },
          { startDate: '2027-03-12', endDate: '2027-03-13' },
        ],
      },
    ];
    renderBooking();

    expect(await screen.findByRole('checkbox', { name: 'Select room 101' })).toBeInTheDocument();
    const card = await screen.findByRole('article', { name: 'Family room 301, partly free' });
    expect(within(card).queryByRole('checkbox')).not.toBeInTheDocument();
    expect(within(card).getByText('Free 10 Mar – 11 Mar only')).toBeInTheDocument();
    expect(within(card).getByText('Free 12 Mar – 13 Mar only')).toBeInTheDocument();
    expect(within(card).getAllByRole('link', { name: 'Search these dates' }).map((link) => link.getAttribute('href'))).toEqual([
      '/hotels/hotel-1/book?checkIn=2027-03-10&checkOut=2027-03-11',
      '/hotels/hotel-1/book?checkIn=2027-03-12&checkOut=2027-03-13',
    ]);
    expect(screen.queryByText('We couldn’t check rooms that are free for part of your stay')).not.toBeInTheDocument();
  });

  it('updates the selected stay total and identifies the child age range', async () => {
    const user = userEvent.setup();
    renderBooking();

    await user.click(await screen.findByRole('checkbox', { name: 'Select room 101' }));
    let selection = screen.getByRole('region', { name: 'Your room selection' });
    expect(within(selection).getByText('$255.00')).toBeInTheDocument();
    expect(screen.getByLabelText('Children (ages 0-17) in room 101')).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: 'Select room 102' }));
    selection = screen.getByRole('region', { name: 'Your room selection' });
    expect(within(selection).getByText('$555.00')).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: 'Select room 101' }));
    selection = screen.getByRole('region', { name: 'Your room selection' });
    expect(within(selection).queryByText('$555.00')).not.toBeInTheDocument();
    expect(within(selection).getByText('$300.00')).toBeInTheDocument();
  });

  it('prevents a room from exceeding capacity and requires an adult across the reservation', async () => {
    const user = userEvent.setup();
    renderBooking();

    await user.click(await screen.findByRole('checkbox', { name: 'Select room 101' }));
    const children = screen.getByLabelText('Children (ages 0-17) in room 101');
    await user.selectOptions(children, '1');
    const adults = screen.getByLabelText('Adults in room 101');
    expect(adults.querySelector('option[value="2"]')).toBeNull();

    await user.selectOptions(adults, '0');
    expect(screen.getByRole('button', { name: 'Continue to checkout' })).toBeDisabled();
    expect(screen.getByText('Assign at least one guest to each room and include an adult.')).toBeInTheDocument();
  });

  it('creates one hold with all selected room assignments and continues to checkout', async () => {
    const user = userEvent.setup();
    renderBooking();

    await user.click(await screen.findByRole('checkbox', { name: 'Select room 101' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select room 102' }));
    await user.click(screen.getByRole('button', { name: 'Continue to checkout' }));
    // The Checkout step is a summary only: no card field, and no hold until Checkout is pressed.
    expect(screen.getByRole('heading', { name: 'Checkout' })).toBeInTheDocument();
    expect(screen.queryByText('Card details')).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([input]) => String(input) === '/api/hotel-bookings')).toBe(false);
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Checkout' }));

    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith('/bookings/hotels/booking-1'));
    const request = fetchMock.mock.calls.find(([input]) => String(input) === '/api/hotel-bookings');
    expect(request?.[1]).toMatchObject({
      method: 'POST',
      body: JSON.stringify({
        checkIn: '2027-03-10',
        checkOut: '2027-03-13',
        rooms: [
          { roomId: 'room-1', adults: 1, children: 0 },
          { roomId: 'room-2', adults: 1, children: 0 },
        ],
      }),
    });
  });

  it('tells an unverified traveller to verify their email before anything is filled in, and does not book', async () => {
    mocks.auth.user = { email: 'ali@example.com', emailVerified: false };
    const user = userEvent.setup();
    renderBooking();

    expect(await screen.findByText('Verify your email before booking')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Verify your email' })).toHaveAttribute('href', '/verify-email');
    await user.click(await screen.findByRole('checkbox', { name: 'Select room 101' }));
    expect(screen.getByRole('button', { name: 'Continue to checkout' })).toBeDisabled();
  });

  it('turns the backend 403 for an unverified email into the same warning, not a permission error', async () => {
    const user = userEvent.setup();
    bookingResponse = Response.json(
      { statusCode: 403, message: 'Verify your email first', details: [{ field: 'emailVerified', message: 'EMAIL_NOT_VERIFIED' }] },
      { status: 403 },
    );
    renderBooking();

    await user.click(await screen.findByRole('checkbox', { name: 'Select room 101' }));
    await user.click(screen.getByRole('button', { name: 'Continue to checkout' }));
    await user.click(screen.getByRole('button', { name: 'Checkout' }));
    expect(await screen.findByText('Verify your email before booking')).toBeInTheDocument();
    expect(screen.queryByText('You don’t have permission to do that.')).not.toBeInTheDocument();
    expect(screen.queryByText('EMAIL_NOT_VERIFIED')).not.toBeInTheDocument();
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it('shows backend field errors and maps date errors to their inputs', async () => {
    const user = userEvent.setup();
    bookingResponse = Response.json({
      statusCode: 400,
      message: 'Validation failed',
      details: [
        { field: 'checkIn', message: 'Check-in must be today or later.' },
        { field: 'checkOut', message: 'Check-out must be after check-in.' },
        { field: 'rooms.0.children', message: 'Room 101 exceeds its guest limit.' },
      ],
    }, { status: 400 });
    renderBooking();

    await user.click(await screen.findByRole('checkbox', { name: 'Select room 101' }));
    await user.click(screen.getByRole('button', { name: 'Continue to checkout' }));
    await user.click(screen.getByRole('button', { name: 'Checkout' }));

    expect(await screen.findByText('Check-in must be today or later.')).toBeInTheDocument();
    expect(screen.getByText('Check-out must be after check-in.')).toBeInTheDocument();
    expect(screen.getByText('Room 101 exceeds its guest limit.')).toBeInTheDocument();
    expect(screen.getByLabelText('Check-in')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Check-out')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('combobox', { name: /Children/ })).toHaveAttribute('aria-invalid', 'true');
    expect(mocks.push).not.toHaveBeenCalled();
  });
});
