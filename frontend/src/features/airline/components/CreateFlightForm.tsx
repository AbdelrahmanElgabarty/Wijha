'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Alert } from '@/components/Alert';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { FormActions } from '@/components/FormActions';
import { PageHeader } from '@/components/PageHeader';
import { AirportPicker } from '@/components/pickers';
import { TextField } from '@/components/TextField';
import { useToast } from '@/components/ToastProvider';
import { ApiError } from '@/lib/api';
import type { FriendlyError } from '@/lib/apiError';
import { createFlight } from '../api';
import { useOwnAirline } from '../useOwnAirline';
import { flightTimeInputLimits, validateFlight, zoneLabel, type FlightFormErrors, type FlightFormValues } from '../flightForm';
import { FlightTimeSummaryLine } from './FlightTimeSummaryLine';
import { useAirportZone } from '../useAirportZone';

const EMPTY: FlightFormValues = { flightNumber: '', departureAirport: '', arrivalAirport: '', departureLocalTime: '', arrivalLocalTime: '' };
const FIELDS = Object.keys(EMPTY) as Array<keyof FlightFormValues>;

function zoneHint(airport: string, zone: string | undefined, which: string): string {
  if (!airport) return `Choose the ${which} airport first: this time is local to it.`;
  return zone ? `Local time at ${airport}, time zone ${zoneLabel(zone)}.` : `Local time at ${airport}.`;
}

/** An IATA airport code from the address (?from=JFK&to=CAI), or '' when it is missing or malformed. */
const iata = (value: string | undefined) => (value && /^[A-Z]{3}$/.test(value) ? value : '');

/**
 * FLT-03: create a flight. Times are typed in each airport's own local time; the backend converts them to UTC.
 * Final test C2: `from`/`to` pre-fill the airports, for "Create the return flight" on a flight's page.
 */
export function CreateFlightForm({ from, to }: { from?: string; to?: string } = {}) {
  const toFriendlyError = useFriendlyError();
  const tx = useTranslations('createFlightForm');
  const t = useTranslations('airlineFlights');
  const router = useRouter();
  const toast = useToast();
  const [values, setValues] = useState<FlightFormValues>(() => ({ ...EMPTY, departureAirport: iata(from), arrivalAirport: iata(to) }));
  const isReturn = iata(from) !== '' && iata(to) !== '' && iata(from) !== iata(to);
  const [errors, setErrors] = useState<FlightFormErrors>({});
  const [formError, setFormError] = useState<FriendlyError | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const departureZone = useAirportZone(values.departureAirport);
  const arrivalZone = useAirportZone(values.arrivalAirport);
  const [limits] = useState(() => flightTimeInputLimits());
  const { deactivated } = useOwnAirline();

  const set = (field: keyof FlightFormValues) => (value: string) => setValues((current) => ({ ...current, [field]: value }));

  async function submit() {
    const problems = validateFlight(values);
    setErrors(problems);
    setFormError(null);
    if (Object.keys(problems).length > 0) return;

    setSubmitting(true);
    try {
      const flight = await createFlight({ ...values, flightNumber: values.flightNumber.trim() });
      toast.success(tx('flightFlightnumberCreatedAddItsCabins', { flightNumber: values.flightNumber.trim().toUpperCase() }));
      router.push(`/airline/flights/${flight.id}`);
    } catch (error) {
      const friendly = toFriendlyError(error);
      const known: FlightFormErrors = {};
      for (const field of FIELDS) if (friendly.fieldErrors[field]) known[field] = friendly.fieldErrors[field];
      // A duplicate flight number is a 409 that still carries `details`, which toFriendlyError only reads on a 400.
      if (error instanceof ApiError) {
        for (const { field, message } of error.details) {
          if ((FIELDS as string[]).includes(field)) known[field as keyof FlightFormValues] = message;
        }
      }
      setErrors(known);
      if (Object.keys(known).length === 0) setFormError(friendly);
      setSubmitting(false);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void submit();
  }

  const breadcrumbs = (
    <Breadcrumbs items={[{ label: tx('home'), href: '/airline' }, { label: tx('flights'), href: '/airline/flights' }, { label: tx('newFlight') }]} />
  );
  if (deactivated) {
    // B2: the server refuses a new flight for a deactivated airline, so the form is not offered (the banner above
    // the page says why and what to do).
    return (
      <>
        {breadcrumbs}
        <PageHeader title={tx('createAFlight')} description={tx('youCantCreateFlightsWhileYour')} />
      </>
    );
  }

  return (
    <>
      {breadcrumbs}
      <PageHeader title={tx('createAFlight')} description={tx('enterTheRouteAndEachTime')} />
      {isReturn ? <Alert variant="info">{t('returnPrefilled')}</Alert> : null}
      <p className="field-hint">{t('roundTripHint')}</p>
      <form className="auth-form" onSubmit={onSubmit} noValidate>
        {formError ? (
          <Alert variant="error" hint={formError.hint} onRetry={formError.retryable ? () => void submit() : undefined}>
            {formError.message}
          </Alert>
        ) : null}
        <TextField
          label={tx('flightNumber')}
          name="flightNumber"
          hint={tx('yourAirlinesCodeFollowedBy1')}
          required
          value={values.flightNumber}
          onChange={(event) => set('flightNumber')(event.target.value)}
          error={errors.flightNumber}
        />
        <AirportPicker label={tx('departureAirport')} required value={values.departureAirport} onChange={set('departureAirport')} error={errors.departureAirport} />
        <AirportPicker label={tx('arrivalAirport')} required value={values.arrivalAirport} onChange={set('arrivalAirport')} error={errors.arrivalAirport} />
        <TextField
          label={tx('departureTime')}
          name="departureLocalTime"
          type="datetime-local"
          {...limits}
          hint={zoneHint(values.departureAirport, departureZone, 'departure')}
          required
          value={values.departureLocalTime}
          onChange={(event) => set('departureLocalTime')(event.target.value)}
          error={errors.departureLocalTime}
        />
        <TextField
          label={tx('arrivalTime')}
          name="arrivalLocalTime"
          type="datetime-local"
          {...limits}
          hint={zoneHint(values.arrivalAirport, arrivalZone, 'arrival')}
          required
          value={values.arrivalLocalTime}
          onChange={(event) => set('arrivalLocalTime')(event.target.value)}
          error={errors.arrivalLocalTime}
        />
        <FlightTimeSummaryLine
          departureLocal={values.departureLocalTime}
          departureZone={departureZone}
          arrivalLocal={values.arrivalLocalTime}
          arrivalZone={arrivalZone}
          arrivalAirport={values.arrivalAirport}
        />
        <FormActions primaryLabel={tx('createFlight')} submitting={submitting} submittingLabel={tx('creatingFlight')} cancelHref="/airline" />
      </form>
    </>
  );
}
