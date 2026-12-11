import type { Metadata } from 'next';
import { pageMetadata } from '@/i18n/metadata';
import { PublicItineraryNotFound } from './NotFoundBody';

export async function generateMetadata(): Promise<Metadata> {
  return { ...(await pageMetadata(undefined, 'itineraryNotFoundExplore')), robots: { index: false } };
}

// The text is in a client file: a server one would read the request for the language.
export default PublicItineraryNotFound;
