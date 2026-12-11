import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import type { Schema } from '@/api/types';
import type { BookingType } from '@/api/usePollBooking';
import { describeTier } from '@/lib/cancellationTiers';
import { formatMoney } from '@/lib/formatMoney';
import { Card } from './Card';

export interface PolicySummaryProps {
  type: BookingType;
  policies: Schema<'BookingPoliciesResponseDto'>;
}

/**
 * PAY-02: the provider's policies shown before payment: how much is refunded for a cancellation, plus the baggage
 * policy (airline) or the check-in and check-out times (hotel). Read-only; accepting them is the checkout's checkbox.
 */
export function PolicySummary({ type, policies }: PolicySummaryProps) {
  const p = usePhrase();
  const t = useTranslations('policySummary');
  const event = type === 'flight' ? 'departure' : 'check-in';
  const tiers = [...policies.cancellationTiers].sort((a, b) => b.daysBeforeThreshold - a.daysBeforeThreshold);
  const baggage = policies.baggagePolicy;

  return (
    <Card title={t('policies')} headingLevel={2}>
      <h3>{t('cancellation')}</h3>
      {tiers.length === 0 ? (
        <p>{t('value', { value: type })}</p>
      ) : (
        <ul>
          {tiers.map((tier) => (
            <li key={tier.daysBeforeThreshold}>{p(describeTier(tier, event))}</li>
          ))}
        </ul>
      )}

      {type === 'flight' ? (
        <>
          <h3>{t('baggage')}</h3>
          {baggage ? (
            <p>
              {t('eachExtraBagCostsAmountYou', { amount: formatMoney(baggage.extraBagPriceCents, baggage.currency), maxExtraBags: baggage.maxExtraBags })}
            </p>
          ) : (
            <p>{t('theAirlineHasNotPublishedA')}</p>
          )}
        </>
      ) : (
        <>
          <h3>{t('checkInAndCheckOut')}</h3>
          <p>
            {t('checkInFromCheckintimeCheckOut', { checkInTime: policies.checkInTime ?? t('theTimeTheHotelConfirms'), checkOutTime: policies.checkOutTime ?? t('theTimeTheHotelConfirms') })}
          </p>
        </>
      )}
    </Card>
  );
}
