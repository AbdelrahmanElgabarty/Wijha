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

  it('shows a compact face in the bar: the short code and the full name (CSS picks one), hidden from screen readers', () => {
    setTestLocale('ar');
    const { container } = render(<LanguagePicker />);
    const face = container.querySelector('.language-picker-face');
    expect(face).toHaveAttribute('aria-hidden', 'true');
    expect(face?.querySelector('.language-picker-code')).toHaveTextContent('ع');
    expect(face?.querySelector('.language-picker-name')).toHaveTextContent('العربية');
    expect(screen.getByRole('combobox', { name: 'اللغة' })).toHaveValue('ar');
  });

  it('in the phone Menu, is a select with a visible label', () => {
    const { container } = render(<LanguagePicker placement="drawer" />);
    expect(container.querySelector('.language-picker-face')).toBeNull();
    expect(screen.getByText('Language')).toBeVisible();
    expect(screen.getByRole('combobox', { name: 'Language' })).toHaveValue('en');
  });

  it('labels itself in the page language', () => {
    setTestLocale('de');
    render(<LanguagePicker />);
    expect(screen.getByRole('combobox', { name: 'Sprache' })).toHaveValue('de');
  });
});
