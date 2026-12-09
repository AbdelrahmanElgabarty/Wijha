import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ToastProvider';
import { apiError, cities, countries, dayOf, json, mountWithProviders, page, tripWith } from '../testing';
import { FlightsTab } from './FlightsTab';

const router = { push: vi.fn(), replace: vi.fn() };
let query = '';
vi.mock('next/navigation', () => ({
  usePathname: () => '/itineraries/a1/flights',
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(query),
}));

const airports = page([{ iataCode: 'LHR', name: 'London Heathrow', city: { cityId: 'london', name: 'London' }, country: { code: 'GB', name: 'United Kingdom' } }]);
const flight = (id: string, from: string, to: string, day = '2026-12-20') => ({
  id,
  airline: { id: 'al1', name: 'Demo Air' },
  flightNumber: `DA${id}`,
  departureAirport: from,
  arrivalAirport: to,
  departureAt: `${day}T08:00:00.000Z`,
  arrivalAt: `${day}T13:00:00.000Z`,
  departureTimeZone: 'Europe/London',
  arrivalTimeZone: 'Africa/Cairo',
  currency: 'USD',
  cabins: [{ cabinClass: 'ECONOMY', priceCents: 20000, availableSeats: 9 }],
});
const answer = (extra: object) => ({
  tripType: 'ROUND_TRIP',
  departureAirport: 'LHR',
  destinationCityId: 'cairo',
  departureDate: '2026-12-20',
  returnDate: '2026-12-21',
  destinations: [
    { airport: { iataCode: 'CAI', name: 'Cairo International' }, results: { outbound: page([flight('1', 'LHR', 'CAI')]), return: page([flight('2', 'CAI', 'LHR', '2026-12-21')]) } },
    { airport: { iataCode: 'SPX', name: 'Sphinx International' }, results: { outbound: page([]), return: page([]) } },
  ],
  ...extra,
});

const fetchMock = vi.fn();
let trip: ReturnType<typeof tripWith>;
let flights: () => Response;
type Saved = { id: string; itineraryId: string; kind: 'FLIGHT'; refId: string; name: string; checkIn: null; checkOut: null; departureAt: string; departureTimeZone: string };
let saved: Saved[];
let saveAnswer: (() => Response) | null;
/** When set, a DELETE waits for it: the remove is still on its way. */
let deleteHold: Promise<void> | null;
const savedFlight = (id: string, refId: string): Saved => ({ id, itineraryId: 'a1', kind: 'FLIGHT', refId, name: `DA${refId} LHR to CAI`, checkIn: null, checkOut: null, departureAt: '2026-12-20T08:00:00.000Z', departureTimeZone: 'Europe/London' });
const searched = 'departureAirport=LHR&tripType=ROUND_TRIP&departureDate=2026-12-20&returnDate=2026-12-21&passengers=2';

beforeEach(() => {
  query = '';
  router.push.mockReset();
  trip = tripWith([dayOf('d1', 'cairo'), dayOf('d2', 'dubai')]);
  flights = () => json(answer({}));
  saved = [];
  saveAnswer = null;
  deleteHold = null;
  fetchMock.mockReset();
  fetchMock.mockImplementation((url: string, init?: { method?: string; body?: string }) => {
    if (url === '/api/itineraries/a1/saved-flights' && init?.method === 'POST') {
      if (saveAnswer) return Promise.resolve(saveAnswer());
      const body = JSON.parse(String(init.body)) as { flightId: string };
      saved.push(savedFlight('s1', body.flightId));
      return Promise.resolve(json(saved[saved.length - 1], 201));
    }
    if (url.startsWith('/api/itineraries/a1/saved-flights/') && init?.method === 'DELETE') {
      return (deleteHold ?? Promise.resolve()).then(() => {
        const before = saved.length;
        saved = saved.filter((item) => item.id !== url.split('/').pop());
        return saved.length < before ? new Response(null, { status: 204 }) : apiError(404, 'Saved item not found');
      });
    }
    if (url.startsWith('/api/itineraries/a1/saved-flights')) return Promise.resolve(json(page(saved)));
    if (url.startsWith('/api/countries')) return Promise.resolve(json(countries));
    if (url.startsWith('/api/cities')) return Promise.resolve(json(cities));
    if (url.startsWith('/api/airports')) return Promise.resolve(json(airports));
    if (url.startsWith('/api/itineraries/a1/flights')) return Promise.resolve(flights());
    if (url === '/api/itineraries/a1') return Promise.resolve(json(trip));
    return Promise.resolve(apiError(404, 'Itinerary not found'));
  });
  vi.stubGlobal('fetch', fetchMock);
});

