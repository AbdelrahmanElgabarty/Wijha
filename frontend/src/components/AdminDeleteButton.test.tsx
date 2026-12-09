import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { AdminDeleteButton } from './AdminDeleteButton';

const mocks = vi.hoisted(() => ({
  remove: vi.fn(),
  confirm: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
  auth: { user: { id: 'a', role: 'ADMIN' } as { id: string; role: string } | null, loading: false },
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
  mocks.auth = { user: { id: 'a', role: 'ADMIN' }, loading: false };
  mocks.remove.mockReset().mockResolvedValue(undefined);
  mocks.confirm.mockReset().mockImplementation(confirmAndRun);
  mocks.toast.success.mockReset();
  mocks.toast.error.mockReset();
  onDeleted.mockReset();
});

describe('AdminDeleteButton (GEN-10, row 30)', () => {
  it.each(['USER', 'MODERATOR', 'AIRLINE'])('is not shown to %s', (role) => {
    mocks.auth = { user: { id: 'a', role }, loading: false };
    const { container } = render(<AdminDeleteButton type="ITINERARY" id="i1" onDeleted={onDeleted} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('is not shown to a guest', () => {
    mocks.auth = { user: null, loading: false };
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
