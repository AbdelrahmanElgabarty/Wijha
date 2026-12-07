import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiError, cities, dayOf, json, mountWithProviders, page, tripWith } from '../testing';
import { BookingsTab } from './BookingsTab';

const toast = { success: vi.fn(), error: vi.fn() };
vi.mock('@/components/ToastProvider', () => ({ useToast: () => toast }));

const flightRow = (id: string, status: string, flightNumber = 'MS777') => ({
  id,
  status,
  group: 'UPCOMING',
  flight: { id: `f-${id}`, flightNumber, departureAirport: 'CAI', arrivalAirport: 'JFK', departureAt: '2026-12-21T10:00:00.000Z', departureTimeZone: 'Africa/Cairo' },
  segments: [{ flightId: `f-${id}` }],
  totalCents: 45000,
  currency: 'USD',
});
const hotelRow = (id: string, status: string, name = 'Nile Palace') => ({
  id,
  status,
  group: 'UPCOMING',
  hotel: { id: 'h1', name, cityId: 'cairo' },
  checkIn: '2026-12-20',
  checkOut: '2026-12-22',
  nights: 2,
  totalCents: 25500,
  currency: 'USD',
});
const linkOf = (id: string, bookingType: 'FLIGHT' | 'HOTEL', bookingId: string, extra: object = {}) => ({
  id,
  itineraryId: 'a1',
  dayId: 'd1',
  bookingType,
  bookingId,
  category: bookingType === 'HOTEL' ? 'ACCOMMODATION' : 'INTERCITY_TRANSPORT',
  amountCents: bookingType === 'HOTEL' ? 25500 : 45000,
  currency: 'USD',
  bookingStatus: 'CONFIRMED',
  counted: true,
  ...extra,
});

const fetchMock = vi.fn();
let trip: ReturnType<typeof tripWith>;
let flights: unknown[];
let hotels: unknown[];
let links: unknown[];
let linkAnswer: () => Response;
let unlinkAnswer: () => Response;

beforeEach(() => {
  toast.success.mockReset();
  toast.error.mockReset();
  trip = tripWith([dayOf('d1', 'cairo'), dayOf('d2', 'dubai')]);
  flights = [flightRow('fb1', 'CONFIRMED'), flightRow('fb2', 'CANCELLED', 'MS100'), flightRow('fb3', 'PENDING_PAYMENT', 'MS200')];
  hotels = [hotelRow('hb1', 'CONFIRMED'), hotelRow('hb2', 'CONFIRMED', 'Dubai Marina Inn')];
  links = [];
  linkAnswer = () => json(linkOf('l9', 'HOTEL', 'hb1'), 201);
  unlinkAnswer = () => new Response(null, { status: 204 });
  fetchMock.mockReset();
  fetchMock.mockImplementation((url: string, options?: { method?: string }) => {
    const method = options?.method ?? 'GET';
    if (url.startsWith('/api/cities')) return Promise.resolve(json(cities));
    if (url.startsWith('/api/countries')) return Promise.resolve(json(page([])));
    if (url.startsWith('/api/flight-bookings')) return Promise.resolve(json(page(flights)));
    if (url.startsWith('/api/hotel-bookings')) return Promise.resolve(json(page(hotels)));
    if (url.startsWith('/api/itineraries/a1/budget-summary')) return Promise.resolve(json({}));
    if (url.startsWith('/api/itineraries/a1/bookings/') && method === 'DELETE') return Promise.resolve(unlinkAnswer());
    if (url.startsWith('/api/itineraries/a1/bookings') && method === 'POST') return Promise.resolve(linkAnswer());
    if (url.startsWith('/api/itineraries/a1/bookings')) return Promise.resolve(json(page(links)));
    if (url === '/api/itineraries/a1') return Promise.resolve(json(trip));
    return Promise.resolve(apiError(404, 'Itinerary not found'));
  });
  vi.stubGlobal('fetch', fetchMock);
});

const mount = () => mountWithProviders(<BookingsTab id="a1" />);
const calls = (method: string, prefix: string) =>
  fetchMock.mock.calls.filter(([url, options]) => String(url).startsWith(prefix) && (options?.method ?? 'GET') === method);
const click = async (name: string | RegExp, scope: HTMLElement = document.body) => userEvent.click(await within(scope).findByRole('button', { name }));

