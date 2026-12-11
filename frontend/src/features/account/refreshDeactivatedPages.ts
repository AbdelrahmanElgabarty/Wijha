'use server';

import { revalidatePath } from 'next/cache';

/**
 * ACC-12 (final test re-test of #355): the post and author pages are cached (ISR, 60 s), so after a traveller
 * deactivates their account their posts and author page stayed visible until the cache aged out, and then once
 * more for the visit that refreshed it. Deactivation now drops every cached post, author and public itinerary page
 * (it cannot know which ones are theirs without asking the backend, and the next visit reads them again anyway).
 */
export async function refreshDeactivatedPages(): Promise<void> {
  revalidatePath('/[locale]/blog/[slug]', 'page');
  revalidatePath('/[locale]/authors/[id]', 'page');
  revalidatePath('/[locale]/explore/[id]', 'page');
}
