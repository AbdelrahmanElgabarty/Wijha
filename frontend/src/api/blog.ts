import { api } from '@/lib/api';
import { withQuery } from './types';
import type { BodyOf, QueryOf, ResponseOf, Schema } from './types';

/** Blog endpoints (BLG-02, BLG-08, BLG-09). One function per endpoint, as in `referenceData.ts`. */

export type PostListRow = Schema<'PostListRowDto'>;
export type PostsPage = ResponseOf<'/api/posts'>;
export type PostsQuery = QueryOf<'/api/posts'>;
export type TagPostsPage = ResponseOf<'/api/tags/{tag}/posts'>;
export type TagPostsQuery = QueryOf<'/api/tags/{tag}/posts'>;

/** Backend limits (backend/src/blog/blog.constants.ts and common/constants.ts). */
export const POST_SEARCH_MAX_LENGTH = 100;
export const TAG_MAX_LENGTH = 30;

/** Published posts, optionally filtered by `tag` and searched with `q` (public). */
export const postsKey = (query?: PostsQuery) => withQuery('/api/posts', query);

/** Published posts with one tag (public). The backend trims and lower-cases the tag. */
export const tagPostsKey = (tag: string, query?: TagPostsQuery) =>
  withQuery(`/api/tags/${encodeURIComponent(tag)}/posts`, query);

export function listPosts(query?: PostsQuery, signal?: AbortSignal): Promise<PostsPage> {
  return api<PostsPage>(postsKey(query), { signal });
}

export function listPostsByTag(tag: string, query?: TagPostsQuery, signal?: AbortSignal): Promise<TagPostsPage> {
  return api<TagPostsPage>(tagPostsKey(tag, query), { signal });
}

/** One published post with its first page of comments (BLG-02, public). 404 for drafts and hidden posts. */
export type PostDetail = Schema<'PostDetailDto'>;
export type PostComment = Schema<'CommentResponseDto'>;
export const postDetailPath = (id: string) => `/api/posts/${encodeURIComponent(id)}`;

// BLG-05, BLG-06, BLG-07: likes and comments, used in the browser on the post page.

export type PostLike = Schema<'PostLikeResponseDto'>;

/** Backend limit (backend/src/common/constants.ts, contracts: comment max 500 chars). */
export const COMMENT_MAX_LENGTH = 500;
export const COMMENTS_PER_PAGE = 10;

/**
 * One page of a post's comments, oldest first, read from the public post endpoint so it works for guests too.
 * A signed-in reader's own hidden comments are included by the backend.
 */
export const postCommentsPageKey = (id: string, page: number) =>
  withQuery(postDetailPath(id), { page, limit: COMMENTS_PER_PAGE });

/** Whether the signed-in reader liked the post, and its like count (the cached post page cannot say). */
export const postLikeKey = (id: string) => `${postDetailPath(id)}/like`;

export function likePost(id: string): Promise<PostLike> {
  return api<PostLike>(postLikeKey(id), { method: 'POST' });
}

export function unlikePost(id: string): Promise<PostLike> {
  return api<PostLike>(postLikeKey(id), { method: 'DELETE' });
}

export function addComment(postId: string, body: string): Promise<PostComment> {
  return api<PostComment>(`${postDetailPath(postId)}/comments`, { method: 'POST', body: { body } });
}

export function editComment(commentId: string, body: string): Promise<PostComment> {
  return api<PostComment>(`/api/comments/${encodeURIComponent(commentId)}`, { method: 'PATCH', body: { body } });
}

export function deleteComment(commentId: string): Promise<void> {
  return api<void>(`/api/comments/${encodeURIComponent(commentId)}`, { method: 'DELETE' });
}

/** Site link to a post page and to a tag page. */
export const postHref = (id: string) => `/blog/${encodeURIComponent(id)}`;
export const tagHref = (tag: string) => `/blog/tag/${encodeURIComponent(tag)}`;
export const editPostHref = (id: string) => `/blog/${encodeURIComponent(id)}/edit`;
/** BLG-12: an author's public page. */
export const authorHref = (id: string) => `/authors/${encodeURIComponent(id)}`;

// BLG-01, BLG-03, BLG-04, BLG-10: writing and managing my own posts.

export type Post = Schema<'PostResponseDto'>;
export type PostStatus = Post['status'];
export type MyPostRow = Schema<'MyPostRowDto'>;
export type CreatePostBody = BodyOf<'/api/posts', 'post'>;
export type UpdatePostBody = BodyOf<'/api/posts/{id}', 'patch'>;

/** Backend limits (backend/src/blog/blog.constants.ts, common/constants.ts). */
export const POST_TITLE_MAX_LENGTH = 150;
export const POST_BODY_MAX_LENGTH = 10000;
export const POST_MAX_TAGS = 5;
export const POST_MAX_IMAGES = 5;

/** My posts, drafts and hidden posts included (paged with `usePaginated`). */
export const MY_POSTS_PATH = '/api/posts/mine';

/** One of my own posts, drafts included, for the editor. Someone else's post gives 404. */
export const myPostKey = (id: string) => `${MY_POSTS_PATH}/${encodeURIComponent(id)}`;

export function getMyPost(id: string, signal?: AbortSignal): Promise<Post> {
  return api<Post>(myPostKey(id), { signal });
}

export function createPost(body: CreatePostBody): Promise<Post> {
  return api<Post>('/api/posts', { method: 'POST', body });
}

export function updatePost(id: string, body: UpdatePostBody): Promise<Post> {
  return api<Post>(`/api/posts/${encodeURIComponent(id)}`, { method: 'PATCH', body });
}

/** BLG-04: deletes my own post with its comments, likes and images. Someone else's post is a 404. */
export function deletePost(id: string): Promise<void> {
  return api<void>(`/api/posts/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/** BLG-13 (bonus): the itinerary shown on a published post, while it is public. */
export type PostItinerary = NonNullable<PostDetail['itinerary']>;

/** BLG-13: attach one of my itineraries to my post, or remove it with null. */
export function attachItinerary(postId: string, itineraryId: string | null): Promise<Post> {
  return api<Post>(`/api/posts/${encodeURIComponent(postId)}/itinerary`, { method: 'PATCH', body: { itineraryId } });
}
