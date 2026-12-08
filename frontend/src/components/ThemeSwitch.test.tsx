import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { THEME_STORAGE_KEY } from '@/lib/theme';
import { ThemeSwitch } from './ThemeSwitch';

afterEach(() => {
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
});

describe('ThemeSwitch', () => {
  it('starts on System and cycles Light, Dark, System, updating <html>', async () => {
    const user = userEvent.setup();
    render(<ThemeSwitch />);
    const button = screen.getByRole('button', { name: 'Theme: System. Switch to Light' });

    await user.click(button);
    expect(button).toHaveAccessibleName('Theme: Light. Switch to Dark');
    expect(document.documentElement.dataset.theme).toBe('light');

    await user.click(button);
    expect(button).toHaveAccessibleName('Theme: Dark. Switch to System');
    expect(document.documentElement.dataset.theme).toBe('dark');

    await user.click(button);
    expect(button).toHaveAccessibleName('Theme: System. Switch to Light');
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  it('shows the stored choice', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    render(<ThemeSwitch />);
    expect(screen.getByRole('button', { name: /^Theme: Dark/ })).toBeInTheDocument();
  });

  it('follows a change made in another tab', () => {
    render(<ThemeSwitch />);
    act(() => {
      window.localStorage.setItem(THEME_STORAGE_KEY, 'light');
      window.dispatchEvent(new StorageEvent('storage', { key: THEME_STORAGE_KEY }));
    });
    expect(screen.getByRole('button', { name: /^Theme: Light/ })).toBeInTheDocument();
    expect(document.documentElement.dataset.theme).toBe('light');
  });
});
