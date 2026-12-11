import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PostDetail } from '@/api/blog';
import { swrDefaults } from '@/api/useApi';
import { ConfirmProvider } from '@/components/ConfirmProvider';
import { commentProblem } from './commentRules';
import { PostEngagement } from './PostEngagement';

const toast = { success: vi.fn(), error: vi.fn() };
const push = vi.fn();
let auth: { user: { id: string; role: string } | null; loading: boolean } = { user: null, loading: false };
vi.mock('@/components/ToastProvider', () => ({ useToast: () => toast }));
vi.mock('@/components/AuthProvider', () => ({ useAuth: () => auth }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
const refreshPostPages = vi.fn();
vi.mock('../delete/refreshPostPages', () => ({ refreshPostPages: (postId: string, authorId: string) => refreshPostPages(postId, authorId) }));

const json = (body: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(body), { status });
const comment = (id: string, authorId: string, body: string, over: object = {}) => ({
  id, postId: 'p1', author: { id: authorId, name: authorId === 'me' ? 'Me' : 'Ali' }, body,
  isHidden: false, createdAt: '2026-11-21T08:00:00.000Z', updatedAt: '2026-11-21T08:00:00.000Z', ...over,
});
const basePost: PostDetail = {
  id: 'p1', title: 'Three days in Cairo', author: { id: 'author', name: 'Mona' }, body: 'Text', tags: [], images: [],
  publishedAt: '2026-11-20T14:30:00.000Z', createdAt: '2026-11-19T10:00:00.000Z', likeCount: 1, commentCount: 2,
  comments: [comment('c1', 'other', 'Great tips!'), comment('c2', 'me', 'Thanks for sharing.')], itinerary: null,
} as PostDetail;

const fetchMock = vi.fn();
let likeState = { postId: 'p1', liked: false, likeCount: 1 };
let commentAnswer: (method: string, url: string, body: unknown) => Response;

beforeEach(() => {
  auth = { user: { id: 'me', role: 'USER' }, loading: false };
  push.mockReset();
  toast.success.mockReset();
  toast.error.mockReset();
  likeState = { postId: 'p1', liked: false, likeCount: 1 };
  commentAnswer = () => json({});
  fetchMock.mockReset();
  fetchMock.mockImplementation((url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(init.body as string) : undefined;
    if (url === '/api/posts/p1/like') {
      if (method === 'POST') likeState = { ...likeState, liked: true, likeCount: likeState.likeCount + (likeState.liked ? 0 : 1) };
      if (method === 'DELETE') likeState = { ...likeState, liked: false, likeCount: likeState.likeCount - (likeState.liked ? 1 : 0) };
      return Promise.resolve(json(likeState));
    }
    if (url.startsWith('/api/posts/p1?')) return Promise.resolve(json(basePost));
    return Promise.resolve(commentAnswer(method, url, body));
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const mount = (post: PostDetail = basePost) => render(
  <SWRConfig value={{ ...swrDefaults, provider: () => new Map(), dedupingInterval: 0 }}>
    <ConfirmProvider><PostEngagement post={post} /></ConfirmProvider>
  </SWRConfig>,
);
const calls = (method: string, url: string) => fetchMock.mock.calls.filter(([u, init]) => u === url && (init?.method ?? 'GET') === method);
const ownComment = () => screen.getByText('Thanks for sharing.').closest('li')!;
const othersComment = () => screen.getByText('Great tips!').closest('li')!;

describe('likes (BLG-06)', () => {
  it("loads the reader's own like state, then likes and unlikes with the real count", async () => {
    mount();
    const button = await screen.findByRole('button', { name: /Like · 1 like/ });
    await waitFor(() => expect(button).toBeEnabled());
    expect(button).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(button);
    expect(await screen.findByRole('button', { name: /Liked · 2 likes/ })).toHaveAttribute('aria-pressed', 'true');
    expect(calls('POST', '/api/posts/p1/like')).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: /Liked · 2 likes/ }));
    expect(await screen.findByRole('button', { name: /Like · 1 like/ })).toBeInTheDocument();
    expect(calls('DELETE', '/api/posts/p1/like')).toHaveLength(1);
  });

  it('shows a post the reader liked before as liked', async () => {
    likeState = { postId: 'p1', liked: true, likeCount: 5 };
    mount();
    expect(await screen.findByRole('button', { name: /Liked · 5 likes/ })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('comments (BLG-05, BLG-07)', () => {
  it('shows comments oldest first; own comments get Edit and Delete, others get Report', async () => {
    mount();
    const items = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(items.map((item) => item.querySelector('p:nth-of-type(2)')?.textContent)).toEqual(['Great tips!', 'Thanks for sharing.']);
    expect(within(ownComment()).getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    expect(within(ownComment()).queryByRole('button', { name: 'Report comment' })).toBeNull();
    expect(within(othersComment()).getByRole('button', { name: 'Report comment' })).toBeInTheDocument();
    expect(within(othersComment()).queryByRole('button', { name: 'Edit' })).toBeNull();
  });

  it('checks a comment before sending: not empty, at most 500 characters', async () => {
    expect(commentProblem('   ')).toBe('Write something before posting.');
    expect(commentProblem('x'.repeat(501))).toBe('Use at most 500 characters.');
    expect(commentProblem(' ok ')).toBeNull();
    mount();
    await userEvent.click(screen.getByRole('button', { name: 'Post comment' }));
    expect(screen.getByText('Write something before posting.')).toBeInTheDocument();
    expect(calls('POST', '/api/posts/p1/comments')).toHaveLength(0);
    expect(screen.getByLabelText('Add a comment')).toHaveAttribute('maxlength', '500');
  });

  it('adds a comment and clears the box', async () => {
    commentAnswer = () => json(comment('c3', 'me', 'Lovely trip'), 201);
    mount();
    await userEvent.type(screen.getByLabelText('Add a comment'), '  Lovely trip ');
    expect(screen.getByText('14/500 characters')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Post comment' }));
    await waitFor(() => expect(calls('POST', '/api/posts/p1/comments')).toHaveLength(1));
    expect(JSON.parse(calls('POST', '/api/posts/p1/comments')[0][1].body)).toEqual({ body: 'Lovely trip' });
    await waitFor(() => expect(screen.getByLabelText('Add a comment')).toHaveValue(''));
    expect(toast.success).toHaveBeenCalledWith('Comment posted.');
  });

  it('edits my own comment', async () => {
    commentAnswer = () => json(comment('c2', 'me', 'Thanks a lot!'));
    mount();
    await userEvent.click(within(ownComment()).getByRole('button', { name: 'Edit' }));
    const box = screen.getByLabelText('Edit your comment');
    expect(box).toHaveValue('Thanks for sharing.');
    await userEvent.clear(box);
    await userEvent.type(box, 'Thanks a lot!');
    await userEvent.click(screen.getByRole('button', { name: 'Save comment' }));
    await waitFor(() => expect(calls('PATCH', '/api/comments/c2')).toHaveLength(1));
    expect(JSON.parse(calls('PATCH', '/api/comments/c2')[0][1].body)).toEqual({ body: 'Thanks a lot!' });
    expect(toast.success).toHaveBeenCalledWith('Comment updated.');
  });

  it('explains when a moderator hid the comment being edited (409)', async () => {
    commentAnswer = () => json({ statusCode: 409, message: 'Comment is hidden' }, 409);
    mount();
    await userEvent.click(within(ownComment()).getByRole('button', { name: 'Edit' }));
    await userEvent.type(screen.getByLabelText('Edit your comment'), '!');
    await userEvent.click(screen.getByRole('button', { name: 'Save comment' }));
    expect(await screen.findByText('A moderator hid this comment, so it can no longer be edited.')).toBeInTheDocument();
  });

  it('asks before deleting my comment; cancelling sends nothing, confirming deletes it', async () => {
    commentAnswer = () => json(null, 204);
    mount();
    await userEvent.click(within(ownComment()).getByRole('button', { name: 'Delete' }));
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
    expect(calls('DELETE', '/api/comments/c2')).toHaveLength(0);

    await userEvent.click(within(ownComment()).getByRole('button', { name: 'Delete' }));
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete comment' }));
    await waitFor(() => expect(calls('DELETE', '/api/comments/c2')).toHaveLength(1));
    expect(toast.success).toHaveBeenCalledWith('Comment deleted.');
  });
});

describe('report (GEN-09) and guests (ACC-10)', () => {
  it('opens the report dialog for a post and for a comment', async () => {
    mount();
    await userEvent.click(screen.getByRole('button', { name: 'Report post' }));
    expect(screen.getByRole('dialog', { name: 'Report this post' })).toBeInTheDocument();
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    await userEvent.click(within(othersComment()).getByRole('button', { name: 'Report comment' }));
    expect(screen.getByRole('dialog', { name: 'Report this comment' })).toBeInTheDocument();
  });

  it("does not offer to report the reader's own post", () => {
    auth = { user: { id: 'author', role: 'USER' }, loading: false };
    mount();
    expect(screen.queryByRole('button', { name: 'Report post' })).toBeNull();
  });

  it('sends a guest to log in for like and report, and links to login instead of the comment box', async () => {
    auth = { user: null, loading: false };
    window.history.pushState({}, '', '/blog/p1');
    mount();
    expect(screen.queryByLabelText('Add a comment')).toBeNull();
    expect(screen.getByRole('link', { name: 'Log in to comment' })).toHaveAttribute('href', '/login?returnTo=%2Fblog%2Fp1');
    await userEvent.click(screen.getByRole('button', { name: /Like · 1 like/ }));
    expect(push).toHaveBeenCalledWith('/login?returnTo=%2Fblog%2Fp1');
    await userEvent.click(screen.getByRole('button', { name: 'Report post' }));
    expect(push).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(calls('GET', '/api/posts/p1/like')).toHaveLength(0);
  });
});

describe('admin delete (GEN-10, row 30)', () => {
  beforeEach(() => {
    auth = { user: { id: 'admin', role: 'ADMIN' }, loading: false };
    refreshPostPages.mockReset();
    commentAnswer = () => json(null, 204);
  });

  it('offers an admin Delete instead of Report on the post and on comments; other roles do not see it', () => {
    mount();
    expect(screen.getByRole('button', { name: 'Delete post (admin)' })).toBeVisible();
    expect(within(othersComment()).getByRole('button', { name: 'Delete comment (admin)' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Report post' })).toBeNull();
  });

  it('asks first, then deletes the post, refreshes its cached pages and opens the blog', async () => {
    mount();
    await userEvent.click(screen.getByRole('button', { name: 'Delete post (admin)' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Delete this post as admin?');
    expect(dialog).toHaveTextContent('“Three days in Cairo”: The post is deleted for everyone');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(calls('DELETE', '/api/admin/content/POST/p1')).toHaveLength(0);

    await userEvent.click(screen.getByRole('button', { name: 'Delete post (admin)' }));
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete post' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/blog'));
    expect(calls('DELETE', '/api/admin/content/POST/p1')).toHaveLength(1);
    expect(refreshPostPages).toHaveBeenCalledWith('p1', 'author');
    expect(toast.success).toHaveBeenCalledWith('The post was deleted.');
  });

  it('deletes another reader\'s comment after confirming', async () => {
    mount();
    await userEvent.click(within(othersComment()).getByRole('button', { name: 'Delete comment (admin)' }));
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete comment' }));
    await waitFor(() => expect(calls('DELETE', '/api/admin/content/COMMENT/c1')).toHaveLength(1));
    expect(toast.success).toHaveBeenCalledWith('The comment was deleted.');
  });
});

describe('admin hide (GEN-10 direct hide)', () => {
  beforeEach(() => {
    auth = { user: { id: 'admin', role: 'ADMIN' }, loading: false };
    refreshPostPages.mockReset();
    commentAnswer = () => json(null, 204);
  });

  it('hides the post after confirming, refreshes its cached pages and opens the blog', async () => {
    mount();
    await userEvent.click(screen.getByRole('button', { name: 'Hide post (admin)' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Hide this post as admin?');
    expect(dialog).toHaveTextContent('Nothing is deleted');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Hide post' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/blog'));
    expect(calls('POST', '/api/admin/content/POST/p1/hide')).toHaveLength(1);
    expect(calls('DELETE', '/api/admin/content/POST/p1')).toHaveLength(0);
    expect(refreshPostPages).toHaveBeenCalledWith('p1', 'author');
    expect(toast.success).toHaveBeenCalledWith('The post is now hidden.');
  });

  it("hides another reader's comment; a hidden comment shows a badge and no Hide button", async () => {
    mount({ ...basePost, comments: [comment('c1', 'other', 'Great tips!'), comment('c2', 'me', 'Thanks for sharing.', { isHidden: true })] });
    expect(within(ownComment()).getByText('Hidden by an admin')).toBeVisible();
    expect(within(ownComment()).queryByRole('button', { name: 'Hide comment (admin)' })).toBeNull();
    expect(within(othersComment()).queryByText('Hidden by an admin')).toBeNull();

    await userEvent.click(within(othersComment()).getByRole('button', { name: 'Hide comment (admin)' }));
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Hide comment' }));
    await waitFor(() => expect(calls('POST', '/api/admin/content/COMMENT/c1/hide')).toHaveLength(1));
    expect(toast.success).toHaveBeenCalledWith('The comment is now hidden.');
  });

  it('shows no Hide button to a reader', () => {
    auth = { user: { id: 'me', role: 'USER' }, loading: false };
    mount();
    expect(screen.queryByRole('button', { name: /^Hide / })).toBeNull();
  });
});
