'use client';

import { useRouter } from 'next/navigation';
import { AdminDeleteButton } from '@/components/AdminDeleteButton';
import { AdminHideButton } from '@/components/AdminHideButton';
import { refreshPublicPage } from './refreshPublicPage';

/**
 * GEN-10 (row 30) on /explore/[id]: an admin hides or deletes the public itinerary. Either way it leaves
 * Explore, so its cached page is dropped and Explore opens.
 */
export function AdminDeleteItinerary({ id, title }: { id: string; title: string }) {
  const router = useRouter();
  async function leave() {
    await refreshPublicPage(id);
    router.push('/explore');
  }
  return (
    <>
      <AdminHideButton type="ITINERARY" id={id} name={title} onHidden={leave} />
      <AdminDeleteButton type="ITINERARY" id={id} name={title} onDeleted={leave} />
    </>
  );
}
