import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setTestLocale } from '@/test/intl';
import { LanguagePicker } from './LanguagePicker';

const reload = vi.fn();

beforeEach(() => {
  reload.mockReset();
  vi.stubGlobal('location', { ...window.location, reload });
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.cookie = 'NEXT_LOCALE=; Max-Age=0; Path=/';
});

describe('LanguagePicker', () => {
  it('offers each language written in itself and shows the current one', () => {
    render(<LanguagePicker />);
    const select = screen.getByRole('combobox', { name: 'Language' });
    expect(select).toHaveValue('en');
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['English', 'العربية', 'Deutsch']);
  });

  it('keeps the choice in the NEXT_LOCALE cookie and reloads the page', async () => {
    render(<LanguagePicker />);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Language' }), 'ar');
    expect(document.cookie).toContain('NEXT_LOCALE=ar');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('labels itself in the page language', () => {
    setTestLocale('de');
    render(<LanguagePicker />);
    expect(screen.getByRole('combobox', { name: 'Sprache' })).toHaveValue('de');
  });
});
