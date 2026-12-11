import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Role } from '@/lib/roles';
import { HomeGate } from './HomeGate';

const replace = vi.hoisted(() => vi.fn());
const auth = vi.hoisted(() => ({ value: { user: null as { id: string; role: Role } | null, loading: false } }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));
vi.mock('@/components/AuthProvider', () => ({ useAuth: () => auth.value }));

describe('HomeGate (home page for admins and moderators)', () => {
  beforeEach(() => {
    replace.mockClear();
    auth.value = { user: null, loading: false };
  });

  it.each([[null], ['USER' as Role]])('shows the home page to %s', (role) => {
    auth.value = { user: role ? { id: 'u', role } : null, loading: false };
    render(<HomeGate><h1>Home</h1></HomeGate>);
    expect(screen.getByRole('heading', { name: 'Home' })).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it('shows the page while the session is still being checked', () => {
    auth.value = { user: null, loading: true };
    render(<HomeGate><h1>Home</h1></HomeGate>);
    expect(screen.getByRole('heading', { name: 'Home' })).toBeInTheDocument();
  });

  it.each([
    ['ADMIN', '/admin'],
    ['AIRLINE_MODERATOR', '/airline'],
    ['HOTEL_MODERATOR', '/hotel'],
  ] as const)('sends %s to %s and does not show the home page', (role, path) => {
    auth.value = { user: { id: 'u', role }, loading: false };
    render(<HomeGate><h1>Home</h1></HomeGate>);
    expect(screen.queryByRole('heading', { name: 'Home' })).toBeNull();
    expect(replace).toHaveBeenCalledWith(path);
  });
});