describe('itinerary bookings tab (ITN-27)', () => {
  it('lists the linked bookings with their day and amount', async () => {
    links = [linkOf('l1', 'HOTEL', 'hb1'), linkOf('l2', 'FLIGHT', 'fb1', { dayId: 'd2' })];
    mount();
    const list = await screen.findByRole('list', { name: 'Linked bookings' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Hotel: Nile Palace');
    expect(items[0]).toHaveTextContent('Day 1');
    expect(items[0]).toHaveTextContent('$255.00');
    expect(items[0]).toHaveTextContent('Accommodation');
    expect(items[1]).toHaveTextContent('Flight: MS777, CAI to JFK');
    expect(items[1]).toHaveTextContent('Day 2');
    expect(items[1]).toHaveTextContent('$450.00');
  });

  it('says when a linked booking no longer counts in the budget', async () => {
    links = [linkOf('l1', 'FLIGHT', 'fb2', { bookingStatus: 'CANCELLED', counted: false })];
    mount();
    expect(await screen.findByText('Cancelled: not counted in the budget.')).toBeInTheDocument();
  });

  it('says so when nothing is linked yet', async () => {
    mount();
    expect(await screen.findByRole('heading', { name: 'No bookings linked yet' })).toBeInTheDocument();
  });

  it('offers only my confirmed bookings that are not linked yet', async () => {
    links = [linkOf('l1', 'HOTEL', 'hb1')];
    mount();
    const select = await screen.findByRole('combobox', { name: /Booking/ });
    await vi.waitFor(() => expect(within(select).getAllByRole('option').length).toBeGreaterThan(1));
    const options = within(select).getAllByRole('option').map((option) => option.textContent);
    expect(options).toEqual([
      'Choose a booking',
      expect.stringContaining('Flight: MS777, CAI to JFK'),
      expect.stringContaining('Hotel: Dubai Marina Inn'),
    ]);
  });

  it('links the chosen booking to the chosen day', async () => {
    mount();
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: /Booking/ }), await screen.findByRole('option', { name: /Hotel: Nile Palace/ }));
    await userEvent.selectOptions(screen.getByRole('combobox', { name: /Day/ }), screen.getByRole('option', { name: /Day 2/ }));
    await click('Link booking');
    await vi.waitFor(() => expect(toast.success).toHaveBeenCalledWith('Booking linked.'));
    const [, options] = calls('POST', '/api/itineraries/a1/bookings')[0];
    expect(JSON.parse(options.body)).toEqual({ bookingType: 'HOTEL', bookingId: 'hb1', dayId: 'd2' });
    expect(calls('GET', '/api/itineraries/a1/bookings').length).toBeGreaterThan(1);
  });

  it('asks for a booking and a day before sending anything', async () => {
    mount();
    await click('Link booking');
    expect(await screen.findByText('Choose a booking.')).toBeInTheDocument();
    expect(screen.getByText('Choose a day.')).toBeInTheDocument();
    expect(calls('POST', '/api/itineraries/a1/bookings')).toHaveLength(0);
  });

  it('clears a field message as soon as that field is filled', async () => {
    mount();
    await click('Link booking');
    expect(await screen.findByText('Choose a booking.')).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByRole('combobox', { name: /Booking/ }), await screen.findByRole('option', { name: /Hotel: Nile Palace/ }));
    expect(screen.queryByText('Choose a booking.')).not.toBeInTheDocument();
    expect(screen.getByText('Choose a day.')).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByRole('combobox', { name: /Day/ }), screen.getByRole('option', { name: /Day 1/ }));
    expect(screen.queryByText('Choose a day.')).not.toBeInTheDocument();
  });

  it('shows what the backend refused', async () => {
    linkAnswer = () => apiError(409, 'Only a confirmed booking can be linked');
    mount();
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: /Booking/ }), await screen.findByRole('option', { name: /Hotel: Nile Palace/ }));
    await userEvent.selectOptions(screen.getByRole('combobox', { name: /Day/ }), screen.getByRole('option', { name: /Day 1/ }));
    await click('Link booking');
    expect(await screen.findByText('Only a confirmed booking can be linked')).toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('unlinks only after confirming', async () => {
    links = [linkOf('l1', 'HOTEL', 'hb1')];
    mount();
    await click('Unlink Hotel: Nile Palace');
    expect(calls('DELETE', '/api/itineraries/a1/bookings/')).toHaveLength(0);
    await click('Unlink booking', screen.getByRole('alertdialog'));
    await vi.waitFor(() => expect(toast.success).toHaveBeenCalledWith('Booking unlinked.'));
    expect(calls('DELETE', '/api/itineraries/a1/bookings/l1')).toHaveLength(1);
  });

  it('keeps the link when unlinking fails', async () => {
    links = [linkOf('l1', 'HOTEL', 'hb1')];
    unlinkAnswer = () => apiError(500, 'Boom');
    mount();
    await click('Unlink Hotel: Nile Palace');
    await click('Unlink booking', screen.getByRole('alertdialog'));
    await vi.waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Unlink Hotel: Nile Palace' })).toBeInTheDocument();
  });

  it('still reports the link as made when re-reading the links fails afterwards', async () => {
    mount();
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: /Booking/ }), await screen.findByRole('option', { name: /Hotel: Nile Palace/ }));
    await userEvent.selectOptions(screen.getByRole('combobox', { name: /Day/ }), screen.getByRole('option', { name: /Day 1/ }));
    const before = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((url: string, options?: { method?: string }) =>
      options?.method !== 'POST' && url.startsWith('/api/itineraries/a1/bookings') ? Promise.resolve(apiError(403, 'No access')) : before(url, options),
    );
    await click('Link booking');
    await vi.waitFor(() => expect(toast.success).toHaveBeenCalledWith('Booking linked.'));
    expect(calls('POST', '/api/itineraries/a1/bookings')).toHaveLength(1);
  });

  it('does not re-read the links or move focus when unlinking is cancelled', async () => {
    links = [linkOf('l1', 'HOTEL', 'hb1')];
    mount();
    await click('Unlink Hotel: Nile Palace');
    const reads = calls('GET', '/api/itineraries/a1/bookings').length;
    await click('Keep link', screen.getByRole('alertdialog'));
    await vi.waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(calls('GET', '/api/itineraries/a1/bookings')).toHaveLength(reads);
    expect(screen.getByRole('heading', { name: 'Linked bookings' })).not.toHaveFocus();
    expect(calls('DELETE', '/api/itineraries/a1/bookings/')).toHaveLength(0);
  });

  it('offers a confirmed booking from a later page of my bookings', async () => {
    const firstPage = page([hotelRow('hb2', 'CONFIRMED', 'Dubai Marina Inn')], { totalPages: 2, total: 2 });
    const secondPage = page([hotelRow('hb1', 'CONFIRMED')], { page: 2, totalPages: 2, total: 2 });
    const before = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((url: string, options?: { method?: string }) =>
      url.startsWith('/api/hotel-bookings') ? Promise.resolve(json(url.includes('page=2') ? secondPage : firstPage)) : before(url, options),
    );
    mount();
    expect(await screen.findByRole('option', { name: /Hotel: Nile Palace/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Hotel: Dubai Marina Inn/ })).toBeInTheDocument();
  });

  it('says a round trip is a round trip', async () => {
    flights = [{ ...flightRow('fb1', 'CONFIRMED'), segments: [{ flightId: 'f-fb1' }, { flightId: 'f-fb1-back' }] }];
    mount();
    expect(await screen.findByRole('option', { name: /Flight: MS777, CAI to JFK and back/ })).toBeInTheDocument();
  });

  it('asks for a day first when the trip has none', async () => {
    trip = tripWith([]);
    mount();
    expect(await screen.findByRole('heading', { name: 'Add a day first' })).toBeInTheDocument();
  });

  it('points to booking when nothing can be linked', async () => {
    flights = [flightRow('fb2', 'CANCELLED')];
    hotels = [];
    mount();
    expect(await screen.findByRole('heading', { name: 'No confirmed bookings to link' })).toBeInTheDocument();
  });

  it('offers a retry when the links cannot be read', async () => {
    fetchMock.mockImplementation((url: string) => {
      if (url === '/api/itineraries/a1') return Promise.resolve(json(trip));
      if (url.startsWith('/api/itineraries/a1/bookings')) return Promise.resolve(apiError(400, 'Bad request'));
      return Promise.resolve(json(page([])));
    });
    mount();
    expect(await screen.findByRole('button', { name: /Try again|Retry/ })).toBeInTheDocument();
  });

  it('shows not found for an itinerary that is gone', async () => {
    trip = undefined as never;
    fetchMock.mockImplementation(() => Promise.resolve(apiError(404, 'Itinerary not found')));
    mount();
    expect(await screen.findByRole('heading', { name: /not found/i })).toBeInTheDocument();
  });
});
