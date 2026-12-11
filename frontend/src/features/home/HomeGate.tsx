'use client';

import { useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { homePathFor, type Role } from '@/lib/roles';

/** Sends a signed-in admin or moderator to their own page; the public home page is for guests and travellers. */
function SendToOwnPage({ role }: { role: Role }) {
  const router = useRouter();
  useEffect(() => {
    router.replace(homePathFor(role));
  }, [router, role]);
  return null;
}

/**
 * The home page is not shown to admins and moderators: they have their own page (`/admin`, `/airline`, `/hotel`),
 * which is also where login lands them. Guests, travellers and a session still being checked see the page.
 */
export function HomeGate({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  if (user?.role && user.role !== 'USER') return <SendToOwnPage role={user.role} />;
  return <>{children}</>;
}
