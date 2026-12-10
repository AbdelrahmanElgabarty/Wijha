'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { clearPendingAction } from '@/lib/pendingAction';
import type { Role } from '@/lib/roles';

/** The backend's UserResponseDto. No token or password hash is ever part of it. */
export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  status: 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED';
  emailVerified: boolean;
  preferredCurrency: string;
  mustChangePassword?: boolean;
  airlineId?: string;
  hotelId?: string;
  phone?: string;
}

interface Auth {
  /** The logged-in user, or null for a guest (also null while `loading`). */
  user: AuthUser | null;
  /** True until the first GET /api/auth/me has answered. */
  loading: boolean;
  /** Aborted when the current session starts changing, before its cookies can be replaced. */
  sessionSignal: AbortSignal;
  /** Rejects with an ApiError (wrong password, locked account, validation) for the caller to show. */
  login: (email: string, password: string) => Promise<AuthUser>;
  /** Rejects if the server could not be reached; the user then stays signed in. */
  logout: () => Promise<void>;
  /** Forget the user locally, without calling the API: for when the server has already ended the session. */
  resetSession: () => void;
  /** Reload the user from GET /api/auth/me (for example after the email was verified). Never rejects. */
  refresh: () => Promise<void>;
  /**
   * The page (pathname) the user was on when they signed out, until they sign in again. RequireAuth does not send
   * that page to /login?returnTo=..., so the next account is not brought back to it; the caller navigates away.
   */
  signedOutFrom: string | null;
  /** Called by RequireAuth when the signed-out page is left: a later visit to it is a normal guest visit. */
  forgetSignedOut: () => void;
}

const AuthContext = createContext<Auth | null>(null);

/**
 * Mount once near the root (see app/layout). The session itself lives only in the httpOnly cookies, so
 * this holds just the user object from `GET /api/auth/me`: nothing secret, nothing in web storage.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState(() => new AbortController());
  const [signedOutFrom, setSignedOutFrom] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    // A guest (401, after one refresh attempt) or an unreachable server both simply mean "not logged in".
    api<AuthUser>('/auth/me', { redirectOn401: false })
      .then((me) => {
        if (active) setUser(me);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    session.abort();
    try {
      const me = await api<AuthUser>('/auth/login', {
        method: 'POST',
        body: { email, password },
        retryOn401: false, // here a 401 means "wrong email or password", not "session expired"
        redirectOn401: false,
      });
      setSignedOutFrom(null);
      setUser(me);
      return me;
    } finally {
      setSession(new AbortController());
    }
  }, [session]);

  const logout = useCallback(async () => {
    session.abort();
    try {
      await api('/auth/logout', { method: 'POST', retryOn401: false, redirectOn401: false });
      setSignedOutFrom(window.location.pathname);
      setUser(null);
      clearPendingAction();
    } finally {
      setSession(new AbortController());
    }
  }, [session]);

  const refresh = useCallback(async () => {
    try {
      setUser(await api<AuthUser>('/auth/me', { redirectOn401: false }));
    } catch {
      // Keep what we have: the next page load asks again.
    }
  }, []);

  const resetSession = useCallback(() => {
    session.abort();
    setSignedOutFrom(window.location.pathname);
    setUser(null);
    clearPendingAction();
    setSession(new AbortController());
  }, [session]);

  const forgetSignedOut = useCallback(() => setSignedOutFrom(null), []);

  const value = useMemo<Auth>(
    () => ({ user, loading, sessionSignal: session.signal, login, logout, resetSession, refresh, signedOutFrom, forgetSignedOut }),
    [user, loading, session, login, logout, resetSession, refresh, signedOutFrom, forgetSignedOut],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): Auth {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('useAuth must be used inside <AuthProvider>');
  return auth;
}
