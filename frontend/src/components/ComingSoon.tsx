import { useTranslations } from 'next-intl';
import { Breadcrumbs } from './Breadcrumbs';
import { EmptyState } from './EmptyState';
import { PageHeader } from './PageHeader';

/** GEN-14: stand-in for a page whose feature is not built yet, so no navigation link ends in a 404. */
export function ComingSoon({ title, description }: { title: string; description?: string }) {
  const t = useTranslations('comingSoon');
  return (
    <>
      <Breadcrumbs items={[{ label: t('home'), href: '/' }, { label: title }]} />
      <PageHeader title={title} description={description ?? t('weAreStillBuildingThisPage')} />
      <EmptyState
        icon="🚧"
        title={t('comingSoon')}
        description={t('checkBackShortly')}
        action={{ label: t('backToHome'), href: '/' }}
      />
    </>
  );
}
