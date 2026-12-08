'use client';

import { useSyncExternalStore } from 'react';
import { nextTheme, readStoredTheme, setTheme, subscribeTheme, THEME_LABELS, type ThemeChoice } from '@/lib/theme';

const ICONS: Record<ThemeChoice, string> = { system: '◐', light: '☀', dark: '☾' };

// The server cannot know the stored choice; it renders "System" and the client corrects it after hydration.
const serverSnapshot = (): ThemeChoice => 'system';

/** Row 29: one button that cycles System → Light → Dark. The label says the current theme and the next one. */
export function ThemeSwitch() {
  const choice = useSyncExternalStore(subscribeTheme, readStoredTheme, serverSnapshot);
  const next = nextTheme(choice);
  return (
    <button
      type="button"
      className="btn btn-sm theme-switch"
      aria-label={`Theme: ${THEME_LABELS[choice]}. Switch to ${THEME_LABELS[next]}`}
      title={`Theme: ${THEME_LABELS[choice]}`}
      onClick={() => setTheme(next)}
    >
      <span aria-hidden="true">{ICONS[choice]}</span>
      <span className="theme-switch-label">{THEME_LABELS[choice]}</span>
    </button>
  );
}
