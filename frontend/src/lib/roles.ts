/**
 * ACC-04: the four roles (contracts section 5), where each lands after login, and which header links
 * each sees. This only decides what to show: the backend enforces roles on every request.
 */

export const ROLES = ['USER', 'ADMIN', 'AIRLINE_MODERATOR', 'HOTEL_MODERATOR'] as const;
export type Role = (typeof ROLES)[number];

/** ACC-11: the only page a user with a temporary password may use (besides logging out). */
export const FORCED_PASSWORD_PATH = '/change-password';

export interface NavLink {
  label: string;
  href: string;
}

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}

const HOME_PATHS: Record<Role, string> = {
  USER: '/',
  ADMIN: '/admin',
  AIRLINE_MODERATOR: '/airline',
  HOTEL_MODERATOR: '/hotel',
};

export function homePathFor(role: Role): string {
  return HOME_PATHS[role];
}

const HOME: NavLink = { label: 'Home', href: '/' };
const BLOG: NavLink = { label: 'Blog', href: '/blog' };
const TRAVEL: NavLink[] = [
  { label: 'Flights', href: '/flights' },
  { label: 'Hotels', href: '/hotels' },
  { label: 'Itineraries', href: '/itineraries' },
  { label: 'Explore', href: '/explore' },
];

const ROLE_LINKS: Record<Role, NavLink[]> = {
  USER: [HOME, ...TRAVEL, BLOG],
  ADMIN: [HOME, BLOG, { label: 'Admin', href: '/admin' }],
  AIRLINE_MODERATOR: [HOME, BLOG, { label: 'Airline', href: '/airline' }],
  HOTEL_MODERATOR: [HOME, BLOG, { label: 'Hotel', href: '/hotel' }],
};

/** Links for the main navigation. `null` is a guest. */
export function navLinksFor(role: Role | null): NavLink[] {
  return role ? ROLE_LINKS[role] : [HOME, ...TRAVEL, BLOG];
}

/**
 * Links next to Account for every signed-in role: favourites (BON-02) and one's own posts (BLG-03) have no role
 * restriction on the backend, so admins and moderators get them too.
 */
export const ACCOUNT_LINKS: NavLink[] = [
  { label: 'Favourites', href: '/favourites' },
  { label: 'My posts', href: '/blog/mine' },
  { label: 'Account', href: '/account' },
];

/** GEN-14: the account menu. A traveller's own bookings come first; the other roles do not book. */
export function accountLinksFor(role: Role): NavLink[] {
  return role === 'USER' ? [{ label: 'My bookings', href: '/bookings' }, ...ACCOUNT_LINKS] : ACCOUNT_LINKS;
}

/** While the session is still loading nothing role-specific is shown, only what every visitor can use. */
export const NEUTRAL_NAV_LINKS: NavLink[] = [HOME, BLOG];
