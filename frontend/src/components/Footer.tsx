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

/** The team, most commits first. Names are not translated; `github` is the profile username (optional). */
const CONTRIBUTORS: { name: string; github?: string }[] = [
  { name: 'Ahmed Sanad', github: 'Sanad-Manga' },
  { name: 'Ziad Mohamed', github: 'ziadmohsen06' },
  { name: 'Abdelrahman Elgabarty', github: 'AbdelrahmanElgabarty' },
  { name: 'Abdulrahman Mohamed', github: 'AbdulrahmanMohamad17005797' },
  { name: 'Yassin Ahmad', github: 'yassinyahya' },
  { name: 'Yusuf Eser', github: 'YusufUgurhan' },
  { name: 'Mohamed Walid', github: 'MohamedWalid16006402' },
  { name: 'Hessain ElRefaey', github: 'Hussein-Elrefaey' },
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
        <section aria-label={tf('contributors')} className="site-footer-contributors">
          <h2>{tf('contributors')}</h2>
          <ul>
            {CONTRIBUTORS.map((person) => (
              <li key={person.name}>
                {person.github ? (
                  <a href={`https://github.com/${person.github}`} target="_blank" rel="noopener noreferrer">
                    {person.name}
                  </a>
                ) : (
                  person.name
                )}
              </li>
            ))}
          </ul>
        </section>
        <p>{tf('copyright', { year: new Date().getFullYear(), site: siteNameFor(locale) })}</p>
      </div>
    </footer>
  );
}
