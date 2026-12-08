/**
 * Row 29 (live test): the visitor's colour theme. "system" follows the computer's light/dark setting (the CSS
 * media query in globals.css); "light" and "dark" force it through data-theme on <html>. The choice is stored in
 * localStorage only (no account setting), so it is per browser.
 */
export type ThemeChoice = 'system' | 'light' | 'dark';

export const THEME_STORAGE_KEY = 'theme';
export const THEME_CHOICES: readonly ThemeChoice[] = ['system', 'light', 'dark'];
export const THEME_LABELS: Record<ThemeChoice, string> = { system: 'System', light: 'Light', dark: 'Dark' };

const CHANGE_EVENT = 'themechange';

function isChoice(value: unknown): value is ThemeChoice {
  return value === 'system' || value === 'light' || value === 'dark';
}

export function readStoredTheme(): ThemeChoice {
  try {
    const value = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isChoice(value) ? value : 'system';
  } catch {
    return 'system'; // storage blocked (private mode, policy): behave as "system"
  }
}

export function nextTheme(choice: ThemeChoice): ThemeChoice {
  return THEME_CHOICES[(THEME_CHOICES.indexOf(choice) + 1) % THEME_CHOICES.length];
}

/** Puts the choice on <html> (removed for "system"), stores it and tells every ThemeSwitch on the page. */
export function setTheme(choice: ThemeChoice): void {
  const root = document.documentElement;
  if (choice === 'system') delete root.dataset.theme;
  else root.dataset.theme = choice;
  try {
    if (choice === 'system') window.localStorage.removeItem(THEME_STORAGE_KEY);
    else window.localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    // Not stored: the choice still applies until the page is reloaded.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/**
 * The theme the visitor actually sees right now: the forced one (data-theme on <html>), else the computer's setting.
 * Used to ask the backend for a PDF in the same look (Ahmed, 2026-12-09).
 */
export function shownTheme(): 'light' | 'dark' {
  const forced = document.documentElement.dataset.theme;
  if (forced === 'light' || forced === 'dark') return forced;
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** For useSyncExternalStore: another tab (storage event) or this page (setTheme) changed the choice. */
export function subscribeTheme(onChange: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== THEME_STORAGE_KEY && event.key !== null) return;
    const choice = readStoredTheme();
    const root = document.documentElement;
    if (choice === 'system') delete root.dataset.theme;
    else root.dataset.theme = choice;
    onChange();
  };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onStorage);
  };
}

/**
 * Runs in <head> before the page paints, so a forced theme never flashes the other one first. Kept tiny and
 * self-contained (no imports): it is inlined as a string.
 */
export const THEME_INIT_SCRIPT =
  `try{var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});` +
  `if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}`;
