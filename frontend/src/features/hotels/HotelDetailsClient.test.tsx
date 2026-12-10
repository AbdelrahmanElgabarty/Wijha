import type { PropsWithChildren } from 'react';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { swrDefaults } from '@/api/useApi';
import { ConfirmProvider } from '@/components/ConfirmProvider';
import { ToastProvider } from '@/components/ToastProvider';
import type { HotelDetails } from '@/api/hotels';
import { HotelDetailsClient } from './HotelDetailsClient';

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  auth: {
    user: null as { id: string; role: string; status: string; mustChangePassword?: boolean } | null,
    loading: false,
    sessionSignal: new AbortController().signal,
  },
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }), usePathname: () => '/hotels/h1' }));
vi.mock('@/components/AuthProvider', () => ({ useAuth: () => mocks.auth }));
vi.mock('next/image', () => ({
  default: (props: { alt: string }) => <span role="img" aria-label={props.alt} />,
}));

const hotel: HotelDetails = {
  id: 'hotel-1',
  name: 'Nile View Hotel',
  address: '12 Corniche El Nil',
  cityId: 'CAI',
  countryCode: 'EG',
  description: 'A quiet stay beside the river.',
  photos: [{ id: 'photo-1', url: '/uploads/hotel.jpg' }],
  starRating: 4,
  amenities: ['wifi', 'rooftop_pool'],
  policies: {
    hotelId: 'hotel-1',
    checkInTime: '14:00',
    checkOutTime: '11:00',
    cancellationTiers: [{ daysBeforeThreshold: 7, refundPercent: 50 }],
  },
  averageRating: 4.5,
  reviewCount: 1,
  reviews: [],
  rooms: null,
};

const reviewResponse = {
  averageRating: 4.5,
  reviewCount: 1,
  reviews: {
    items: [{
      id: 'review-1',
      rating: 5,
      comment: 'A lovely stay.',
      authorName: 'Sara A.',
      createdAt: '2027-03-01T10:00:00.000Z',
      reply: 'Thank you for staying with us!',
      repliedAt: '2027-03-02T10:00:00.000Z',
    }],
    page: 1,
    limit: 10,
    total: 1,
    totalPages: 1,
  },
};

const room = {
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
};

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response> | undefined;

let handlers: { reviews?: Handler; rooms?: Handler; booking?: Handler; partly?: Handler; deleteReview?: Handler } = {};

const partlyFreeRoom = {
  roomId: 'room-9',
  name: '201',
  type: 'Suite',
  beds: 2,
  maxOccupancy: 3,
  pricePerNightCents: 20000,
  currency: 'USD',
  freeRanges: [{ startDate: '2027-03-11', endDate: '2027-03-13' }],
};

const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const path = String(input);
  if (path.startsWith('/api/admin/content/REVIEW/') && init?.method === 'DELETE') {
    const handled = handlers.deleteReview?.(path, init);
    if (handled) return handled;
  }
  if (path.startsWith('/api/hotels/hotel-1/reviews')) {
    const handled = handlers.reviews?.(path, init);
    if (handled) return handled;
    return Response.json(reviewResponse);
  }
  if (path.startsWith('/api/hotels/hotel-1/rooms/partly-available')) {
    const handled = handlers.partly?.(path, init);
    if (handled) return handled;
    return Response.json({ items: [], checkIn: '2027-03-10', checkOut: '2027-03-13' });
  }
  if (path.startsWith('/api/hotels/hotel-1/rooms/available')) {
    const handled = handlers.rooms?.(path, init);
    if (handled) return handled;
    return Response.json({ items: [room], page: 1, limit: 10, total: 1, totalPages: 1 });
  }
  if (path.startsWith('/api/cities?')) {
    return Response.json({ items: [{ cityId: 'CAI', name: 'Cairo', countryCode: 'EG' }], page: 1, limit: 100, total: 1, totalPages: 1 });
  }
  if (path.startsWith('/api/countries?')) {
    return Response.json({ items: [{ code: 'EG', name: 'Egypt' }], page: 1, limit: 100, total: 1, totalPages: 1 });
  }
  if (path === '/api/hotel-bookings' && init?.method === 'POST') {
    const handled = handlers.booking?.(path, init);
    if (handled) return handled;
    return Response.json({ id: 'booking-1' }, { status: 201 });
  }
  return Response.json({ statusCode: 404, message: 'Not found' }, { status: 404 });
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function wrapper({ children }: PropsWithChildren) {
  return (
    <SWRConfig value={{ ...swrDefaults, provider: () => new Map(), dedupingInterval: 0 }}>
      <ToastProvider><ConfirmProvider>{children}</ConfirmProvider></ToastProvider>
    </SWRConfig>
  );
}

