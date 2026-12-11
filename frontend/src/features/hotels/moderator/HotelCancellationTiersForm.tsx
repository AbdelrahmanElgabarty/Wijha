'use client';

import { useTranslations } from 'next-intl';
import { updateHotelPolicies, type HotelPolicies } from '@/api/hotels';
import { Alert } from '@/components/Alert';
import { useConfirm } from '@/components/ConfirmProvider';
import { TierEditor } from '@/components/TierEditor';
import { useToast } from '@/components/ToastProvider';
import type { CancellationTier } from '@/lib/cancellationTiers';

/**
 * HTL-10: the cancellation refund tiers of the hotel. Saving replaces the whole stored list; the times are saved by
 * their own form, so saving the tiers never touches them (and the other way round).
 */
export function HotelCancellationTiersForm({
  hotelId,
  tiers,
  onSaved,
}: {
  hotelId: string;
  tiers: HotelPolicies['cancellationTiers'];
  onSaved: (updated: HotelPolicies) => Promise<unknown>;
}) {
  const t = useTranslations('hotelCancellationTiersForm');
  const toast = useToast();
  const confirm = useConfirm();

  async function save(next: CancellationTier[]) {
    if (next.length === 0) {
      const ok = await confirm({
        title: t('refundNothingOnCancellation'),
        message: t('withNoTiersGuestsWhoCancel'),
        confirmLabel: t('saveWithNoRefunds'),
        destructive: true,
      });
      if (!ok) return;
    }
    const updated = await updateHotelPolicies(hotelId, { cancellationTiers: next });
    await onSaved(updated);
    toast.success(t('cancellationTiersSaved'));
  }

  return (
    <>
      <Alert variant="info">{t('savingReplacesTheWholeCurrentList')}</Alert>
      <TierEditor tiers={tiers} event="check-in" onSave={save} saveLabel={t('saveTiers')} />
    </>
  );
}
