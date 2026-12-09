import Link from 'next/link';
import { SITE_NAME } from '@/lib/brand';

const FOOTER_LINKS: { label: string; href: string }[] = [
  { label: 'Flights', href: '/flights' },
  { label: 'Hotels', href: '/hotels' },
  { label: 'Explore itineraries', href: '/explore' },
  { label: 'Blog', href: '/blog' },
  { label: 'My bookings', href: '/bookings' },
  { label: 'Account', href: '/account' },
];

/** GEN-14: the site footer with the main destinations, so every page ends with a way on. */
export function Footer() {
  return (
    <footer className="site-footer">
      <div className="site-footer-inner">
        <nav aria-label="Footer">
          <ul className="site-footer-links">
            {FOOTER_LINKS.map((link) => (
              <li key={link.href}>
                <Link href={link.href}>{link.label}</Link>
              </li>
            ))}
          </ul>
        </nav>
        <p>
          © {new Date().getFullYear()} {SITE_NAME}
        </p>
      </div>
    </footer>
  );
}
