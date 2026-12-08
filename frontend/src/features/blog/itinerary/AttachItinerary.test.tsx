import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PostItinerary } from '@/api/blog';
import { swrDefaults } from '@/api/useApi';
import { draftPost } from '../testing';
import { AttachItinerary } from './AttachItinerary';
import { ItineraryCard } from './ItineraryCard';

const toast = { success: vi.fn(), error: vi.fn() };
vi.mock('@/components/ToastProvider', () => ({ useToast: () => toast }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const row = (id: string, title: string, visibility: 'PUBLIC' | 'PRIVATE', over: object = {}) => ({
  id, title, countryCodes: ['EG'], startDate: '2027-03-01', dayCount: 5, visibility, isHidden: false,
  updatedAt: '2026-12-01T10:00:00.000Z', ...over,
});
const page = (items: unknown[]) => ({ items, page: 1, limit: 50, total: items.length, totalPages: items.length ? 1 : 0 });

const fetchMock = vi.fn();
let itineraries: unknown[] = [];
let attachAnswer: (body: { itineraryId: string | null }) => Response;
const onSaved = vi.fn();

beforeEach(() => {
  toast.success.mockReset();
  onSaved.mockReset();
  itineraries = [row('i1', 'Nile week', 'PUBLIC'), row('i2', 'Secret plan', 'PRIVATE'), row('i3', 'Red Sea', 'PUBLIC', { dayCount: 1 })];
  attachAnswer = (body) => json({ ...draftPost, itineraryId: body.itineraryId });
  fetchMock.mockReset();
  fetchMock.mockImplementation((url: string, init?: RequestInit) => {
    if (String(url).startsWith('/api/itineraries')) return Promise.resolve(json(page(itineraries)));
    if (String(url).startsWith('/api/countries')) return Promise.resolve(json(page([{ code: 'EG', name: 'Egypt', currencyCode: 'EGP' }])));
    return Promise.resolve(attachAnswer(JSON.parse(init!.body as string)));
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const wrap = (ui: React.ReactElement) => render(
  <SWRConfig value={{ ...swrDefaults, provider: () => new Map(), dedupingInterval: 0 }}>{ui}</SWRConfig>,
);
const patches = () => fetchMock.mock.calls.filter(([, init]) => init?.method === 'PATCH');

describe('AttachItinerary (BLG-13)', () => {
  it('offers only my public itineraries', async () => {
    wrap(<AttachItinerary postId="p1" itineraryId={null} onSaved={onSaved} />);
    const select = await screen.findByLabelText('Itinerary to show on this post');
    const options = within(select).getAllByRole('option').map((option) => option.textContent);
    expect(options).toEqual(['No itinerary', 'Nile week · 01 Mar 2027 · 5 days', 'Red Sea · 01 Mar 2027 · 1 day']);
    expect(screen.getByRole('button', { name: 'Attach itinerary' })).toBeDisabled();
  });

  it('attaches the picked itinerary with PATCH /posts/:id/itinerary', async () => {
    wrap(<AttachItinerary postId="p1" itineraryId={null} onSaved={onSaved} />);
    await userEvent.selectOptions(await screen.findByLabelText('Itinerary to show on this post'), 'i3');
    await userEvent.click(screen.getByRole('button', { name: 'Attach itinerary' }));
    await waitFor(() => expect(patches()).toHaveLength(1));
    expect(patches()[0][0]).toBe('/api/posts/p1/itinerary');
    expect(JSON.parse(patches()[0][1].body)).toEqual({ itineraryId: 'i3' });
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ itineraryId: 'i3' }));
    expect(toast.success).toHaveBeenCalledWith('Itinerary attached to the post.');
  });

  it('removes the attached itinerary with null', async () => {
    wrap(<AttachItinerary postId="p1" itineraryId="i1" onSaved={onSaved} />);
    expect(await screen.findByLabelText('Itinerary to show on this post')).toHaveValue('i1');
    await userEvent.click(screen.getByRole('button', { name: 'Remove itinerary' }));
    await waitFor(() => expect(patches()).toHaveLength(1));
    expect(JSON.parse(patches()[0][1].body)).toEqual({ itineraryId: null });
    expect(toast.success).toHaveBeenCalledWith('Itinerary removed from the post.');
  });

  it('still lists an attached itinerary that became private, and says readers do not see it', async () => {
    wrap(<AttachItinerary postId="p1" itineraryId="i2" onSaved={onSaved} />);
    const select = await screen.findByLabelText('Itinerary to show on this post');
    expect(within(select).getByRole('option', { name: /Secret plan.*not public: readers do not see it/ })).toBeInTheDocument();
  });

  it('explains how to get a public itinerary when there is none', async () => {
    itineraries = [row('i2', 'Secret plan', 'PRIVATE')];
    wrap(<AttachItinerary postId="p1" itineraryId={null} onSaved={onSaved} />);
    expect(await screen.findByText(/You have no public itineraries yet/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Make one of your itineraries public' })).toHaveAttribute('href', '/itineraries');
  });

  it('shows a failure and keeps the choice', async () => {
    attachAnswer = () => json({ statusCode: 404, message: 'Itinerary not found' }, 404);
    wrap(<AttachItinerary postId="p1" itineraryId={null} onSaved={onSaved} />);
    await userEvent.selectOptions(await screen.findByLabelText('Itinerary to show on this post'), 'i1');
    await userEvent.click(screen.getByRole('button', { name: 'Attach itinerary' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Itinerary to show on this post')).toHaveValue('i1');
  });
});

describe('ItineraryCard (BLG-13)', () => {
  it('shows the title, country names, start date and number of days', async () => {
    const itinerary = { id: 'i1', authorId: 'u1', title: 'Nile week', countryCodes: ['EG'], startDate: '2027-03-01', dayCount: 5, updatedAt: '2026-12-01T10:00:00.000Z' } as PostItinerary;
    wrap(<ItineraryCard itinerary={itinerary} />);
    expect(screen.getByRole('heading', { name: 'Nile week' })).toBeInTheDocument();
    expect(await screen.findByText(/Egypt · from 01 Mar 2027 · 5 days/)).toBeInTheDocument();
  });
});
