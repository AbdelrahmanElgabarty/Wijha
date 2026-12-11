import { HomeActions } from '@/features/home/HomeActions';
import { HomeGate } from '@/features/home/HomeGate';
import { HomeIntro } from '@/features/home/HomeIntro';

export default function HomePage() {
  return (
    <HomeGate>
      <HomeIntro />
      <HomeActions />
    </HomeGate>
  );
}
