'use client';

import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { siteNameFor } from '@/lib/brand';
import type { NavLink } from '@/lib/roles';

const FOOTER_LINKS: NavLink[] = [
  { key: 'flights', href: '/flights' },
  { key: 'hotels', href: '/hotels' },
  { key: 'exploreItineraries', href: '/explore' },
  { key: 'blog', href: '/blog' },
  { key: 'myBookings', href: '/bookings' },
  { key: 'account', href: '/account' },
];

/** GEN-14: the site footer with the main destinations, so every page ends with a way on. */
export function Footer() {
  const t = useTranslations('nav');
  const tf = useTranslations('footer');
  const locale = useLocale();
  return (
    <footer className="site-footer">
      <div className="site-footer-inner">
        <nav aria-label={t('footer')}>
          <ul className="site-footer-links">
            {FOOTER_LINKS.map((link) => (
              <li key={link.href}>
                <Link href={link.href}>{t(link.key)}</Link>
              </li>
            ))}
          </ul>
        </nav>
        <p>{tf('copyright', { year: new Date().getFullYear(), site: siteNameFor(locale) })}</p>
      </div>
    </footer>
  );
}
