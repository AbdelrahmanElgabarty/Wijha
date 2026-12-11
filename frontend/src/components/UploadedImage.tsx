'use client';

import Image, { type ImageProps } from 'next/image';
import { useState } from 'react';
import { api } from '@/lib/api';

/**
 * Final test A12 ("uploaded images sometimes don't load"). Root cause: a draft or hidden post's images are served
 * only to their author (or an admin), so the browser's <img> request must carry the access cookie, which lives
 * 15 minutes. An image request cannot refresh that cookie the way an API call does, so after 15 quiet minutes the
 * images on a page opened or reloaded at that moment answered 404 while the page's own API calls refreshed fine.
 * This image retries ONCE after a failed load: it asks /auth/me (which refreshes the session when it can) and
 * loads the same address again with a query so the browser does not reuse the failed answer.
 */
export function UploadedImage({ src, alt, onError, ...rest }: ImageProps & { src: string }) {
  const [attempt, setAttempt] = useState<{ src: string; retried: boolean }>({ src, retried: false });
  // A new image address starts over.
  const current = attempt.src.split('?')[0] === src.split('?')[0] ? attempt : { src, retried: false };

  return (
    <Image
      {...rest}
      src={current.src}
      alt={alt}
      onError={(event) => {
        onError?.(event);
        if (current.retried) return;
        setAttempt({ src: current.src, retried: true });
        void api('/auth/me', { redirectOn401: false })
          .catch(() => undefined)
          .then(() => setAttempt({ src: `${src}${src.includes('?') ? '&' : '?'}retry=1`, retried: true }));
      }}
    />
  );
}
