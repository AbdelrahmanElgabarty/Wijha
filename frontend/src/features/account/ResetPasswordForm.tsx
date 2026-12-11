'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import type { Schema } from '@/api/types';
import { Alert } from '@/components/Alert';
import { useAuth } from '@/components/AuthProvider';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { FormActions } from '@/components/FormActions';
import { PageHeader } from '@/components/PageHeader';
import { PasswordField } from '@/components/PasswordField';
import { TextField } from '@/components/TextField';
import { useToast } from '@/components/ToastProvider';
import { ApiError, api } from '@/lib/api';
import type { FriendlyError } from '@/lib/apiError';
import { applyApiErrors } from '@/lib/formErrors';
import { useFriendlyError } from '@/lib/useFriendlyError';
import { isResetLinkUsable } from './resetLink';
import { newPasswordSchema, type ValidationTranslator } from './validation';

/** The same rules as the backend's `IsValidPassword`, checked before anything is sent. */
const buildSchema = (t: ValidationTranslator) =>
  z
    .object({ newPassword: newPasswordSchema(t), confirm: z.string() })
    .refine((values) => values.confirm === values.newPassword, { path: ['confirm'], message: t('passwordsDoNotMatch') });
type Values = z.infer<ReturnType<typeof buildSchema>>;

async function sessionEnded(): Promise<boolean> {
  try {
    await api('/auth/me', { redirectOn401: false });
    return false;
  } catch (error) {
    return error instanceof ApiError && error.statusCode === 401;
  }
}

// A token that ended this browser's session. Forgetting the user remounts the page before the navigation to
// login finishes, and the new form must not offer the spent token again.
let spentToken = '';

/**
 * ACC-07: the page the reset email links to (/reset-password?token=...). The token is a secret that sets a
 * password: it is held in memory, removed from the address bar, and this page sends it only in the body of the
 * reset call and never logs it. The first page request still carries it in its address, as the emailed link does.
 * When the page opens it asks the backend whether the link still works (final test A8), so a used link, or one
 * replaced by a newer request, switches to the "expired or already used" page instead of the form.
 */
export function ResetPasswordForm({ token: tokenFromLink }: { token: string }) {
  const t = useTranslations('resetPassword');
  const tc = useTranslations('common');
  const tn = useTranslations('nav');
  const tv = useTranslations('validation');
  const tp = useTranslations('passwordChanged');
  const toFriendlyError = useFriendlyError();
  const schema = useMemo(() => buildSchema(tv), [tv]);
  const router = useRouter();
  const toast = useToast();
  const { user, resetSession } = useAuth();
  // Kept in state: the address loses the token below.
  const [token] = useState(tokenFromLink);
  const [outcome, setOutcome] = useState<'form' | 'changed' | 'invalid'>(() =>
    token && token === spentToken ? 'changed' : 'form',
  );
  const [formError, setFormError] = useState<FriendlyError | null>(null);
  const sending = useRef(false);
  const {
    register,
    handleSubmit,
    setError,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { newPassword: '', confirm: '' } });

  useEffect(() => {
    if (!token) return;
    // After a tick, so the Next router has taken over `history` and does not write the old address back.
    // Only while there is a query: the page can remount during a navigation, and rewriting history then cancels it.
    const timer = setTimeout(() => {
      if (window.location.search) window.history.replaceState(null, '', window.location.pathname);
    }, 0);
    return () => clearTimeout(timer);
  }, [token]);

  // Final test A8: a used link, or one replaced by a newer request, switches to the "expired or already used" page.
  // Only while the form is still untouched by a submit: a link spent by this very form shows "changed" instead.
  useEffect(() => {
    if (!token || token === spentToken) return;
    let alive = true;
    void isResetLinkUsable(token).then((usable) => {
      if (alive && usable === false && !sending.current) setOutcome((current) => (current === 'form' ? 'invalid' : current));
    });
    return () => {
      alive = false;
    };
  }, [token]);

  const onValid = async ({ newPassword }: Values) => {
    // A token works once: a second request would replace the success with "invalid link".
    if (sending.current) return;
    sending.current = true;
    setFormError(null);
    try {
      const body: Schema<'ResetPasswordDto'> = { token, newPassword };
      await api('/auth/reset-password', { method: 'POST', body, retryOn401: false, redirectOn401: false });
      // The reset ends every session of that account. If it was this browser's, forget the user here too.
      // Forgetting a user remounts the page (SWRProvider), losing this form's state: go to login.
      if (user && (await sessionEnded())) {
        spentToken = token;
        resetSession();
        toast.success(tp('logInAgain'));
        router.replace('/login');
        return;
      }
      setOutcome('changed');
    } catch (error) {
      if (error instanceof ApiError && error.details.some((detail) => detail.field === 'token')) {
        setOutcome('invalid');
      } else if (applyApiErrors(error, setError, ['newPassword']) !== null) {
        setFormError(toFriendlyError(error));
      }
    } finally {
      sending.current = false;
    }
  };
  // Built when used, not during render: `onValid` reads a ref.
  const submit = (event?: FormEvent) => handleSubmit(onValid)(event);

  const backToLogin = (
    <p className="auth-links">
      <Link href="/login">{tc('backToLogin')}</Link>
    </p>
  );
  const newLink = (
    <p>
      <Link href="/forgot-password">{t('newLink')}</Link>
    </p>
  );

  if (!token) {
    return (
      <>
        <PageHeader title={t('title')} />
        <Alert variant="warning" title={t('incompleteTitle')}>
          <p>{t('incompleteText')}</p>
          {newLink}
        </Alert>
        {backToLogin}
      </>
    );
  }
  if (outcome === 'invalid') {
    return (
      <>
        <PageHeader title={t('title')} />
        <Alert variant="error" title={t('invalidTitle')}>
          <p>{t('invalidText')}</p>
          {newLink}
        </Alert>
        {backToLogin}
      </>
    );
  }
  if (outcome === 'changed') {
    return (
      <>
        <PageHeader title={t('title')} />
        <Alert variant="success" title={t('changedTitle')}>
          <p>{t('changedText')}</p>
          <p>
            <Link className="btn btn-primary" href="/login">
              {tc('logIn')}
            </Link>
          </p>
        </Alert>
      </>
    );
  }
  return (
    <>
      <Breadcrumbs items={[{ label: tc('home'), href: '/' }, { label: tn('login'), href: '/login' }, { label: t('breadcrumb') }]} />
      <PageHeader title={t('title')} description={t('description')} />
      <form className="auth-form" onSubmit={(event) => void submit(event)} noValidate>
        {formError ? (
          <Alert variant="error" hint={formError.hint} onRetry={formError.retryable ? () => void submit() : undefined}>
            {formError.message}
          </Alert>
        ) : null}
        <PasswordField
          label={t('newPassword')}
          autoComplete="new-password"
          rulesFor={watch('newPassword') ?? ''}
          required
          error={errors.newPassword?.message}
          {...register('newPassword')}
        />
        <PasswordField
          label={t('confirmPassword')}
          autoComplete="new-password"
          required
          error={errors.confirm?.message}
          {...register('confirm')}
        />
        <FormActions primaryLabel={t('submit')} submitting={isSubmitting} submittingLabel={t('submitting')} cancelHref="/" />
      </form>
      {backToLogin}
    </>
  );
}
