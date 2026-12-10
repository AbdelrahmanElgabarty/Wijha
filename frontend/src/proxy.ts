import { NextResponse, type NextRequest } from 'next/server';
import { LOCALE_COOKIE, toLocale } from '@/i18n/locales';

/**
 * GEN language phase 1: the visitor's language is a cookie, and the address never changes. This turns the cookie
 * into the hidden `[locale]` segment the pages live under (a rewrite, not a redirect), so each language gets its own
 * prerendered and cached pages. Left alone: `/api` and `/uploads` (they go to the backend), Next's own `/_next`, and
 * the real files at the root, listed BY NAME in PROXY_SKIPPED_FILES.
 *
 * Not "anything with a dot": every page lives under `[locale]`, so a page path that skips the rewrite has no page and
 * 404s outside the site layout, and page paths can hold dots (a blog tag such as "node.js" or "st. catherine").
 * A new file at the root (in src/app or a public/ folder) must be added to the list; proxy.test.ts fails until it is.
 */
export function proxy(request: NextRequest) {
  const locale = toLocale(request.cookies.get(LOCALE_COOKIE)?.value);
  const url = request.nextUrl.clone();
  url.pathname = `/${locale}${url.pathname === '/' ? '' : url.pathname}`;
  const response = NextResponse.rewrite(url);
  response.headers.append('Vary', 'Cookie');
  return response;
}

/** The root files the proxy must not rewrite: the app icons (add robots.txt, sitemap.xml or a public/ file here). */
export const PROXY_SKIPPED_FILES = ['favicon.ico', 'icon.svg', 'apple-icon.png'] as const;

export const config = {
  // A plain literal, because Next reads it at build time; proxy.test.ts checks it against PROXY_SKIPPED_FILES.
  matcher: ['/((?!(?:api|uploads)(?:/|$)|_next/|_vercel/|(?:favicon\\.ico|icon\\.svg|apple-icon\\.png)$).*)'],
};