const searches = () => fetchMock.mock.calls.map(([url]) => String(url)).filter((url) => url.startsWith('/api/itineraries/a1/flights'));
const mount = () =>
  mountWithProviders(
    <ToastProvider>
      <FlightsTab id="a1" />
    </ToastProvider>,
  );

async function chooseAirport() {
  const picker = await screen.findByRole('combobox', { name: /Flying from/ });
  fireEvent.focus(picker);
  fireEvent.change(picker, { target: { value: 'Heathrow' } });
  fireEvent.mouseDown(await screen.findByRole('option', { name: /Heathrow/ }));
}

describe('FlightsTab (ITN-26)', () => {
  it('names the destination city and prefills the dates of the trip', async () => {
    mount();
    expect(await screen.findByText(/Flying to Cairo, the city of your first day\./)).toBeInTheDocument();
    expect(screen.getByLabelText(/Outbound date/)).toHaveValue('2026-12-20');
    expect(screen.getByLabelText(/Return date/)).toHaveValue('2026-12-21');
    expect(searches()).toHaveLength(0);
  });

  it('puts a round-trip search into the address', async () => {
    mount();
    await chooseAirport();
    await userEvent.click(screen.getByRole('button', { name: 'Find flights' }));
    expect(router.push).toHaveBeenCalledWith('/itineraries/a1/flights?departureAirport=LHR&tripType=ROUND_TRIP&departureDate=2026-12-20&returnDate=2026-12-21&passengers=1');
  });

  it('hides the return date for a one-way search', async () => {
    mount();
    // The same Round trip / One way choice as the main flight search (row 10).
    expect(await screen.findByRole('radio', { name: 'Round trip' })).toBeChecked();
    await userEvent.click(screen.getByRole('radio', { name: 'One way' }));
    expect(screen.queryByLabelText(/Return date/)).not.toBeInTheDocument();
  });

  it('needs an airport before searching', async () => {
    mount();
    await userEvent.click(await screen.findByRole('button', { name: 'Find flights' }));
    expect(screen.getByText('Choose the airport you fly from.')).toBeInTheDocument();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('picks a round trip per airport with the same two steps as the main search, then books it as one booking (row 10)', async () => {
    query = searched;
    mount();
    const cairo = await screen.findByRole('region', { name: 'Cairo International (CAI)' });
    // Step 1: outbound only.
    expect(within(cairo).getByRole('heading', { name: 'Step 1 · Outbound flights' })).toBeInTheDocument();
    expect(within(cairo).getAllByRole('article')).toHaveLength(1);
    expect(cairo).toHaveTextContent('$400.00 for 2 passengers');
    expect(screen.getByRole('region', { name: 'Sphinx International (SPX)' })).toHaveTextContent('No flights found');
    expect(searches()[0]).toBe(`/api/itineraries/a1/flights?${searched}&page=1&limit=10`);

    // Step 2: the return, after the outbound lands.
    await userEvent.click(within(cairo).getByRole('button', { name: 'Economy fare on DA1' }));
    expect(within(cairo).getByRole('heading', { name: 'Step 2 · Return flights' })).toBeInTheDocument();
    await userEvent.click(within(cairo).getByRole('button', { name: 'Economy fare on DA2' }));

    // One booking for both legs, on the same booking page as the main search.
    expect(within(cairo).getByRole('heading', { name: 'Your trip' })).toBeInTheDocument();
    expect(within(cairo).getByRole('link', { name: 'Continue to booking' })).toHaveAttribute(
      'href',
      '/flights/1/book?cabinClass=ECONOMY&passengers=2&returnId=2&returnCabinClass=ECONOMY',
    );
    // Saving still works while picking.
    expect(within(cairo).getAllByRole('button', { name: /Save flight DA. to this itinerary/ }).length).toBeGreaterThan(0);
  });

  it('shows a one-way answer as a single list', async () => {
    query = 'departureAirport=LHR&tripType=ONE_WAY&departureDate=2026-12-20&passengers=1';
    flights = () => json(answer({ tripType: 'ONE_WAY', returnDate: null, destinations: [{ airport: { iataCode: 'CAI', name: 'Cairo International' }, results: page([flight('1', 'LHR', 'CAI')]) }] }));
    mount();
    const cairo = await screen.findByRole('region', { name: 'Cairo International (CAI)' });
    expect(within(cairo).getAllByRole('article')).toHaveLength(1);
    expect(within(cairo).queryByRole('heading', { name: /Return/ })).not.toBeInTheDocument();
  });

  it("puts the backend's airport error on the airport box and shows other reasons in a banner", async () => {
    query = searched;
    flights = () => apiError(400, 'Validation failed', [{ field: 'departureAirport', message: 'CAI is the only airport of cairo' }]);
    mount();
    expect(await screen.findByText('CAI is the only airport of cairo')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: /Flying from/ })).toHaveAttribute('aria-invalid', 'true');
  });

  it('keeps the airport error when the same search is sent again, so the page never goes silent', async () => {
    query = searched;
    flights = () => apiError(400, 'Validation failed', [{ field: 'departureAirport', message: 'CAI is the only airport of cairo' }]);
    mount();
    await screen.findByText('CAI is the only airport of cairo');
    await userEvent.click(screen.getByRole('button', { name: 'Find flights' }));
    expect(screen.getByText('CAI is the only airport of cairo')).toBeInTheDocument();
  });

  it('offers Retry after a server failure', async () => {
    query = searched;
    flights = () => apiError(500, 'Boom');
    mount();
    const retry = await screen.findByRole('button', { name: 'Try again' });
    flights = () => json(answer({}));
    await userEvent.click(retry);
    expect(await screen.findByRole('region', { name: 'Cairo International (CAI)' })).toBeInTheDocument();
  });

  it('turns the pages of the results', async () => {
    query = searched;
    flights = () => json(answer({ destinations: [{ airport: { iataCode: 'CAI', name: 'Cairo International' }, results: { outbound: page([flight('1', 'LHR', 'CAI')], { total: 15, totalPages: 2 }), return: page([]) } }] }));
    mount();
    await userEvent.click(await screen.findByRole('button', { name: 'Next page' }));
    await vi.waitFor(() => expect(searches().at(-1)).toContain('page=2'));
  });

  it('asks for a day first when the trip has none', async () => {
    trip = tripWith([]);
    mount();
    expect(await screen.findByText('Add a day first')).toBeInTheDocument();
    expect(searches()).toHaveLength(0);
  });

  it('marks Flights as the current tab beside the other sections', async () => {
    mount();
    const tabs = await screen.findByRole('navigation', { name: 'Itinerary sections' });
    expect(within(tabs).getByRole('link', { name: 'Flights' })).toHaveAttribute('aria-current', 'page');
    expect(within(tabs).getByRole('link', { name: 'Flights' })).toHaveAttribute('href', '/itineraries/a1/flights');
    expect(within(tabs).getAllByRole('link').map((link) => link.textContent)).toEqual(['Days', 'Hotels', 'Flights', 'Bookings', 'Budget']);
  });

  it('links each flight to its details page with the party size, so it can be booked', async () => {
    query = searched;
    mount();
    expect(await screen.findByRole('link', { name: 'View details of Demo Air flight DA1' })).toHaveAttribute('href', '/flights/1?passengers=2');
    await userEvent.click(screen.getByRole('button', { name: 'Economy fare on DA1' }));
    expect(screen.getByRole('link', { name: 'View details of Demo Air flight DA2' })).toHaveAttribute('href', '/flights/2?passengers=2');
  });

  it('says not found for a trip that is not mine', async () => {
    mountWithProviders(
      <ToastProvider>
        <FlightsTab id="other" />
      </ToastProvider>,
    );
    expect(await screen.findByText('We couldn’t find that itinerary.')).toBeInTheDocument();
  });
  describe('save and remove', () => {
    const saves = () => fetchMock.mock.calls.filter(([url, init]) => url === '/api/itineraries/a1/saved-flights' && init?.method === 'POST');

    it('says nothing is saved yet', async () => {
      mount();
      expect(await screen.findByText('No flights saved yet. Save one from the results below.')).toBeInTheDocument();
    });

    it('saves a flight, then shows it as saved and in the saved list', async () => {
      query = searched;
      mount();
      await userEvent.click(await screen.findByRole('button', { name: 'Save flight DA1 to this itinerary' }));
      expect(JSON.parse(String(saves()[0][1].body))).toEqual({ flightId: '1' });
      expect(await screen.findByRole('button', { name: 'Remove flight DA1 from this itinerary' })).toBeInTheDocument();
      // the return flight is a different flight and stays unsaved
      await userEvent.click(screen.getByRole('button', { name: 'Economy fare on DA1' }));
      expect(screen.getByRole('button', { name: 'Save flight DA2 to this itinerary' })).toBeEnabled();
      const list = screen.getByRole('list', { name: 'Saved flights' });
      expect(within(list).getByText('DA1 LHR to CAI', { selector: 'strong' })).toBeInTheDocument();
      expect(list).toHaveTextContent('Departs');
    });

    it('removes a saved flight from its card', async () => {
      saved = [savedFlight('s1', '1')];
      query = searched;
      mount();
      await userEvent.click(await screen.findByRole('button', { name: 'Remove flight DA1 from this itinerary' }));
      expect(await screen.findByRole('button', { name: 'Save flight DA1 to this itinerary' })).toBeInTheDocument();
      expect(screen.getByText('No flights saved yet. Save one from the results below.')).toBeInTheDocument();
    });

    it('removes a saved flight from the saved list, even with no search on the page', async () => {
      saved = [savedFlight('s1', '1')];
      mount();
      const list = await screen.findByRole('list', { name: 'Saved flights' });
      await userEvent.click(within(list).getByRole('button', { name: /Remove/ }));
      expect(await screen.findByText('No flights saved yet. Save one from the results below.')).toBeInTheDocument();
    });

    it('removes a flight once when it is removed from its card and from the saved list at the same time', async () => {
      let release: () => void = () => undefined;
      deleteHold = new Promise((resolve) => (release = resolve));
      saved = [savedFlight('s1', '1')];
      query = searched;
      mount();
      await userEvent.click(await screen.findByRole('button', { name: 'Remove flight DA1 from this itinerary' }));
      await userEvent.click(within(screen.getByRole('list', { name: 'Saved flights' })).getByRole('button', { name: /Remove/ }));
      release();
      expect(await screen.findByText('No flights saved yet. Save one from the results below.')).toBeInTheDocument();
      const deletes = fetchMock.mock.calls.filter(([, init]) => init?.method === 'DELETE');
      expect(deletes).toHaveLength(1);
      expect(screen.queryByText(/couldn’t find/)).not.toBeInTheDocument();
    });

    it('says why a save failed and leaves the flight unsaved', async () => {
      saveAnswer = () => apiError(500, 'Boom');
      query = searched;
      mount();
      await userEvent.click(await screen.findByRole('button', { name: 'Save flight DA1 to this itinerary' }));
      expect(await screen.findByText(/Something went wrong/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Save flight DA1 to this itinerary' })).toBeEnabled();
    });

    it('reloads the list when the flight was already saved elsewhere (409)', async () => {
      saveAnswer = () => {
        saved = [savedFlight('s9', '1')];
        return apiError(409, 'This flight is already saved');
      };
      query = searched;
      mount();
      await userEvent.click(await screen.findByRole('button', { name: 'Save flight DA1 to this itinerary' }));
      expect(await screen.findByRole('button', { name: 'Remove flight DA1 from this itinerary' })).toBeInTheDocument();
    });
  });
});
