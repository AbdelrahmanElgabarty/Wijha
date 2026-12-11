'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import { createFlightBooking } from '@/api/flightBookings';
import { flightDetailsKey, type FlightCabinClass, type FlightDetails } from '@/api/flights';
import { useApi } from '@/api/useApi';
import { Alert } from '@/components/Alert';
import { useAuth } from '@/components/AuthProvider';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { Card } from '@/components/Card';
import { EmptyState } from '@/components/EmptyState';
import { FormActions } from '@/components/FormActions';
import { PageHeader } from '@/components/PageHeader';
import { Skeleton } from '@/components/Skeleton';
import { Spinner } from '@/components/Spinner';
import { TextField } from '@/components/TextField';
import { isNotFoundError } from '@/lib/api';
import { bookingStatusPath } from '@/lib/checkout';
import { VerifyEmailWarning } from '@/features/account/VerifyEmailWarning';
import type { FriendlyError } from '@/lib/apiError';
import { formatInZone } from '@/lib/formatInZone';
import { formatMoney } from '@/lib/formatMoney';
import {
  WIZARD_STEPS,
  baggageFeeCents,
  baggageLimits,
  buildBookingBody,
  emptyPassenger,
  emptyPassengers,
  estimatedTotalCents,
  isEmailNotVerified,
  localDepartureDate,
  passengerCounts,
  passengerTypeFor,
  passengerTypeLabel,
  segmentBaggage,
  segmentFareTotalCents,
  stepForErrors,
  toBookingPassengers,
  totalBagCount,
  validateBaggage,
  validatePassengerDetails,
  type BaggageLimits,
  type PassengerDraft,
  type WizardErrors,
} from './bookingWizard';
import { CABIN_LABELS, MAX_PASSENGERS, formatDuration } from './searchParams';

export interface FlightBookingWizardProps {
  /** The outbound flight in the address bar (`/flights/<id>/book`). */
  id: string;
  /** The cabin chosen on the flight page; null means the link was incomplete. */
  cabinClass: FlightCabinClass | null;
  /** Travellers carried from the search; one form per person. */
  passengers: number;
  /** The return leg of a round trip, when the search chose one. */
  returnId?: string;
  returnCabinClass?: FlightCabinClass | null;
  /** Loaded on the server; when absent the client loads the same public endpoint. */
  initialFlight?: FlightDetails;
  /** Only used by tests; the page loads the return leg in the browser. */
  initialReturnFlight?: FlightDetails;
}

type Step = 1 | 2 | 3;

function flightTitle(flight: FlightDetails): string {
  return `${flight.airline.name} ${flight.flightNumber}`;
}

function StepList({ step }: { step: Step }) {
  const p = usePhrase();
  const t = useTranslations('flightBookingWizard');
  return (
    <ol className="booking-steps" aria-label={t('bookingSteps')}>
      {WIZARD_STEPS.map((label, index) => {
        const number = (index + 1) as Step;
        return (
          <li
            key={label}
            className={['booking-step', number === step ? 'booking-step-current' : '', number < step ? 'booking-step-done' : '']
              .filter(Boolean)
              .join(' ')}
            aria-current={number === step ? 'step' : undefined}
          >
            <span className="booking-step-number" aria-hidden="true">
              {number}
            </span>
            <span>{p(label)}</span>
          </li>
        );
      })}
    </ol>
  );
}

function FlightLine({ flight, cabinClass }: { flight: FlightDetails; cabinClass: FlightCabinClass }) {
  const p = usePhrase();
  const t = useTranslations('flightBookingWizard');
  const cabin = flight.cabins.find((candidate) => candidate.cabinClass === cabinClass);
  return (
    <div className="booking-flight">
      <p className="flight-route" aria-label={t('iatacodeToIatacode2', { iataCode: flight.departureAirport.iataCode, iataCode2: flight.arrivalAirport.iataCode })}>
        <span>{flight.departureAirport.iataCode}</span>
        <span className="direction-arrow" aria-hidden="true">&#8594;</span>
        <span>{flight.arrivalAirport.iataCode}</span>
      </p>
      <p className="booking-flight-name">
        {flightTitle(flight)} · {p(CABIN_LABELS[cabinClass])}
      </p>
      <p className="booking-flight-times">
        <time dateTime={flight.departureAt}>
          {formatInZone(flight.departureAt, flight.departureAirport.timeZone, { showZone: true })}
        </time>{' '}
        <span className="direction-arrow">→</span>{' '}
        <time dateTime={flight.arrivalAt}>
          {formatInZone(flight.arrivalAt, flight.arrivalAirport.timeZone, { showZone: true })}
        </time>
      </p>
      <p className="field-hint">
        {p(formatDuration(flight.departureAt, flight.arrivalAt))}
        {cabin ? t('amountPerAdultChildren211', { amount: formatMoney(cabin.priceCents, flight.currency) }) : ''}
      </p>
    </div>
  );
}

