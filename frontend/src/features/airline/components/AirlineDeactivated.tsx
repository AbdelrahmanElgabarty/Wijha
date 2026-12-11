'use client';

import { Phrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { Alert } from '@/components/Alert';

/** B2 / ACC-15: shown at the top of every airline page while an admin has deactivated the airline. */
export function AirlineDeactivatedBanner() {
  const t = useTranslations('airlineDeactivated');
  return (
    <Alert variant="warning" title={t('yourAirlineIsDeactivated')}>
      {t('anAdminHasDeactivatedYourAirline')}
    </Alert>
  );
}

/**
 * The "New flight" button: a link while the airline is active, a disabled button (with the reason) while it is
 * deactivated, so the moderator does not fill in a form the server will refuse.
 */
export function NewFlightAction({ deactivated, label = 'New flight' }: { deactivated: boolean; label?: string }) {
  const t = useTranslations('airlineDeactivated');
  if (!deactivated) {
    return (
      <Link className="btn btn-primary" href="/airline/flights/new">
        <Phrase>{label}</Phrase>
      </Link>
    );
  }
  return (
    <button type="button" className="btn btn-primary" disabled title={t('yourAirlineIsDeactivated')}>
      <Phrase>{label}</Phrase>
    </button>
  );
}
