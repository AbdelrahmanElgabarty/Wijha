import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

/**
 * The backend sets httpOnly auth cookies, so the browser must talk to it from the SAME origin as the
 * pages. Every `/api/*` request is therefore proxied to the NestJS server (default http://localhost:3001).
 * Uploaded images (logos, photos) are served by the backend at `/uploads/*`, outside `/api`, so they need
 * their own rewrite; without it every image URL the API returns would 404 on the frontend origin.
 */
const backendUrl = process.env.BACKEND_URL ?? 'http://localhost:3001';

const nextConfig: NextConfig = {
  // The reset password address carries a secret token: never send it on as a Referer, never print it in dev.
  logging: { incomingRequests: { ignore: [/\/reset-password/] } },
  async headers() {
    return [{ source: '/reset-password', headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }] }];
  },
  // Notifications stored before the links were corrected still point at these addresses.
  async redirects() {
    return [
      { source: '/flight-bookings/:id', destination: '/bookings/flights/:id', permanent: false },
      { source: '/hotel-bookings/:id', destination: '/bookings/hotels/:id', permanent: false },
    ];
  },
  async rewrites() {
    return {
      // The /examples pages are developer references. Their layout calls notFound() in production, but a streamed
      // page has already sent 200 by then, so a production server sends them to a path that does not exist and
      // answers a real 404 before any page code runs.
      beforeFiles: process.env.NODE_ENV === 'production'
        ? [
            { source: '/examples', destination: '/__examples-not-in-production' },
            { source: '/examples/:path*', destination: '/__examples-not-in-production' },
          ]
        : [],
      afterFiles: [
        { source: '/api/:path*', destination: `${backendUrl}/api/:path*` },
        { source: '/uploads/:path*', destination: `${backendUrl}/uploads/:path*` },
      ],
      fallback: [],
    };
  },
};

export default withNextIntl(nextConfig);
