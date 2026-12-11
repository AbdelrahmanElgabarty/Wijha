'use client';

import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { useOwnAirline } from '../useOwnAirline';
import { AirlineDeactivatedBanner } from './AirlineDeactivated';
import styles from '../airline.module.css';

const pages = [
  { href: '/airline', label: 'Overview' },
  { href: '/airline/flights', label: 'My flights' },
  { href: '/airline/flights/new', label: 'New flight' },
  { href: '/airline/policies', label: 'Policies' },
  { href: '/airline/profile', label: 'Profile' },
];

/** Side navigation of the airline area (a row that scrolls sideways at 375 px) around every airline page. */
export function AirlineAreaShell({ children }: { children: ReactNode }) {
  const t = useTranslations('airlineAreaShell');
  const p = usePhrase();
  const pathname = usePathname();
  const { deactivated } = useOwnAirline();
  // The most specific link wins for nested flight pages.
  const current = [...pages].sort((a, b) => b.href.length - a.href.length).find(({ href }) => pathname === href || (href !== '/airline' && pathname.startsWith(`${href}/`)))?.href;
  return (
    <div className={styles.area}>
      <nav className={styles.navigation} aria-label={t('airlineManagement')}>
        <ul className={styles.navigationList}>
          {pages.map(({ href, label }) => (
            <li key={href}>
              {deactivated && href === '/airline/flights/new' ? (
                // B2: a deactivated airline cannot create flights, so the link is shown but not followable.
                <span className={`${styles.navigationLink} ${styles.navigationLinkDisabled}`} aria-disabled="true" title={t('yourAirlineIsDeactivated')}>
                  {p(label)}
                </span>
              ) : (
                <Link className={`${styles.navigationLink}${current === href ? ` ${styles.navigationLinkActive}` : ''}`} href={href} aria-current={current === href ? 'page' : undefined}>
                  {p(label)}
                </Link>
              )}
            </li>
          ))}
        </ul>
      </nav>
      <div className={styles.content}>
        {deactivated ? <AirlineDeactivatedBanner /> : null}
        {children}
      </div>
    </div>
  );
}
