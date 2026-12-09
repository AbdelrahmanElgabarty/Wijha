'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import type { Schema } from '@/api/types';
import { Alert } from '@/components/Alert';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { FormActions } from '@/components/FormActions';
import { PageHeader } from '@/components/PageHeader';
import { TextField } from '@/components/TextField';
import { api } from '@/lib/api';
import type { FriendlyError } from '@/lib/apiError';
import { applyApiErrors } from '@/lib/formErrors';
import { useFriendlyError } from '@/lib/useFriendlyError';
import type { ValidationTranslator } from './validation';

const buildSchema = (t: ValidationTranslator) =>
  z.object({
    email: z.string().trim().min(1, t('emailRequired')).email(t('emailInvalid')),
  });
type Values = z.infer<ReturnType<typeof buildSchema>>;

/**
 * ACC-07: ask for a password reset email. The backend answers the same way whether or not the address has an
 * account, and so does this page: nothing here may say or hint that an account exists.
 */
export function ForgotPasswordForm() {
  const t = useTranslations('forgotPassword');
  const tc = useTranslations('common');
  const tn = useTranslations('nav');
  const tv = useTranslations('validation');
  const toFriendlyError = useFriendlyError();
  const schema = useMemo(() => buildSchema(tv), [tv]);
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
        <PageHeader title={t('doneTitle')} />
        <Alert variant="info">
          <p>{t('doneText', { email: sentTo })}</p>
          <p>{t('doneSpam')}</p>
          <p>
            <Link className="btn btn-primary" href="/login">
              {tc('backToLogin')}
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
        <TextField label={tc('email')} type="email" autoComplete="email" required error={errors.email?.message} {...register('email')} />
        <FormActions primaryLabel={t('submit')} submitting={isSubmitting} submittingLabel={t('submitting')} cancelHref="/" />
      </form>
      <p className="auth-links">
        <Link href="/login">{tc('backToLogin')}</Link>
      </p>
    </>
  );
}
