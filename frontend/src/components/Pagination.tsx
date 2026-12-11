import { useTranslations } from 'next-intl';

interface PaginationProps {
  page: number;
  totalPages: number;
  total?: number;
  limit?: number;
  onPageChange: (page: number) => void;
}

export function Pagination({ page, totalPages, total, limit = 10, onPageChange }: PaginationProps) {
  const t = useTranslations('pagination');
  const hasPage = totalPages > 0 && Number.isSafeInteger(page) && page >= 1 && page <= totalPages;
  const first = (page - 1) * limit + 1;
  const showRange = hasPage && total !== undefined && first <= total;

  return (
    <nav aria-label={t('pagination')} className="list-pagination">
      <button type="button" className="btn" aria-label={t('previousPage')} disabled={!hasPage || page <= 1}
        onClick={() => onPageChange(page - 1)}>{t('previous')}</button>
      <span aria-live="polite" aria-atomic="true">
        {hasPage && <span>{t('pagePageOfTotalpages', { page, totalPages })}</span>}
        {showRange && <span>{t('resultsFirstPageOfTotal', { first, page: Math.min(page * limit, total), total })}</span>}
        {totalPages === 0 && <span>{t('noResults')}</span>}
      </span>
      <button type="button" className="btn" aria-label={t('nextPage')} disabled={!hasPage || page >= totalPages}
        onClick={() => onPageChange(page + 1)}>{t('next')}</button>
    </nav>
  );
}
