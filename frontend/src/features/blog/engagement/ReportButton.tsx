'use client';

import { useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { ReportDialog } from '@/components/ReportDialog';
import type { ReportTargetType } from '@/lib/reports';
import { useSignInRedirect } from './useSignInRedirect';

/** GEN-09 via SCRUM-182: opens the shared report dialog for a post or a comment; a guest is sent to log in. */
export function ReportButton({ targetType, targetId, label }: { targetType: ReportTargetType; targetId: string; label: string }) {
  const { user } = useAuth();
  const signIn = useSignInRedirect();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" className="btn" onClick={() => (user ? setOpen(true) : signIn())}>{label}</button>
      {open ? <ReportDialog targetType={targetType} targetId={targetId} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
