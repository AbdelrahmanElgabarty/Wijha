'use client';

import { useRouter } from 'next/navigation';
import { loginUrl } from '@/lib/returnTo';

/** ACC-10: a guest who tries to like, comment or report is sent to log in and brought back to this post. */
export function useSignInRedirect(): () => void {
  const router = useRouter();
  return () => router.push(loginUrl(`${window.location.pathname}${window.location.search}`));
}
