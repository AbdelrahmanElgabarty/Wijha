'use client';

import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePaginated } from '@/api/usePaginated';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { DataTable, type TableColumn } from '@/components/DataTable';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { Pagination } from '@/components/Pagination';
import { ITINERARIES_PATH, type ItineraryRow } from '../api';
import { formatCalendarDate, formatDayCount } from '../format';
import { useCountries } from '../useCountries';
import { useItineraryActions } from '../useItineraryActions';
import { VisibilityBadge } from './VisibilityBadge';

/** ITN-03: my itineraries, most recently updated first (the server's order), ten per page. */
export function ItineraryList() {
  const p = usePhrase();
  const t = useTranslations('itineraryList');
  const list = usePaginated<ItineraryRow>(ITINERARIES_PATH);
  const { nameOf } = useCountries();
  const { busyId, toggleVisibility, remove } = useItineraryActions();
  const isEmpty = !list.error && list.data?.total === 0;

  const columns: TableColumn<ItineraryRow>[] = [
    {
      id: 'title',
      header: t('title'),
      cell: (row) => (
        <Link className="itinerary-title-link" href={`/itineraries/${row.id}`}>
          {row.title}
        </Link>
      ),
    },
    { id: 'countries', header: t('countries'), cell: (row) => row.countryCodes.map(nameOf).join(', ') },
    { id: 'start', header: t('starts'), cell: (row) => <span className="nowrap">{formatCalendarDate(row.startDate)}</span> },
    { id: 'days', header: t('length'), cell: (row) => <span className="nowrap">{p(formatDayCount(row.dayCount))}</span> },
    { id: 'visibility', header: t('visibility'), cell: (row) => <VisibilityBadge visibility={row.visibility} isHidden={row.isHidden} /> },
    {
      id: 'actions',
      header: t('actions'),
      cell: (row) => (
        <div className="row-actions">
          <Link className="btn btn-sm" href={`/itineraries/${row.id}/edit`} aria-label={t('editTitle', { title: row.title })}>
            {t('edit')}
          </Link>
          <button
            type="button"
            className="btn btn-sm"
            aria-label={t('valueTitle', { value: row.visibility, title: row.title })}
            disabled={busyId === row.id}
            onClick={() => void toggleVisibility(row, list.revalidate)}
          >
            {row.visibility === 'PUBLIC' ? t('makePrivate') : t('makePublic')}
          </button>
          <button
            type="button"
            className="btn btn-sm btn-quiet-danger"
            aria-label={t('deleteTitle', { title: row.title })}
            onClick={() => void remove(row, list.revalidate)}
          >
            {t('delete')}
          </button>
        </div>
      ),
    },
  ];

  return (
    <>
      <Breadcrumbs items={[{ label: t('home'), href: '/' }, { label: t('itineraries') }]} />
      <PageHeader
        title={t('myItineraries')}
        description={t('planEachTripDayByDay')}
        action={
          <div className="row-actions">
            {isEmpty ? null : (
              <Link className="btn btn-primary" href="/itineraries/new">
                {t('newItinerary')}
              </Link>
            )}
            <Link className="btn" href="/explore">
              {t('explorePublicItineraries')}
            </Link>
          </div>
        }
      />
      {isEmpty ? (
        <EmptyState
          title={t('noItinerariesYet')}
          description={t('createOneThenAddYourDays')}
          action={{ label: t('createItinerary'), href: '/itineraries/new' }}
        />
      ) : (
        <div className="itinerary-table">
          <DataTable
            caption={t('yourItineraries')}
            columns={columns}
            rows={list.items}
            rowKey={(row) => row.id}
            isLoading={list.isLoading}
            error={list.error}
            onRetry={() => void list.revalidate()}
          />
        </div>
      )}
      {list.data && !list.error && list.data.totalPages > 1 ? <Pagination {...list.data} onPageChange={list.setPage} /> : null}
    </>
  );
}