/**
 * FLT-19 / FLT-21 / FLT-22: the three-step booking wizard. Passenger details and optional extra
 * baggage are collected first, the summary shows the flight, travellers, bags and total, and
 * confirming calls POST /api/flight-bookings, which atomically holds the seats for ten minutes and
 * returns the booking id the checkout page needs.
 */
export function FlightBookingWizard({
  id,
  cabinClass,
  passengers,
  returnId,
  returnCabinClass,
  initialFlight,
  initialReturnFlight,
}: FlightBookingWizardProps) {
  const p = usePhrase();
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('flightBookingWizard');
  const router = useRouter();
  const { user } = useAuth();
  const detail = useApi<FlightDetails>(
    flightDetailsKey(id),
    initialFlight ? { fallbackData: initialFlight, revalidateOnMount: false } : undefined,
  );
  const returnDetail = useApi<FlightDetails>(
    returnId ? flightDetailsKey(returnId) : null,
    initialReturnFlight ? { fallbackData: initialReturnFlight, revalidateOnMount: false } : undefined,
  );

  const flight = detail.data;
  const returnFlight = returnDetail.data;
  const [step, setStep] = useState<Step>(1);
  const [drafts, setDrafts] = useState<PassengerDraft[]>(() => emptyPassengers(passengers));
  const [errors, setErrors] = useState<WizardErrors>({});
  const [problem, setProblem] = useState<FriendlyError | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [serverUnverified, setServerUnverified] = useState(false);

  const friendly = detail.error ? toFriendlyError(detail.error) : null;
  const returnFriendly = returnDetail.error ? toFriendlyError(returnDetail.error) : null;
  const notFound = isNotFoundError(friendly);

  const outboundCabin = flight && cabinClass ? flight.cabins.find((cabin) => cabin.cabinClass === cabinClass) ?? null : null;
  const returnCabin =
    returnFlight && returnCabinClass
      ? returnFlight.cabins.find((cabin) => cabin.cabinClass === returnCabinClass) ?? null
      : null;
  const roundTrip = Boolean(returnId && returnCabinClass);

  const outboundBaggage = flight && cabinClass ? segmentBaggage(flight, cabinClass) : null;
  const returnBaggage = returnFlight && returnCabinClass ? segmentBaggage(returnFlight, returnCabinClass) : null;
  const limits: BaggageLimits = baggageLimits(
    [outboundBaggage, ...(roundTrip ? [returnBaggage] : [])].filter((segment): segment is NonNullable<typeof segment> => segment !== null),
    flight?.currency,
  );

  const outboundDate = flight ? localDepartureDate(flight.departureLocal) : '';
  const counts = passengerCounts(drafts, outboundDate);
  const bags = totalBagCount(drafts);
  const bagFee = baggageFeeCents(drafts, limits);
  const fares = [outboundCabin?.priceCents, ...(roundTrip ? [returnCabin?.priceCents] : [])].filter(
    (fare): fare is number => typeof fare === 'number',
  );
  const fareTotal = fares.reduce((total, fare) => total + segmentFareTotalCents(fare, counts), 0);
  const totalCents = estimatedTotalCents(fares, counts, bagFee);
  const unverified = user?.emailVerified === false || serverUnverified;

  /** Add or remove a traveller here, so the party size is not fixed by the link that opened the page. */
  function addPassenger() {
    setDrafts((current) => (current.length >= MAX_PASSENGERS ? current : [...current, emptyPassenger()]));
    setErrors({});
    setProblem(null);
  }

  function removePassenger(index: number) {
    setDrafts((current) => (current.length <= 1 ? current : current.filter((_draft, draftIndex) => draftIndex !== index)));
    setErrors({});
    setProblem(null);
  }

  function setPassenger(index: number, field: keyof Omit<PassengerDraft, 'bagWeights'>, value: string) {
    setDrafts((current) =>
      current.map((draft, draftIndex) => (draftIndex === index ? { ...draft, [field]: value } : draft)),
    );
  }

  function setBagWeight(passengerIndex: number, bagIndex: number, value: string) {
    setDrafts((current) =>
      current.map((draft, draftIndex) => {
        if (draftIndex !== passengerIndex) return draft;
        const bagWeights = draft.bagWeights.map((weight, index) => (index === bagIndex ? value : weight));
        return { ...draft, bagWeights };
      }),
    );
  }

  function addBag(passengerIndex: number) {
    setDrafts((current) =>
      current.map((draft, draftIndex) =>
        draftIndex === passengerIndex && draft.bagWeights.length < limits.maxExtraBags
          ? { ...draft, bagWeights: [...draft.bagWeights, ''] }
          : draft,
      ),
    );
  }

  function removeBag(passengerIndex: number, bagIndex: number) {
    setDrafts((current) =>
      current.map((draft, draftIndex) =>
        draftIndex === passengerIndex
          ? { ...draft, bagWeights: draft.bagWeights.filter((_weight, index) => index !== bagIndex) }
          : draft,
      ),
    );
  }

  function continueFromDetails(event: FormEvent) {
    event.preventDefault();
    const found = validatePassengerDetails(drafts, outboundDate);
    setErrors(found);
    setProblem(null);
    if (Object.keys(found).length > 0) return;
    setStep(2);
  }

  function continueFromBaggage(event: FormEvent) {
    event.preventDefault();
    const found = validateBaggage(drafts, limits);
    setErrors(found);
    setProblem(null);
    if (Object.keys(found).length > 0) return;
    setStep(3);
  }

  async function confirm() {
    if (!flight || !cabinClass || !outboundCabin) return;
    if (roundTrip && !returnCabin) return;
    setSubmitting(true);
    setProblem(null);
    setErrors({});
    try {
      const booking = await createFlightBooking(
        buildBookingBody(
          {
            outboundId: flight.id,
            cabinClass,
            ...(roundTrip && returnId && returnCabinClass ? { returnId, returnCabinClass } : {}),
          },
          toBookingPassengers(drafts),
        ),
      );
      router.push(bookingStatusPath('flight', booking.id));
    } catch (error) {
      if (isEmailNotVerified(error)) {
        setServerUnverified(true);
        setProblem({
          message: t('verifyYourEmailBeforeBooking'),
          hint: t('openTheVerificationLinkWeSent'),
          fieldErrors: {},
          retryable: false,
          status: 403,
        });
        return;
      }
      const failure = toFriendlyError(error);
      setErrors(failure.fieldErrors);
      setProblem(failure);
      const target = stepForErrors(failure.fieldErrors);
      if (target) setStep(target);
    } finally {
      setSubmitting(false);
    }
  }

  if (!flight && detail.isLoading) {
    return (
      <div className="booking-loading" aria-busy="true" aria-label={t('booking')}>
        <Skeleton lines={5} />
        <Skeleton lines={4} />
      </div>
    );
  }

  // The early states below still get the page's one h1, like the full wizard.
  const errorHeader = <PageHeader title={t('bookYourFlight')} />;

  if (!flight && notFound) {
    return (
      <>
        {errorHeader}
        <EmptyState
          title={t('flightNotFound')}
          description={t('thisFlightMayHaveBeenRemoved')}
          action={{ label: t('searchFlights'), href: '/flights' }}
        />
      </>
    );
  }

  if (!flight) {
    return (
      <>
        {errorHeader}
        <Alert
          variant="error"
          title={t('weCouldntLoadThisFlight')}
          hint={friendly?.hint}
          onRetry={friendly?.retryable ? () => void detail.mutate() : undefined}
        >
          {friendly?.message ?? t('pleaseTryAgain')}
        </Alert>
      </>
    );
  }

  if (!cabinClass || !outboundCabin) {
    return (
      <>
        {errorHeader}
        <Alert variant="error" title={t('thisBookingLinkIsIncomplete')} hint={t('chooseACabinOnTheFlight')}>
          <p>{t('theBookingWizardNeedsAFlight')}</p>
        </Alert>
        <p>
          <Link className="btn btn-primary" href={`/flights/${encodeURIComponent(id)}`}>
            {t('backToTheFlight')}
          </Link>
        </p>
      </>
    );
  }

  if (roundTrip && returnDetail.isLoading && !returnFlight) {
    return (
      <div className="booking-loading" aria-busy="true" aria-label={t('loadingTheReturnFlight')}>
        <Skeleton lines={4} />
      </div>
    );
  }

  if (roundTrip && !returnFlight) {
    return (
      <>
        {errorHeader}
        <Alert
          variant="error"
          title={t('weCouldntLoadTheReturnFlight')}
          hint={returnFriendly?.hint}
          onRetry={returnFriendly?.retryable ? () => void returnDetail.mutate() : undefined}
        >
          {returnFriendly?.message ?? t('pleaseTryAgain')}
        </Alert>
      </>
    );
  }

  if (roundTrip && !returnCabin) {
    return (
      <>
        {errorHeader}
        <Alert variant="error" title={t('thisBookingLinkIsIncomplete')} hint={t('chooseAReturnCabinOnThe')}>
          <p>{t('theReturnLegOfThisTrip')}</p>
        </Alert>
        <p>
          <Link className="btn btn-primary" href={`/flights/${encodeURIComponent(id)}`}>
            {t('backToTheFlight')}
          </Link>
        </p>
      </>
    );
  }

  const baggageText = limits.offered
    ? t('amountPerExtraBagPerPassenger', { amount: formatMoney(limits.pricePerBagCents, limits.currency), value: roundTrip ? t('forTheRoundTrip') : '', maxExtraBags: limits.maxExtraBags, maxBagWeightKg: limits.maxBagWeightKg })
    : t('thisAirlineDoesNotOfferExtra');

  return (
    <>
      <Breadcrumbs
        items={[
          { label: t('home'), href: '/' },
          { label: t('flights'), href: '/flights' },
          { label: flightTitle(flight), href: `/flights/${encodeURIComponent(id)}` },
          { label: t('book') },
        ]}
      />
      <PageHeader
        title={t('bookYourFlight')}
        description={t('iatacodeToIatacode2CabinLabelsValue', { iataCode: flight.departureAirport.iataCode, iataCode2: flight.arrivalAirport.iataCode, CABIN_LABELS: p(CABIN_LABELS[cabinClass]), value: roundTrip && returnFlight && returnCabinClass ? ` ${t('roundTrip')}` : '' })}
      />
      <StepList step={step} />
      {unverified ? <VerifyEmailWarning email={user?.email} reason={t('seatsCanOnlyBeHeldFor')} /> : null}

      {step === 1 ? (
        <form onSubmit={continueFromDetails} noValidate>
          <p className="field-hint">
            {t('enterEveryTravellerExactlyAsShown')}
          </p>
          <div className="booking-party">
            <p className="field-hint" role="status">
              {t('draftcountOfMaxPassengersTravellers', { draftCount: drafts.length, MAX_PASSENGERS })}
            </p>
            <button
              type="button"
              className="btn btn-sm"
              onClick={addPassenger}
              disabled={drafts.length >= MAX_PASSENGERS}
            >
              {t('addPassenger')}
            </button>
          </div>
          {errors.passengers ? <Alert variant="error">{errors.passengers}</Alert> : null}
          {drafts.map((draft, index) => {
            const type = passengerTypeFor(draft.dateOfBirth.trim(), outboundDate);
            return (
              <Card key={index} title={t('passengerIndex', { index: index + 1 })}>
                <div className="booking-passenger-grid">
                  <TextField
                    label={t('fullName')}
                    value={draft.fullName}
                    onChange={(event: ChangeEvent<HTMLInputElement>) => setPassenger(index, 'fullName', event.target.value)}
                    error={errors[`passengers.${index}.fullName`]}
                    autoComplete={index === 0 ? 'name' : 'off'}
                    maxLength={200}
                    required
                  />
                  <TextField
                    label={t('dateOfBirth')}
                    type="date"
                    value={draft.dateOfBirth}
                    onChange={(event: ChangeEvent<HTMLInputElement>) =>
                      setPassenger(index, 'dateOfBirth', event.target.value)
                    }
                    error={errors[`passengers.${index}.dateOfBirth`]}
                    hint={t('adult12Child211Infant')}
                    max={outboundDate || undefined}
                    required
                  />
                  <TextField
                    label={t('passportOrIdNumber')}
                    value={draft.passportOrIdNumber}
                    onChange={(event: ChangeEvent<HTMLInputElement>) =>
                      setPassenger(index, 'passportOrIdNumber', event.target.value)
                    }
                    error={errors[`passengers.${index}.passportOrIdNumber`]}
                    autoComplete="off"
                    maxLength={50}
                    required
                  />
                </div>
                <p className="field-hint" role="status">
                  {p(passengerTypeLabel(type))}
                </p>
                <div className="booking-passenger-actions">
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => removePassenger(index)}
                    disabled={drafts.length <= 1}
                    aria-label={t('removePassengerIndex', { index: index + 1 })}
                  >
                    {t('removePassenger')}
                  </button>
                </div>
              </Card>
            );
          })}
          <FormActions primaryLabel={t('continueToBaggage')} cancelHref={`/flights/${encodeURIComponent(id)}`} cancelLabel={t('backToFlight')} />
        </form>
      ) : null}

      {step === 2 ? (
        <form onSubmit={continueFromBaggage} noValidate>
          <p className="field-hint">{baggageText}</p>
          {drafts.map((draft, index) => (
            <Card key={index} title={t('baggageForFullname', { fullName: draft.fullName.trim() || t('passengerIndex2', { index: index + 1 }) })}>
              {draft.bagWeights.length === 0 ? <p className="field-hint">{t('noExtraBags')}</p> : null}
              {draft.bagWeights.map((weight, bagIndex) => (
                <div className="booking-bag-row" key={bagIndex}>
                  <TextField
                    label={t('extraBagBagindexWeightKg', { bagIndex: bagIndex + 1 })}
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0.01"
                    max={limits.maxBagWeightKg > 0 ? limits.maxBagWeightKg : undefined}
                    value={weight}
                    onChange={(event: ChangeEvent<HTMLInputElement>) =>
                      setBagWeight(index, bagIndex, event.target.value)
                    }
                    error={errors[`passengers.${index}.extraBags.${bagIndex}.weightKg`]}
                  />
                  <button type="button" className="btn btn-sm" onClick={() => removeBag(index, bagIndex)}>
                    {t('removeBag')}
                  </button>
                </div>
              ))}
              {errors[`passengers.${index}.extraBags`] ? (
                <p className="field-error">{errors[`passengers.${index}.extraBags`]}</p>
              ) : null}
              {limits.offered && draft.bagWeights.length < limits.maxExtraBags ? (
                <button type="button" className="btn btn-sm" onClick={() => addBag(index)}>
                  {t('addExtraBag')}
                </button>
              ) : null}
            </Card>
          ))}
          <FormActions
            primaryLabel={p('Continue to checkout')}
            cancelLabel={p('Back to passengers')}
            onCancel={() => setStep(1)}
          />
        </form>
      ) : null}

      {step === 3 ? (
        <div className="booking-summary">
          <Card title={t('yourFlights')}>
            <FlightLine flight={flight} cabinClass={cabinClass} />
            {roundTrip && returnFlight && returnCabinClass ? (
              <FlightLine flight={returnFlight} cabinClass={returnCabinClass} />
            ) : null}
          </Card>

          <Card title={t('passengers')}>
            <ul className="booking-passenger-list">
              {drafts.map((draft, index) => {
                const type = passengerTypeFor(draft.dateOfBirth.trim(), outboundDate);
                return (
                  <li key={index}>
                    <span className="booking-passenger-name">{draft.fullName.trim() || t('passengerIndex', { index: index + 1 })}</span>
                    <span className="field-hint">{p(passengerTypeLabel(type))}</span>
                    <span className="field-hint">
                      {draft.bagWeights.length === 0
                        ? t('noExtraBags2')
                        : t('bagweightcountExtraBagweightcountValue', { bagWeightCount: draft.bagWeights.length, value: draft.bagWeights
                            .map((weight) => t('weightKg', { weight }))
                            .join(', ') })}
                    </span>
                  </li>
                );
              })}
            </ul>
          </Card>

          <Card title={t('baggage')}>
            <p>
              {bags === 0
                ? t('noExtraBags')
                : t('bagsExtraBagsForTheTrip', { bags })}
            </p>
            <p className="field-hint">{baggageText}</p>
          </Card>

          <Card title={t('total')}>
            <dl className="booking-total">
              <div>
                <dt>{t('fares')}</dt>
                <dd>{formatMoney(fareTotal, flight.currency)}</dd>
              </div>
              <div>
                <dt>{t('extraBaggage')}</dt>
                <dd>{formatMoney(bagFee, limits.currency)}</dd>
              </div>
              <div className="booking-total-row">
                <dt>{t('totalBeforePayment')}</dt>
                <dd>{formatMoney(totalCents, flight.currency)}</dd>
              </div>
            </dl>
            <p className="field-hint">
              {t('adultsAdultsChildrenChildrenAndInfants', { adults: counts.adults, children: counts.children, infants: counts.infants })}
            </p>
          </Card>

          <Alert variant="info" title={p('Seats are held for 10 minutes')}>
            {p(
              'Checkout holds your seats and opens your booking, where you pay before the countdown ends. Nothing is charged until you pay there.',
            )}
          </Alert>

          {problem ? (
            <Alert variant="error" hint={problem.hint}>
              {problem.message}
            </Alert>
          ) : null}

          <div className="form-actions checkout-actions">
            <button type="button" className="btn" onClick={() => setStep(2)} disabled={submitting}>
              {p('Back')}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={unverified || submitting}
              aria-busy={submitting || undefined}
              onClick={() => void confirm()}
            >
              {submitting ? <Spinner size="sm" label={p('Holding seats…')} /> : null} {p('Checkout')}
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
