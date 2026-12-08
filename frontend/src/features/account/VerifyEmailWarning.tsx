import Link from 'next/link';
import { Alert } from '@/components/Alert';
import { ApiError } from '@/lib/api';

/** ACC-02: the backend's 403 that means "verify your email before booking". */
export function isEmailNotVerified(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.statusCode === 403 &&
    error.details.some((detail) => detail.field === 'emailVerified' && detail.message === 'EMAIL_NOT_VERIFIED')
  );
}

/**
 * ACC-02: shown above a booking form while the signed-in traveller's email is not verified. The backend refuses
 * the hold with a 403 until then, so the page says so before anything is filled in, instead of after.
 */
export function VerifyEmailWarning({ email, reason }: { email?: string; reason: string }) {
  return (
    <Alert
      variant="warning"
      title="Verify your email before booking"
      hint={`Open the verification link we sent to ${email ?? 'your email'}, then come back to this page. You can send a new link from the banner at the top of the page.`}
    >
      <p>
        {reason} <Link href="/verify-email">Verify your email</Link>.
      </p>
    </Alert>
  );
}
