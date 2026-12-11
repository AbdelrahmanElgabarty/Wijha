import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Header } from './Header';
import { SkipLink } from './SkipLink';
import { setTestLocale } from '@/test/intl';

let pathname = '/';
const push = vi.fn();
const logout = vi.fn();
const toastError = vi.fn();
let auth: { user: { id: string; name: string; role?: string; mustChangePassword?: boolean } | null; loading: boolean; logout: () => Promise<void> } = {
  user: null,
  loading: false,
  logout,
};
vi.mock('next/navigation', () => ({ usePathname: () => pathname, useRouter: () => ({ push }) }));
vi.mock('./AuthProvider', () => ({ useAuth: () => auth }));
vi.mock('./ToastProvider', () => ({ useToast: () => ({ error: toastError }) }));

/** GEN-14: the signed-in person's own links and Logout sit behind the account menu button. */
async function openAccountMenu() {
  await userEvent.click(screen.getByRole('button', { name: /account menu/ }));
}

beforeEach(() => {
  pathname = '/';
  push.mockReset();
  logout.mockReset();
  logout.mockResolvedValue(undefined);
  toastError.mockReset();
  auth = { user: null, loading: false, logout };
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify({ unreadCount: 0 }), { status: 200 }))));
});

describe('SkipLink (GEN-14)', () => {
  it('is the first focusable element and targets the main content', async () => {
    render(
      <>
        <SkipLink />
        <Header />
        <main id="main-content" tabIndex={-1}>
          content
        </main>
      </>,
    );
    await userEvent.tab();
    const skip = screen.getByRole('link', { name: 'Skip to main content' });
    expect(skip).toHaveFocus();
    expect(skip).toHaveAttribute('href', '#main-content');
  });
});

