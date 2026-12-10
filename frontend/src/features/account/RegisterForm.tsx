'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Alert } from '@/components/Alert';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { FormActions } from '@/components/FormActions';
import { PageHeader } from '@/components/PageHeader';
import { PasswordField } from '@/components/PasswordField';
import { TextField } from '@/components/TextField';
import { ApiError, api } from '@/lib/api';
import type { FriendlyError } from '@/lib/apiError';
import { applyApiErrors } from '@/lib/formErrors';
import { useFriendlyError } from '@/lib/useFriendlyError';
import { newPasswordSchema, type ValidationTranslator } from './validation';

/** The same rules as the backend's RegisterDto (ACC-01), checked before anything is sent. */
const buildSchema = (t: ValidationTranslator) =>
  z.object({
    name: z.string().trim().min(1, t('nameRequired')).max(100, t('nameTooLong')),
    email: z.string().trim().min(1, t('emailRequired')).email(t('emailInvalid')).max(254, t('emailTooLong')),
    password: newPasswordSchema(t),
    acceptTerms: z.boolean().refine((value) => value, t('acceptTerms')),
  });
type Values = z.infer<ReturnType<typeof buildSchema>>;
const FIELDS = ['name', 'email', 'password', 'acceptTerms'] as const;

/**
 * ACC-01: create an account. Mistakes are shown next to their field, first from the zod checks and then from
 * the backend's `details[]`. Registering does not log the person in: on success the form is replaced by a
 * "check your email" notice (ACC-02 sends the verification link).
 */
export function RegisterForm() {
  const t = useTranslations('register');
  const tc = useTranslations('common');
  const tv = useTranslations('validation');
  const toFriendlyError = useFriendlyError();
  const schema = useMemo(() => buildSchema(tv), [tv]);
  const [registered, setRegistered] = useState<string | null>(null);
  const [formError, setFormError] = useState<FriendlyError | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { name: '', email: '', password: '', acceptTerms: false } });

  const onValid = async (values: Values) => {
    setFormError(null);
    try {
      await api('/auth/register', { method: 'POST', body: values, retryOn401: false, redirectOn401: false });
      setRegistered(values.email);
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 409) {
        setError('email', { type: 'server', message: t('emailTaken') }, { shouldFocus: true });
        return;
      }
      const rest = applyApiErrors(error, setError, FIELDS);
      if (rest !== null) setFormError(toFriendlyError(error));
    }
  };
  const submit = handleSubmit(onValid);

  if (registered) {
    return (
      <>
        <PageHeader title={t('doneTitle')} />
        <Alert variant="success" title={t('doneAlert')}>
          <p>{t('doneText', { email: registered })}</p>
          <p>
            <Link className="btn btn-primary" href="/login">
              {tc('logIn')}
            </Link>
          </p>
        </Alert>
      </>
    );
  }

  const termsErrorId = 'register-terms-error';
  return (
    <>
      <Breadcrumbs items={[{ label: tc('home'), href: '/' }, { label: t('breadcrumb') }]} />
      <PageHeader title={t('title')} description={t('description')} />
      <form className="auth-form" onSubmit={(event) => void submit(event)} noValidate>
        {formError ? (
          <Alert variant="error" hint={formError.hint} onRetry={formError.retryable ? () => void submit() : undefined}>
            {formError.message}
          </Alert>
        ) : null}
        <TextField label={t('fullName')} autoComplete="name" required error={errors.name?.message} {...register('name')} />
        <TextField label={tc('email')} type="email" autoComplete="email" required error={errors.email?.message} {...register('email')} />
        <PasswordField
          label={tc('password')}
          autoComplete="new-password"
          rulesFor={watch('password') ?? ''}
          required
          error={errors.password?.message}
          {...register('password')}
        />
        <div className="field field-check">
          <label className="field-check-label">
            <input
              type="checkbox"
              aria-invalid={errors.acceptTerms ? true : undefined}
              aria-describedby={errors.acceptTerms ? termsErrorId : undefined}
              {...register('acceptTerms')}
            />
            <span>{t('acceptTerms')}</span>
          </label>
          {errors.acceptTerms ? (
            <p id={termsErrorId} className="field-error">
              {errors.acceptTerms.message}
            </p>
          ) : null}
        </div>
        <FormActions primaryLabel={t('submit')} submitting={isSubmitting} submittingLabel={t('submitting')} cancelHref="/" />
      </form>
      <p className="auth-links">
        <Link href="/login">{t('haveAccount')}</Link>
      </p>
    </>
  );
}
