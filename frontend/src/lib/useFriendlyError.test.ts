import { describe, expect, it } from 'vitest';
import { messagesFor } from '@/i18n/messages';
import { testTranslator } from '@/test/intl';
import { toFriendlyError } from './apiError';
import { localizeError } from './useFriendlyError';

const t = (locale: 'en' | 'ar' | 'de') => testTranslator('errors', locale) as unknown as (key: string, values?: Record<string, string | number>) => string;
const fail = (status: number, body?: unknown, retryAfter?: string) => ({ status, body, retryAfter });

describe('localizeError', () => {
  it('keeps the English text, and the server reason for a 409 or 400, in English', () => {
    const conflict = localizeError(toFriendlyError(fail(409, { message: 'Not enough seats left' })), t('en'), 'en');
    expect(conflict.message).toBe('Not enough seats left');
    expect(localizeError(toFriendlyError(fail(500)), t('en'), 'en').message).toBe('Something went wrong on our side.');
  });

  it('B2: the deactivated-airline 403 is translated in every language, and English matches toFriendlyError', () => {
    const error = toFriendlyError(fail(403, { message: 'This airline is deactivated' }));
    expect(localizeError(error, t('en'), 'en')).toMatchObject({ message: error.message, hint: error.hint });
    for (const locale of ['ar', 'de'] as const) {
      const local = localizeError(error, t(locale), locale);
      expect(local.message).toBe(messagesFor(locale).errors.airlineDeactivated.message);
      expect(local.hint).toBe(messagesFor(locale).errors.airlineDeactivated.hint);
      expect(local.message).not.toBe(error.message);
    }
    const unlinked = toFriendlyError(fail(403, { message: 'Only an airline moderator can create flights' }));
    expect(localizeError(unlinked, t('en'), 'en').message).toBe(unlinked.message);
    expect(localizeError(unlinked, t('ar'), 'ar').message).toBe(messagesFor('ar').errors.noAirlineLinked.message);
  });

  it('shows our translated sentence instead of the server English in other languages', () => {
    const error = toFriendlyError(fail(409, { message: 'Not enough seats left' }));
    const german = localizeError(error, t('de'), 'de');
    expect(german.message).toBe(messagesFor('de').errors.conflict.message);
    expect(german.message).not.toContain('seats');
    expect(german.hint).toBe(messagesFor('de').errors.conflict.hint);
    expect(localizeError(error, t('ar'), 'ar').message).toBe(messagesFor('ar').errors.conflict.message);
  });

  it('says how long to wait after a 429, in the language of the page', () => {
    const error = toFriendlyError(fail(429, undefined, '90'));
    expect(error.waitSeconds).toBe(90);
    expect(localizeError(error, t('en'), 'en').hint).toBe('Please try again in 2 minutes.');
    expect(localizeError(error, t('de'), 'de').hint).toContain('2');
    expect(localizeError(toFriendlyError(fail(429, undefined, '30')), t('en'), 'en').hint).toBe('Please try again in 30 seconds.');
  });

  it('leaves an error a caller wrote itself, which has no key, as it is', () => {
    const own = { message: 'Mine', hint: 'Do this', fieldErrors: {}, retryable: false };
    expect(localizeError(own, t('de'), 'de')).toBe(own);
  });

  it('keeps field messages from the server and the status', () => {
    const error = toFriendlyError(fail(400, { details: [{ field: 'email', message: 'email must be valid' }] }));
    const german = localizeError(error, t('de'), 'de');
    expect(german.fieldErrors).toEqual({ email: 'email must be valid' });
    expect(german.status).toBe(400);
    expect(german.message).toBe(messagesFor('de').errors.fields.message);
  });
});