describe('Header (GEN-14)', () => {
  it('has a banner with the logo linking home and a labelled primary nav', () => {
    render(<Header />);
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Wijha, home' })).toHaveAttribute('href', '/');
    // One bilingual logo, the same in every language.
    expect(screen.getByRole('img', { name: 'Wijha وجهة' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Primary' })).toBeInTheDocument();
  });

  it('lists every primary destination and the sign-in links', () => {
    render(<Header />);
    const expected: Record<string, string> = {
      Home: '/',
      Flights: '/flights',
      Hotels: '/hotels',
      Itineraries: '/itineraries',
      Blog: '/blog',
      Login: '/login',
      Register: '/register',
    };
    for (const [name, href] of Object.entries(expected)) {
      expect(screen.getByRole('link', { name })).toHaveAttribute('href', href);
    }
  });

  it('marks only the current page with aria-current="page"', () => {
    pathname = '/hotels';
    render(<Header />);
    expect(screen.getByRole('link', { name: 'Hotels' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
    expect(screen.getAllByRole('link').filter((l) => l.getAttribute('aria-current') === 'page')).toHaveLength(1);
  });

  it('keeps a section highlighted on its sub-pages, and Home only on "/"', () => {
    pathname = '/blog/posts/123';
    render(<Header />);
    expect(screen.getByRole('link', { name: 'Blog' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
  });

  it('highlights Home on the home page', () => {
    render(<Header />);
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
  });

  it('does not mistake /flightsX for /flights', () => {
    pathname = '/flightsX';
    render(<Header />);
    expect(screen.getByRole('link', { name: 'Flights' })).not.toHaveAttribute('aria-current');
  });

  describe('account links (ACC-10)', () => {
    it('shows Login and Register to a guest, and no Account or Logout', () => {
      render(<Header />);
      expect(screen.getByRole('link', { name: 'Login' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Register' })).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Account' })).toBeNull();
      expect(screen.queryByRole('link', { name: /Notifications/ })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Logout' })).toBeNull();
    });

    it('shows Account and Logout to a logged-in user, and no Login or Register', async () => {
      auth = { user: { id: 'u1', name: 'Ziad' }, loading: false, logout };
      render(<Header />);
      await openAccountMenu();
      expect(screen.getByRole('link', { name: 'Account' })).toHaveAttribute('href', '/account');
      expect(screen.getByRole('link', { name: 'Notifications' })).toHaveAttribute('href', '/notifications');
      expect(screen.getByRole('link', { name: 'Favourites' })).toHaveAttribute('href', '/favourites');
      expect(screen.getByRole('link', { name: 'My posts' })).toHaveAttribute('href', '/blog/mine');
      expect(screen.getByRole('button', { name: 'Logout' })).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Login' })).toBeNull();
      expect(screen.queryByRole('link', { name: 'Register' })).toBeNull();
    });

    it('shows neither set while the session is still being checked (no flash of Login)', () => {
      auth = { user: null, loading: true, logout };
      render(<Header />);
      expect(screen.queryByRole('link', { name: 'Login' })).toBeNull();
      expect(screen.queryByRole('link', { name: 'Register' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Logout' })).toBeNull();
    });

    it('Logout logs out and goes home', async () => {
      auth = { user: { id: 'u1', name: 'Ziad' }, loading: false, logout };
      render(<Header />);
      await openAccountMenu();
      await userEvent.click(screen.getByRole('button', { name: 'Logout' }));
      expect(logout).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(push).toHaveBeenCalledWith('/'));
    });

    it('if logout fails it says so and stays put', async () => {
      logout.mockRejectedValue(new TypeError('offline'));
      auth = { user: { id: 'u1', name: 'Ziad' }, loading: false, logout };
      render(<Header />);
      await openAccountMenu();
      await userEvent.click(screen.getByRole('button', { name: 'Logout' }));
      await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
      expect(toastError.mock.calls[0][0]).toMatch(/couldn.t reach the server/i);
      expect(push).not.toHaveBeenCalled();
    });
  });

  describe('role-aware links (ACC-04)', () => {
    const as = (role: string, extra: object = {}) => {
      auth = { user: { id: 'u1', name: 'X', role, ...extra }, loading: false, logout };
    };
    const linkNames = () =>
      within(screen.getByRole('navigation', { name: 'Primary' }))
        .getAllByRole('link')
        .map((l) => l.textContent);

    it('a USER sees the travel links, and My bookings in the account menu, no area links', async () => {
      as('USER');
      render(<Header />);
      expect(linkNames()).toEqual(['Home', 'Flights', 'Hotels', 'Itineraries', 'Explore', 'Blog']);
      await openAccountMenu();
      expect(screen.getByRole('link', { name: 'My bookings' })).toHaveAttribute('href', '/bookings');
      expect(screen.getByRole('link', { name: 'Flights' })).toBeInTheDocument();
      for (const name of ['Admin', 'Airline', 'Hotel']) expect(screen.queryByRole('link', { name })).toBeNull();
    });

    it.each([
      ['ADMIN', 'Admin', '/admin'],
      ['AIRLINE_MODERATOR', 'Airline', '/airline'],
      ['HOTEL_MODERATOR', 'Hotel', '/hotel'],
    ])('%s sees their own area link and Blog, not the traveller links', async (role, label, href) => {
      as(role);
      render(<Header />);
      await openAccountMenu();
      expect(screen.getByRole('link', { name: label })).toHaveAttribute('href', href);
      expect(screen.getByRole('link', { name: 'Blog' })).toBeInTheDocument();
      for (const name of ['Flights', 'Itineraries', 'My bookings']) expect(screen.queryByRole('link', { name })).toBeNull();
      expect(screen.getByRole('link', { name: 'Account' })).toBeInTheDocument();
    });

    it('highlights the current area page', () => {
      as('ADMIN');
      pathname = '/admin';
      render(<Header />);
      expect(screen.getByRole('link', { name: 'Admin' })).toHaveAttribute('aria-current', 'page');
    });

    it('while the session loads shows only Home and Blog, nothing role-specific', () => {
      auth = { user: null, loading: true, logout };
      render(<Header />);
      expect(linkNames()).toEqual(['Home', 'Blog']);
    });
  });

  describe('forced password change (ACC-11)', () => {
    it('shows only Change password and Logout', async () => {
      auth = { user: { id: 'u1', name: 'X', role: 'USER', mustChangePassword: true }, loading: false, logout };
      render(<Header />);
      const nav = screen.getByRole('navigation', { name: 'Primary' });
      expect(within(nav).getAllByRole('link').map((l) => l.textContent)).toEqual(['Change password']);
      expect(screen.getByRole('link', { name: 'Change password' })).toHaveAttribute('href', '/change-password');
      expect(screen.getByRole('button', { name: 'Logout' })).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Account' })).toBeNull();
    });
  });

  describe('account menu (GEN-14)', () => {
    const signIn = (name = 'Ziad Hassan', role = 'USER') => {
      auth = { user: { id: 'u1', name, role }, loading: false, logout };
    };

    it('shows the first name and initials, and starts closed', () => {
      signIn();
      render(<Header />);
      const button = screen.getByRole('button', { name: 'Ziad, account menu' });
      expect(button).toHaveTextContent('ZH');
      expect(button).toHaveTextContent('Ziad');
      expect(button).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByRole('link', { name: 'Account' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Logout' })).toBeNull();
    });

    it('holds the own pages and Logout, in that order; the theme switch is in the bar (final test A9/A13)', async () => {
      signIn();
      render(<Header />);
      await openAccountMenu();
      const menu = document.getElementById(
        screen.getByRole('button', { name: /account menu/ }).getAttribute('aria-controls')!,
      )!;
      expect(within(menu).getAllByRole('link').map((l) => l.textContent)).toEqual([
        'My bookings',
        'Favourites',
        'My posts',
        'Account',
      ]);
      expect(within(menu).queryByRole('button', { name: /^Theme:/ })).toBeNull();
      expect(within(menu).getByRole('button', { name: 'Logout' })).toBeInTheDocument();
      // Exactly one theme switch, and it sits in the bar outside the menu.
      const themes = screen.getAllByRole('button', { name: /^Theme:/ });
      expect(themes).toHaveLength(1);
      expect(menu.contains(themes[0])).toBe(false);
    });

    it('closes on Escape and returns focus to its button', async () => {
      signIn();
      render(<Header />);
      await openAccountMenu();
      const button = screen.getByRole('button', { name: /account menu/ });
      expect(button).toHaveAttribute('aria-expanded', 'true');
      await userEvent.keyboard('{Escape}');
      expect(button).toHaveAttribute('aria-expanded', 'false');
      expect(button).toHaveFocus();
    });

    it('closes on a click outside it', async () => {
      signIn();
      render(<Header />);
      await openAccountMenu();
      await userEvent.click(screen.getByRole('banner'));
      expect(screen.getByRole('button', { name: /account menu/ })).toHaveAttribute('aria-expanded', 'false');
    });

    it('closes when the route changes', async () => {
      signIn();
      const { rerender } = render(<Header />);
      await openAccountMenu();
      pathname = '/flights';
      rerender(<Header />);
      expect(screen.getByRole('button', { name: /account menu/ })).toHaveAttribute('aria-expanded', 'false');
    });

    it('a guest has no account menu but keeps the theme switch in the bar', () => {
      render(<Header />);
      expect(screen.queryByRole('button', { name: /account menu/ })).toBeNull();
      expect(screen.getByRole('button', { name: /^Theme:/ })).toBeInTheDocument();
    });
  });

  describe('in Arabic (GEN language phase 1)', () => {
    it('keeps the one bilingual logo and translates the logo link, bell, account menu and its links', async () => {
      setTestLocale('ar');
      auth = { user: { id: 'u1', name: 'Ziad Hassan', role: 'USER' }, loading: false, logout };
      render(<Header />);
      expect(screen.getByRole('img', { name: 'Wijha وجهة' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Wijha، الصفحة الرئيسية' })).toHaveAttribute('href', '/');
      expect(await screen.findByRole('link', { name: 'الإشعارات' })).toHaveAttribute('href', '/notifications');
      await userEvent.click(screen.getByRole('button', { name: 'Ziad، قائمة الحساب' }));
      expect(screen.getByRole('link', { name: 'حجوزاتي' })).toHaveAttribute('href', '/bookings');
      expect(screen.getByRole('button', { name: 'تسجيل الخروج' })).toBeInTheDocument();
    });
  });

  describe('mobile menu', () => {
    it('starts closed with a button wired to the nav', () => {
      render(<Header />);
      const button = screen.getByRole('button', { name: 'Menu' });
      expect(button).toHaveAttribute('aria-expanded', 'false');
      const nav = screen.getByRole('navigation', { name: 'Primary' });
      expect(button).toHaveAttribute('aria-controls', nav.id);
      expect(nav).not.toHaveClass('site-nav-open');
    });

    it('opens and closes with the button', async () => {
      const user = userEvent.setup();
      render(<Header />);
      const button = screen.getByRole('button', { name: 'Menu' });
      const nav = screen.getByRole('navigation', { name: 'Primary' });

      await user.click(button);
      expect(button).toHaveAttribute('aria-expanded', 'true');
      expect(nav).toHaveClass('site-nav-open');

      await user.click(button);
      expect(button).toHaveAttribute('aria-expanded', 'false');
      expect(nav).not.toHaveClass('site-nav-open');
    });

    it('closes on Escape and returns focus to the button', async () => {
      const user = userEvent.setup();
      render(<Header />);
      const button = screen.getByRole('button', { name: 'Menu' });
      await user.click(button);
      await user.keyboard('{Escape}');
      expect(button).toHaveAttribute('aria-expanded', 'false');
      expect(button).toHaveFocus();
    });

    it('closes when the route changes', async () => {
      const user = userEvent.setup();
      const { rerender } = render(<Header />);
      const button = screen.getByRole('button', { name: 'Menu' });
      await user.click(button);
      expect(button).toHaveAttribute('aria-expanded', 'true');

      pathname = '/flights';
      rerender(<Header />);
      expect(button).toHaveAttribute('aria-expanded', 'false');
    });
  });
});