function renderHotel() {
  return render(
    <HotelDetailsClient id="hotel-1" checkIn="2027-03-10" checkOut="2027-03-13" initialHotel={hotel} />,
    { wrapper },
  );
}

beforeEach(() => {
  mocks.push.mockReset();
  mocks.auth.user = null;
  mocks.auth.loading = false;
  fetchMock.mockClear();
  handlers = {};
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

describe('HotelDetailsClient (HTL-02 / HTL-15 / HTL-24)', () => {
  it('shows hotel photos, amenities, policies, guest reviews and rooms for the chosen dates', async () => {
    renderHotel();

    expect(screen.getByRole('heading', { name: 'Nile View Hotel' })).toBeInTheDocument();
    expect(screen.getByText('Rooftop Pool')).toBeInTheDocument();
    expect(screen.getByText(/14:00/)).toBeInTheDocument();
    expect(screen.getByText('At least 7 days before check-in: 50% refund')).toBeInTheDocument();
    expect(await screen.findByText('A lovely stay.')).toBeInTheDocument();
    expect(screen.getByText('Thank you for staying with us!')).toBeInTheDocument();
    expect(screen.getByText('Double room 101')).toBeInTheDocument();
    expect(screen.getByText('$85.00')).toBeInTheDocument();
    expect(screen.getByText('$255.00')).toBeInTheDocument();
  });

  it('BON-02: offers the favourite heart; a guest who presses it goes to log in and comes back here', async () => {
    renderHotel();
    const heart = await screen.findByRole('button', { name: 'Favourite: Nile View Hotel' });
    expect(heart).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(heart);
    expect(mocks.push).toHaveBeenCalledWith(expect.stringMatching(/^\/login\?returnTo=%2Fhotels%2Fh1/));
  });

  it('names the city and country instead of showing their ids', async () => {
    renderHotel();
    expect(await screen.findByText('Cairo, Egypt')).toBeInTheDocument();
    expect(screen.queryByText(/CAI · EG/)).not.toBeInTheDocument();
  });

  it('shows available rooms and continues to the room booking page with the stay dates', async () => {
    renderHotel();

    expect(await screen.findByText('Double room 101')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Choose rooms and guests' }))
      .toHaveAttribute('href', '/hotels/hotel-1/book?checkIn=2027-03-10&checkOut=2027-03-13');
    expect(screen.queryByRole('checkbox', { name: 'Select room 101' })).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([input]) => String(input) === '/api/hotel-bookings')).toBe(false);
  });

  it('does not request rooms before dates are chosen', () => {
    render(<HotelDetailsClient id="hotel-1" checkIn="" checkOut="" initialHotel={hotel} />, { wrapper });

    expect(screen.getByText('Choose dates to see free rooms')).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('/rooms/available'))).toBe(false);
  });

  it('shows a review skeleton until the first page of reviews arrives', async () => {
    const reviews = deferred<Response>();
    handlers.reviews = () => reviews.promise;
    renderHotel();

    expect(screen.getByLabelText('Guest reviews', { selector: '[aria-busy="true"]' })).toBeInTheDocument();

    await act(async () => {
      reviews.resolve(Response.json(reviewResponse));
    });
    expect(await screen.findByText('A lovely stay.')).toBeInTheDocument();
  });

  it('shows an empty state when the hotel has no reviews yet', async () => {
    handlers.reviews = () => Response.json({
      averageRating: null,
      reviewCount: 0,
      reviews: { items: [], page: 1, limit: 10, total: 0, totalPages: 0 },
    });
    renderHotel();

    expect(await screen.findByText('No reviews yet')).toBeInTheDocument();
    expect(screen.getByText(/No guest ratings yet/)).toBeInTheDocument();
  });

  it('offers Retry when reviews fail, then shows the real list', async () => {
    const user = userEvent.setup();
    let calls = 0;
    handlers.reviews = () => {
      calls += 1;
      return calls === 1
        ? Response.json({ statusCode: 500, message: 'Reviews are down' }, { status: 500 })
        : Response.json(reviewResponse);
    };
    renderHotel();

    expect(await screen.findByText('We couldn’t load the reviews')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('A lovely stay.')).toBeInTheDocument();
    expect(calls).toBe(2);
  });

  it('pages through reviews and requests the next page', async () => {
    const user = userEvent.setup();
    handlers.reviews = (path) => Response.json({
      ...reviewResponse,
      reviews: path.includes('page=2')
        ? {
            items: [{ ...reviewResponse.reviews.items[0], id: 'review-2', comment: 'Even better the second time.' }],
            page: 2,
            limit: 10,
            total: 11,
            totalPages: 2,
          }
        : {
            ...reviewResponse.reviews,
            total: 11,
            totalPages: 2,
          },
    });
    renderHotel();

    expect(await screen.findByText('A lovely stay.')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Next page' }));

    expect(await screen.findByText('Even better the second time.')).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([input]) => String(input) === '/api/hotels/hotel-1/reviews?page=2&limit=10')).toBe(true);
  });

  it('shows an empty state when no room is free for the chosen dates', async () => {
    handlers.rooms = () => Response.json({ items: [], page: 1, limit: 10, total: 0, totalPages: 0 });
    renderHotel();

    expect(await screen.findByText('No rooms are free for these dates')).toBeInTheDocument();
  });

  it('Q4: shows a room free for only part of the stay with its free dates, not bookable, even when no room is fully free', async () => {
    handlers.rooms = () => Response.json({ items: [], page: 1, limit: 10, total: 0, totalPages: 0 });
    handlers.partly = () => Response.json({ items: [partlyFreeRoom], checkIn: '2027-03-10', checkOut: '2027-03-13' });
    renderHotel();

    expect(await screen.findByText('No rooms are free for these dates')).toBeInTheDocument();
    const card = await screen.findByRole('article', { name: 'Suite room 201, partly free' });
    expect(within(card).getByText('Free 11 Mar – 13 Mar only')).toBeInTheDocument();
    expect(within(card).getByText('Not bookable for these dates')).toBeInTheDocument();
    expect(within(card).queryByRole('checkbox')).not.toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Search these dates' })).toHaveAttribute(
      'href',
      '/hotels/hotel-1?checkIn=2027-03-11&checkOut=2027-03-13',
    );
    expect(fetchMock.mock.calls.some(([input]) => String(input) === '/api/hotels/hotel-1/rooms/partly-available?checkIn=2027-03-10&checkOut=2027-03-13')).toBe(true);
  });

  it('Q4: shows no partly free section when every room is either free or not', async () => {
    renderHotel();
    expect(await screen.findByRole('link', { name: 'Choose rooms and guests' })).toBeInTheDocument();
    await waitFor(() => expect(fetchMock.mock.calls.some(([input]) => String(input).includes('/rooms/partly-available'))).toBe(true));
    expect(screen.queryByText('Partly free for your dates')).not.toBeInTheDocument();
  });

  it('offers Retry when the free-room request fails, then shows the rooms', async () => {
    const user = userEvent.setup();
    let calls = 0;
    handlers.rooms = () => {
      calls += 1;
      return calls === 1
        ? Response.json({ statusCode: 500, message: 'Rooms are down' }, { status: 500 })
        : Response.json({ items: [room], page: 1, limit: 10, total: 1, totalPages: 1 });
    };
    renderHotel();

    expect(await screen.findByText('We couldn’t load the available rooms')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Double room 101')).toBeInTheDocument();
    expect(calls).toBe(2);
  });

});

