import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { canOpen } from './access';
import { ROLES, homePathFor, type Role } from './roles';

describe('canOpen (ACC-04)', () => {
  it.each([
    ['/admin', ['ADMIN']],
    ['/admin/accounts', ['ADMIN']],
    ['/airline/flights/f1/bookings', ['AIRLINE_MODERATOR']],
    ['/hotel', ['HOTEL_MODERATOR']],
    ['/hotel/rooms/r1', ['HOTEL_MODERATOR']],
    ['/bookings', ['USER']],
    ['/bookings/flights/b1', ['USER']],
    ['/checkout/hotel/h1?x=1', ['USER']],
    ['/flights/f1/book?cabin=ECONOMY', ['USER']],
    ['/hotels/h1/book', ['USER']],
    ['/itineraries/new', ['USER']],
  ] as const)('%s is only for %j', (path, allowed) => {
    for (const role of ROLES) expect(canOpen(role, path)).toBe((allowed as readonly Role[]).includes(role));
  });

  it.each(['/', '/hotels', '/hotels/h1?checkIn=2027-01-01', '/flights/f1', '/blog/p1', '/explore', '/account', '/favourites', '/notifications', '/administer', '/hotels-guide'])(
    '%s is open to every role',
    (path) => {
      for (const role of ROLES) expect(canOpen(role, path)).toBe(true);
    },
  );

  it("every role may open its own home", () => {
    for (const role of ROLES) expect(canOpen(role, homePathFor(role))).toBe(true);
  });

  it('agrees with every page gated by RequireRole (the rules live in one place)', () => {
    const appDir = join(__dirname, '..', 'app', '[locale]');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/^(page|layout)\.tsx$/.test(name)) files.push(full);
      }
    };
    walk(appDir);
    let checked = 0;
    for (const file of files) {
      const match = /<RequireRole roles=\{\[([^\]]*)\]\}/.exec(readFileSync(file, 'utf8'));
      if (!match) continue;
      const allowed = match[1].split(',').map((r) => r.trim().replace(/'/g, '')).filter(Boolean);
      // app/[locale]/flights/[id]/book/page.tsx -> /flights/x/book
      const route =
        '/' +
        relative(appDir, file)
          .split(sep)
          .slice(0, -1)
          .map((part) => (part.startsWith('[') ? 'x' : part))
          .join('/');
      for (const role of ROLES) expect([route, role, canOpen(role, route)]).toEqual([route, role, allowed.includes(role)]);
      checked++;
    }
    expect(checked).toBeGreaterThan(20);
  });
});
