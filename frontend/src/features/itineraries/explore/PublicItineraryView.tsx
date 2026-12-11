import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import Image from 'next/image';
import Link from 'next/link';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { formatMoney } from '@/lib/formatMoney';
import { formatCalendarDate, formatDayCount } from '../format';
import { ItineraryPdfButton } from '../pdf/ItineraryPdfButton';
import { AdminDeleteItinerary } from './AdminDeleteItinerary';
import { CloneButton } from './CloneButton';
import type { PlaceNames, PublicItinerary } from './publicData';
import styles from './explore.module.css';
import { FavouriteButton } from '@/features/favourites/FavouriteButton';

type Day = PublicItinerary['days'][number];
type Category = PublicItinerary['budget']['totals'][number]['byCategory'][number]['category'];

const CATEGORY_LABELS: Record<Category, string> = {
  FOOD: 'Food',
  ACCOMMODATION: 'Accommodation',
  IN_CITY_TRANSPORT: 'In-city transport',
  ACTIVITIES: 'Activities',
  INTERCITY_TRANSPORT: 'Transport between cities',
};

function PublicDay({ day, city }: { day: Day; city: string }) {
  const t = useTranslations('publicItineraryView');
  return (
    <article className="day-card">
      <h3 className="day-card-title">
        {t('dayDaynumberCityDate', { dayNumber: day.dayNumber, city, date: formatCalendarDate(day.date) })}
      </h3>
      {day.notes ? <p className="day-card-notes">{day.notes}</p> : null}
      {day.activities.length > 0 ? (
        <ul className={styles.activities} aria-label={t('activitiesOnDayDaynumber', { dayNumber: day.dayNumber })}>
          {day.activities.map((activity) => (
            <li key={activity.id}>
              <h4 className={styles.activityName}>
                {activity.time ? <span className={styles.time}>{activity.time} </span> : null}
                {activity.name}
              </h4>
              {activity.description ? <p className="day-card-notes">{activity.description}</p> : null}
              {activity.costCents !== null ? <p className={styles.meta}>{t('costAmount', { amount: formatMoney(activity.costCents, activity.currency) })}</p> : null}
              {activity.images.length > 0 ? (
                <ul className={styles.photos}>
                  {activity.images.map((image, index) => (
                    <li key={image.id}>
                      <Image src={image.url} alt={t('namePhotoIndex', { name: activity.name, index: index + 1 })} width={128} height={96} unoptimized />
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {!day.notes && day.activities.length === 0 ? <p className="field-hint">{t('nothingPlannedForThisDayYet')}</p> : null}
    </article>
  );
}

/** ITN-21: totals per currency. Amounts in different currencies are never added together. */
function PublicBudget({ budget }: { budget: PublicItinerary['budget'] }) {
  const p = usePhrase();
  const t = useTranslations('publicItineraryView');
  return (
    <section className={styles.budget} aria-labelledby="public-budget">
      <h2 id="public-budget">{t('budget')}</h2>
      {budget.totals.length === 0 ? <p className="field-hint">{t('noCostsHaveBeenAdded')}</p> : null}
      {budget.totals.map((block) => (
        <div key={block.currency} className="card">
          <h3 className="card-title">
            {t('currencyTotalAmount', { currency: block.currency, amount: formatMoney(block.totalCents, block.currency) })}
          </h3>
          <dl className={styles.totals}>
            {block.byCategory
              .filter((line) => line.totalCents > 0)
              .map((line) => (
                <div key={line.category}>
                  <dt>{p(CATEGORY_LABELS[line.category])}</dt>
                  <dd>{formatMoney(line.totalCents, block.currency)}</dd>
                </div>
              ))}
          </dl>
          <h4 className={styles.activityName}>{t('byDay')}</h4>
          <dl className={styles.totals}>
            {block.byDay
              .filter((line) => line.totalCents > 0)
              .map((line) => (
                <div key={line.dayId}>
                  <dt>
                    {t('dayDaynumberDate', { dayNumber: line.dayNumber, date: formatCalendarDate(line.date) })}
                  </dt>
                  <dd>{formatMoney(line.totalCents, block.currency)}</dd>
                </div>
              ))}
          </dl>
        </div>
      ))}
    </section>
  );
}

/** ITN-21: a public itinerary, read-only: author, days, activities and budget. */
export function PublicItineraryView({ trip, names }: { trip: PublicItinerary; names: PlaceNames }) {
  const p = usePhrase();
  const t = useTranslations('publicItineraryView');
  const countries = trip.countryCodes.map(names.country).join(', ');
  return (
    <>
      <Breadcrumbs items={[{ label: t('home'), href: '/' }, { label: t('explore'), href: '/explore' }, { label: trip.title }]} />
      <PageHeader
        title={trip.title}
        description={t('byNameCountriesStartsDateDaycount', { name: trip.author.name, countries, date: formatCalendarDate(trip.startDate), dayCount: p(formatDayCount(trip.days.length)) })}
        action={
          <div className="row-actions">
            <FavouriteButton type="ITINERARY" itemId={trip.id} itemName={trip.title} />
            <CloneButton id={trip.id} authorId={trip.author.id} />
            {/* ITN-28 (row 30): open to guests too; the PDF follows the site theme, with a printable light link. */}
            <ItineraryPdfButton id={trip.id} publicView />
            <AdminDeleteItinerary id={trip.id} title={trip.title} />
          </div>
        }
      />
      <p>
        <Link className={styles.title} href={`/authors/${trip.author.id}`}>
          {t('moreFromName', { name: trip.author.name })}
        </Link>
      </p>
      {trip.clonedFrom ? <p className={styles.meta}>{t('basedOnATripByAuthorname', { authorName: trip.clonedFrom.authorName })}</p> : null}
      <p className="field-hint">{t('aCloneCopiesTheDaysActivities')}</p>

      <section className={styles.days} aria-labelledby="public-days">
        <h2 id="public-days">{t('dayByDay')}</h2>
        {trip.days.length === 0 ? <EmptyState headingLevel={3} title={t('noDaysYet')} description={t('theAuthorHasNotAddedAny')} /> : null}
        <ol className="day-list">
          {trip.days.map((day) => (
            <li key={day.id}>
              <PublicDay day={day} city={names.city(day.cityId)} />
            </li>
          ))}
        </ol>
      </section>

      <PublicBudget budget={trip.budget} />
    </>
  );
}
