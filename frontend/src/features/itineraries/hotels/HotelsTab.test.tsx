import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ToastProvider';
import { apiError, cities, countries, dayOf, json, mountWithProviders, page, tripWith } from '../testing';
import { HotelsTab } from './HotelsTab';

const router = { push: vi.fn(), replace: vi.fn() };
let query = '';
vi.mock('next/navigation', () => ({
  usePathname: () => '/itineraries/a1/hotels',
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(query),
}));

const hotel = { id: 'h1', name: 'Nile View', cityName: 'Cairo', countryName: 'Egypt', starRating: 4, freeRooms: 3, enoughRooms: true, nights: 2, cheapestTotalCents: 25000, currency: 'EGP' };
const fetchMock = vi.fn();
let trip: ReturnType<typeof tripWith>;
let hotels: () => Response;
type Saved = { id: string; itineraryId: string; kind: 'HOTEL'; refId: string; name: string; checkIn: string | null; checkOut: string | null; departureAt: null };
let saved: Saved[];
let saveAnswer: (() => Response) | null;
const savedStay = (id: string, refId: string, name: string): Saved => ({ id, itineraryId: 'a1', kind: 'HOTEL', refId, name, checkIn: '2026-12-20', checkOut: '2026-12-22', departureAt: null });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-01T12:00:00Z'));
  query = '';
  router.push.mockReset();
  trip = tripWith([dayOf('d1', 'cairo'), dayOf('d2', 'cairo'), dayOf('d3', 'dubai')]);
  hotels = () => json(page([hotel]));
  saved = [];
  saveAnswer = null;
  fetchMock.mockReset();
  fetchMock.mockImplementation((url: string, init?: { method?: string; body?: string }) => {
    if (url === '/api/itineraries/a1/saved-hotels' && init?.method === 'POST') {
      if (saveAnswer) return Promise.resolve(saveAnswer());
      const body = JSON.parse(String(init.body)) as { hotelId: string };
      saved.push(savedStay('s1', body.hotelId, 'Nile View'));
      return Promise.resolve(json(saved[saved.length - 1], 201));
    }
    if (url.startsWith('/api/itineraries/a1/saved-hotels/') && init?.method === 'DELETE') {
      saved = saved.filter((item) => item.id !== url.split('/').pop());
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    if (url.startsWith('/api/itineraries/a1/saved-hotels')) return Promise.resolve(json(page(saved)));
    if (url.startsWith('/api/countries')) return Promise.resolve(json(countries));
    if (url.startsWith('/api/cities')) return Promise.resolve(json(cities));
    if (url.startsWith('/api/itineraries/a1/hotels')) return Promise.resolve(hotels());
    if (url === '/api/itineraries/a1') return Promise.resolve(json(trip));
    return Promise.resolve(apiError(404, 'Itinerary not found'));
  });
  vi.stubGlobal('fetch', fetchMock);
});

const searches = () => fetchMock.mock.calls.map(([url]) => String(url)).filter((url) => url.startsWith('/api/itineraries/a1/hotels'));
const mount = () =>
  mountWithProviders(
    <ToastProvider>
      <HotelsTab id="a1" />
    </ToastProvider>,
  );

