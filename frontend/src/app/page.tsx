import { HomeActions } from '@/features/home/HomeActions';
import { SITE_NAME, SITE_TAGLINE } from '@/lib/brand';

export default function HomePage() {
  return (
    <>
      <h1>
        {SITE_NAME}: {SITE_TAGLINE.toLowerCase()}
      </h1>
      <p>Plan trips, book flights and hotels, and share itineraries.</p>
      <HomeActions />
    </>
  );
}
