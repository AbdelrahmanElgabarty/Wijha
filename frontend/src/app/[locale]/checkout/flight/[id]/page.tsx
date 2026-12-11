import { redirect } from 'next/navigation';
import { bookingStatusPath } from '@/lib/checkout';

/**
 * Payment flow (2026-12-11): the card is asked for only on the booking page, after "Pay now". This old checkout address
 * (bookmarks, emails, the browser history) now opens the booking page, where the countdown and "Pay now" are.
 */
export default async function FlightCheckoutPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(bookingStatusPath('flight', id));
}
