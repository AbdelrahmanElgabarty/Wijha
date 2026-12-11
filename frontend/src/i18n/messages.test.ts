import { describe, expect, it } from 'vitest';
import ar from '../../messages/ar.json';
import de from '../../messages/de.json';
import en from '../../messages/en.json';
import { messagesFor, withFallback } from './messages';

type Tree = { [key: string]: string | Tree };
const keys = (tree: Tree, prefix = ''): string[] =>
  Object.entries(tree).flatMap(([key, value]) =>
    key.startsWith('_') ? [] : typeof value === 'string' ? [`${prefix}${key}`] : keys(value, `${prefix}${key}.`));
const args = (text: string) => [...text.matchAll(/\{(\w+)/g)].map((m) => m[1]).filter((a) => a !== 'count' || true).sort();
const lookup = (tree: Tree, path: string) => path.split('.').reduce<string | Tree>((node, part) => (node as Tree)[part], tree) as string;

describe('language files (GEN language phase 1)', () => {
  it.each([['ar', ar], ['de', de]] as const)('%s has exactly the English keys', (_, messages) => {
    expect(keys(messages as Tree).sort()).toEqual(keys(en as Tree).sort());
  });

  it.each([['ar', ar], ['de', de]] as const)('%s keeps the same {placeholders} and <tags> as English', (_, messages) => {
    for (const key of keys(en as Tree)) {
      const source = lookup(en as Tree, key);
      const target = lookup(messages as Tree, key);
      // "" is "not translated yet": withFallback shows the English text, placeholders included.
      if (target === '') continue;
      expect([key, [...new Set(args(target))]]).toEqual([key, [...new Set(args(source))]]);
      expect([key, target.match(/<\/?\w+>/g) ?? []]).toEqual([key, source.match(/<\/?\w+>/g) ?? []]);
    }
  });

  it.each([['ar', ar], ['de', de]] as const)('%s is marked for a native speaker review', (_, messages) => {
    expect((messages as Tree)._review).toMatch(/native .* speaker/);
  });

  it('fills missing or empty text from English and drops translator notes', () => {
    const merged = withFallback({ a: 'A', b: { c: 'C', d: 'D' } }, { _review: 'x', a: '', b: { c: 'Ç' } });
    expect(merged).toEqual({ a: 'A', b: { c: 'Ç', d: 'D' } });
    expect(messagesFor('ar').nav.home).toBe('الرئيسية');
    expect(messagesFor('en').nav.home).toBe('Home');
    expect('_review' in messagesFor('de')).toBe(false);
  });
});
