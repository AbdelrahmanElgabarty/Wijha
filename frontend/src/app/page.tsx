import { useTranslations } from 'next-intl';
import { HomeActions } from '@/features/home/HomeActions';

export default function HomePage() {
  const t = useTranslations('common');
  return (
    <>
      <h1>{t('siteName')}</h1>
      <p>{t('siteDescription')}</p>
      <HomeActions />
    </>
  );
}
