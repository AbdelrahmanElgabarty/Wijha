import type { Metadata } from 'next';
import { describe, expect, it } from 'vitest';

/**
 * GEN-16 (SCRUM-213): every public page with fixed metadata has its own title and description, so a search
 * result or a shared link says what the page is. Pages with generateMetadata (blog, tag, post, public
 * itinerary, author) are tested next to their page.
 */
const PAGES: Record<string, () => Promise<{ metadata: Metadata }>> = {
  '/flights': () => import('./flights/page'),
  '/flights/[id]': () => import('./flights/[id]/page'),
  '/flights/[id]/book': () => import('./flights/[id]/book/page'),
  '/hotels': () => import('./hotels/page'),
  '/hotels/[id]': () => import('./hotels/[id]/page'),
  '/hotels/[id]/book': () => import('./hotels/[id]/book/page'),
  '/explore': () => import('./explore/page'),
};

describe('public page metadata (GEN-16)', () => {
  it.each(Object.keys(PAGES))('%s has a title and a description', async (route) => {
    const { metadata } = await PAGES[route]();
    expect(metadata.title).toEqual(expect.stringMatching(/\S+ \| /));
    expect(metadata.description).toEqual(expect.any(String));
    expect((metadata.description as string).length).toBeGreaterThan(30);
    expect((metadata.description as string).length).toBeLessThanOrEqual(160);
  });

  it('gives each page a different description', async () => {
    const descriptions = await Promise.all(Object.values(PAGES).map(async (load) => (await load()).metadata.description));
    expect(new Set(descriptions).size).toBe(descriptions.length);
  });
});
