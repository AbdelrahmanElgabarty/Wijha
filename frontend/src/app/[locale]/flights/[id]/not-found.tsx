import type { Metadata } from 'next';
import { pageMetadata } from '@/i18n/metadata';
import { FlightNotFound } from './NotFoundBody';

export async function generateMetadata(): Promise<Metadata> {
  return await pageMetadata(undefined, 'flightNotFound');
}

// The text is in a client file: a server one would read the request for the language.
export default FlightNotFound;
