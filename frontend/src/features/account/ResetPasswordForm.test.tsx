import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ResetPasswordForm } from './ResetPasswordForm';

const auth = vi.hoisted(() => ({ user: null as null | { id: string }, resetSession: vi.fn() }));
vi.mock('@/components/AuthProvider', () => ({ useAuth: () => auth }));
const replace = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));
vi.mock('@/components/ToastProvider', () => ({ useToast: () => ({ success: vi.fn() }) }));

// The open-time link check is its own module (resetLink.test.ts); here the link is treated as still usable.
const linkUsable = vi.hoisted(() => vi.fn(async () => true as boolean | null));
vi.mock('./resetLink', () => ({ isResetLinkUsable: linkUsable }));

const fetchMock = vi.fn();
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const done = () => new Response(null, { status: 204 });
const fieldError = (field: string, message: string) =>
  json(400, { statusCode: 400, message: 'Validation failed', details: [{ field, message }] });
const TOKEN = 'secret-reset-token';

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  auth.user = null;
  auth.resetSession.mockReset();
  replace.mockReset();
  window.history.replaceState(null, '', `/reset-password?token=${TOKEN}`);
});

afterEach(() => vi.restoreAllMocks());

/**
 * Pastes rather than types: typing a 73-character password key by key into two fields is ~146 re-renders and went
 * past the 5 s test timeout under a busy full run. The form validates on submit, so the result is the same.
 */
async function fill(label: RegExp, value: string) {
  await userEvent.click(screen.getByLabelText(label));
  await userEvent.paste(value);
}

async function submit(password = 'N3wPassw0rd', confirm = password) {
  if (password) await fill(/^New password/, password);
  if (confirm) await fill(/^Confirm new password/, confirm);
  await userEvent.click(screen.getByRole('button', { name: 'Set new password' }));
}

describe('ResetPasswordForm (ACC-07)', () => {
  it('final test A8: a used or replaced link switches to the "expired or already used" page when it opens', async () => {
    linkUsable.mockResolvedValueOnce(false);
    render(<ResetPasswordForm token={TOKEN} />);
    expect(await screen.findByText('This link has expired or was already used.')).toBeInTheDocument();
    expect(screen.queryByLabelText(/New password/)).not.toBeInTheDocument();
    expect(linkUsable).toHaveBeenCalledWith(TOKEN);
  });

  it('without a token offers a new link and no form', () => {
    render(<ResetPasswordForm token="" />);
    expect(screen.getByText('This link is incomplete.')).toBeInTheDocument();
    expect(screen.queryByLabelText(/New password/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ask for a new link' })).toHaveAttribute('href', '/forgot-password');
    expect(screen.getByRole('link', { name: 'Back to login' })).toHaveAttribute('href', '/login');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['', 'Use at least 8 characters.'],
    ['abc1', 'Use at least 8 characters.'],
    ['onlyletters', 'Use at least one letter and one digit.'],
    ['12345678', 'Use at least one letter and one digit.'],
    [`${'a'.repeat(72)}1`, 'This password is too long.'],
    // 37 characters but 73 bytes: the limit counts bytes, as the backend does.
    [`${'ع'.repeat(36)}1`, 'This password is too long.'],
  ])('refuses the password "%s" before sending', async (password, message) => {
    render(<ResetPasswordForm token={TOKEN} />);
    await submit(password);
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses two passwords that do not match', async () => {
    render(<ResetPasswordForm token={TOKEN} />);
    await submit('N3wPassw0rd', 'N3wPassw0rb');
    expect(await screen.findByText('The passwords do not match.')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends the token and password once, to the reset call only, and never logs the token', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((name) =>
      vi.spyOn(console, name).mockImplementation(() => undefined),
    );
    fetchMock.mockResolvedValue(done());
    render(<ResetPasswordForm token={TOKEN} />);
    await submit('عربيعربي1');

    expect(await screen.findByText('Your password has been changed.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/auth/reset-password');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ token: TOKEN, newPassword: 'عربيعربي1' });
    expect(JSON.stringify(spies.flatMap((spy) => spy.mock.calls))).not.toContain(TOKEN);
    expect(auth.resetSession).not.toHaveBeenCalled();
  });

  it('takes the token out of the address bar and still sends it', async () => {
    fetchMock.mockResolvedValue(done());
    render(
      <StrictMode>
        <ResetPasswordForm token={TOKEN} />
      </StrictMode>,
    );
    await waitFor(() => expect(window.location.search).toBe(''));
    expect(window.location.pathname).toBe('/reset-password');
    await submit();
    expect(await screen.findByText('Your password has been changed.')).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).token).toBe(TOKEN);
  });

  it('leaves the history alone once the address has no token: rewriting it cancels a pending navigation', async () => {
    window.history.replaceState(null, '', '/reset-password');
    const rewrite = vi.spyOn(window.history, 'replaceState');
    render(<ResetPasswordForm token={TOKEN} />);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(rewrite).not.toHaveBeenCalled();
  });

  it('an invalid or expired token replaces the form with a way to get a new link', async () => {
    fetchMock.mockResolvedValue(fieldError('token', 'token is invalid or has expired'));
    render(<ResetPasswordForm token={TOKEN} />);
    await submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('This link has expired or was already used.');
    expect(screen.queryByLabelText(/New password/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ask for a new link' })).toHaveAttribute('href', '/forgot-password');
  });

  it('shows the backend password error next to the field and keeps the form', async () => {
    fetchMock.mockResolvedValue(fieldError('newPassword', 'newPassword must be at least 8 characters'));
    render(<ResetPasswordForm token={TOKEN} />);
    await submit();
    expect(await screen.findByText('newPassword must be at least 8 characters')).toBeInTheDocument();
    expect(screen.getByLabelText(/^New password/)).toHaveAttribute('aria-invalid', 'true');
  });

  it('sends one request when the form is submitted twice', async () => {
    let answer: (response: Response) => void = () => undefined;
    fetchMock.mockReturnValue(new Promise<Response>((resolve) => (answer = resolve)));
    render(<ResetPasswordForm token={TOKEN} />);
    await userEvent.type(screen.getByLabelText(/^New password/), 'N3wPassw0rd');
    await userEvent.type(screen.getByLabelText(/^Confirm new password/), 'N3wPassw0rd');
    const form = screen.getByLabelText(/^New password/).closest('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    await waitFor(() => expect(screen.getByRole('button', { name: /Saving/ })).toBeDisabled());
    answer(done());
    expect(await screen.findByText('Your password has been changed.')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a server error', () => fetchMock.mockResolvedValueOnce(json(500, { statusCode: 500, message: 'boom' }))],
    ['a network failure', () => fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))],
  ])('offers Try again after %s', async (_name, fail) => {
    fail();
    render(<ResetPasswordForm token={TOKEN} />);
    await submit();
    expect(await screen.findByRole('alert')).not.toHaveTextContent('boom');
    fetchMock.mockResolvedValueOnce(done());
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Your password has been changed.')).toBeInTheDocument();
  });

  it('stays on the success message when the browser session belongs to someone else', async () => {
    auth.user = { id: '1' };
    fetchMock.mockImplementation((url: string) =>
      Promise.resolve(url === '/api/auth/reset-password' ? done() : json(200, { id: '1' })),
    );
    render(<ResetPasswordForm token={TOKEN} />);
    await submit();
    expect(await screen.findByText('Your password has been changed.')).toBeInTheDocument();
    expect(auth.resetSession).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });
});
