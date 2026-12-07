'use client';

import Link from 'next/link';
import { useAuth } from '@/components/AuthProvider';

/**
 * N24: the home page's next steps. Everyone gets the two searches; a guest also gets the sign-up call to action
 * (shown only once the session check says there is no one signed in, so a signed-in user never sees it flash).
 */
export function HomeActions() {
  const { user, loading } = useAuth();
  return (
    <>
      <div className="row-actions home-actions">
        <Link className="btn btn-primary" href="/flights">
          Find flights
        </Link>
        <Link className="btn btn-primary" href="/hotels">
          Find hotels
        </Link>
      </div>
      {!loading && !user ? (
        <section className="home-signup" aria-labelledby="home-signup-title">
          <h2 id="home-signup-title">Plan your whole trip in one place</h2>
          <p>Create a free account to book, build day-by-day itineraries with a budget, and share them.</p>
          <div className="row-actions">
            <Link className="btn btn-primary" href="/register">
              Sign up
            </Link>
            <Link className="btn" href="/login">
              Log in
            </Link>
          </div>
        </section>
      ) : null}
    </>
  );
}
