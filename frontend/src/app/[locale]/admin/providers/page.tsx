import type { Metadata } from 'next';
import { RequireRole } from '@/components/RequireRole';
import { ProvidersClient } from './ProvidersClient';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: `Providers | Admin | ${SITE_NAME}` };

export default function ProvidersPage() {
  return <RequireRole roles={['ADMIN']}><ProvidersClient /></RequireRole>;
}
