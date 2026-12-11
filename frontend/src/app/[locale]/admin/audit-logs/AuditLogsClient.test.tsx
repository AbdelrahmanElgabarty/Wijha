import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AuditLogEntry } from '@/api/admin';
import { swrDefaults } from '@/api/useApi';
import { setUnauthorizedHandler } from '@/lib/api';
import AuditLogsPage from './page';
import { AuditLogsClient } from './AuditLogsClient';

const router = { replace: vi.fn() };
let auth: { user: { id: string; role: string; status: string } | null; loading: boolean };
vi.mock('next/navigation', () => ({ usePathname: () => '/admin/audit-logs', useRouter: () => router }));
vi.mock('@/components/AuthProvider', () => ({ useAuth: () => auth }));

const entry: AuditLogEntry = {
  id: 'log-1', actorId: 'admin-1', action: 'REPORT_RESOLVED_HIDDEN', targetType: 'POST', targetId: 'post-1',
  details: { reportId: 'report-1', nested: { a: 1 } }, createdAt: '2026-12-01T12:00:00.000Z',
};
const page = (items: AuditLogEntry[], number = 1, total = items.length) =>
  Response.json({ items, page: number, limit: 10, total, totalPages: Math.ceil(total / 10) });
const http = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();

function mount(direct = false) {
  return render(
    <SWRConfig value={{ ...swrDefaults, provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false }}>
      {direct ? <AuditLogsClient /> : <AuditLogsPage />}
    </SWRConfig>,
  );
}

beforeEach(() => {
  auth = { user: { id: 'admin', role: 'ADMIN', status: 'ACTIVE' }, loading: false };
  http.mockReset().mockImplementation(async () => page([entry]));
  vi.stubGlobal('fetch', http);
});
afterEach(() => { vi.unstubAllGlobals(); setUnauthorizedHandler(null); });

it('sends no privileged request for a non-admin outside the route guard', () => {
  auth.user!.role = 'USER';
  mount(true);
  expect(http).not.toHaveBeenCalled();
});

it('lists entries read-only, with action words and details in words (the report id is bookkeeping and hidden, final test B1)', async () => {
  mount();
  const table = await screen.findByRole('table', { name: 'Audit log entries' });
  expect(http).toHaveBeenCalledExactlyOnceWith('/api/admin/audit-logs?page=1&limit=10', expect.objectContaining({ method: 'GET' }));
  for (const text of ['Report resolved: content hidden', 'Post', 'admin-1', 'post-1', 'A: 1']) {
    expect(within(table).getByText(text)).toBeVisible();
  }
  expect(within(table).queryByRole('button')).toBeNull();
});

it('reads an action or target type it has no text for as words', async () => {
  http.mockImplementation(async () => page([{ ...entry, action: 'HOTEL_MERGED', targetType: 'GIFT_CARD' }]));
  mount();
  const table = await screen.findByRole('table', { name: 'Audit log entries' });
  expect(within(table).getByText('Hotel merged')).toBeVisible();
  expect(within(table).getByText('Gift card')).toBeVisible();
});

it('shows a dash when an entry has no details', async () => {
  http.mockImplementation(async () => page([{ ...entry, details: undefined }]));
  mount();
  const table = await screen.findByRole('table', { name: 'Audit log entries' });
  expect(within(table).getByText('—')).toBeVisible();
});

it('requests the next page', async () => {
  http.mockImplementation(async (url) => page([entry], url.includes('page=2') ? 2 : 1, 11));
  mount();
  fireEvent.click(await screen.findByRole('button', { name: /next/i }));
  await waitFor(() => expect(http).toHaveBeenCalledWith('/api/admin/audit-logs?page=2&limit=10', expect.anything()));
});

it('shows the empty state', async () => {
  http.mockImplementation(async () => page([]));
  mount();
  expect(await screen.findByText('No audit log entries')).toBeVisible();
});

it('shows the error with a retry that reloads', async () => {
  http.mockImplementationOnce(async () => Response.json({ statusCode: 500, message: 'boom' }, { status: 500 }));
  mount();
  fireEvent.click(await screen.findByRole('button', { name: /try again/i }));
  expect(await screen.findByRole('table', { name: 'Audit log entries' })).toBeVisible();
});
