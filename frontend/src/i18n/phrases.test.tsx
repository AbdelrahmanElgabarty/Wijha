import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import { testTranslator } from '@/test/intl';
import { PHRASE_PATTERNS } from './phrasePatterns';
import { phraseKey, translatePhrase } from './phrases';

const arabic = (text: string) =>
  translatePhrase(text, testTranslator('phrases', 'ar') as never, testTranslator('phrasePatterns', 'ar') as never);

describe('phrases', () => {
  it('names every phrase after its English text', () => {
    for (const [key, text] of Object.entries(en.phrases)) expect([text, phraseKey(text)]).toEqual([text, key]);
  });

  it('has a message for every pattern', () => {
    expect(PHRASE_PATTERNS.map(({ id }) => id).sort()).toEqual(Object.keys(en.phrasePatterns).sort());
  });

  it('translates whole sentences, sentences with a value, and lists', () => {
    expect(arabic('Awaiting payment')).toBe('في انتظار الدفع');
    expect(arabic('1 seat left')).toBe('بقي مقعد واحد');
    expect(arabic('3 seats left')).toBe('بقيت 3 مقاعد');
    expect(arabic('2 adults, 1 child')).toBe('بالغان، طفل واحد');
    expect(arabic('Cancelling 7 days or more before check-in: 50% refund')).toBe('الإلغاء قبل تسجيل الوصول بـ 7 أيام أو أكثر: استرداد 50%');
    expect(arabic('This also removes its notes, activities (2). This cannot be undone.')).toContain('الأنشطة (2)');
    expect(arabic('Check-in 20 Dec 2026 · check-out 22 Dec 2026')).toBe('تسجيل الوصول 20 Dec 2026 · تسجيل المغادرة 22 Dec 2026');
  });

  it('joins list items with the plain comma outside Arabic', () => {
    const german = (text: string) =>
      translatePhrase(text, testTranslator('phrases', 'de') as never, testTranslator('phrasePatterns', 'de') as never, ', ');
    expect(german('2 adults, 1 child')).toBe('2 Erwachsene, 1 Kind');
  });

  it('leaves text it does not know alone', () => {
    expect(arabic('Nile View Hotel')).toBe('Nile View Hotel');
    expect(arabic('مرحبًا')).toBe('مرحبًا');
    expect(arabic('Cairo, Egypt')).toBe('Cairo, Egypt');
  });
});
