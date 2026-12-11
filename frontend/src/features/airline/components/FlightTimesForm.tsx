'use client';

import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Alert } from '@/components/Alert';
import { FormActions } from '@/components/FormActions';
import { AirportPicker } from '@/components/pickers';
import { TextField } from '@/components/TextField';
import { useToast } from '@/components/ToastProvider';
import type { FriendlyError } from '@/lib/apiError';
import { updateFlight, type FlightDetails, type UpdateFlightBody } from '../api';
import { splitErrors } from '../fieldErrors';
import { flightTimeInputLimits, validateFlight, zoneLabel, type FlightFormErrors, type FlightFormValues } from '../flightForm';
import { FlightTimeSummaryLine } from './FlightTimeSummaryLine';
import { useAirportZone } from '../useAirportZone';

const FIELDS = ['departureAirport', 'arrivalAirport', 'departureLocalTime', 'arrivalLocalTime'] as const;

/** `2026-12-01T14:30:00+02:00` is already the airport's local time; a datetime-local input wants the first 16 characters. */
export const toLocalInput = (iso: string) => iso.slice(0, 16);

export function startingValues(flight: FlightDetails): FlightFormValues {
  return {
    flightNumber: flight.flightNumber,
    departureAirport: flight.departureAirport.iataCode,
    arrivalAirport: flight.arrivalAirport.iataCode,
    departureLocalTime: toLocalInput(flight.departureLocal),
    arrivalLocalTime: toLocalInput(flight.arrivalLocal),
  };
}

/** FLT-05: change a scheduled flight's route or times. Only what changed is sent. */
export function FlightTimesForm({ flight, onSaved }: { flight: FlightDetails; onSaved: () => void }) {
  const t = useTranslations('flightTimesForm');
  const toast = useToast();
  const start = startingValues(flight);
  const [values, setValues] = useState(start);
  const [errors, setErrors] = useState<FlightFormErrors>({});
  const [formError, setFormError] = useState<FriendlyError | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const departureZone = useAirportZone(values.departureAirport);
  const arrivalZone = useAirportZone(values.arrivalAirport);
  const [limits] = useState(() => flightTimeInputLimits());
  const set = (field: keyof FlightFormValues) => (value: string) => setValues((current) => ({ ...current, [field]: value }));

  async function submit() {
    const problems = validateFlight(values);
    setErrors(problems);
    setFormError(null);
    if (Object.keys(problems).length > 0) return;
    const body: UpdateFlightBody = {};
    for (const field of FIELDS) if (values[field] !== start[field]) body[field] = values[field];
    if (Object.keys(body).length === 0) {
      setFormError({ message: t('nothingHasChangedYet'), hint: t('changeTheRouteOrATime'), fieldErrors: {}, retryable: false });
      return;
    }
    setSubmitting(true);
    try {
      await updateFlight(flight.id, body);
      toast.success(t('flightUpdated'));
      onSaved();
    } catch (error) {
      const split = splitErrors(error, FIELDS);
      setErrors(split.fields);
      setFormError(split.form);
    } finally {
      setSubmitting(false);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void submit();
  }

  return (
    <form className="auth-form" onSubmit={onSubmit} noValidate aria-label={t('editFlight')}>
      {formError ? (
        <Alert variant="error" hint={formError.hint} onRetry={formError.retryable ? () => void submit() : undefined}>
          {formError.message}
        </Alert>
      ) : null}
      <AirportPicker label={t('departureAirport')} required value={values.departureAirport} onChange={set('departureAirport')} error={errors.departureAirport} />
      <AirportPicker label={t('arrivalAirport')} required value={values.arrivalAirport} onChange={set('arrivalAirport')} error={errors.arrivalAirport} />
      <TextField
        label={t('departureTime')}
        type="datetime-local"
        {...limits}
        hint={t('localTimeAtDepartureairportValue', { departureAirport: values.departureAirport, value: departureZone ? t('timeZoneDeparturezone', { departureZone: zoneLabel(departureZone) }) : '' })}
        required
        value={values.departureLocalTime}
        onChange={(event) => set('departureLocalTime')(event.target.value)}
        error={errors.departureLocalTime}
      />
      <TextField
        label={t('arrivalTime')}
        type="datetime-local"
        {...limits}
        hint={t('localTimeAtArrivalairportValue', { arrivalAirport: values.arrivalAirport, value: arrivalZone ? t('timeZoneArrivalzone', { arrivalZone: zoneLabel(arrivalZone) }) : '' })}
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
      <FormActions primaryLabel={t('saveChanges')} submitting={submitting} submittingLabel={t('saving')} />
    </form>
  );
}