describe('administrator review deletion on hotel details', () => {
  const admin = { id: 'admin-1', role: 'ADMIN', status: 'ACTIVE' };
  const remaining = { ...reviewResponse.reviews.items[0]!, id: 'remaining-review', comment: 'Still here.', rating: 2 };
  const responseFor = (items: typeof reviewResponse.reviews.items, total: number, averageRating: number | null, page = 1) =>
    Response.json({ averageRating, reviewCount: total, reviews: { items, total, page, limit: 10, totalPages: Math.ceil(total / 10) } });

  beforeEach(() => { mocks.auth.user = admin; });

  async function confirmReview() {
    await userEvent.click(await screen.findByRole('button', { name: 'Delete review (admin)' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Delete this review as admin?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete review' }));
  }

  it.each([
    ['guest', null, false],
    ['traveller', { ...admin, role: 'USER' }, false],
    ['airline moderator', { ...admin, role: 'AIRLINE_MODERATOR' }, false],
    ['hotel moderator', { ...admin, role: 'HOTEL_MODERATOR' }, false],
    ['suspended admin', { ...admin, status: 'SUSPENDED' }, false],
    ['deactivated admin', { ...admin, status: 'DEACTIVATED' }, false],
    ['admin changing password', { ...admin, mustChangePassword: true }, false],
    ['loading admin session', admin, true],
  ] as const)('keeps the control hidden for a %s', async (_label, user, loading) => {
    mocks.auth.user = user;
    mocks.auth.loading = loading;
    renderHotel();
    expect(await screen.findByText('A lovely stay.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete review (admin)' })).not.toBeInTheDocument();
  });

  it('sends a cookie-authenticated DELETE to the encoded review ID and renders the refreshed server summary', async () => {
    const review = { ...reviewResponse.reviews.items[0]!, id: 'review / id' };
    let deleted = false;
    handlers.reviews = () => deleted ? responseFor([remaining], 1, 2) : responseFor([review], 2, 3.5);
    handlers.deleteReview = () => { deleted = true; return new Response(null, { status: 204 }); };
    renderHotel();
    await confirmReview();

    expect(fetchMock).toHaveBeenCalledWith('/api/admin/content/REVIEW/review%20%2F%20id', expect.objectContaining({
      method: 'DELETE', credentials: 'include', body: undefined,
    }));
    expect(await screen.findByText('Still here.')).toBeInTheDocument();
    expect(screen.getByText('2.0 out of 5 · 1 review')).toBeInTheDocument();
    expect(screen.queryByText('A lovely stay.')).not.toBeInTheDocument();
    expect(screen.getByText('The review was deleted.')).toBeInTheDocument();
  });

  it('moves back to the last valid page after deleting the only review on page two', async () => {
    let deleted = false;
    handlers.reviews = (url) => url.includes('page=2')
      ? deleted ? responseFor([], 10, 2, 2) : responseFor(reviewResponse.reviews.items, 11, 2.3, 2)
      : responseFor([remaining], deleted ? 10 : 11, deleted ? 2 : 2.3);
    handlers.deleteReview = () => { deleted = true; return new Response(null, { status: 204 }); };
    renderHotel();
    expect(await screen.findByText('Still here.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(await screen.findByText('A lovely stay.')).toBeInTheDocument();
    await confirmReview();
    expect(await screen.findByText('Still here.')).toBeInTheDocument();
    expect(screen.getByText('2.0 out of 5 · 10 reviews')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Next page' })).not.toBeInTheDocument();
  });

  it('shows the no-ratings and no-reviews states after the final deletion', async () => {
    let deleted = false;
    handlers.reviews = () => deleted ? responseFor([], 0, null) : Response.json(reviewResponse);
    handlers.deleteReview = () => { deleted = true; return new Response(null, { status: 204 }); };
    renderHotel();
    await confirmReview();
    expect(await screen.findByText('No reviews yet')).toBeInTheDocument();
    expect(screen.getByText('No guest ratings yet · 0 reviews')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete review (admin)' })).not.toBeInTheDocument();
  });

  it('keeps the review visible after a forbidden deletion', async () => {
    handlers.deleteReview = () => new Response(null, { status: 403 });
    renderHotel();
    await confirmReview();
    expect(await screen.findByText(/don’t have permission/)).toBeInTheDocument();
    expect(screen.getByText('A lovely stay.')).toBeInTheDocument();
    expect(screen.queryByText('The review was deleted.')).not.toBeInTheDocument();
  });

  it('reports deletion success separately from a failed refresh and retries the read', async () => {
    let deleted = false;
    let reviewsAvailable = false;
    handlers.reviews = () => !deleted ? Response.json(reviewResponse)
      : reviewsAvailable ? responseFor([], 0, null) : new Response(null, { status: 503 });
    handlers.deleteReview = () => { deleted = true; return new Response(null, { status: 204 }); };
    renderHotel();
    await confirmReview();
    expect(await screen.findByText('The review was deleted, but the page couldn’t refresh.')).toBeInTheDocument();
    expect(screen.getByText('These reviews may be out of date')).toBeInTheDocument();
    expect(screen.getByText('A lovely stay.')).toBeInTheDocument();
    reviewsAvailable = true;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No reviews yet')).toBeInTheDocument();
    expect(fetchMock.mock.calls.filter(([url]) => String(url).startsWith('/api/admin/content/'))).toHaveLength(1);
  });
});
