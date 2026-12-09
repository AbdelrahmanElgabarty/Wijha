import { describe, expect, it } from 'vitest';
import { directionOf, formattingLocale, isLocale, LOCALES, toLocale } from './locales';

describe('locales', () => {
  it('has English, Arabic and German, and falls back to English for anything else', () => {
    expect(LOCALES).toEqual(['en', 'ar', 'de']);
    expect(toLocale('de')).toBe('de');
    for (const value of ['xx', '', undefined, null, 'AR', 42]) expect(toLocale(value)).toBe('en');
    expect(isLocale('ar')).toBe(true);
    expect(isLocale('fr')).toBe(false);
  });

  it('writes Arabic right to left and the others left to right', () => {
    expect(directionOf('ar')).toBe('rtl');
    expect(directionOf('en')).toBe('ltr');
    expect(directionOf('de')).toBe('ltr');
  });

  it('keeps Latin digits 0-9 in Arabic numbers and dates', () => {
    const format = new Intl.NumberFormat(formattingLocale('ar')).format(2026.5);
    expect(format).toMatch(/^[0-9.,٫٬]+$/);
    expect(format.replace(/[^0-9]/g, '')).toBe('20265');
    expect(new Intl.DateTimeFormat(formattingLocale('ar'), { year: 'numeric' }).format(new Date('2026-12-09T00:00:00Z'))).toContain('2026');
  });
});
