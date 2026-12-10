import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import RootLayout, { generateMetadata, generateStaticParams } from './layout';

async function htmlOf(locale: string) {
  return (await RootLayout({ children: null, params: Promise.resolve({ locale }) })) as ReactElement<{ lang: string; dir: string }>;
}

describe('root layout language', () => {
  it('sets lang and dir from the route: Arabic is right to left, English and German are not', async () => {
    const english = await htmlOf('en');
    expect(english.type).toBe('html');
    expect(english.props).toMatchObject({ lang: 'en', dir: 'ltr' });
    expect((await htmlOf('ar')).props).toMatchObject({ lang: 'ar', dir: 'rtl' });
    expect((await htmlOf('de')).props).toMatchObject({ lang: 'de', dir: 'ltr' });
  });

  it('answers "not found" for a language the site does not have', async () => {
    await expect(htmlOf('xx')).rejects.toThrow();
  });

  it('prerenders one copy of the site per language', () => {
    expect(generateStaticParams()).toEqual([{ locale: 'en' }, { locale: 'ar' }, { locale: 'de' }]);
  });

  it('has a site title in each language', async () => {
    expect((await generateMetadata({ params: Promise.resolve({ locale: 'en' }) })).title).toBe('Wijha');
    expect((await generateMetadata({ params: Promise.resolve({ locale: 'de' }) })).title).toBe('Wijha');
    expect((await generateMetadata({ params: Promise.resolve({ locale: 'ar' }) })).title).toBe('وجهة');
    expect(await generateMetadata({ params: Promise.resolve({ locale: 'xx' }) })).toEqual({});
  });
});
