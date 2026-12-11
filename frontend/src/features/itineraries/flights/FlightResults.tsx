'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { FlightSearchPage } from '@/api/flights';
import type { Schema } from '@/api/types';
import { Pagination } from '@/components/Pagination';
import type { FlightSelection } from '@/features/flights/searchParams';
import { FlightSection, RoundTripPicker, type CardExtra } from '@/features/flights/TripResults';
import type { SavedItem } from '../saved/api';
import { SaveToggle } from '../saved/SaveToggle';
import styles from './flightsTab.module.css';

export type ItineraryFlights = Schema<'ItineraryFlightsDto'>;
type Destination = ItineraryFlights['destinations'][number];

/** ITN-26: what the cards need to save and remove a flight. `saved` is null until the saved list has loaded. */
export interface FlightSaveControls {
  saved: SavedItem[] | null;
  save: (flightId: string) => Promise<unknown>;
  remove: (item: SavedItem) => Promise<unknown>;
}

/** Every page of one airport: outbound and, for a round trip, return. */
function pagesOf({ results }: Destination): FlightSearchPage[] {
  return 'outbound' in results ? [results.outbound, results.return] : [results];
}

/** The round trip being picked: the arrival airport it belongs to and the legs chosen so far. */
interface Picking {
  airport: string;
  selection: FlightSelection;
}

/**
 * ITN-26 with live-test row 10: one block per airport of the destination city. A round trip is picked and booked
 * with the same flow as the main flight search (RoundTripPicker: outbound, then a return after it lands, then ONE
 * booking), and every card keeps its Save to itinerary button. The pages of all blocks turn together.
 */
export function FlightResults({
  data,
  passengers,
  page,
  onPageChange,
  controls,
}: {
  data: ItineraryFlights;
  passengers: number;
  page: number;
  onPageChange: (page: number) => void;
  controls: FlightSaveControls;
}) {
  const t = useTranslations('flightResults');
  // One round trip at a time: picking an outbound at one airport clears a choice made at another.
  const [picking, setPicking] = useState<Picking | null>(null);
  const totalPages = Math.max(...data.destinations.flatMap((destination) => pagesOf(destination).map((leg) => leg.totalPages)), 0);

  const saveButton: CardExtra = (flight) => (
    <SaveToggle
      subject={t('flightFlightnumber', { flightNumber: flight.flightNumber })}
      ready={controls.saved !== null}
      saved={controls.saved?.find((item) => item.refId === flight.id)}
      onSave={() => controls.save(flight.id)}
      onRemove={controls.remove}
    />
  );

  return (
    <>
      {data.destinations.map((destination) => {
        const { iataCode, name } = destination.airport;
        const titleId = `flights-to-${iataCode}`;
        const { results } = destination;
        return (
          <section key={iataCode} aria-labelledby={titleId} className={styles.airport}>
            <h3 id={titleId}>
              {name} ({iataCode})
            </h3>
            {'outbound' in results ? (
              <RoundTripPicker
                route={{
                  departureAirport: data.departureAirport,
                  arrivalAirport: iataCode,
                  departureDate: data.departureDate,
                  returnDate: data.returnDate ?? undefined,
                }}
                passengers={passengers}
                outbound={results.outbound}
                inbound={results.return}
                selection={picking?.airport === iataCode ? picking.selection : {}}
                onSelectionChange={(selection) => setPicking({ airport: iataCode, selection })}
                cardExtra={saveButton}
              />
            ) : (
              <FlightSection title={t('flights')} page={results} passengers={passengers} cardExtra={saveButton} />
            )}
          </section>
        );
      })}
      {totalPages > 1 ? <Pagination page={page} totalPages={totalPages} onPageChange={onPageChange} /> : null}
    </>
  );
}