describe('HotelsTab (ITN-25)', () => {
  it('offers each city group with its days, and shows the dates of the stay', async () => {
    mount();
    const select = await screen.findByLabelText(/City stay/);
    await within(select).findByRole('option', { name: 'Cairo, days 1 to 2' });
    expect(within(select).getAllByRole('option').map((option) => option.textContent)).toEqual(['Cairo, days 1 to 2', 'Dubai, day 3']);
    expect(screen.getByText('Check-in 20 Dec 2026 · check-out 22 Dec 2026 · 2 nights')).toBeInTheDocument();
    await userEvent.selectOptions(select, '3');
    expect(screen.getByText('Check-in 22 Dec 2026 · check-out 23 Dec 2026 · 1 night')).toBeInTheDocument();
    expect(searches()).toHaveLength(0);
  });

  it('puts the chosen stay, guests and rooms into the address', async () => {
    mount();
    await userEvent.selectOptions(await screen.findByLabelText(/City stay/), '3');
    await userEvent.clear(screen.getByLabelText(/Guests/));
    await userEvent.type(screen.getByLabelText(/Guests/), '4');
    await userEvent.click(screen.getByRole('button', { name: 'Find hotels' }));
    expect(router.push).toHaveBeenCalledWith('/itineraries/a1/hotels?group=3&guests=4&rooms=1');
  });

  it('does not search with a wrong number of guests', async () => {
    mount();
    await userEvent.clear(await screen.findByLabelText(/Guests/));
    await userEvent.click(screen.getByRole('button', { name: 'Find hotels' }));
    expect(screen.getByText('Enter a whole number from 1 to 100.')).toBeInTheDocument();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('lists the free hotels for the stay in the address, with the total price', async () => {
    query = 'group=1&guests=2&rooms=1';
    mount();
    const card = await screen.findByRole('article', { name: 'Nile View' });
    expect(card).toHaveTextContent('4 out of 5 stars');
    expect(card).toHaveTextContent('3 rooms free');
    expect(card).toHaveTextContent('EGP');
    expect(card).toHaveTextContent('250.00');
    expect(card).toHaveTextContent('Total for 2 nights');
    expect(searches()[0]).toBe('/api/itineraries/a1/hotels?fromDayNumber=1&guests=2&rooms=1&page=1&limit=10');
  });

  it('says when a hotel has fewer free rooms than asked', async () => {
    query = 'group=1&guests=4&rooms=2';
    hotels = () => json(page([{ ...hotel, freeRooms: 1, enoughRooms: false }]));
    mount();
    const card = await screen.findByRole('article', { name: 'Nile View' });
    expect(card).toHaveTextContent('Only 1 room free for these dates (you asked for 2).');
    expect(card).toHaveTextContent('Total for 2 nights, cheapest single room');
  });

  it('links each hotel to its page with the dates of the stay, so it can be booked', async () => {
    query = 'group=1&guests=2&rooms=1';
    mount();
    const card = await screen.findByRole('article', { name: 'Nile View' });
    expect(within(card).getByRole('link', { name: 'Nile View' })).toHaveAttribute('href', '/hotels/h1?checkIn=2026-12-20&checkOut=2026-12-22');
  });

  it('says when no hotel is free', async () => {
    query = 'group=1&guests=2&rooms=1';
    hotels = () => json(page([]));
    mount();
    expect(await screen.findByText('No hotels are free for this stay')).toBeInTheDocument();
  });

  it("shows the backend's reason for a refused search", async () => {
    query = 'group=1&guests=2&rooms=1';
    hotels = () => apiError(400, 'Validation failed', [{ field: 'fromDayNumber', message: 'no city group starts on day 1' }]);
    mount();
    expect(await screen.findByRole('alert')).toHaveTextContent('no city group starts on day 1');
  });

  it('offers Retry after a server failure', async () => {
    query = 'group=1&guests=2&rooms=1';
    hotels = () => apiError(500, 'Boom');
    mount();
    const retry = await screen.findByRole('button', { name: 'Try again' });
    hotels = () => json(page([hotel]));
    await userEvent.click(retry);
    expect(await screen.findByRole('article', { name: 'Nile View' })).toBeInTheDocument();
  });

  it('does not search a stay that has already started, and says so', async () => {
    vi.setSystemTime(new Date('2026-12-21T12:00:00Z'));
    query = 'group=1&guests=2&rooms=1';
    mount();
    expect(await screen.findByText(/already started/)).toBeInTheDocument();
    expect(searches()).toHaveLength(0);
  });

  it('does not search a group that no longer starts on that day', async () => {
    query = 'group=2&guests=2&rooms=1';
    mount();
    await screen.findByLabelText(/City stay/);
    expect(screen.getByText(/Your days have changed/)).toBeInTheDocument();
    expect(searches()).toHaveLength(0);
  });

  it('asks for a day first when the trip has none', async () => {
    trip = tripWith([]);
    mount();
    expect(await screen.findByText('Add a day first')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Plan your days' })).toHaveAttribute('href', '/itineraries/a1');
  });

  it('says not found for a trip that is not mine', async () => {
    mountWithProviders(
      <ToastProvider>
        <HotelsTab id="other" />
      </ToastProvider>,
    );
    expect(await screen.findByText('We couldn’t find that itinerary.')).toBeInTheDocument();
  });

  it('marks Hotels as the current tab and links back to the plan', async () => {
    mount();
    const tabs = await screen.findByRole('navigation', { name: 'Itinerary sections' });
    expect(within(tabs).getByRole('link', { name: 'Hotels' })).toHaveAttribute('aria-current', 'page');
    expect(within(tabs).getByRole('link', { name: 'Days' })).toHaveAttribute('href', '/itineraries/a1');
    expect(within(tabs).getByRole('link', { name: 'Hotels' })).toHaveAttribute('href', '/itineraries/a1/hotels');
    expect(within(tabs).getByRole('link', { name: 'Budget' })).toHaveAttribute('href', '/itineraries/a1/budget');
  });
  describe('save and remove', () => {
    const stays = 'group=1&guests=2&rooms=1';
    const saves = () => fetchMock.mock.calls.filter(([url, init]) => url === '/api/itineraries/a1/saved-hotels' && init?.method === 'POST');

    it('says nothing is saved yet', async () => {
      query = stays;
      mount();
      expect(await screen.findByText('No hotels saved yet. Save one from the results below.')).toBeInTheDocument();
    });

    it('saves a hotel for the chosen stay, then shows it as saved and in the saved list', async () => {
      query = stays;
      mount();
      await userEvent.click(await screen.findByRole('button', { name: 'Save Nile View to this itinerary' }));
      expect(JSON.parse(String(saves()[0][1].body))).toEqual({ hotelId: 'h1', fromDayNumber: 1 });
      expect(await screen.findByRole('button', { name: 'Remove Nile View from this itinerary' })).toBeInTheDocument();
      const list = screen.getByRole('list', { name: 'Saved hotels' });
      expect(within(list).getByText('Nile View', { selector: 'strong' })).toBeInTheDocument();
      expect(list).toHaveTextContent('Check-in 20 Dec 2026 · check-out 22 Dec 2026');
    });

    it('removes a saved hotel from its card', async () => {
      saved = [savedStay('s1', 'h1', 'Nile View')];
      query = stays;
      mount();
      await userEvent.click(await screen.findByRole('button', { name: 'Remove Nile View from this itinerary' }));
      expect(await screen.findByRole('button', { name: 'Save Nile View to this itinerary' })).toBeInTheDocument();
      expect(screen.getByText('No hotels saved yet. Save one from the results below.')).toBeInTheDocument();
    });

    it('removes a saved hotel from the saved list, even with no search on the page', async () => {
      saved = [savedStay('s1', 'h1', 'Nile View')];
      mount();
      const list = await screen.findByRole('list', { name: 'Saved hotels' });
      await userEvent.click(within(list).getByRole('button', { name: /Remove/ }));
      expect(await screen.findByText('No hotels saved yet. Save one from the results below.')).toBeInTheDocument();
    });

    it('does not mark a hotel saved for another stay as saved here', async () => {
      saved = [{ ...savedStay('s1', 'h1', 'Nile View'), checkIn: '2026-12-22', checkOut: '2026-12-23' }];
      query = stays;
      mount();
      expect(await screen.findByRole('button', { name: 'Save Nile View to this itinerary' })).toBeInTheDocument();
    });

    it('says why a save failed and leaves the hotel unsaved', async () => {
      saveAnswer = () => apiError(500, 'Boom');
      query = stays;
      mount();
      await userEvent.click(await screen.findByRole('button', { name: 'Save Nile View to this itinerary' }));
      expect(await screen.findByText(/Something went wrong/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Save Nile View to this itinerary' })).toBeEnabled();
    });

    it('reloads the list when the hotel was already saved elsewhere (409)', async () => {
      saveAnswer = () => {
        saved = [savedStay('s9', 'h1', 'Nile View')];
        return apiError(409, 'This hotel is already saved for this stay');
      };
      query = stays;
      mount();
      await userEvent.click(await screen.findByRole('button', { name: 'Save Nile View to this itinerary' }));
      expect(await screen.findByRole('button', { name: 'Remove Nile View from this itinerary' })).toBeInTheDocument();
    });

    it('does not offer to save until the saved list has loaded, and says when it cannot load', async () => {
      fetchMock.mockImplementation((url: string) => {
        if (url.startsWith('/api/itineraries/a1/saved-hotels')) return Promise.resolve(apiError(500, 'Boom'));
        if (url.startsWith('/api/countries')) return Promise.resolve(json(countries));
        if (url.startsWith('/api/cities')) return Promise.resolve(json(cities));
        if (url.startsWith('/api/itineraries/a1/hotels')) return Promise.resolve(hotels());
        if (url === '/api/itineraries/a1') return Promise.resolve(json(trip));
        return Promise.resolve(apiError(404, 'Not found'));
      });
      query = stays;
      mount();
      expect(await screen.findByText('The saved list could not be loaded.')).toBeInTheDocument();
      expect(await screen.findByRole('button', { name: 'Save Nile View to this itinerary' })).toBeDisabled();
    });
  });
});
