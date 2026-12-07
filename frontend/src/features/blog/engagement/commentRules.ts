import { COMMENT_MAX_LENGTH } from '@/api/blog';

/** BLG-05 / BLG-07: why a comment cannot be sent, or null. Same rule as the backend: non-empty after trimming, at most 500. */
export function commentProblem(text: string): string | null {
  const body = text.trim();
  if (!body) return 'Write something before posting.';
  if (body.length > COMMENT_MAX_LENGTH) return `Use at most ${COMMENT_MAX_LENGTH} characters.`;
  return null;
}
