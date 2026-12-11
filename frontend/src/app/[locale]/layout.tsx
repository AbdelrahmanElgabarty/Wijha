import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { AuthProvider } from '@/components/AuthProvider';
import { AppShell } from '@/components/AppShell';
import { ConfirmProvider } from '@/components/ConfirmProvider';
import { ToastProvider } from '@/components/ToastProvider';
import { SWRProvider } from '@/api/SWRProvider';
import { setServerFormatLocale } from '@/i18n/activeLocale';
import { IntlProvider } from '@/i18n/IntlProvider';
import { directionOf, isLocale, LOCALES } from '@/i18n/locales';
import { messagesFor } from '@/i18n/messages';
import { THEME_INIT_SCRIPT } from '@/lib/theme';
import '../globals.css';
import { siteNameFor } from '@/lib/brand';

/**
 * The language comes from the route: `src/proxy.ts` turns the NEXT_LOCALE cookie into this hidden `[locale]`
 * segment, so each language has its own prerendered and cached pages and the address never changes.
 */
type LayoutProps = { children: ReactNode; params: Promise<{ locale: string }> };

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: Pick<LayoutProps, 'params'>): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: 'common' });
  return { title: siteNameFor(locale), description: t('siteDescription') };
}

export default async function RootLayout({ children, params }: LayoutProps) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  // Server components format dates and money before the client provider runs, so record the language here first.
  setServerFormatLocale(locale);
  return (
    // suppressHydrationWarning: the inline script may set data-theme on <html> before React hydrates.
    <html lang={locale} dir={directionOf(locale)} suppressHydrationWarning>
      <head>
        {/* Row 29: apply a stored Light/Dark choice before the first paint (no flash of the other theme). */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <IntlProvider locale={locale} messages={messagesFor(locale)} timeZone="UTC">
          <ConfirmProvider>
            <ToastProvider>
              <AuthProvider>
                <SWRProvider>
                  <AppShell>{children}</AppShell>
                </SWRProvider>
              </AuthProvider>
            </ToastProvider>
          </ConfirmProvider>
        </IntlProvider>
      </body>
    </html>
  );
}
