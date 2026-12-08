'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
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
import { toFriendlyError, type FriendlyError } from '@/lib/apiError';
import { applyApiErrors } from '@/lib/formErrors';

/** bcrypt uses only the first 72 bytes, so the backend rejects longer passwords. */
const PASSWORD_MAX_BYTES = 72;
const LETTER_AND_DIGIT = 'Use at least one letter and one digit.';

/** The same rules as the backend's `IsValidPassword`, checked before anything is sent. */
const schema = z
  .object({
    newPassword: z
      .string()
      .min(8, 'Use at least 8 characters.')
      .regex(/\p{L}/u, LETTER_AND_DIGIT)
      .regex(/\d/, LETTER_AND_DIGIT)
      .refine((value) => new TextEncoder().encode(value).length <= PASSWORD_MAX_BYTES, 'This password is too long.'),
    confirm: z.string(),
  })
  .refine((values) => values.confirm === values.newPassword, { path: ['confirm'], message: 'The passwords do not match.' });
type Values = z.infer<typeof schema>;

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
 * There is no endpoint to check it, so a bad token shows up when the form is sent.
 */
export function ResetPasswordForm({ token: tokenFromLink }: { token: string }) {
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
        toast.success('Password changed, please log in again.');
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
      <Link href="/login">Back to login</Link>
    </p>
  );
  const newLink = (
    <p>
      <Link href="/forgot-password">Ask for a new link</Link>
    </p>
  );

  if (!token) {
    return (
      <>
        <PageHeader title="Reset your password" />
        <Alert variant="warning" title="This link is incomplete.">
          <p>Open the link from the email again, or ask for a new one.</p>
          {newLink}
        </Alert>
        {backToLogin}
      </>
    );
  }
  if (outcome === 'invalid') {
    return (
      <>
        <PageHeader title="Reset your password" />
        <Alert variant="error" title="This link is invalid or has expired.">
          <p>
            A link works once, for 30 minutes, and a newer link replaces older ones. If you have just changed your
            password, log in with the new one.
          </p>
          {newLink}
        </Alert>
        {backToLogin}
      </>
    );
  }
  if (outcome === 'changed') {
    return (
      <>
        <PageHeader title="Reset your password" />
        <Alert variant="success" title="Your password has been changed.">
          <p>Log in with your new password.</p>
          <p>
            <Link className="btn btn-primary" href="/login">
              Log in
            </Link>
          </p>
        </Alert>
      </>
    );
  }
  return (
    <>
      <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Login', href: '/login' }, { label: 'Reset password' }]} />
      <PageHeader title="Reset your password" description="Choose a new password. You will then log in with it." />
      <form className="auth-form" onSubmit={(event) => void submit(event)} noValidate>
        {formError ? (
          <Alert variant="error" hint={formError.hint} onRetry={formError.retryable ? () => void submit() : undefined}>
            {formError.message}
          </Alert>
        ) : null}
        <PasswordField
          label="New password"
          autoComplete="new-password"
          rulesFor={watch('newPassword') ?? ''}
          required
          error={errors.newPassword?.message}
          {...register('newPassword')}
        />
        <PasswordField
          label="Confirm new password"
          autoComplete="new-password"
          required
          error={errors.confirm?.message}
          {...register('confirm')}
        />
        <FormActions primaryLabel="Set new password" submitting={isSubmitting} submittingLabel="Saving your password…" cancelHref="/" />
      </form>
      {backToLogin}
    </>
  );
}
