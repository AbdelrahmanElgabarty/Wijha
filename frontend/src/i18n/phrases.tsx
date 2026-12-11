import { useLocale, useTranslations } from 'next-intl';
import { DEFAULT_LOCALE } from './locales';
import { PHRASE_PATTERNS } from './phrasePatterns';

/**
 * Some English sentences live where no hook can run: label maps and table columns at the top of a file, zod rules,
 * helpers in `lib/`. They stay English there, and the shared components translate them when they are shown, by
 * looking the sentence up in the `phrases` namespace (the key is made from the sentence, see `phraseKey`). Sentences
 * with a value inside ("12 seats left") are recognised by `PHRASE_PATTERNS`. Text with no entry is shown as it is.
 */
type Values = Record<string, string | number>;
type Translate = ((key: string, values?: Values) => string) & { has: (key: string) => boolean };

/** "No posts yet" gives "NoPostsYet"; "post" gives "lowerPost", so "Post" and "post" can differ. */
export function phraseKey(sentence: string): string {
  const words = sentence.replace(/[’']/g, '').match(/[A-Za-z0-9]+/g) ?? [];
  const key = words.map((word) => word[0].toUpperCase() + word.slice(1)).join('');
  if (!key) return '';
  return `${/^[a-z]/.test(sentence) ? 'lower' : ''}${key}${sentence.endsWith('?') ? 'Question' : ''}`;
}

/** The comma between list items: Arabic has its own, every other language uses the plain one. */
export function listComma(locale: string): string {
  return locale === 'ar' ? '، ' : ', ';
}

export function translatePhrase(text: string, phrases: Translate, patterns: Translate, comma = '، '): string {
  const key = phraseKey(text);
  if (!key) return text;
  if (phrases.has(key)) return phrases(key);
  for (const { id, test, names } of PHRASE_PATTERNS) {
    const match = test.exec(text);
    if (!match) continue;
    const values: Values = {};
    names.forEach((name, index) => {
      const raw = match[index + 1] ?? '';
      // A name starting with "*" is itself a phrase ("check-in", a list of removed things).
      if (name.startsWith('*')) values[name.slice(1)] = raw && translatePhrase(raw, phrases, patterns, comma);
      else values[name] = /^\d{1,9}$/.test(raw) ? Number(raw) : raw || 0;
    });
    return patterns(id, values).replace(/ {2,}/g, ' ');
  }
  // "2 adults · 1 child" and "2 adults, 1 child": each part on its own.
  for (const separator of [' · ', ', ']) {
    const parts = text.split(separator);
    if (parts.length < 2) continue;
    const translated = parts.map((part) => translatePhrase(part, phrases, patterns, comma));
    const all = translated.every((part, index) => part !== parts[index]);
    if (all || (separator === ' · ' && translated.some((part, index) => part !== parts[index]))) {
      return translated.join(separator === ', ' ? comma : separator);
    }
  }
  return text;
}

/** Translates an English string for display; anything that is not a string comes back unchanged. */
export function usePhrase(): <T>(value: T) => T {
  const locale = useLocale();
  const phrases = useTranslations('phrases') as unknown as Translate;
  const patterns = useTranslations('phrasePatterns') as unknown as Translate;
  return <T,>(value: T): T => {
    if (locale === DEFAULT_LOCALE || typeof value !== 'string') return value;
    return translatePhrase(value, phrases, patterns, listComma(locale)) as T;
  };
}

/** The same for places with no hook at all, such as a cell in a table's column list. */
export function Phrase({ children }: { children: string }) {
  const p = usePhrase();
  return <>{p(children)}</>;
}
