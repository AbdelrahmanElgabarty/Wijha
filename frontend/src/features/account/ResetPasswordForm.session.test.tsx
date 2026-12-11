import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SWRProvider } from '@/api/SWRProvider';
import { AuthProvider, useAuth } from '@/components/AuthProvider';
import { ResetPasswordForm } from './ResetPasswordForm';

const replace = vi.fn();
const success = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));
vi.mock('@/components/ToastProvider', () => ({ useToast: () => ({ success }) }));

// The open-time link check is its own module (resetLink.test.ts); here the link is treated as still usable.
const linkUsable = vi.hoisted(() => vi.fn(async () => true as boolean | null));
vi.mock('./resetLink', () => ({ isResetLinkUsable: linkUsable }));

const fetchMock = vi.fn();
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  replace.mockReset();
  success.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

function SignedIn() {
  return <p>{useAuth().user ? 'signed in' : 'guest'}</p>;
}

// The real providers on purpose: SWRProvider remounts the whole page when a signed-in user is forgotten.
describe('ResetPasswordForm while signed in (ACC-07)', () => {
  it('ends the dead session and goes to the login page with a confirmation', async () => {
    let changed = false;
    fetchMock.mockImplementation((url: string) => {
      if (url === '/api/auth/reset-password') {
        changed = true;
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      return Promise.resolve(changed ? json(401, {}) : json(200, { id: '1', email: 'a@b.co', role: 'USER' }));
    });
    render(
      <AuthProvider>
        <SWRProvider>
          <SignedIn />
          <ResetPasswordForm token="t" />
        </SWRProvider>
      </AuthProvider>,
    );
    await screen.findByText('signed in');
    await userEvent.type(screen.getByLabelText(/^New password/), 'N3wPassw0rd');
    await userEvent.type(screen.getByLabelText(/^Confirm new password/), 'N3wPassw0rd');
    await userEvent.click(screen.getByRole('button', { name: 'Set new password' }));

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/login'));
    expect(success).toHaveBeenCalledWith('Password changed, please log in again.');
    expect(screen.getByText('guest')).toBeInTheDocument();
    // The page was remounted: the spent token must not come back as a form that can be sent again.
    expect(screen.queryByRole('button', { name: 'Set new password' })).not.toBeInTheDocument();
    expect(screen.getByText('Your password has been changed.')).toBeInTheDocument();
  });
});
