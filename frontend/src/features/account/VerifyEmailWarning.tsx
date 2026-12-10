import { useTranslations } from 'next-intl';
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
  const t = useTranslations('verifyEmail');
  return (
    <Alert
      variant="warning"
      title={t('warningTitle')}
      hint={t('warningHint', { email: email ?? t('warningYourEmail') })}
    >
      <p>
        {reason} <Link href="/verify-email">{t('warningLink')}</Link>.
      </p>
    </Alert>
  );
}
