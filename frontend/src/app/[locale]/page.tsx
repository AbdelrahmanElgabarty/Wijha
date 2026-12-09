import { HomeActions } from '@/features/home/HomeActions';
import { HomeIntro } from '@/features/home/HomeIntro';

export default function HomePage() {
  return (
    <>
      <HomeIntro />
      <HomeActions />
    </>
  );
}
