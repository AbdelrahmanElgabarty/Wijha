import ar from '../../messages/ar.json';
import de from '../../messages/de.json';
import en from '../../messages/en.json';
import type { Locale } from './locales';

export type Messages = typeof en;

type Tree = { [key: string]: string | Tree };

/** Keys starting with "_" are notes for translators (such as "_review"), never shown. */
const isNote = (key: string) => key.startsWith('_');

/**
 * The messages for a language, with English filling every key it does not have yet: untranslated text shows in
 * English instead of a key name or an error.
 */
export function withFallback(base: Tree, overrides: Tree): Tree {
  const result: Tree = {};
  for (const [key, value] of Object.entries(base)) {
    if (isNote(key)) continue;
    const override = overrides[key];
    if (typeof value === 'string') result[key] = typeof override === 'string' && override !== '' ? override : value;
    else result[key] = withFallback(value, typeof override === 'object' && override !== null ? override : {});
  }
  return result;
}

const SOURCES: Record<Locale, Tree> = { en, ar, de };

export function messagesFor(locale: Locale): Messages {
  return withFallback(en as Tree, SOURCES[locale]) as Messages;
}
