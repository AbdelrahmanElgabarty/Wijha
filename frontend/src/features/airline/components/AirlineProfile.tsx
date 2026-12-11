'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Alert } from '@/components/Alert';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { FormActions } from '@/components/FormActions';
import { ImageUploader, type ImageReference } from '@/components/ImageUploader';
import { PageHeader } from '@/components/PageHeader';
import { Skeleton } from '@/components/Skeleton';
import { TextField } from '@/components/TextField';
import { useToast } from '@/components/ToastProvider';
import { useAuth } from '@/components/AuthProvider';
import { removeImage, uploadImage } from '@/api/uploads';
import { useApi } from '@/api/useApi';
import type { FriendlyError } from '@/lib/apiError';
import { airlineKey, updateAirline, type Airline } from '../api';
import styles from '../airline.module.css';

const CODE = /^[A-Z0-9]{2,3}$/i;

function ProfileForm({ airline, onSaved }: { airline: Airline; onSaved: () => void }) {
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('airlineProfile');
  const toast = useToast();
  const [values, setValues] = useState({ name: airline.name, code: airline.code });
  const [errors, setErrors] = useState<{ name?: string; code?: string }>({});
  const [formError, setFormError] = useState<FriendlyError | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function submit() {
    const problems: { name?: string; code?: string } = {};
    if (!values.name.trim()) problems.name = t('enterTheAirlineName');
    if (!CODE.test(values.code.trim())) problems.code = t('use2Or3LettersOr');
    setErrors(problems);
    setFormError(null);
    if (Object.keys(problems).length > 0) return;
    setSubmitting(true);
    try {
      await updateAirline(airline.id, { name: values.name.trim(), code: values.code.trim() });
      toast.success(t('airlineProfileSaved'));
      onSaved();
    } catch (error) {
      const friendly = toFriendlyError(error);
      const known = { name: friendly.fieldErrors.name, code: friendly.fieldErrors.code };
      setErrors(known);
      setFormError(known.name || known.code ? null : friendly);
    } finally {
      setSubmitting(false);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void submit();
  }

  return (
    <form className="auth-form" onSubmit={onSubmit} noValidate aria-label={t('airlineProfile')}>
      {formError ? (
        <Alert variant="error" hint={formError.hint} onRetry={formError.retryable ? () => void submit() : undefined}>
          {formError.message}
        </Alert>
      ) : null}
      <TextField label={t('airlineName')} required value={values.name} onChange={(event) => setValues({ ...values, name: event.target.value })} error={errors.name} />
      <TextField label={t('airlineCode')} hint={t('n2Or3LettersOrDigits')} required value={values.code} onChange={(event) => setValues({ ...values, code: event.target.value })} error={errors.code} />
      <FormActions primaryLabel={t('saveProfile')} submitting={submitting} submittingLabel={t('saving')} />
    </form>
  );
}

/** FLT-01: edit the airline's name and code, and upload or remove its logo. */
export function AirlineProfile() {
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('airlineProfile');
  const { user } = useAuth();
  const airlineId = user?.airlineId ?? null;
  const { data, error, isLoading, mutate } = useApi<Airline>(airlineId ? airlineKey(airlineId) : null);
  const crumbs = [{ label: t('home'), href: '/airline' }, { label: t('profile') }];

  if (!airlineId) {
    return <Alert variant="warning">{t('yourAccountIsNotLinkedTo')}</Alert>;
  }
  if (isLoading) return <Skeleton lines={5} />;
  if (error || !data) {
    const friendly = toFriendlyError(error);
    return (
      <Alert variant="error" hint={friendly.hint} onRetry={() => void mutate()}>
        {friendly.message}
      </Alert>
    );
  }

  const logo: ImageReference[] = data.logoUrl ? [{ id: 'logo', url: data.logoUrl }] : [];
  return (
    <>
      <Breadcrumbs items={crumbs} />
      <PageHeader title={t('airlineProfile')} description={t('howPassengersSeeYourAirline')} />
      <div className={styles.card}>
        <ProfileForm key={`${data.name}${data.code}`} airline={data} onSaved={() => void mutate()} />
      </div>
      <div className={styles.card}>
        <h2>{t('logo')}</h2>
        <p>{t('oneJpgOrPngUpTo')}</p>
        <ImageUploader
          label={t('airlineLogo')}
          maxImages={1}
          images={logo}
          onChange={(update) => void mutate((current) => (current ? { ...current, logoUrl: update(current.logoUrl ? [{ id: 'logo', url: current.logoUrl }] : [])[0]?.url } : current), { revalidate: false })}
          upload={(file) => uploadImage({ kind: 'airline', id: airlineId }, file)}
          remove={() => removeImage({ kind: 'airline', id: airlineId })}
        />
      </div>
    </>
  );
}
