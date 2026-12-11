import { describe, expect, it } from 'vitest';
import ar from '../../messages/ar.json';
import de from '../../messages/de.json';
import en from '../../messages/en.json';
import { messagesFor, withFallback } from './messages';

type Tree = { [key: string]: string | Tree };
const keys = (tree: Tree, prefix = ''): string[] =>
  Object.entries(tree).flatMap(([key, value]) =>
    key.startsWith('_') ? [] : typeof value === 'string' ? [`${prefix}${key}`] : keys(value, `${prefix}${key}.`));
/** The placeholder names in a message. Text inside a plural or select branch is read too, but a branch is not a name. */
const args = (text: string): string[] => {
  const names: string[] = [];
  let at = 0;
  const read = (inBranch: boolean) => {
    while (at < text.length) {
      const char = text[at++];
      if (char === '}' && inBranch) return;
      if (char !== '{') continue;
      const [, name, next] = /^\s*(\w+)\s*([,}])/.exec(text.slice(at)) ?? [];
      names.push(name);
      at = text.indexOf(next, at) + 1;
      if (next === '}') continue;
      // "{n, plural, one {...} other {...}}": read each branch until the brace that closes the whole thing.
      while (at < text.length && text[at] !== '}') if (text[at++] === '{') read(true);
      at++;
    }
  };
  read(false);
  return names.sort();
};
const lookup = (tree: Tree, path: string) => path.split('.').reduce<string | Tree>((node, part) => (node as Tree)[part], tree) as string;

describe('language files (GEN language phase 1)', () => {
  it.each([['ar', ar], ['de', de]] as const)('%s has exactly the English keys', (_, messages) => {
    expect(keys(messages as Tree).sort()).toEqual(keys(en as Tree).sort());
  });

  it.each([['ar', ar], ['de', de]] as const)('%s keeps the same {placeholders} and <tags> as English, with nothing empty', (_, messages) => {
    for (const key of keys(en as Tree)) {
      const source = lookup(en as Tree, key);
      const target = lookup(messages as Tree, key);
      expect([key, target.trim()]).not.toEqual([key, '']);
      expect([key, [...new Set(args(target))]]).toEqual([key, [...new Set(args(source))]]);
      expect([key, [...(target.match(/<\/?\w+>/g) ?? [])].sort()]).toEqual([key, [...(source.match(/<\/?\w+>/g) ?? [])].sort()]);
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
