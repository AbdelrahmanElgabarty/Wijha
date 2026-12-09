import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { messagesFor } from '@/i18n/messages';
import { PASSWORD_RULES, PasswordField } from './PasswordField';

const english = messagesFor('en').passwordField;

function NewPassword() {
  const [value, setValue] = useState('');
  return <PasswordField label="Password" value={value} onChange={(event) => setValue(event.target.value)} rulesFor={value} />;
}

const rule = (text: string) => screen.getByText(text).closest('li');

describe('PasswordField (live-test rows 20 and 23)', () => {
  it('hides the password until Show is pressed, then hides it again', async () => {
    render(<PasswordField label="Password" defaultValue="secret12" />);
    const input = screen.getByLabelText(/^Password/);
    expect(input).toHaveAttribute('type', 'password');
    await userEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(input).toHaveAttribute('type', 'text');
    await userEvent.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(input).toHaveAttribute('type', 'password');
  });

  it('the Show button does not submit the form', async () => {
    let submitted = false;
    render(
      <form onSubmit={(event) => { event.preventDefault(); submitted = true; }}>
        <PasswordField label="Password" />
      </form>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(submitted).toBe(false);
  });

  it('ticks each rule as the typed password meets it', async () => {
    render(<NewPassword />);
    expect(screen.getByRole('list', { name: 'What the password needs' })).toBeInTheDocument();
    for (const { key } of PASSWORD_RULES) expect(rule(english[key])).not.toHaveClass('password-rule-met');

    await userEvent.type(screen.getByLabelText(/^Password/), 'abc');
    expect(rule('A letter')).toHaveClass('password-rule-met');
    expect(rule('A digit')).not.toHaveClass('password-rule-met');
    expect(rule('At least 8 characters')).not.toHaveClass('password-rule-met');

    await userEvent.type(screen.getByLabelText(/^Password/), 'defg1');
    for (const { key } of PASSWORD_RULES) expect(rule(english[key])).toHaveClass('password-rule-met');
    expect(rule('A digit')).toHaveTextContent('(done)');
  });

  it('counts a letter of any alphabet, like the backend', () => {
    const letter = PASSWORD_RULES.find((entry) => entry.id === 'letter')!;
    expect(letter.test('كلمة1234')).toBe(true);
    expect(letter.test('12345678')).toBe(false);
  });

  it('reads the rules with the field, and shows no list for a current password', () => {
    const { unmount } = render(<NewPassword />);
    const describedBy = screen.getByLabelText(/^Password/).getAttribute('aria-describedby') ?? '';
    expect(describedBy.split(' ')).toContain(screen.getByRole('list').id);
    unmount();
    render(<PasswordField label="Current password" />);
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });
});
