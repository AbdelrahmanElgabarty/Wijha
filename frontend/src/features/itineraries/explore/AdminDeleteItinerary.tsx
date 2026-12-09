'use client';

import { useRouter } from 'next/navigation';
import { AdminDeleteButton } from '@/components/AdminDeleteButton';
import { refreshPublicPage } from './refreshPublicPage';

/** GEN-10 (row 30) on /explore/[id]: an admin deletes the public itinerary; its cached page is dropped and Explore opens. */
export function AdminDeleteItinerary({ id, title }: { id: string; title: string }) {
  const router = useRouter();
  return (
    <AdminDeleteButton type="ITINERARY" id={id} name={title} onDeleted={async () => {
      await refreshPublicPage(id);
      router.push('/explore');
    }} />
  );
}
