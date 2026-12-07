import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { SavedItem } from './api';
import { SavedList } from './SavedList';

const flight = (overrides: Partial<SavedItem> = {}): SavedItem => ({
  id: 's1',
  itineraryId: 'a1',
  kind: 'FLIGHT',
  refId: 'f1',
  name: 'MS778 CAI to LHR',
  checkIn: null,
  checkOut: null,
  departureAt: '2026-12-20T08:00:00.000Z',
  departureTimeZone: 'Africa/Cairo',
  ...overrides,
});

const renderList = (items: SavedItem[], onRemove: (item: SavedItem) => Promise<unknown> = () => Promise.resolve()) =>
  render(<SavedList kind="FLIGHT" items={items} failed={false} onRetry={() => undefined} onRemove={onRemove} />);

describe('SavedList (ITN-25, ITN-26)', () => {
  it('shows a saved flight in the time zone of its departure airport', () => {
    renderList([flight()]);
    // 08:00 UTC is 10:00 in Cairo in December.
    expect(screen.getByText(/Departs 20 Dec 2026, 10:00/)).toBeInTheDocument();
    expect(screen.queryByText(/UTC/)).not.toBeInTheDocument();
  });

  it('falls back to UTC, and says so, for a flight saved without its time zone', () => {
    renderList([flight({ departureTimeZone: null })]);
    expect(screen.getByText('Departs 20 Dec 2026, 08:00 UTC')).toBeInTheDocument();
  });

  it('removes an item once, even when Remove is pressed twice', async () => {
    let finish: () => void = () => undefined;
    const onRemove = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    renderList([flight()], onRemove);
    const button = screen.getByRole('button', { name: /Remove/ });

    await userEvent.click(button);
    await userEvent.click(button);

    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    finish();
    await waitFor(() => expect(button).toBeEnabled());
  });

  it('lets the person press Remove again after a failed remove', async () => {
    // useSaved shows the error itself and answers false: the item is still there.
    const onRemove = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    renderList([flight()], onRemove);
    const button = screen.getByRole('button', { name: /Remove/ });

    await userEvent.click(button);
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.click(button);

    expect(onRemove).toHaveBeenCalledTimes(2);
  });
});
