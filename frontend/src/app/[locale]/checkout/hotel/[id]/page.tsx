import { pageMetadata } from '@/i18n/metadata';
import type { Metadata } from 'next';
import { Checkout } from '@/components/Checkout';
import { RequireRole } from '@/components/RequireRole';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return { ...(await pageMetadata(params, 'checkout')), robots: { index: false } };
}

export default async function HotelCheckoutPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="page">
      <RequireRole roles={['USER']}>
        <Checkout type="hotel" bookingId={id} />
      </RequireRole>
    </div>
  );
}
