'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiError } from '@/lib/api';
import type { FriendlyError } from '@/lib/apiError';
import { useFriendlyError } from '@/lib/useFriendlyError';
import { canOpen } from '@/lib/access';
import { clearPendingAction } from '@/lib/pendingAction';
import { safeReturnTo } from '@/lib/returnTo';
import { FORCED_PASSWORD_PATH, homePathFor } from '@/lib/roles';
import { Alert } from './Alert';
import { useAuth } from './AuthProvider';
import { Breadcrumbs } from './Breadcrumbs';
import { FormActions } from './FormActions';
import { PageHeader } from './PageHeader';
import { Spinner } from './Spinner';
import { PasswordField } from './PasswordField';
import { TextField } from './TextField';

/** The generic 401/403 wording is about sessions; on the login form the same codes mean something else. */
function describeLoginError(
  error: unknown,
  friendlyOf: (input: unknown) => FriendlyError,
  t: ReturnType<typeof useTranslations<'login'>>,
  tw: ReturnType<typeof useTranslations<'errors'>>,
): FriendlyError {
  const friendly = friendlyOf(error);
  if (!(error instanceof ApiError)) return friendly;
  if (error.statusCode === 401) {
    return { ...friendly, message: t('wrongCredentials'), hint: t('wrongCredentialsHint') };
  }
  if (error.statusCode === 403) {
    // The backend answers 403 "Account deactivated" or "Account suspended", only after the right password.
    if (/deactivated/i.test(error.message)) {
      return { ...friendly, message: t('deactivated'), hint: t('deactivatedHint') };
    }
    return { ...friendly, message: t('suspended'), hint: t('suspendedHint') };
  }
  if (error.statusCode === 423) {
    // ACC-05: the server says how long is left ("... Try again in 12 minutes."); show that, not a fixed 15.
    const left = /Try again in (\d+) minutes?/.exec(error.message)?.[1];
    return {
      ...friendly,
      retryable: false, // trying again while locked only fails again
      message: t('locked'),
      hint: left ? t('lockedHintWait', { wait: tw('wait.minutes', { count: Number(left) }) }) : t('lockedHint'),
    };
  }
  return friendly;
}

/** ACC-10: the login form. After a successful login (or if already logged in) it goes to `returnTo`. */
export function LoginForm() {
  const t = useTranslations('login');
  const tc = useTranslations('common');
  const tv = useTranslations('validation');
  const te = useTranslations('errors');
  const toFriendlyError = useFriendlyError();
  const router = useRouter();
  const returnTo = safeReturnTo(useSearchParams().get('returnTo'));
  const { user, loading, login } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<FriendlyError | null>(null);

  useEffect(() => {
    if (loading || !user) return;
    // ACC-11: a temporary password must be replaced first. ACC-04: go back to returnTo only if this account may
    // open it (it can be a page another account was on); otherwise to the role's home, and forget the action.
    if (user.mustChangePassword) {
      router.replace(FORCED_PASSWORD_PATH);
      return;
    }
    if (returnTo !== '/' && canOpen(user.role, returnTo)) {
      router.replace(returnTo);
      return;
    }
    if (returnTo !== '/') clearPendingAction();
    router.replace(homePathFor(user.role));
  }, [loading, user, returnTo, router]);

  async function submit() {
    const trimmed = email.trim();
    const problems: Record<string, string> = {};
    if (!trimmed) problems.email = tv('emailRequired');
    else if (!/^\S+@\S+\.\S+$/.test(trimmed)) problems.email = tv('emailInvalidExample');
    if (!password) problems.password = tv('passwordRequired');
    setFieldErrors(problems);
    setFormError(null);
    if (Object.keys(problems).length > 0) return;

    setSubmitting(true);
    try {
      await login(trimmed, password);
      // The effect above takes it from here once the user is set.
    } catch (error) {
      const friendly = describeLoginError(error, toFriendlyError, t, te);
      const known: Record<string, string> = {};
      for (const field of ['email', 'password']) {
        if (friendly.fieldErrors[field]) known[field] = friendly.fieldErrors[field];
      }
      setFieldErrors(known);
      if (Object.keys(known).length === 0) {
        setFormError(friendly);
        // A rejected password should not sit in the field; but keep it when the problem was the network,
        // so "Try again" can resubmit.
        if (error instanceof ApiError && error.statusCode === 401) setPassword('');
      }
    } finally {
      setSubmitting(false);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void submit();
  }

  if (!loading && user) return <Spinner label={t('redirecting')} />;

  return (
    <>
      <Breadcrumbs items={[{ label: tc('home'), href: '/' }, { label: t('title') }]} />
      <PageHeader title={t('title')} description={t('description')} />
      <form className="auth-form" onSubmit={onSubmit} noValidate>
        {formError ? (
          <Alert variant="error" hint={formError.hint} onRetry={formError.retryable ? () => void submit() : undefined}>
            {formError.message}
          </Alert>
        ) : null}
        <TextField
          label={tc('email')}
          name="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={fieldErrors.email}
        />
        <PasswordField
          label={tc('password')}
          name="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={fieldErrors.password}
        />
        <FormActions primaryLabel={t('submit')} submitting={submitting} submittingLabel={t('submitting')} cancelHref="/" />
      </form>
      <p className="auth-links">
        <Link href="/register">{t('createAccount')}</Link>
        <Link href="/forgot-password">{t('forgotPassword')}</Link>
      </p>
    </>
  );
}
