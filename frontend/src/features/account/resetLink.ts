import { api } from '@/lib/api';

/**
 * ACC-07 (final test A8): asks the backend whether a reset link still works, without using it. A used link, or one
 * replaced by a newer request, is false. On any other failure (network, 429) the answer is "unknown" (null) and the
 * form is shown; the reset call itself still refuses a bad link.
 */
export async function isResetLinkUsable(token: string): Promise<boolean | null> {
  try {
    const result = await api<{ valid: boolean }>('/auth/reset-password/check', {
      method: 'POST',
      body: { token },
      retryOn401: false,
      redirectOn401: false,
    });
    return result.valid === true;
  } catch {
    return null;
  }
}
