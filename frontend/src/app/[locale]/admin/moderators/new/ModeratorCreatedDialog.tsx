'use client';

import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import type { CreatedModerator, CreateModeratorBody } from '@/api/admin';
import { moderatorRoles } from './moderatorFormSchema';
import styles from './moderators.module.css';

interface Props {
  account: Pick<CreatedModerator, 'name' | 'email'>;
  role: CreateModeratorBody['role'];
  providerName: string;
  temporaryPassword: string;
  onDismiss: () => void;
}

export function ModeratorCreatedDialog({ account, role, providerName, temporaryPassword, onDismiss }: Props) {
  const p = usePhrase();
  const t = useTranslations('moderatorCreatedDialog');
  const dialog = useRef<HTMLDialogElement>(null);
  const done = useRef<HTMLButtonElement>(null);
  const [copy, setCopy] = useState<'idle' | 'copied' | 'manual'>('idle');
  const title = useId();
  const help = useId();

  useEffect(() => {
    const panel = dialog.current;
    panel?.showModal();
    done.current?.focus();
    return () => panel?.close();
  }, []);

  useEffect(() => {
    if (copy !== 'copied') return;
    const timer = setTimeout(() => setCopy('idle'), 1500);
    return () => clearTimeout(timer);
  }, [copy]);

  async function copyPassword() {
    try {
      await navigator.clipboard.writeText(temporaryPassword);
      setCopy('copied');
    } catch {
      setCopy('manual');
    }
  }

  return (
    <dialog className={styles.dialog} ref={dialog} aria-labelledby={title} aria-describedby={help}
      onCancel={(event) => { event.preventDefault(); onDismiss(); }}
      onClose={() => { if (dialog.current && !dialog.current.open) onDismiss(); }}>
      <h2 id={title}>{t('moderatorCreatedSuccessfully')}</h2>
      <dl className={styles.identity}>
        <dt>{t('name')}</dt><dd>{account.name}</dd>
        <dt>{t('email')}</dt><dd>{account.email}</dd>
        <dt>{t('role')}</dt><dd>{p(moderatorRoles[role].label)}</dd>
        <dt>{t('provider')}</dt><dd>{providerName}</dd>
      </dl>
      <label className="field">
        <span className="field-label">{t('temporaryPassword')}</span>
        <textarea className={`field-input ${styles.secret}`} readOnly rows={2} spellCheck={false}
          value={temporaryPassword} onFocus={(event) => event.currentTarget.select()} />
      </label>
      <button type="button" className="btn" onClick={() => void copyPassword()}>
        {copy === 'copied' ? t('copied') : t('copyPassword')}
      </button>
      <span role="status" className="field-hint">
        {copy === 'copied' ? t('passwordCopied') : copy === 'manual' ? t('selectThePasswordAndCopyIt') : ''}
      </span>
      <div id={help}>
        <p>{t('thisPasswordIsValidForOne')}</p>
        <p>{t('shareItSecurelyYouCannotReopen')}</p>
      </div>
      <button ref={done} type="button" className="btn btn-primary" onClick={onDismiss}>{t('done')}</button>
    </dialog>
  );
}
