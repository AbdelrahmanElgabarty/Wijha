import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { swrDefaults } from '@/api/useApi';
import { HotelResults } from './HotelResults';
import { addDaysUtc, DEFAULT_HOTEL_SEARCH_FORM, formValuesToFilters, todayUtc } from './hotelSearch';

// BON-02: the cards carry the favourite heart, which reads the session; here the visitor is a guest.
vi.mock('@/components/AuthProvider', () => ({ useAuth: () => ({ user: null, loading: false }) }));
vi.mock('@/components/ToastProvider', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/hotels' }));

const filters = formValuesToFilters({
  ...DEFAULT_HOTEL_SEARCH_FORM,
  cityId: 'cairo',
  checkIn: addDaysUtc(todayUtc(), 10),
  checkOut: addDaysUtc(todayUtc(), 13),
  guests: '2',
});

const hotel = (id: string, name: string, starRating: number) => ({
  id,
  name,
  cityId: 'cairo',
  cityName: 'Cairo',
  countryCode: 'EG',
  countryName: 'Egypt',
  starRating,
  freeRooms: 3,
  enoughRooms: true,
  nights: 3,
  cheapestTotalCents: 48000,
  currency: 'USD',
  partlyFree: false,
  freeRanges: [],
});

const resultPage = (items: unknown[], overrides: Record<string, unknown> = {}) =>
  new Response(
    JSON.stringify({ items, page: 1, limit: 10, total: items.length, totalPages: 1, ...overrides }),
    { status: 200 },
  );

function wrap(ui: React.ReactNode) {
  return render(<SWRConfig value={{ ...swrDefaults, provider: () => new Map(), dedupingInterval: 0 }}>{ui}</SWRConfig>);
}

describe('HotelResults (HTL-11 / HTL-12)', () => {
  const fetchMock = vi.fn();
  /** Answers the main search with `main` and the separate partly available list with `partly` (fresh responses each call). */
  const respond = (main: unknown[], partly: unknown[] = [], mainOverrides = {}, partlyOverrides = {}) =>
    fetchMock.mockImplementation((url: string) =>
      Promise.resolve(
        String(url).includes('/partly-available') ? resultPage(partly, partlyOverrides) : resultPage(main, mainOverrides),
      ),
    );
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('shows each hotel with its place, stars, nightly price and stay total', async () => {
    respond([hotel('h1', 'Nile View Hotel', 4), hotel('h2', 'Desert Inn', 3)]);
    wrap(<HotelResults filters={filters} />);

    expect(await screen.findByRole('heading', { name: 'Nile View Hotel' })).toBeInTheDocument();
    expect(screen.getByText('2 hotels')).toBeInTheDocument();
    expect(screen.getAllByText('Cairo, Egypt')).toHaveLength(2);
    expect(screen.getByLabelText('4 out of 5 stars')).toBeInTheDocument();
    expect(screen.getAllByText('$160.00')).toHaveLength(2);
    expect(screen.getAllByText('$480.00')).toHaveLength(2);
    expect(screen.getAllByText('3 rooms free for these dates')).toHaveLength(2);
    // BON-02: each hotel can be saved to favourites from the results.
    expect(screen.getByRole('button', { name: 'Favourite: Nile View Hotel' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Favourite: Desert Inn' })).toBeInTheDocument();
  });

  it('links each hotel to its page with the searched dates (name and a button)', async () => {
    respond([hotel('h1', 'Nile View Hotel', 4)]);
    wrap(<HotelResults filters={filters} />);

    const expected = `/hotels/h1?checkIn=${filters.checkIn}&checkOut=${filters.checkOut}`;
    expect(await screen.findByRole('link', { name: 'Nile View Hotel' })).toHaveAttribute('href', expected);
    expect(screen.getByRole('link', { name: 'View Nile View Hotel and its rooms' })).toHaveAttribute('href', expected);
  });

  it('HTL-11: asks the main search and, separately, the partly available list with the same filters', async () => {
    respond([hotel('h1', 'Nile View Hotel', 4)]);
    wrap(<HotelResults filters={filters} />);
    await screen.findByRole('heading', { name: 'Nile View Hotel' });
    const urls = fetchMock.mock.calls.map(([url]) => String(url));
    const main = urls.find((url) => url.startsWith('/api/hotels/search?'))!;
    const side = urls.find((url) => url.startsWith('/api/hotels/search/partly-available?'))!;
    expect(main).toBeDefined();
    expect(side).toBeDefined();
    expect(side.split('?')[1]).toBe(main.split('?')[1]);
  });

  it('shows a partly free hotel with its free dates, no price, and a link to its page with the searched dates (Q4)', async () => {
    const partly = {
      ...hotel('h2', 'Desert Inn', 3),
      freeRooms: 0,
      enoughRooms: false,
      cheapestTotalCents: null,
      partlyFree: true,
      freeRanges: [
        { startDate: '2027-12-08', endDate: '2027-12-10' },
        { startDate: '2027-12-11', endDate: '2027-12-12' },
      ],
    };
    respond([hotel('h1', 'Nile View Hotel', 4)], [partly]);
    wrap(<HotelResults filters={filters} />);

    expect(await screen.findByText('Partly free: 8 Dec – 10 Dec, 11 Dec – 12 Dec')).toBeInTheDocument();
    // HTL-11: it sits in its own section, not in the results, and the count is only the bookable hotel.
    const section = screen.getByRole('region', { name: 'Partly available for your dates' });
    expect(within(section).getByRole('heading', { name: 'Desert Inn' })).toBeInTheDocument();
    expect(within(section).queryByRole('heading', { name: 'Nile View Hotel' })).not.toBeInTheDocument();
    expect(screen.getByText('1 hotel')).toBeInTheDocument();
    expect(screen.getByText(/No room is free for all your dates/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See the free dates at Desert Inn' })).toHaveAttribute(
      'href',
      `/hotels/h2?checkIn=${filters.checkIn}&checkOut=${filters.checkOut}`,
    );
    // Only the bookable hotel shows prices.
    expect(screen.getAllByText('$480.00')).toHaveLength(1);
    expect(screen.queryByText(/free for these dates/)).toHaveTextContent('3 rooms free for these dates');
  });

  it('says when a hotel has fewer free rooms than asked, with a one-room price', async () => {
    const twoRooms = { ...filters, rooms: 2 };
    respond([], [{ ...hotel('h1', 'Nile View Hotel', 4), freeRooms: 1, enoughRooms: false }]);
    wrap(<HotelResults filters={twoRooms} />);

    expect(await screen.findByText('Only 1 room free for these dates (you asked for 2).')).toBeInTheDocument();
    // Nothing fits the whole search: no "no hotels" empty state, a short note, and the hotel only in the section.
    expect(screen.queryByText('No hotels match this search')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('No hotel has everything you asked for on these dates.');
    expect(
      within(screen.getByRole('region', { name: 'Partly available for your dates' })).getByRole('heading', { name: 'Nile View Hotel' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Per night, one room')).toBeInTheDocument();
    expect(screen.getByText('Price of the cheapest free room. Book fewer rooms here, or try other dates.')).toBeInTheDocument();
  });

  it('asks for a different search when nothing matches', async () => {
    respond([], []);
    wrap(<HotelResults filters={filters} />);

    expect(await screen.findByText('No hotels match this search')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Partly available for your dates' })).not.toBeInTheDocument();
  });

  it('HTL-11: shows no partly available section when there is nothing to put in it', async () => {
    respond([hotel('h1', 'Nile View Hotel', 4)], []);
    wrap(<HotelResults filters={filters} />);

    await screen.findByRole('heading', { name: 'Nile View Hotel' });
    expect(screen.queryByRole('region', { name: 'Partly available for your dates' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Partly available/)).not.toBeInTheDocument();
  });

  it('HTL-11: the partly available section has its own pager', async () => {
    const extra = { ...hotel('h9', 'Small Inn', 2), freeRooms: 1, enoughRooms: false };
    respond([hotel('h1', 'Nile View Hotel', 4)], [extra], {}, { total: 14, totalPages: 2 });
    wrap(<HotelResults filters={{ ...filters, rooms: 2 }} />);

    const section = await screen.findByRole('region', { name: 'Partly available for your dates' });
    expect(within(section).getByRole('button', { name: 'Next page' })).toBeInTheDocument();
    // The main list has one page, so its own pager is not shown.
    expect(screen.getAllByRole('button', { name: 'Next page' })).toHaveLength(1);
  });

  it('shows a friendly error with a retry when the search fails', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({ statusCode: 429, error: 'Too Many Requests', message: 'Too many requests' }),
        { status: 429 },
      ),
    );
    wrap(<HotelResults filters={filters} />);

    expect(await screen.findByText('We couldn’t load the hotels')).toBeInTheDocument();
    expect(screen.getByText('Too many requests.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('asks the backend for the next page', async () => {
    fetchMock.mockImplementation((url: string) => {
      if (String(url).includes('/partly-available')) return Promise.resolve(resultPage([]));
      const page = Number(new URL(url, 'http://x').searchParams.get('page'));
      return Promise.resolve(resultPage([hotel(`h${page}`, `Hotel ${page}`, 4)], { page, total: 12, totalPages: 2 }));
    });
    wrap(<HotelResults filters={filters} />);

    await screen.findByRole('heading', { name: 'Hotel 1' });
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(await screen.findByRole('heading', { name: 'Hotel 2' })).toBeInTheDocument();
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([url]) => url.startsWith('/api/hotels/search?') && url.includes('page=2'))).toBe(true),
    );
  });
});
