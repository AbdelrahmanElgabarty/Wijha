'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { COMMENT_MAX_LENGTH } from '@/api/blog';
import { Alert } from '@/components/Alert';
import { FormActions } from '@/components/FormActions';
import { ApiError } from '@/lib/api';
import { commentProblem } from './commentRules';
import styles from '../blog.module.css';

export interface CommentBoxProps {
  label: string;
  submitLabel: string;
  initialText?: string;
  /** Saves the trimmed text. A rejection is shown above the box. */
  onSave: (body: string) => Promise<void>;
  onCancel?: () => void;
  /** Clear the box after a successful save (adding), or leave it (editing closes the box anyway). */
  clearOnSave?: boolean;
  /** What a 409 means here (an edit of a comment a moderator hid). */
  conflictMessage?: string;
}

/** BLG-05 / BLG-07: a comment text box with a character counter, checked before sending. */
export function CommentBox({ label, submitLabel, initialText = '', onSave, onCancel, clearOnSave, conflictMessage }: CommentBoxProps) {
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('commentBox');
  const id = useId();
  const [text, setText] = useState(initialText);
  const [problem, setProblem] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ message: string; hint?: string } | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit() {
    const why = commentProblem(text);
    setProblem(why);
    setFailure(null);
    if (why) return;
    setSaving(true);
    try {
      await onSave(text.trim());
      if (clearOnSave) setText('');
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 409 && conflictMessage) {
        setFailure({ message: conflictMessage });
      } else if (error instanceof ApiError && error.statusCode === 400 && error.details.length > 0) {
        setProblem(error.details[0].message);
      } else {
        const friendly = toFriendlyError(error);
        setFailure({ message: friendly.message, hint: friendly.hint });
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className={styles.commentForm} noValidate onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      {failure ? <Alert variant="error" hint={failure.hint}>{failure.message}</Alert> : null}
      <div className="field">
        <label className="field-label" htmlFor={id}>{label}</label>
        <textarea id={id} className="field-input" rows={3} maxLength={COMMENT_MAX_LENGTH} value={text}
          aria-invalid={problem ? true : undefined}
          aria-describedby={`${id}-count${problem ? ` ${id}-error` : ''}`}
          onChange={(event) => { setText(event.target.value); setProblem(null); }} />
        <p id={`${id}-count`} className="field-hint">{t('textcountCommentMaxLengthCharacters', { textCount: text.length, COMMENT_MAX_LENGTH })}</p>
        {problem ? <p id={`${id}-error`} className="field-error">{problem}</p> : null}
      </div>
      <FormActions primaryLabel={submitLabel} submitting={saving} submittingLabel={t('savingComment')} onCancel={onCancel} />
    </form>
  );
}
