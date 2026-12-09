import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import RootLayout, { generateMetadata } from './layout';

async function htmlOf(locale?: string) {
  return (await RootLayout({ children: null, params: Promise.resolve({ locale }) })) as ReactElement<{ lang: string; dir: string }>;
}

describe('root layout language', () => {
  it('is English, left to right, when there is no language in the route yet', async () => {
    const html = await htmlOf();
    expect(html.type).toBe('html');
    expect(html.props).toMatchObject({ lang: 'en', dir: 'ltr' });
  });

  it('sets lang and dir from the route: Arabic is right to left, German is not', async () => {
    expect((await htmlOf('ar')).props).toMatchObject({ lang: 'ar', dir: 'rtl' });
    expect((await htmlOf('de')).props).toMatchObject({ lang: 'de', dir: 'ltr' });
  });

  it('treats an unknown language as English', async () => {
    expect((await htmlOf('xx')).props).toMatchObject({ lang: 'en', dir: 'ltr' });
  });

  it('has a site title in each language', async () => {
    expect((await generateMetadata({ params: Promise.resolve({ locale: 'en' }) })).title).toBe('Travel Planning and Booking Platform');
    expect((await generateMetadata({ params: Promise.resolve({ locale: 'de' }) })).title).toBeTruthy();
  });
});
