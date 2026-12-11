'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { useTranslations } from 'next-intl';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { Alert } from '@/components/Alert';
import { useAuth } from '@/components/AuthProvider';
import { FormActions } from '@/components/FormActions';
import { CurrencyPicker } from '@/components/pickers';
import { TextField } from '@/components/TextField';
import { useToast } from '@/components/ToastProvider';
import { api } from '@/lib/api';
import type { FriendlyError } from '@/lib/apiError';
import { applyApiErrors } from '@/lib/formErrors';

/** Spaces, dashes, dots and parentheses are typing aids; the backend strips them too (users/dto/phone.ts). */
const stripPhone = (value: string) => value.trim().replace(/[\s\-().]/g, '');

/** The same rules as the backend's UpdateProfileDto (ACC-09), checked before anything is sent. */
const schema = z.object({
  name: z.string().trim().min(1, 'Enter your name.').max(100, 'Use at most 100 characters.'),
  phone: z
    .string()
    .transform(stripPhone)
    .refine((value) => /^(\+?\d{7,15})?$/.test(value), 'Use 7 to 15 digits, with an optional + at the start.'),
  // Checked in the form: only travellers have a preferred currency (admins and moderators have none to choose).
  preferredCurrency: z.string(),
});
type Input = z.input<typeof schema>;
type Values = z.output<typeof schema>;
const FIELDS = ['name', 'phone', 'preferredCurrency'] as const;

/**
 * ACC-09: edit name, phone and preferred currency (the currency itinerary budgets are shown in). Saves all
 * three with PATCH /api/users/me only when every field passes, then reloads the signed-in user so the rest
 * of the app sees the change. An empty phone removes the number.
 */
export function ProfileForm() {
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('profileForm');
  const { user, refresh } = useAuth();
  const toast = useToast();
  const hasCurrency = user?.role === 'USER';
  const [formError, setFormError] = useState<FriendlyError | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Input, unknown, Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: user?.name ?? '', phone: user?.phone ?? '', preferredCurrency: user?.preferredCurrency ?? '' },
  });

  const submit = handleSubmit(async (values) => {
    setFormError(null);
    if (hasCurrency && !values.preferredCurrency) {
      setError('preferredCurrency', { message: 'Choose a currency.' });
      return;
    }
    const { preferredCurrency, ...profile } = values;
    try {
      await api('/users/me', { method: 'PATCH', body: hasCurrency ? { ...profile, preferredCurrency } : profile });
    } catch (error) {
      const rest = applyApiErrors(error, setError, FIELDS);
      if (rest !== null) setFormError(toFriendlyError(error));
      return;
    }
    await refresh();
    toast.success(t('profileSaved'));
  });

  return (
    <form className="auth-form" onSubmit={(event) => void submit(event)} noValidate>
      {formError ? (
        <Alert variant="error" hint={formError.hint} onRetry={formError.retryable ? () => void submit() : undefined}>
          {formError.message}
        </Alert>
      ) : null}
      <TextField label={t('fullName')} autoComplete="name" required error={errors.name?.message} {...register('name')} />
      <TextField
        label={t('phone')}
        type="tel"
        autoComplete="tel"
        hint={t('optional7To15DigitsFor')}
        error={errors.phone?.message}
        {...register('phone')}
      />
      {hasCurrency ? (
      <Controller
        control={control}
        name="preferredCurrency"
        render={({ field }) => (
          <CurrencyPicker
            label={t('preferredCurrency')}
            hint={t('itineraryBudgetsAreShownInThis')}
            required
            name={field.name}
            value={field.value}
            onChange={field.onChange}
            error={errors.preferredCurrency?.message}
          />
        )}
      />
      ) : null}
      <FormActions primaryLabel="Save changes" submitting={isSubmitting} submittingLabel="Saving…" />
      <FormActions primaryLabel={t('saveChanges')} submitting={isSubmitting} submittingLabel={t('saving')} />
    </form>
  );
}
