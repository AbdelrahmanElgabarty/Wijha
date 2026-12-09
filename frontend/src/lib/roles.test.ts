import { describe, expect, it } from 'vitest';
import { messagesFor } from '@/i18n/messages';
import { accountLinksFor, FORCED_PASSWORD_PATH, homePathFor, isRole, navLinksFor, type Role } from './roles';

const english = messagesFor('en').nav;
const labels = (role: Role | null) => navLinksFor(role).map((l) => english[l.key]);

describe('homePathFor (ACC-04)', () => {
  it.each([
    ['USER', '/'],
    ['ADMIN', '/admin'],
    ['AIRLINE_MODERATOR', '/airline'],
    ['HOTEL_MODERATOR', '/hotel'],
  ] as const)('%s lands on %s', (role, path) => {
    expect(homePathFor(role)).toBe(path);
  });
});

describe('isRole', () => {
  it('accepts the four roles only', () => {
    expect(isRole('ADMIN')).toBe(true);
    expect(isRole('SUPERUSER')).toBe(false);
    expect(isRole(undefined)).toBe(false);
  });
});

describe('navLinksFor (ACC-04)', () => {
  it('a guest sees the public destinations', () => {
    expect(labels(null)).toEqual(['Home', 'Flights', 'Hotels', 'Itineraries', 'Explore', 'Blog']);
  });

  it('a USER gets the travel links in the bar and My bookings first in the account menu (GEN-14)', () => {
    expect(labels('USER')).toEqual(['Home', 'Flights', 'Hotels', 'Itineraries', 'Explore', 'Blog']);
    expect(accountLinksFor('USER').map((l) => english[l.key])).toEqual(['My bookings', 'Favourites', 'My posts', 'Account']);
    expect(accountLinksFor('USER')[0].href).toBe('/bookings');
  });

  it.each(['ADMIN', 'AIRLINE_MODERATOR', 'HOTEL_MODERATOR'] as const)('%s has no My bookings in the account menu', (role) => {
    expect(accountLinksFor(role).map((l) => english[l.key])).toEqual(['Favourites', 'My posts', 'Account']);
  });

  it.each([
    ['ADMIN', 'Admin', '/admin'],
    ['AIRLINE_MODERATOR', 'Airline', '/airline'],
    ['HOTEL_MODERATOR', 'Hotel', '/hotel'],
  ] as const)('%s sees Home, Blog and their own area only', (role, label, href) => {
    expect(labels(role)).toEqual(['Home', 'Blog', label]);
    expect(navLinksFor(role).find((l) => english[l.key] === label)?.href).toBe(href);
  });

  it('everyone sees Blog', () => {
    for (const role of [null, 'USER', 'ADMIN', 'AIRLINE_MODERATOR', 'HOTEL_MODERATOR'] as const) {
      expect(labels(role)).toContain('Blog');
    }
  });

  it('the forced password path is /change-password', () => {
    expect(FORCED_PASSWORD_PATH).toBe('/change-password');
  });
});
