import type { Metadata } from 'next';
import { RegisterForm } from '@/features/account/RegisterForm';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: `Register | ${SITE_NAME}` };

export default function RegisterPage() {
  return <RegisterForm />;
}
