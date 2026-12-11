'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { ActionTiles } from '@/components/ActionTiles';
import { useAuth } from '@/components/AuthProvider';

/**
 * N24: the home page's next steps. Everyone gets the two searches; a guest also gets the sign-up call to action
 * (shown only once the session check says there is no one signed in, so a signed-in user never sees it flash).
 */
export function HomeActions() {
  const t = useTranslations('home');
  const tc = useTranslations('common');
  const { user, loading } = useAuth();
  return (
    <>
      <div className="row-actions home-actions">
        <Link className="btn btn-primary" href="/flights">
          {t('findFlights')}
        </Link>
        <Link className="btn btn-primary" href="/hotels">
          {t('findHotels')}
        </Link>
      </div>
      {/* Final test A8c: logging out lands here, so the home page shows what the site offers instead of two bare buttons. */}
      <ActionTiles
        label={t('tilesLabel')}
        tiles={[
          { href: '/flights', icon: 'plane', title: t('findFlights'), description: t('flightsText') },
          { href: '/hotels', icon: 'rooms', title: t('findHotels'), description: t('hotelsText') },
          { href: '/explore', icon: 'map', title: t('exploreTitle'), description: t('exploreText') },
          { href: '/blog', icon: 'pen', title: t('blogTitle'), description: t('blogText') },
        ]}
      />
      {!loading && !user ? (
        <section className="home-signup" aria-labelledby="home-signup-title">
          <h2 id="home-signup-title">{t('signupTitle')}</h2>
          <p>{t('signupText')}</p>
          <div className="row-actions">
            <Link className="btn btn-primary" href="/register">
              {t('signUp')}
            </Link>
            <Link className="btn" href="/login">
              {tc('logIn')}
            </Link>
          </div>
        </section>
      ) : null}
    </>
  );
}
