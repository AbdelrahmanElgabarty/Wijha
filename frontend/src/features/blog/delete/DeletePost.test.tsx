import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PostDetail } from '@/api/blog';
import { PostEngagement } from '../engagement/PostEngagement';
import { MyPosts } from '../MyPosts';
import { apiError, json, mountWithProviders, page } from '../testing';

const toast = { success: vi.fn(), error: vi.fn() };
const push = vi.fn();
const refreshPostPages = vi.fn();
let auth: { user: { id: string; role: string } | null; loading: boolean };
vi.mock('@/components/ToastProvider', () => ({ useToast: () => toast }));
vi.mock('@/components/AuthProvider', () => ({ useAuth: () => auth }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace: vi.fn() }) }));
vi.mock('./refreshPostPages', () => ({ refreshPostPages: (postId: string, authorId: string) => refreshPostPages(postId, authorId) }));

const row = (id: string, title: string) => ({
  id, title, status: 'PUBLISHED', isHidden: false, publishedAt: '2026-11-22T08:00:00.000Z',
  createdAt: '2026-11-20T10:00:00.000Z', likeCount: 0, commentCount: 0,
});
const post = {
  id: 'p1', title: 'Three days in Cairo', author: { id: 'me', name: 'Mona' }, body: 'Text', tags: [], images: [],
  publishedAt: '2026-11-20T14:30:00.000Z', createdAt: '2026-11-19T10:00:00.000Z', likeCount: 0, commentCount: 0,
  comments: [], itinerary: null,
} as unknown as PostDetail;

const fetchMock = vi.fn();
let rows: ReturnType<typeof row>[];
let deleteAnswers: Array<() => Response>;
const deletes = () => fetchMock.mock.calls.filter(([, init]) => init?.method === 'DELETE');

beforeEach(() => {
  auth = { user: { id: 'me', role: 'USER' }, loading: false };
  push.mockReset();
  toast.success.mockReset();
  refreshPostPages.mockReset();
  refreshPostPages.mockResolvedValue(undefined);
  rows = [row('p1', 'Three days in Cairo'), row('p2', 'Nile cruise')];
  deleteAnswers = [];
  fetchMock.mockReset();
  fetchMock.mockImplementation((url: string, init?: RequestInit) => {
    if (init?.method === 'DELETE') {
      const answer = deleteAnswers.shift();
      if (answer) return Promise.resolve(answer());
      rows = rows.filter((item) => `/api/posts/${item.id}` !== url);
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    if (url.startsWith('/api/posts/mine')) return Promise.resolve(json(page(rows)));
    if (url.endsWith('/like')) return Promise.resolve(json({ postId: 'p1', liked: false, likeCount: 0 }));
    return Promise.resolve(json(page([])));
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const confirmDialog = () => screen.findByRole('alertdialog');

describe('Delete a post from My posts (BLG-04)', () => {
  it('asks first in a destructive confirm dialog, and Cancel deletes nothing', async () => {
    mountWithProviders(<MyPosts />);
    await userEvent.click(await screen.findByRole('button', { name: 'Delete "Three days in Cairo"' }));
    const dialog = await confirmDialog();
    expect(dialog).toHaveTextContent('Delete this post?');
    expect(dialog).toHaveTextContent('"Three days in Cairo" is deleted for good, with its comments, likes and images.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(deletes()).toHaveLength(0);
    expect(screen.getByRole('link', { name: 'Three days in Cairo' })).toBeInTheDocument();
  });

  it('deletes with DELETE /api/posts/:id, shows a toast, refreshes the cached pages and drops the row', async () => {
    mountWithProviders(<MyPosts />);
    await userEvent.click(await screen.findByRole('button', { name: 'Delete "Three days in Cairo"' }));
    await userEvent.click(within(await confirmDialog()).getByRole('button', { name: 'Delete post' }));
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Three days in Cairo' })).toBeNull());
    expect(deletes()).toHaveLength(1);
    expect(deletes()[0][0]).toBe('/api/posts/p1');
    expect(toast.success).toHaveBeenCalledWith('Post deleted.');
    expect(refreshPostPages).toHaveBeenCalledWith('p1', 'me');
    expect(screen.getByRole('link', { name: 'Nile cruise' })).toBeInTheDocument();
  });

  it('shows a failure with Retry, which deletes the same post without asking again', async () => {
    deleteAnswers = [() => apiError(500, 'Internal server error')];
    mountWithProviders(<MyPosts />);
    await userEvent.click(await screen.findByRole('button', { name: 'Delete "Nile cruise"' }));
    await userEvent.click(within(await confirmDialog()).getByRole('button', { name: 'Delete post' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not delete "Nile cruise"');
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'Nile cruise' })).toBeInTheDocument();
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Nile cruise' })).toBeNull());
    expect(deletes().map(([url]) => url)).toEqual(['/api/posts/p2', '/api/posts/p2']);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(toast.success).toHaveBeenCalledWith('Post deleted.');
  });
});

describe('Delete my post from its page (BLG-04)', () => {
  it('lets the author delete it and then goes to My posts', async () => {
    mountWithProviders(<PostEngagement post={post} />);
    await userEvent.click(screen.getByRole('button', { name: 'Delete post' }));
    await userEvent.click(within(await confirmDialog()).getByRole('button', { name: 'Delete post' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/blog/mine'));
    expect(deletes()[0][0]).toBe('/api/posts/p1');
    expect(toast.success).toHaveBeenCalledWith('Post deleted.');
    expect(refreshPostPages).toHaveBeenCalledWith('p1', 'me');
  });

  it('never shows Edit or Delete to another user or a guest', () => {
    auth = { user: { id: 'someone-else', role: 'USER' }, loading: false };
    const { unmount } = mountWithProviders(<PostEngagement post={post} />);
    expect(screen.queryByRole('button', { name: 'Delete post' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Edit post' })).toBeNull();
    unmount();
    auth = { user: null, loading: false };
    mountWithProviders(<PostEngagement post={post} />);
    expect(screen.queryByRole('button', { name: 'Delete post' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Edit post' })).toBeNull();
  });

  it('row 32: shows the author an Edit button that opens the editor', () => {
    mountWithProviders(<PostEngagement post={post} />);
    expect(screen.getByRole('link', { name: 'Edit post' })).toHaveAttribute('href', '/blog/p1/edit');
  });
});
