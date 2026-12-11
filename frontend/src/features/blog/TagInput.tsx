'use client';

import { useTranslations } from 'next-intl';
import { useId, useState, type KeyboardEvent } from 'react';
import { POST_MAX_TAGS, TAG_MAX_LENGTH } from '@/api/blog';
import { normalizeTag, tagProblem } from './postForm';
import styles from './blog.module.css';

export interface TagInputProps {
  tags: string[];
  onChange: (tags: string[]) => void;
  /** An error for the whole list, from the form or the backend. */
  error?: string;
  disabled?: boolean;
}

/**
 * BLG-08: type a tag and press Enter or a comma to add it; remove one with its × button. Tags are stored
 * lower-case like the backend does. At most 5 tags of 30 characters, and no duplicates.
 */
export function TagInput({ tags, onChange, error, disabled }: TagInputProps) {
  const tx = useTranslations('tagInput');
  const id = useId();
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const full = tags.length >= POST_MAX_TAGS;

  /**
   * Adds each finished tag in `parts` and keeps `rest` in the box. Stops at the first tag that can't be
   * added, leaves it in the box and says why, so nothing the author typed is lost.
   */
  function addParts(parts: string[], rest: string) {
    let next = tags;
    for (const part of parts) {
      const why = tagProblem(part, next);
      if (why) {
        if (next !== tags) onChange(next);
        setDraft(part.trim());
        setProblem(why);
        return;
      }
      const tag = normalizeTag(part);
      if (tag) next = [...next, tag];
    }
    if (next !== tags) onChange(next);
    setDraft(rest);
    setProblem(null);
  }

  // A comma ends a tag. It is read from the text, not the key, because phone keyboards often don't report
  // which key was pressed, and a pasted "cairo, food" should become two tags as well.
  function onType(value: string) {
    if (!value.includes(',')) {
      setDraft(value);
      setProblem(null);
      return;
    }
    const parts = value.split(',');
    const rest = parts.pop() ?? '';
    addParts(parts, rest.trimStart());
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault(); // Enter must not submit the whole post form.
      addParts([draft], '');
    } else if (event.key === 'Backspace' && draft === '' && tags.length > 0) {
      onChange(tags.slice(0, -1));
    }
  }

  const message = problem ?? error;
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>{tx('tags')}</label>
      <p id={`${id}-hint`} className="field-hint">
        {tx('pressEnterOrACommaAfter', { tagCount: tags.length, POST_MAX_TAGS })}
      </p>
      {tags.length > 0 ? (
        <ul className={styles.tags} aria-label={tx('addedTags')}>
          {tags.map((tag) => (
            <li key={tag} className={`${styles.tag} ${styles.tagChip}`}>
              <span>#{tag}</span>
              <button type="button" className={styles.tagRemove} aria-label={tx('removeTagTag', { tag })} disabled={disabled}
                onClick={() => onChange(tags.filter((t) => t !== tag))}>
                <svg viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M3 3l6 6M9 3l-6 6" /></svg>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className={styles.tagRow}>
        <input id={id} className="field-input" value={draft} maxLength={TAG_MAX_LENGTH + 10} disabled={disabled || full}
          placeholder={full ? tx('tagLimitReached') : tx('eGCairo')}
          aria-invalid={message ? true : undefined}
          aria-describedby={[`${id}-hint`, message ? `${id}-error` : null].filter(Boolean).join(' ')}
          onChange={(event) => onType(event.target.value)}
          onKeyDown={onKeyDown}
          // Row 34: a tag typed but not confirmed with Enter or a comma used to be dropped when the post was saved, so
          // the post never showed under that tag. Leaving the box (e.g. clicking Publish) now adds it.
          onBlur={() => { if (draft.trim()) addParts([draft], ''); }} />
        <button type="button" className="btn" onClick={() => addParts([draft], '')} disabled={disabled || full || !draft.trim()}>{tx('addTag')}</button>
      </div>
      {message ? <p id={`${id}-error`} className="field-error">{message}</p> : null}
    </div>
  );
}
