import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { AdminHideButton } from './AdminHideButton';

const mocks = vi.hoisted(() => ({
  hide: vi.fn(),
  confirm: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
  auth: { user: { id: 'a', role: 'ADMIN' } as { id: string; role: string } | null },
}));
vi.mock('@/api/admin', () => ({ hideContent: (...args: unknown[]) => mocks.hide(...args) }));
vi.mock('@/components/ConfirmProvider', () => ({ useConfirm: () => mocks.confirm }));
vi.mock('@/components/ToastProvider', () => ({ useToast: () => mocks.toast }));
vi.mock('@/components/AuthProvider', () => ({ useAuth: () => mocks.auth }));

const onHidden = vi.fn();
const confirmAndRun = async (options: { onConfirm?: () => Promise<void> }) => {
  await options.onConfirm?.();
  return true;
};

beforeEach(() => {
  mocks.auth = { user: { id: 'a', role: 'ADMIN' } };
  mocks.hide.mockReset().mockResolvedValue(undefined);
  mocks.confirm.mockReset().mockImplementation(confirmAndRun);
  mocks.toast.success.mockReset();
  mocks.toast.error.mockReset();
  onHidden.mockReset();
});

describe('AdminHideButton (GEN-10 direct hide)', () => {
  it.each(['USER', 'MODERATOR', 'HOTEL'])('is not shown to %s', (role) => {
    mocks.auth.user = { id: 'a', role };
    const { container } = render(<AdminHideButton type="POST" id="p1" onHidden={onHidden} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('is not shown to a guest', () => {
    mocks.auth.user = null;
    const { container } = render(<AdminHideButton type="POST" id="p1" onHidden={onHidden} />);
    expect(container).toBeEmptyDOMElement();
  });

  it.each([
    ['POST', 'Hide post (admin)', 'Hide this post as admin?', 'Hide post', 'The post is now hidden.'],
    ['COMMENT', 'Hide comment (admin)', 'Hide this comment as admin?', 'Hide comment', 'The comment is now hidden.'],
    ['REVIEW', 'Hide review (admin)', 'Hide this review as admin?', 'Hide review', 'The review is now hidden.'],
    ['ITINERARY', 'Hide itinerary (admin)', 'Hide this itinerary as admin?', 'Hide itinerary', 'The itinerary is now hidden.'],
  ] as const)('hides a %s after a confirmation that says nothing is deleted', async (type, button, title, confirmLabel, done) => {
    render(<AdminHideButton type={type} id="x1" name="Some item" onHidden={onHidden} />);
    await userEvent.click(screen.getByRole('button', { name: button }));
    await waitFor(() => expect(onHidden).toHaveBeenCalled());
    expect(mocks.confirm).toHaveBeenCalledWith(expect.objectContaining({
      title,
      confirmLabel,
      message: expect.stringMatching(/^“Some item”: .*Nothing is deleted, and the action is recorded in the audit log\.$/),
    }));
    expect(mocks.confirm.mock.calls[0][0].destructive).toBeUndefined();
    expect(mocks.hide).toHaveBeenCalledWith(type, 'x1');
    expect(mocks.toast.success).toHaveBeenCalledWith(done);
  });

  it('hides nothing when cancelled', async () => {
    mocks.confirm.mockResolvedValue(false);
    render(<AdminHideButton type="POST" id="p1" onHidden={onHidden} />);
    await userEvent.click(screen.getByRole('button', { name: 'Hide post (admin)' }));
    await waitFor(() => expect(mocks.confirm).toHaveBeenCalled());
    expect(mocks.hide).not.toHaveBeenCalled();
    expect(onHidden).not.toHaveBeenCalled();
  });

  it('refreshes when the content is already gone (404) and says so', async () => {
    mocks.hide.mockRejectedValue(new ApiError(404, 'Not found'));
    render(<AdminHideButton type="COMMENT" id="c1" onHidden={onHidden} />);
    await userEvent.click(screen.getByRole('button', { name: 'Hide comment (admin)' }));
    await waitFor(() => expect(onHidden).toHaveBeenCalled());
    expect(mocks.toast.success).toHaveBeenCalledWith('This content no longer exists.');
    expect(mocks.toast.error).not.toHaveBeenCalled();
  });

  it('says so when hiding fails, and nothing is refreshed', async () => {
    mocks.hide.mockRejectedValue(new ApiError(500, 'Server error'));
    render(<AdminHideButton type="POST" id="p1" onHidden={onHidden} />);
    await userEvent.click(screen.getByRole('button', { name: 'Hide post (admin)' }));
    await waitFor(() => expect(mocks.toast.error).toHaveBeenCalled());
    expect(mocks.toast.error.mock.calls[0][0]).toMatch(/^We couldn't hide it\. /);
    expect(onHidden).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Hide post (admin)' })).toBeEnabled();
  });
});
