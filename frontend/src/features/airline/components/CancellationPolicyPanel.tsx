'use client';

import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Alert } from '@/components/Alert';
import { useConfirm } from '@/components/ConfirmProvider';
import { TierEditor } from '@/components/TierEditor';
import { useToast } from '@/components/ToastProvider';
import { describeTier } from '@/lib/cancellationTiers';
import { setCancellationPolicy, type CancellationPolicy } from '../api';

/** FLT-09: the refund tiers: "cancel N or more days before departure, get P% back". Saving replaces the whole list. */
export function CancellationPolicyPanel({ airlineId, current }: { airlineId: string; current?: { daysBeforeThreshold: number; refundPercent: number }[] }) {
  const p = usePhrase();
  const t = useTranslations('cancellationPolicyPanel');
  const toast = useToast();
  const confirm = useConfirm();
  const [saved, setSaved] = useState<CancellationPolicy | null>(null);

  async function save(tiers: { daysBeforeThreshold: number; refundPercent: number }[]) {
    if (tiers.length === 0) {
      const ok = await confirm({
        title: t('refundNothingOnCancellation'),
        message: t('withNoTiersPassengersWhoCancel'),
        confirmLabel: t('saveWithNoRefunds'),
        destructive: true,
      });
      if (!ok) return;
    }
    setSaved(await setCancellationPolicy(airlineId, tiers));
    toast.success(t('cancellationPolicySaved'));
  }

  return (
    <>
      <Alert variant="info">{t('savingReplacesYourWholeCurrentPolicy')}</Alert>
      {saved ? (
        <Alert variant="success" title={t('saved')}>
          {saved.cancellationTiers.length === 0 ? t('passengersGetNoRefundWhenThey') : saved.cancellationTiers.map((tier) => p(describeTier(tier, 'departure'))).join(' ')}
        </Alert>
      ) : null}
      <TierEditor tiers={saved?.cancellationTiers ?? current ?? []} event="departure" onSave={save} />
    </>
  );
}
