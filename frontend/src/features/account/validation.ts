import { z } from 'zod';
import type { Messages } from '@/i18n/messages';

/** A translator for the `validation` messages (`useTranslations('validation')`). */
export type ValidationTranslator = (key: keyof Messages['validation']) => string;

/** bcrypt uses only the first 72 bytes, so the backend rejects longer passwords. */
const PASSWORD_MAX_BYTES = 72;

/** The same rules as the backend's `IsValidPassword` (ACC-01, ACC-07, ACC-08), checked before anything is sent. */
export function newPasswordSchema(t: ValidationTranslator) {
  return z
    .string()
    .min(8, t('passwordTooShort'))
    .regex(/\p{L}/u, t('passwordLetterAndDigit'))
    .regex(/\d/, t('passwordLetterAndDigit'))
    .refine((value) => new TextEncoder().encode(value).length <= PASSWORD_MAX_BYTES, t('passwordTooLong'));
}
