import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { config, proxy, PROXY_SKIPPED_FILES } from './proxy';

const runs = (path: string) => unstable_doesMiddlewareMatch({ config, url: path });

describe('proxy matcher (GEN language phase 1)', () => {
  it.each([
    '/',
    '/login',
    '/blog/tag/node.js',
    '/blog/tag/st.%20catherine',
    '/blog/a.b',
    '/explore/abc.def',
    '/no.such.page',
    '/apiary',
  ])('rewrites the page path %s, dots included', (path) => {
    expect(runs(path)).toBe(true);
  });

  it.each([
    '/favicon.ico',
    '/icon.svg',
    '/apple-icon.png',
    '/api/auth/me',
    '/api',
    '/uploads/blog/cover.png',
    '/_next/static/chunks/main.js',
  ])('leaves %s alone', (path) => {
    expect(runs(path)).toBe(false);
  });

  it('skips every real file at the root, so a new icon or public/ file cannot be rewritten into a 404', () => {
    const app = join(__dirname, 'app');
    const pub = join(__dirname, '..', 'public');
    const files = [
      ...readdirSync(app).filter((name) => /\.(ico|svg|png|jpg|jpeg|gif|webp|txt|xml|webmanifest)$/.test(name)),
      ...(existsSync(pub) ? readdirSync(pub) : []),
    ];
    expect(files.length).toBeGreaterThan(0);
    for (const name of files) {
      expect(PROXY_SKIPPED_FILES, `${name} must be listed in PROXY_SKIPPED_FILES`).toContain(name);
      expect(runs(`/${name}`), `the matcher must skip /${name}`).toBe(false);
    }
  });
});

describe('proxy rewrite', () => {
  it('rewrites a dotted blog tag to the language segment from the cookie, keeping the address', () => {
    const request = new NextRequest('http://localhost/blog/tag/node.js', { headers: { cookie: 'NEXT_LOCALE=ar' } });
    const response = proxy(request);
    expect(new URL(response.headers.get('x-middleware-rewrite')!).pathname).toBe('/ar/blog/tag/node.js');
    expect(response.headers.get('Vary')).toContain('Cookie');
  });

  it('uses English without a cookie', () => {
    const response = proxy(new NextRequest('http://localhost/explore/abc.def'));
    expect(new URL(response.headers.get('x-middleware-rewrite')!).pathname).toBe('/en/explore/abc.def');
  });
});
