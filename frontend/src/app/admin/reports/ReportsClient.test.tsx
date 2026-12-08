import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AdminReport } from '@/api/admin';
import { swrDefaults } from '@/api/useApi';
import { ConfirmProvider } from '@/components/ConfirmProvider';
import { ToastProvider } from '@/components/ToastProvider';
import { setUnauthorizedHandler } from '@/lib/api';
import ReportsPage from './page';
import { ReportsClient } from './ReportsClient';

const router = { replace: vi.fn() };
let auth: { user: { id: string; role: string; status: string; mustChangePassword?: boolean } | null; loading: boolean };
vi.mock('next/navigation', () => ({ usePathname: () => '/admin/reports', useRouter: () => router }));
vi.mock('@/components/AuthProvider', () => ({ useAuth: () => auth }));

const report: AdminReport = {
  id: 'report-1', reporterId: 'reporter-1', targetType: 'COMMENT', targetId: 'comment-1',
  reason: 'Synthetic spam reason', status: 'OPEN', createdAt: '2026-12-01T12:00:00.000Z',
};
const page = (items: AdminReport[]) =>
  Response.json({ items, page: 1, limit: 10, total: items.length, totalPages: Math.ceil(items.length / 10) });
const http = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
let rows: AdminReport[];
let patch: () => Response;

function mount(direct = false) {
  return render(
    <SWRConfig value={{ ...swrDefaults, provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false }}>
      <ToastProvider><ConfirmProvider>{direct ? <ReportsClient /> : <ReportsPage />}</ConfirmProvider></ToastProvider>
    </SWRConfig>,
  );
}
const patches = () => http.mock.calls.filter(([, init]) => init.method === 'PATCH');
async function choose(name: string, confirmLabel: string) {
  fireEvent.click(await screen.findByRole('button', { name }));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: confirmLabel }));
}

beforeEach(() => {
  auth = { user: { id: 'admin', role: 'ADMIN', status: 'ACTIVE' }, loading: false };
  rows = [report];
  patch = () => { rows = []; return Response.json({ ...report, status: 'DISMISSED' }); };
  http.mockReset().mockImplementation(async (_url, init) => (init.method === 'PATCH' ? patch() : page(rows)));
  vi.stubGlobal('fetch', http);
});
afterEach(() => { vi.unstubAllGlobals(); setUnauthorizedHandler(null); });

it.each(['USER', 'SUSPENDED', 'forced'])('sends no privileged request for %s outside the route guard', (kind) => {
  if (kind === 'USER') auth.user!.role = kind;
  else if (kind === 'forced') auth.user!.mustChangePassword = true;
  else auth.user!.status = kind;
  mount(true);
  expect(http).not.toHaveBeenCalled();
});

it('lists open reports from the admin endpoint', async () => {
  mount();
  const table = await screen.findByRole('table', { name: 'Open reports' });
  expect(http).toHaveBeenCalledWith('/api/admin/reports?page=1&limit=10', expect.objectContaining({ method: 'GET' }));
  for (const text of ['Comment', 'Synthetic spam reason', 'reporter-1', 'comment-1']) {
    expect(within(table).getByText(text)).toBeVisible();
  }
});

it('shows the empty state', async () => {
  rows = [];
  mount();
  expect(await screen.findByText('No open reports')).toBeVisible();
});

it('shows the error with a retry that reloads', async () => {
  http.mockImplementationOnce(async () => Response.json({ statusCode: 500, message: 'boom' }, { status: 500 }));
  mount();
  fireEvent.click(await screen.findByRole('button', { name: /try again/i }));
  expect(await screen.findByRole('table', { name: 'Open reports' })).toBeVisible();
});

it.each([
  ['Dismiss', 'DISMISS', 'Dismiss report'],
  ['Hide', 'HIDE', 'Hide content'],
  ['Delete', 'DELETE', 'Delete content'],
])('confirms then sends %s as %s and refreshes the list', async (action, resolution, confirmLabel) => {
  mount();
  await choose(`${action} report on comment comment-1`, confirmLabel);
  expect(await screen.findByText('No open reports')).toBeVisible();
  expect(patches()).toHaveLength(1);
  expect(patches()[0][0]).toBe('/api/admin/reports/report-1');
  expect(JSON.parse(String(patches()[0][1].body))).toEqual({ resolution });
});

it('sends nothing when the confirmation is cancelled', async () => {
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Delete report on comment comment-1' }));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(patches()).toHaveLength(0);
});

it('explains an already resolved report and refreshes', async () => {
  patch = () => { rows = []; return Response.json({ statusCode: 409, message: 'Report is already resolved' }, { status: 409 }); };
  mount();
  await choose('Hide report on comment comment-1', 'Hide content');
  expect(await screen.findByText(/already resolved/)).toBeVisible();
  expect(await screen.findByText('No open reports')).toBeVisible();
});

it('does not claim an outcome after a server error', async () => {
  patch = () => Response.json({ statusCode: 500, message: 'boom' }, { status: 500 });
  mount();
  await choose('Delete report on comment comment-1', 'Delete content');
  expect(await screen.findByText(/may or may not have been resolved/)).toBeVisible();
  expect(screen.getByRole('table', { name: 'Open reports' })).toBeVisible();
});
