'use client';

import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { api } from '@/lib/api';
import type { FriendlyError } from '@/lib/apiError';
import { useFriendlyError } from '@/lib/useFriendlyError';
import { homePathFor } from '@/lib/roles';
import { Alert } from './Alert';
import { useAuth } from './AuthProvider';
import { Breadcrumbs } from './Breadcrumbs';
import { FormActions } from './FormActions';
import { PageHeader } from './PageHeader';
import { PasswordField } from './PasswordField';
import { useToast } from './ToastProvider';

const FIELDS = ['currentPassword', 'newPassword'];

/** The project rule (ACC-08): at least 8 characters, with a letter and a digit. */
function checkNewPassword(value: string, t: (key: 'newPasswordRequired' | 'passwordTooShort' | 'passwordLetterAndDigit') => string): string | undefined {
  if (!value) return t('newPasswordRequired');
  if (value.length < 8) return t('passwordTooShort');
  // The same letter rule as the backend (any alphabet, \p{L}), so the form never refuses what the API accepts.
  if (!/\p{L}/u.test(value) || !/\d/.test(value)) return t('passwordLetterAndDigit');
  return undefined;
}

/**
 * ACC-11 / ACC-08: change the password. For a user with a temporary password this is the only usable
 * page; the server then ends the session, so after success the person logs in again with the new one.
 */
export function ChangePasswordForm({ embedded = false }: { embedded?: boolean } = {}) {
  const t = useTranslations('changePassword');
  const tc = useTranslations('common');
  const tv = useTranslations('validation');
  const tp = useTranslations('passwordChanged');
  const toFriendlyError = useFriendlyError();
  const router = useRouter();
  const toast = useToast();
  const { user, login, logout, resetSession } = useAuth();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<FriendlyError | null>(null);

  // ACC-07a (final test A12): after an admin reset the person just signed in with the temporary password, so the
  // forced change does not ask for it again. A normal change still needs the current password (ACC-08).
  const forced = user?.mustChangePassword === true;

  async function submit() {
    const problems: Record<string, string> = {};
    if (!forced && !currentPassword) problems.currentPassword = tv('currentPasswordRequired');
    const weak = checkNewPassword(newPassword, tv);
    if (weak) problems.newPassword = weak;
    else if (!forced && newPassword === currentPassword) problems.newPassword = tv('newPasswordSameAsCurrent');
    if (!problems.newPassword && confirm !== newPassword) problems.confirm = tv('passwordsDoNotMatch');
    setFieldErrors(problems);
    setFormError(null);
    if (Object.keys(problems).length > 0) return;

    setSubmitting(true);
    try {
      await api('/auth/change-password', { method: 'PATCH', body: forced ? { newPassword } : { currentPassword, newPassword } });
    } catch (error) {
      const friendly = toFriendlyError(error);
      const known: Record<string, string> = {};
      for (const field of FIELDS) if (friendly.fieldErrors[field]) known[field] = friendly.fieldErrors[field];
      setFieldErrors(known);
      if (Object.keys(known).length === 0) setFormError(friendly);
      setSubmitting(false);
      return;
    }

    // ACC-13 / ACC-07a: a forced change has already ended the session on the server. Sign straight back in
    // with the new password and go to the role's home; if that fails, fall through to "please log in again".
    if (user?.mustChangePassword) {
      try {
        const me = await login(user.email, newPassword);
        toast.success(tp('done'));
        router.replace(homePathFor(me.role));
        return;
      } catch {
        resetSession();
        toast.success(tp('logInAgain'));
        router.replace('/login');
        return;
      }
    }

    // An ordinary change is ended here so the person signs in with the new password.
    // If that call fails the screen still must not keep the old session.
    try {
      await logout();
    } catch {
      resetSession();
    }
    toast.success(tp('logInAgain'));
    router.replace('/login');
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void submit();
  }

  return (
    <>
      {embedded ? (
        // ACC-08: inside a section of /account, which has its own heading.
        <p className="field-hint">{t('embeddedHint')}</p>
      ) : (
        <>
          <Breadcrumbs items={[{ label: tc('home'), href: '/' }, { label: t('title') }]} />
          <PageHeader title={t('title')} description={t('description')} />
        </>
      )}
      <form className="auth-form" onSubmit={onSubmit} noValidate>
        {formError ? (
          <Alert variant="error" hint={formError.hint} onRetry={formError.retryable ? () => void submit() : undefined}>
            {formError.message}
          </Alert>
        ) : null}
        {forced ? null : (
          <PasswordField
            label={t('currentPassword')}
            name="currentPassword"
            autoComplete="current-password"
            required
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            error={fieldErrors.currentPassword}
          />
        )}
        <PasswordField
          label={t('newPassword')}
          name="newPassword"
          autoComplete="new-password"
          rulesFor={newPassword}
          required
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
          error={fieldErrors.newPassword}
        />
        <PasswordField
          label={t('confirmPassword')}
          name="confirmPassword"
          autoComplete="new-password"
          required
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          error={fieldErrors.confirm}
        />
        <FormActions primaryLabel={t('submit')} submitting={submitting} submittingLabel={t('submitting')} cancelHref={embedded ? undefined : '/'} />
      </form>
    </>
  );
}
