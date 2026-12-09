import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/app/globals.css', 'utf8').split('\r\n').join('\n');

/**
 * A signed-in traveller's header (site name, seven links, the bell, three account links, Logout and the theme button)
 * is wider than the 64rem page column, so it wrapped onto a second row at 1440 px (checked in a browser: it now stays
 * on one row, with the theme button on the first). jsdom has no layout, so this guards the rules that do it.
 */
describe('header layout on wide screens', () => {
  it('gives the header more room than the page column', () => {
    expect(css).toMatch(/@media \(min-width: 64rem\) \{\s*\.site-header-inner \{[^}]*max-width: 90rem/);
  });

  it('keeps the links compact enough to share the row with the site name and the theme button', () => {
    expect(css).toMatch(/@media \(min-width: 64rem\) \{[^@]*\.site-nav-link \{[^}]*padding: 0 var\(--space-2\)/);
  });
});
