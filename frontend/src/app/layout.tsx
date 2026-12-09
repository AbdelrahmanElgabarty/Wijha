import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AuthProvider } from '@/components/AuthProvider';
import { AppShell } from '@/components/AppShell';
import { ConfirmProvider } from '@/components/ConfirmProvider';
import { ToastProvider } from '@/components/ToastProvider';
import { SWRProvider } from '@/api/SWRProvider';
import { THEME_INIT_SCRIPT } from '@/lib/theme';
import './globals.css';
import { SITE_NAME, SITE_TAGLINE } from '@/lib/brand';

export const metadata: Metadata = {
  title: SITE_NAME,
  description: `${SITE_TAGLINE}: plan trips, book flights and hotels, and share itineraries.`,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // suppressHydrationWarning: the inline script may set data-theme on <html> before React hydrates.
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Row 29: apply a stored Light/Dark choice before the first paint (no flash of the other theme). */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <ConfirmProvider>
          <ToastProvider>
            <AuthProvider>
              <SWRProvider>
                <AppShell>{children}</AppShell>
              </SWRProvider>
            </AuthProvider>
          </ToastProvider>
        </ConfirmProvider>
      </body>
    </html>
  );
}
