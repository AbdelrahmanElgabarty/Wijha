'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useRef, useState, type FormEvent } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import type { Schema } from '@/api/types';
import { Alert } from '@/components/Alert';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { FormActions } from '@/components/FormActions';
import { PageHeader } from '@/components/PageHeader';
import { TextField } from '@/components/TextField';
import { api } from '@/lib/api';
import { toFriendlyError, type FriendlyError } from '@/lib/apiError';
import { applyApiErrors } from '@/lib/formErrors';

const schema = z.object({
  email: z.string().trim().min(1, 'Enter your email address.').email('Enter a valid email address.'),
});
type Values = z.infer<typeof schema>;

/**
 * ACC-07: ask for a password reset email. The backend answers the same way whether or not the address has an
 * account, and so does this page: nothing here may say or hint that an account exists.
 */
export function ForgotPasswordForm() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [formError, setFormError] = useState<FriendlyError | null>(null);
  const sending = useRef(false);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { email: '' } });

  const onValid = async (values: Values) => {
    // The button is disabled only after the next render; this stops a second submit before that.
    if (sending.current) return;
    sending.current = true;
    setFormError(null);
    try {
      const body: Schema<'ForgotPasswordDto'> = { email: values.email };
      await api('/auth/forgot-password', { method: 'POST', body, retryOn401: false, redirectOn401: false });
      setSentTo(values.email);
    } catch (error) {
      if (applyApiErrors(error, setError, ['email']) !== null) setFormError(toFriendlyError(error));
    } finally {
      sending.current = false;
    }
  };
  // Built when used, not during render: `onValid` reads a ref.
  const submit = (event?: FormEvent) => handleSubmit(onValid)(event);

  if (sentTo) {
    return (
      <>
        <PageHeader title="Check your email" />
        <Alert variant="info">
          <p>
            If an account exists for {sentTo}, we sent it a link to choose a new password. The link works once, for 30
            minutes.
          </p>
          <p>Nothing arrived? Check your spam folder, or wait a minute and ask again.</p>
          <p>
            <Link className="btn btn-primary" href="/login">
              Back to login
            </Link>
          </p>
        </Alert>
      </>
    );
  }

  return (
    <>
      <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Login', href: '/login' }, { label: 'Forgot password' }]} />
      <PageHeader title="Forgot password" description="Enter your email address and we will send you a reset link." />
      <form className="auth-form" onSubmit={(event) => void submit(event)} noValidate>
        {formError ? (
          <Alert variant="error" hint={formError.hint} onRetry={formError.retryable ? () => void submit() : undefined}>
            {formError.message}
          </Alert>
        ) : null}
        <TextField label="Email" type="email" autoComplete="email" required error={errors.email?.message} {...register('email')} />
        <FormActions primaryLabel="Send reset link" submitting={isSubmitting} submittingLabel="Sending…" cancelHref="/" />
      </form>
      <p className="auth-links">
        <Link href="/login">Back to login</Link>
      </p>
    </>
  );
}
