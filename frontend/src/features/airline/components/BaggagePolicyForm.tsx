'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Alert } from '@/components/Alert';
import { FormActions } from '@/components/FormActions';
import { TextField } from '@/components/TextField';
import { useToast } from '@/components/ToastProvider';
import type { FriendlyError } from '@/lib/apiError';
import { formatMoney } from '@/lib/formatMoney';
import { setBaggagePolicy, type BaggagePolicy } from '../api';
import { validateBaggage, type BaggageFormErrors } from '../baggageForm';
import { centsToPrice, priceToCents } from '../cabinForm';

/** FLT-08: set the price of an extra bag and how many a passenger may add. Saving replaces the whole policy. */
export function BaggagePolicyForm({ airlineId, current }: { airlineId: string; current?: Pick<BaggagePolicy, 'extraBagPriceCents' | 'maxExtraBags'> }) {
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('baggagePolicyForm');
  const toast = useToast();
  const [values, setValues] = useState(
    current ? { price: centsToPrice(current.extraBagPriceCents), maxExtraBags: String(current.maxExtraBags) } : { price: '', maxExtraBags: '' },
  );
  const [errors, setErrors] = useState<BaggageFormErrors>({});
  const [formError, setFormError] = useState<FriendlyError | null>(null);
  const [saved, setSaved] = useState<BaggagePolicy | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function submit() {
    const problems = validateBaggage(values);
    setErrors(problems);
    setFormError(null);
    if (Object.keys(problems).length > 0) return;
    setSubmitting(true);
    try {
      const policy = await setBaggagePolicy(airlineId, { extraBagPriceCents: priceToCents(values.price) as number, maxExtraBags: Number(values.maxExtraBags) });
      setSaved(policy);
      toast.success(t('baggagePolicySaved'));
    } catch (error) {
      const friendly = toFriendlyError(error);
      const price = friendly.fieldErrors.extraBagPriceCents;
      const maxExtraBags = friendly.fieldErrors.maxExtraBags;
      setErrors({ price, maxExtraBags });
      setFormError(price || maxExtraBags ? null : friendly);
    } finally {
      setSubmitting(false);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void submit();
  }

  return (
    <form className="auth-form" onSubmit={onSubmit} noValidate aria-label={t('baggagePolicy')}>
      {formError ? (
        <Alert variant="error" hint={formError.hint} onRetry={formError.retryable ? () => void submit() : undefined}>
          {formError.message}
        </Alert>
      ) : null}
      <Alert variant="info">{t('savingReplacesYourWholeCurrentBaggage')}</Alert>
      {saved ? (
        <Alert variant="success">
          {t('savedValue', { value: saved.maxExtraBags === 0 ? t('extraBagsAreNotOffered') : t('upToMaxextrabagsExtraBagsPer', { maxExtraBags: saved.maxExtraBags, amount: formatMoney(saved.extraBagPriceCents, saved.currency) }) })}
        </Alert>
      ) : null}
      <TextField label={t('priceOfOneExtraBag')} inputMode="decimal" hint={t('inYourAirlinesCurrencyForExample')} required value={values.price} onChange={(event) => setValues({ ...values, price: event.target.value })} error={errors.price} />
      <TextField label={t('mostExtraBagsPerPassenger')} inputMode="numeric" hint={t('use0IfYouDoNot')} required value={values.maxExtraBags} onChange={(event) => setValues({ ...values, maxExtraBags: event.target.value })} error={errors.maxExtraBags} />
      <FormActions primaryLabel={t('saveBaggagePolicy')} submitting={submitting} submittingLabel={t('saving')} />
    </form>
  );
}
