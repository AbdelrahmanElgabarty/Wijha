'use client';

import { useTranslations } from 'next-intl';
import { useAuth } from '@/components/AuthProvider';
import { Card } from '@/components/Card';
import { ChangePasswordForm } from '@/components/ChangePasswordForm';
import { PageHeader } from '@/components/PageHeader';
import { DeactivateAccount } from './DeactivateAccount';
import { ProfileForm } from './ProfileForm';

/** ACC-08 / ACC-09 / ACC-12: the sections of /account. Rendered inside RequireAuth, so there is always a user. */
export function AccountSections() {
  const t = useTranslations('accountSections');
  const { user } = useAuth();
  return (
    <>
      <PageHeader title="Your account" description={user?.role === 'USER' ? 'Your profile, preferred currency and password.' : 'Your profile and password.'} />
      <PageHeader title={t('yourAccount')} description={t('yourProfilePreferredCurrencyAndPassword')} />
      <div className="account-sections">
        <Card title={t('profile')}>
          <p className="field-hint">
            {t('emailCannotBeChanged')} <span className="account-email">{user?.email}</span>
          </p>
          <ProfileForm />
        </Card>
        <Card title={t('password')}>
          <ChangePasswordForm embedded />
        </Card>
        {user?.role === 'USER' ? (
          <Card title={t('deactivateAccount')}>
            <DeactivateAccount />
          </Card>
        ) : null}
      </div>
    </>
  );
}
