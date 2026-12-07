import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import HomePage from './page';

const auth = vi.hoisted(() => ({ value: { user: null as { id: string } | null, loading: false } }));
vi.mock('@/components/AuthProvider', () => ({ useAuth: () => auth.value }));

describe('placeholder pages (GEN-14)', () => {
  beforeEach(() => {
    auth.value = { user: null, loading: false };
  });

  it('home page has an h1 and no nested main landmark', () => {
    render(<HomePage />);
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole('main')).toBeNull();
  });

  it('N24: a guest gets Find flights, Find hotels and a sign-up call to action', () => {
    render(<HomePage />);
    expect(screen.getByRole('link', { name: 'Find flights' })).toHaveAttribute('href', '/flights');
    expect(screen.getByRole('link', { name: 'Find hotels' })).toHaveAttribute('href', '/hotels');
    expect(screen.getByRole('link', { name: 'Sign up' })).toHaveAttribute('href', '/register');
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
  });

  it('N24: a signed-in user, or a session still being checked, gets the searches but no sign-up', () => {
    for (const value of [{ user: { id: 'u1' }, loading: false }, { user: null, loading: true }]) {
      auth.value = value;
      const { unmount } = render(<HomePage />);
      expect(screen.getByRole('link', { name: 'Find flights' })).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Sign up' })).toBeNull();
      unmount();
    }
  });
});
