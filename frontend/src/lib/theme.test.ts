import { afterEach, describe, expect, it, vi } from 'vitest';
import { nextTheme, readStoredTheme, setTheme, shownTheme, THEME_INIT_SCRIPT, THEME_STORAGE_KEY } from './theme';

afterEach(() => {
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
});

describe('theme choice', () => {
  it('cycles System → Light → Dark → System', () => {
    expect(nextTheme('system')).toBe('light');
    expect(nextTheme('light')).toBe('dark');
    expect(nextTheme('dark')).toBe('system');
  });

  it('defaults to System and ignores unknown stored values', () => {
    expect(readStoredTheme()).toBe('system');
    window.localStorage.setItem(THEME_STORAGE_KEY, 'purple');
    expect(readStoredTheme()).toBe('system');
  });

  it('Light and Dark go on <html> and in storage; System removes both', () => {
    setTheme('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    setTheme('system');
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });

  it('the inline start-up script applies a stored choice and ignores anything else', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'light');
    new Function(THEME_INIT_SCRIPT)();
    expect(document.documentElement.dataset.theme).toBe('light');

    delete document.documentElement.dataset.theme;
    window.localStorage.setItem(THEME_STORAGE_KEY, '"><script>');
    new Function(THEME_INIT_SCRIPT)();
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });
});

describe('shownTheme (the theme a PDF download asks for)', () => {
  afterEach(() => {
    delete document.documentElement.dataset.theme;
    vi.unstubAllGlobals();
  });

  it('is the forced theme when there is one', () => {
    document.documentElement.dataset.theme = 'dark';
    expect(shownTheme()).toBe('dark');
    document.documentElement.dataset.theme = 'light';
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    expect(shownTheme()).toBe('light');
  });

  it('follows the computer setting on "system", and is light when it cannot tell', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(prefers-color-scheme: dark)' }));
    expect(shownTheme()).toBe('dark');
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    expect(shownTheme()).toBe('light');
    vi.stubGlobal('matchMedia', undefined);
    expect(shownTheme()).toBe('light');
  });
});
