import { pageMetadata } from '@/i18n/metadata';
import type { Metadata } from 'next';
import { RequireRole } from '@/components/RequireRole';
import { ProvidersClient } from './ProvidersClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return await pageMetadata(params, 'providersAdmin');
}

export default function ProvidersPage() {
  return <RequireRole roles={['ADMIN']}><ProvidersClient /></RequireRole>;
}
