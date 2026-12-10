import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { messagesFor } from '@/i18n/messages';
import { setTestLocale } from '@/test/intl';
import { Footer } from './Footer';
import { Header } from './Header';
import { LoginForm } from './LoginForm';

vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('./AuthProvider', () => ({ useAuth: () => ({ user: null, loading: false, logout: vi.fn(), login: vi.fn() }) }));
vi.mock('./ToastProvider', () => ({ useToast: () => ({ error: vi.fn(), success: vi.fn() }) }));

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('{}', { status: 200 }))));
});

describe.each(['ar', 'de'] as const)('phase 1 pages in %s', (locale) => {
  const m = messagesFor(locale);

  it('translates the header, the footer and the login form', () => {
    setTestLocale(locale);
    render(
      <>
        <Header />
        <LoginForm />
        <Footer />
      </>,
    );
    expect(screen.getByRole('navigation', { name: m.nav.primary })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: m.nav.footer })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: m.login.title })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: m.login.submit })).toBeInTheDocument();
    // The bar picker and the phone Menu's picker (CSS shows one of the two).
    const pickers = screen.getAllByRole('combobox', { name: m.languagePicker.label });
    expect(pickers).toHaveLength(2);
    for (const picker of pickers) expect(picker).toHaveValue(locale);
  });

  it('uses digits 0-9 for the year in the footer', () => {
    setTestLocale(locale);
    render(<Footer />);
    expect(screen.getByText(new RegExp(String(new Date().getFullYear())))).toBeInTheDocument();
  });
});
