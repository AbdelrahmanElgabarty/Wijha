'use server';

import { revalidatePath } from 'next/cache';

/** Post and user ids are MongoDB ObjectIds. Anyone can call a server action, so nothing else is accepted. */
const OBJECT_ID = /^[a-f0-9]{24}$/i;

/**
 * BLG-04: a deleted post must leave its cached (ISR) pages at once, not after the next 60-second refresh:
 * its own page then shows "Post not found" and the author page drops it. After an edit (row 33) the editor opens the
 * post page, which must show the new text at once. The list and tag pages are
 * rendered on every request, so they need nothing.
 */
export async function refreshPostPages(postId: string, authorId: string): Promise<void> {
  if (OBJECT_ID.test(postId)) revalidatePath(`/blog/${postId}`);
  if (OBJECT_ID.test(authorId)) revalidatePath(`/authors/${authorId}`);
}
