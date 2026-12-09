import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { AdminDeleteButton } from './AdminDeleteButton';

const mocks = vi.hoisted(() => ({
  remove: vi.fn(),
  confirm: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
  auth: { user: { id: 'a', role: 'ADMIN' } as { id: string; role: string; status?: string } | null, loading: false, sessionSignal: new AbortController().signal },
}));
vi.mock('@/api/admin', () => ({ deleteContent: (...args: unknown[]) => mocks.remove(...args) }));
vi.mock('@/components/ConfirmProvider', () => ({ useConfirm: () => mocks.confirm }));
vi.mock('@/components/ToastProvider', () => ({ useToast: () => mocks.toast }));
vi.mock('@/components/AuthProvider', () => ({ useAuth: () => mocks.auth }));

const onDeleted = vi.fn();
const confirmAndRun = async (options: { onConfirm?: () => Promise<void> }) => {
  await options.onConfirm?.();
  return true;
};

beforeEach(() => {
  mocks.auth = { user: { id: 'a', role: 'ADMIN' }, loading: false, sessionSignal: new AbortController().signal };
  mocks.remove.mockReset().mockResolvedValue(undefined);
  mocks.confirm.mockReset().mockImplementation(confirmAndRun);
  mocks.toast.success.mockReset();
  mocks.toast.error.mockReset();
  onDeleted.mockReset();
});

