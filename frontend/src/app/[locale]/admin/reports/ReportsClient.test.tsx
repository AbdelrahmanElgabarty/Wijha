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
  reporterName: 'Ziad Reporter', openReportsOnTarget: 2,
  target: {
    exists: true, isHidden: false, title: 'Three days in Cairo', excerpt: 'Buy cheap pills here', rating: null,
    authorName: 'Mona Author', pageId: 'post-1',
  },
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

it('lists open reports with the reported content, reporter, reason and actions (final test B1)', async () => {
  mount();
  const list = await screen.findByRole('list', { name: 'Reports' });
  expect(http).toHaveBeenCalledWith('/api/admin/reports?state=OPEN&page=1&limit=10', expect.objectContaining({ method: 'GET' }));
  const card = within(list).getAllByRole('listitem')[0];
  for (const text of ['Comment', 'Synthetic spam reason', 'Three days in Cairo', 'Buy cheap pills here']) {
    expect(within(card).getByText(text)).toBeVisible();
  }
  expect(card).toHaveTextContent('Reported by Ziad Reporter');
  expect(card).toHaveTextContent('Written by Mona Author');
  expect(card).toHaveTextContent('Open reports on this content: 2');
  expect(within(card).getByRole('link', { name: 'Open the post' })).toHaveAttribute('href', '/blog/post-1');
  expect(card).not.toHaveTextContent('comment-1');
  for (const name of ['Dismiss report', 'Hide content', 'Delete content']) {
    expect(within(card).getByRole('button', { name })).toBeEnabled();
  }
});

it('says when the content is gone, and offers no Hide for content that is already hidden', async () => {
  rows = [
    { ...report, id: 'r-gone', target: { exists: false, isHidden: false, title: null, excerpt: null, rating: null, authorName: null, pageId: null } },
    { ...report, id: 'r-hidden', targetType: 'POST', target: { ...report.target!, isHidden: true, pageId: 'post-2' } },
  ];
  mount();
  const [gone, hidden] = within(await screen.findByRole('list', { name: 'Reports' })).getAllByRole('listitem');
  expect(gone).toHaveTextContent('This content was deleted after it was reported.');
  expect(within(gone).queryByRole('link')).toBeNull();
  expect(within(hidden).getByText('Hidden')).toBeVisible();
  expect(within(hidden).getByRole('button', { name: 'Hide content' })).toBeDisabled();
  // A hidden post has no public page, so there is nothing to open.
  expect(within(hidden).queryByRole('link')).toBeNull();
});

it('shows a review with its hotel and rating, and links to the hotel page', async () => {
  rows = [{ ...report, targetType: 'REVIEW', target: { ...report.target!, title: 'Cairo Grand', rating: 1, excerpt: 'Fake', pageId: 'hotel-1' } }];
  mount();
  const card = within(await screen.findByRole('list', { name: 'Reports' })).getAllByRole('listitem')[0];
  expect(card).toHaveTextContent('Review of: Cairo Grand');
  expect(card).toHaveTextContent('Rating (out of 5): 1');
  expect(within(card).getByRole('link', { name: 'Open the hotel page' })).toHaveAttribute('href', '/hotels/hotel-1');
});

it('filters by state and type, and shows resolved reports without actions', async () => {
  mount();
  await screen.findByRole('list', { name: 'Reports' });
  rows = [{ ...report, status: 'HIDDEN', resolvedAt: '2026-12-02T08:00:00.000Z' }];
  fireEvent.click(screen.getByRole('button', { name: 'Resolved' }));
  expect(await screen.findByText('Content hidden')).toBeVisible();
  expect(http).toHaveBeenCalledWith('/api/admin/reports?state=RESOLVED&page=1&limit=10', expect.anything());
  expect(screen.getByRole('button', { name: 'Resolved' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByRole('button', { name: 'Delete content' })).toBeNull();
  fireEvent.change(screen.getByLabelText('Content type'), { target: { value: 'POST' } });
  await waitFor(() => expect(http).toHaveBeenCalledWith('/api/admin/reports?state=RESOLVED&targetType=POST&page=1&limit=10', expect.anything()));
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
  expect(await screen.findByRole('list', { name: 'Reports' })).toBeVisible();
});

it.each([
  ['Dismiss report', 'DISMISS'],
  ['Hide content', 'HIDE'],
  ['Delete content', 'DELETE'],
])('confirms "%s", sends %s and refreshes the list', async (action, resolution) => {
  mount();
  await choose(action, action);
  expect(await screen.findByText('No open reports')).toBeVisible();
  expect(patches()).toHaveLength(1);
  expect(patches()[0][0]).toBe('/api/admin/reports/report-1');
  expect(JSON.parse(String(patches()[0][1].body))).toEqual({ resolution });
});

it('sends nothing when the confirmation is cancelled', async () => {
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Delete content' }));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(patches()).toHaveLength(0);
});

it('explains an already resolved report and refreshes', async () => {
  patch = () => { rows = []; return Response.json({ statusCode: 409, message: 'Report is already resolved' }, { status: 409 }); };
  mount();
  await choose('Hide content', 'Hide content');
  expect(await screen.findByText(/already resolved/)).toBeVisible();
  expect(await screen.findByText('No open reports')).toBeVisible();
});

it('does not claim an outcome after a server error', async () => {
  patch = () => Response.json({ statusCode: 500, message: 'boom' }, { status: 500 });
  mount();
  await choose('Delete content', 'Delete content');
  expect(await screen.findByText(/may or may not have been resolved/)).toBeVisible();
  expect(screen.getByRole('list', { name: 'Reports' })).toBeVisible();
});
