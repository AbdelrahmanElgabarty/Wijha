'use client';

import Link from 'next/link';
import { Alert } from '@/components/Alert';

/** B2 / ACC-15: shown at the top of every airline page while an admin has deactivated the airline. */
export function AirlineDeactivatedBanner() {
  return (
    <Alert variant="warning" title="Your airline is deactivated">
      An admin has deactivated your airline. Travellers can’t find or book its flights, and you can’t create new
      flights. Existing bookings stay as they are. Contact an admin to have it reactivated.
    </Alert>
  );
}

/**
 * The "New flight" button: a link while the airline is active, a disabled button (with the reason) while it is
 * deactivated, so the moderator does not fill in a form the server will refuse.
 */
export function NewFlightAction({ deactivated, label = 'New flight' }: { deactivated: boolean; label?: string }) {
  if (!deactivated) {
    return (
      <Link className="btn btn-primary" href="/airline/flights/new">
        {label}
      </Link>
    );
  }
  return (
    <button type="button" className="btn btn-primary" disabled title="Your airline is deactivated">
      {label}
    </button>
  );
}
