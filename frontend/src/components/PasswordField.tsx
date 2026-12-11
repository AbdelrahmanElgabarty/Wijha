'use client';

import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import type { InputHTMLAttributes, Ref } from 'react';

/** ACC-01 / ACC-08: the account password rules, each checked on its own so the form can show them live. */
export const PASSWORD_RULES: { id: string; key: 'ruleLength' | 'ruleLetter' | 'ruleDigit'; test: (value: string) => boolean }[] = [
  { id: 'length', key: 'ruleLength', test: (value) => value.length >= 8 },
  { id: 'letter', key: 'ruleLetter', test: (value) => /\p{L}/u.test(value) },
  { id: 'digit', key: 'ruleDigit', test: (value) => /\d/.test(value) },
];

export interface PasswordFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'type'> {
  label: string;
  hint?: string;
  error?: string;
  /** When given, the rules are listed under the field and tick as this value meets each one. */
  rulesFor?: string;
  ref?: Ref<HTMLInputElement>;
}

/**
 * A labelled password input with a Show/Hide button (live-test row 23) and, for a new password, a live list of the
 * rules (row 20). The button keeps focus in the form and says what it does; the rule list is tied to the input with
 * aria-describedby, so a screen reader reads it with the field instead of announcing every keystroke.
 */
export function PasswordField({ label, hint, error, required, className, rulesFor, ...input }: PasswordFieldProps) {
  const t = useTranslations('passwordField');
  const p = usePhrase();
  const id = useId();
  const [visible, setVisible] = useState(false);
  const hintId = `${id}-hint`;
  const rulesId = `${id}-rules`;
  const errorId = `${id}-error`;
  const describedBy =
    [hint ? hintId : null, rulesFor !== undefined ? rulesId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined;

  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {label}
        {required ? (
          <span className="field-required" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>
      {hint ? (
        <p id={hintId} className="field-hint">
          {p(hint)}
        </p>
      ) : null}
      <div className="password-field">
        <input
          {...input}
          id={id}
          type={visible ? 'text' : 'password'}
          required={required}
          className={['field-input', className].filter(Boolean).join(' ')}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
        />
        <button
          type="button"
          className="btn btn-sm password-toggle"
          aria-controls={id}
          aria-label={t(visible ? 'hide' : 'show', { label: label.toLocaleLowerCase() })}
          onClick={() => setVisible((shown) => !shown)}
        >
          {visible ? t('hideShort') : t('showShort')}
        </button>
      </div>
      {rulesFor !== undefined ? (
        <ul id={rulesId} className="password-rules" aria-label={t('rulesLabel')}>
          {PASSWORD_RULES.map((rule) => {
            const met = rule.test(rulesFor);
            return (
              <li key={rule.id} className={met ? 'password-rule password-rule-met' : 'password-rule'}>
                <span aria-hidden="true">{met ? '✓' : '○'}</span> {t(rule.key)}
                <span className="visually-hidden">{met ? t('done') : t('notYet')}</span>
              </li>
            );
          })}
        </ul>
      ) : null}
      {error ? (
        <p id={errorId} className="field-error">
          {p(error)}
        </p>
      ) : null}
    </div>
  );
}
