'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { NotificationBell } from '@/features/notifications/NotificationBell';
import { SITE_NAME } from '@/lib/brand';
import { accountLinksFor, FORCED_PASSWORD_PATH, NEUTRAL_NAV_LINKS, navLinksFor, type NavLink } from '@/lib/roles';
import { useAuth } from './AuthProvider';
import { LanguagePicker } from './LanguagePicker';
import { Logo } from './Logo';
import { ThemeSwitch } from './ThemeSwitch';
import { useToast } from './ToastProvider';
import { UserMenu } from './UserMenu';

const NAV_ID = 'primary-nav';

const guestLinks: NavLink[] = [
  { key: 'login', href: '/login' },
  { key: 'register', href: '/register' },
];

function isCurrent(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * GEN-14: the logo, the main destinations, and for a signed-in person the bell and the account menu (UserMenu).
 * Under 56.25rem the destinations sit behind a Menu button (aria-expanded / aria-controls) that closes on Escape and
 * when the route changes; the logo, bell and account menu stay in the bar.
 */
export function Header() {
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('nav');
  const pathname = usePathname();
  const router = useRouter();
  const toast = useToast();
  const { user, loading, logout } = useAuth();
  // Remember which page the menu was opened on: navigating elsewhere closes it without an effect.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpenOn(null);
        button.current?.focus();
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  async function onLogout() {
    try {
      await logout();
      router.push('/');
    } catch (error) {
      const { message, hint } = toFriendlyError(error);
      toast.error(message + ' ' + hint);
    }
  }

  function renderLinks(links: NavLink[]) {
    return links.map((link) => (
      <li key={link.href}>
        <Link
          className="site-nav-link"
          href={link.href}
          aria-current={isCurrent(pathname, link.href) ? 'page' : undefined}
        >
          {t(link.key)}
        </Link>
      </li>
    ));
  }

  const forced = !!user?.mustChangePassword;
  // Nothing role-specific until we know who this is; with a temporary password only the way out.
  const mainLinks: NavLink[] = loading ? NEUTRAL_NAV_LINKS : forced ? [] : navLinksFor(user?.role ?? null);

  const signedIn = !loading && !!user && !forced;

  return (
    <header className="site-header">
      <div className="site-header-inner">
        <Link className="site-logo" href="/" aria-label={t('logoHome', { site: SITE_NAME })}>
          <Logo />
        </Link>
        <div className="site-header-tools">
          <LanguagePicker />
          {/* Final test A9/A13: the theme switch is always in the bar, never inside the account menu. */}
          <ThemeSwitch />
          {signedIn ? (
            <>
              {/* GEN-01: the notification bell, for every signed-in role. */}
              <NotificationBell />
              <UserMenu name={user.name} links={accountLinksFor(user.role)} onLogout={() => void onLogout()} />
            </>
          ) : null}
          <button
            ref={button}
            type="button"
            className="btn btn-sm site-menu-button"
            aria-expanded={open}
            aria-controls={NAV_ID}
            onClick={() => setOpenOn(open ? null : pathname)}
          >
            <svg className="site-menu-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M4 6h16M4 12h16M4 18h16" />
            </svg>
            <span className="visually-hidden">{t('menu')}</span>
          </button>
        </div>
        <nav id={NAV_ID} aria-label={t('primary')} className={open ? 'site-nav site-nav-open' : 'site-nav'}>
          {mainLinks.length > 0 ? <ul className="site-nav-list">{renderLinks(mainLinks)}</ul> : null}
          {loading || signedIn ? null : (
            <ul className="site-nav-list site-nav-account">
              {user ? (
                <>
                  {renderLinks([{ key: 'changePassword', href: FORCED_PASSWORD_PATH }])}
                  <li>
                    <button type="button" className="site-nav-link site-nav-button" onClick={() => void onLogout()}>
                      {t('logout')}
                    </button>
                  </li>
                </>
              ) : (
                renderLinks(guestLinks)
              )}
            </ul>
          )}
          {/* On phones the bar has no room for the language picker, so it sits in the Menu (CSS shows one of the two). */}
          <div className="site-nav-language">
            <LanguagePicker placement="drawer" />
          </div>
        </nav>
      </div>
    </header>
  );
}
