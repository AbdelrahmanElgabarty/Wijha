import { NextResponse, type NextRequest } from 'next/server';
import { LOCALE_COOKIE, toLocale } from '@/i18n/locales';

/**
 * GEN language phase 1: the visitor's language is a cookie, and the address never changes. This turns the cookie
 * into the hidden `[locale]` segment the pages live under (a rewrite, not a redirect), so each language gets its own
 * prerendered and cached pages. `/api` and `/uploads` go to the backend and files with an extension are assets:
 * they are left alone.
 */
export function proxy(request: NextRequest) {
  const locale = toLocale(request.cookies.get(LOCALE_COOKIE)?.value);
  const url = request.nextUrl.clone();
  url.pathname = `/${locale}${url.pathname === '/' ? '' : url.pathname}`;
  const response = NextResponse.rewrite(url);
  response.headers.append('Vary', 'Cookie');
  return response;
}

export const config = {
  matcher: ['/((?!api|uploads|_next|_vercel|.*\\..*).*)'],
};