describe('AdminDeleteButton (GEN-10, row 30)', () => {
  it.each(['USER', 'MODERATOR', 'AIRLINE'])('is not shown to %s', (role) => {
    mocks.auth.user = { id: 'a', role };
    const { container } = render(<AdminDeleteButton type="ITINERARY" id="i1" onDeleted={onDeleted} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('is not shown to a guest', () => {
    mocks.auth.user = null;
    const { container } = render(<AdminDeleteButton type="ITINERARY" id="i1" onDeleted={onDeleted} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('asks in a destructive dialog that names the item and the audit log, then deletes', async () => {
    render(<AdminDeleteButton type="ITINERARY" id="i1" name="Two weeks in Egypt" onDeleted={onDeleted} />);
    await userEvent.click(screen.getByRole('button', { name: 'Delete itinerary (admin)' }));
    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
    expect(mocks.confirm).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Delete this itinerary as admin?',
      confirmLabel: 'Delete itinerary',
      destructive: true,
      message: expect.stringMatching(/^“Two weeks in Egypt”: .*audit log\.$/),
    }));
    expect(mocks.remove).toHaveBeenCalledWith('ITINERARY', 'i1');
    expect(mocks.toast.success).toHaveBeenCalledWith('The itinerary was deleted.');
  });

  it('deletes nothing when cancelled', async () => {
    mocks.confirm.mockResolvedValue(false);
    render(<AdminDeleteButton type="POST" id="p1" onDeleted={onDeleted} />);
    await userEvent.click(screen.getByRole('button', { name: 'Delete post (admin)' }));
    await waitFor(() => expect(mocks.confirm).toHaveBeenCalled());
    expect(mocks.remove).not.toHaveBeenCalled();
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it('treats an item that is already gone (404) as deleted', async () => {
    mocks.remove.mockRejectedValue(new ApiError(404, 'Not found'));
    render(<AdminDeleteButton type="COMMENT" id="c1" onDeleted={onDeleted} />);
    await userEvent.click(screen.getByRole('button', { name: 'Delete comment (admin)' }));
    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
    expect(mocks.toast.error).not.toHaveBeenCalled();
  });

  it('says so when the delete fails, and the page stays', async () => {
    mocks.remove.mockRejectedValue(new ApiError(500, 'Server error'));
    render(<AdminDeleteButton type="POST" id="p1" onDeleted={onDeleted} />);
    await userEvent.click(screen.getByRole('button', { name: 'Delete post (admin)' }));
    await waitFor(() => expect(mocks.toast.error).toHaveBeenCalled());
    expect(mocks.toast.error.mock.calls[0]![0]).toMatch(/^We couldn’t delete the post\./);
    expect(onDeleted).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Delete post (admin)' })).toBeEnabled();
  });
});
describe('admin review deletion', () => {
  beforeEach(() => {
    mocks.auth.user = { id: 'a', role: 'ADMIN', status: 'ACTIVE' };
  });

  function showReview(onUncertain = vi.fn().mockResolvedValue(undefined)) {
    const view = render(<AdminDeleteButton type="REVIEW" id="review-1" name="Sara A. · 5 out of 5 stars"
      onDeleted={onDeleted} onUncertain={onUncertain} />);
    return { ...view, onUncertain, button: screen.getByRole('button', { name: 'Delete review (admin)' }) };
  }

  it('describes the consequences and sends nothing on cancellation', async () => {
    mocks.confirm.mockResolvedValue(false);
    await userEvent.click(showReview().button);
    expect(mocks.confirm).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Delete this review as admin?',
      confirmLabel: 'Delete review',
      destructive: true,
      message: expect.stringMatching(/Sara A\. .*permanently deleted.*rating and review count will be recalculated.*cannot be undone.*audit log/),
    }));
    expect(mocks.remove).not.toHaveBeenCalled();
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it('sends one deletion even when the confirmation callback is called twice', async () => {
    let finish!: () => void;
    mocks.remove.mockReturnValue(new Promise<void>((resolve) => { finish = resolve; }));
    mocks.confirm.mockImplementation(async ({ onConfirm }) => {
      await Promise.all([onConfirm(), onConfirm()]);
      return true;
    });
    const { button } = showReview();
    await userEvent.click(button);
    expect(button).toBeDisabled();
    expect(mocks.remove).toHaveBeenCalledExactlyOnceWith('REVIEW', 'review-1', expect.any(AbortSignal));
    finish();
    await waitFor(() => expect(button).toBeEnabled());
    expect(onDeleted).toHaveBeenCalledOnce();
    expect(mocks.toast.success).toHaveBeenCalledWith('The review was deleted.');
  });

  it('refreshes an already removed review and explains the 404', async () => {
    mocks.remove.mockRejectedValue(new ApiError(404, 'Not found'));
    await userEvent.click(showReview().button);
    expect(mocks.toast.success).toHaveBeenCalledWith('The review was already gone.');
    expect(onDeleted).toHaveBeenCalledOnce();
  });

  it.each([
    [401, 'your session has ended'],
    [403, 'permission'],
  ] as const)('shows the %s failure without refreshing', async (status, message) => {
    mocks.remove.mockRejectedValue(new ApiError(status, 'Request failed'));
    const { button, onUncertain } = showReview();
    await userEvent.click(button);
    expect(mocks.toast.error).toHaveBeenCalledWith(expect.stringContaining(message));
    expect(mocks.toast.success).not.toHaveBeenCalled();
    expect(onDeleted).not.toHaveBeenCalled();
    expect(onUncertain).not.toHaveBeenCalled();
  });

  it.each([new TypeError('Failed to fetch'), new ApiError(500, 'Server error')])(
    'reconciles an uncertain response without claiming success (%s)', async (error) => {
      mocks.remove.mockRejectedValue(error);
      const { button, onUncertain } = showReview();
      await userEvent.click(button);
      expect(mocks.toast.error).toHaveBeenCalledWith(expect.stringContaining('couldn’t confirm the deletion'));
      expect(mocks.toast.success).not.toHaveBeenCalled();
      expect(onDeleted).not.toHaveBeenCalled();
      expect(onUncertain).toHaveBeenCalledOnce();
    },
  );

  it('invalidates an open confirmation at the start of logout', async () => {
    const session = new AbortController();
    mocks.auth.sessionSignal = session.signal;
    let accept!: () => Promise<void>;
    mocks.confirm.mockImplementation(({ onConfirm }) => {
      return new Promise<boolean>((resolve) => {
        accept = async () => { await onConfirm(); resolve(true); };
      });
    });
    await userEvent.click(showReview().button);
    session.abort();
    await act(accept);
    expect(mocks.remove).not.toHaveBeenCalled();
    expect(mocks.toast.success).not.toHaveBeenCalled();
  });

  it('aborts an outstanding request when a different administrator takes over', async () => {
    let pendingSignal!: AbortSignal;
    mocks.remove.mockImplementation((_type, _id, signal: AbortSignal) => {
      pendingSignal = signal;
      return new Promise<void>((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      });
    });
    const { button, rerender, onUncertain } = showReview();
    await userEvent.click(button);
    mocks.auth.user = { id: 'another-admin', role: 'ADMIN', status: 'ACTIVE' };
    rerender(<AdminDeleteButton type="REVIEW" id="review-1" onDeleted={onDeleted} onUncertain={onUncertain} />);
    expect(pendingSignal.aborted).toBe(true);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Delete review (admin)' })).toBeEnabled());
    expect(mocks.toast.success).not.toHaveBeenCalled();
  });
});
