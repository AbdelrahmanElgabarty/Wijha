import { useTranslations } from 'next-intl';
import { Skeleton } from '@/components/Skeleton';

export default function LoadingAdminDashboard() {
  const t = useTranslations('adminLoading');
  return <div role="status" aria-label={t('loadingTheAdminDashboard')}><Skeleton lines={3} /></div>;
}
