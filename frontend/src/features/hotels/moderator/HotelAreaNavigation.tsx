'use client';

import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import styles from './hotelModerator.module.css';

const pages = [
  { href: '/hotel', label: 'Overview' },
  { href: '/hotel/profile', label: 'Profile' },
  { href: '/hotel/rooms', label: 'Rooms' },
  { href: '/hotel/status', label: 'Availability' },
  { href: '/hotel/policies', label: 'Policies' },
  { href: '/hotel/reservations', label: 'Reservations' },
  { href: '/hotel/reviews', label: 'Reviews' },
];

export function HotelAreaNavigation() {
  const t = useTranslations('hotelAreaNavigation');
  const p = usePhrase();
  const pathname = usePathname();

  return (
    <nav className={styles.navigation} aria-label={t('hotelManagement')}>
      <ul className={styles.navigationList}>
        {pages.map(({ href, label }) => {
          const current = pathname === href || (href !== '/hotel' && pathname.startsWith(`${href}/`));
          return (
            <li key={href}>
              <Link
                className={`${styles.navigationLink}${current ? ` ${styles.navigationLinkActive}` : ''}`}
                href={href}
                aria-current={current ? 'page' : undefined}
              >
                {p(label)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
