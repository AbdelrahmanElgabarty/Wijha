'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import type { NavLink } from '@/lib/roles';
import { ThemeSwitch } from './ThemeSwitch';

const MENU_ID = 'account-menu';

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] ?? '?').slice(0, 2);
  return letters.toUpperCase();
}

/**
 * GEN-14: the signed-in person's own pages, the theme and Logout behind one button with their name, so the top bar
 * keeps only the main destinations. A disclosure (aria-expanded / aria-controls): Escape closes it and gives focus
 * back to the button; a click outside, leaving it with Tab, or going to another page closes it too.
 */
export function UserMenu({
  name,
  links,
  onLogout,
}: {
  name: string;
  links: NavLink[];
  onLogout: () => void;
}) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  // Remember which page the menu was opened on: navigating elsewhere closes it without an effect.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const firstName = name.trim().split(/\s+/)[0] || name;

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpenOn(null);
        button.current?.focus();
      }
    }
    function onPointerDown(event: PointerEvent) {
      if (!wrapper.current?.contains(event.target as Node)) setOpenOn(null);
    }
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  return (
    <div
      ref={wrapper}
      className="user-menu"
      onBlur={(event) => {
        if (open && !wrapper.current?.contains(event.relatedTarget as Node | null)) setOpenOn(null);
      }}
    >
      <button
        ref={button}
        type="button"
        className="user-menu-button"
        aria-expanded={open}
        aria-controls={MENU_ID}
        aria-label={t('accountMenu', { name: firstName })}
        onClick={() => setOpenOn(open ? null : pathname)}
      >
        <span className="user-avatar" aria-hidden="true">
          {initialsOf(name)}
        </span>
        <span className="user-menu-name">{firstName}</span>
        <span className="user-menu-caret" aria-hidden="true">
          ▾
        </span>
      </button>
      <ul id={MENU_ID} className="user-menu-list" hidden={!open}>
        <li className="user-menu-who">{name}</li>
        {links.map((link) => (
          <li key={link.href}>
            <Link
              className="site-nav-link"
              href={link.href}
              aria-current={pathname === link.href ? 'page' : undefined}
            >
              {t(link.key)}
            </Link>
          </li>
        ))}
        <li className="user-menu-theme">
          <ThemeSwitch />
        </li>
        <li>
          <button type="button" className="site-nav-link site-nav-button" onClick={onLogout}>
            {t('logout')}
          </button>
        </li>
      </ul>
    </div>
  );
}
