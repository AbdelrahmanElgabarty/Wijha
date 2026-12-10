/**
 * ACC-04: which role may open which page, in one place. Used after login to decide whether `returnTo` (or a
 * remembered pending action) is a page this account can use, so a traveller is never sent to an admin page
 * that the previous account was on. The rules mirror the page gates (RequireRole and the airline / hotel area
 * layouts); access.test.ts checks that every RequireRole page agrees with them. Convenience only: the backend
 * enforces roles on every request.
 */
import type { Role } from './roles';

interface Rule {
  /** Matches the path without its query or hash. */
  test: (path: string) => boolean;
  roles: readonly Role[];
}

/** `/admin` and everything under it, but not `/administer`. */
const under = (prefix: string) => (path: string) => path === prefix || path.startsWith(`${prefix}/`);

const RULES: Rule[] = [
  { test: under('/admin'), roles: ['ADMIN'] },
  { test: under('/airline'), roles: ['AIRLINE_MODERATOR'] },
  // The hotel moderator area; `/hotels/...` (public search and hotel pages) is a different prefix.
  { test: under('/hotel'), roles: ['HOTEL_MODERATOR'] },
  // A traveller's own bookings, checkout and the booking forms (the backend books for role USER only).
  { test: under('/bookings'), roles: ['USER'] },
  { test: under('/checkout'), roles: ['USER'] },
  { test: (path) => /^\/(flights|hotels)\/[^/]+\/book(\/|$)/.test(path), roles: ['USER'] },
  // The itinerary planner pages are gated to USER today, although the backend itinerary routes accept any
  // signed-in role. Kept equal to the pages here so login never lands on "No access".
  { test: under('/itineraries'), roles: ['USER'] },
];

function pathOf(target: string): string {
  const path = target.split(/[?#]/)[0];
  return path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
}

/**
 * Whether a signed-in user with `role` may open `target` (a same-site path, possibly with a query).
 * Pages no rule names (home, search, hotel and flight pages, blog, explore, account, favourites,
 * notifications) are open to every role.
 */
export function canOpen(role: Role, target: string): boolean {
  const path = pathOf(target);
  const rule = RULES.find((candidate) => candidate.test(path));
  return rule ? rule.roles.includes(role) : true;
}
