import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForgotPasswordForm } from './ForgotPasswordForm';

const fetchMock = vi.fn();
const json = (status: number, body: unknown, headers?: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers });
const accepted = () => json(200, { message: 'If the email is registered, a reset link has been sent.' });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

async function send(email: string) {
  if (email) await userEvent.type(screen.getByLabelText(/Email/), email);
  await userEvent.click(screen.getByRole('button', { name: 'Send reset link' }));
}

describe('ForgotPasswordForm (ACC-07)', () => {
  it('checks the email before sending anything', async () => {
    render(<ForgotPasswordForm />);
    await send('');
    expect(await screen.findByText('Enter your email address.')).toBeInTheDocument();
    await send('not-an-email');
    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('posts only the email and shows a message that does not say whether the account exists', async () => {
    fetchMock.mockResolvedValue(accepted());
    render(<ForgotPasswordForm />);
    await send('  ali@example.com ');

    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('If an account exists for ali@example.com');
    expect(screen.getByRole('link', { name: 'Back to login' })).toHaveAttribute('href', '/login');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/auth/forgot-password');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ email: 'ali@example.com' });
  });

  it('sends one request when the form is submitted twice', async () => {
    let answer: (response: Response) => void = () => undefined;
    fetchMock.mockReturnValue(new Promise<Response>((resolve) => (answer = resolve)));
    render(<ForgotPasswordForm />);
    await userEvent.type(screen.getByLabelText(/Email/), 'ali@example.com');
    const form = screen.getByLabelText(/Email/).closest('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    await waitFor(() => expect(screen.getByRole('button', { name: /Sending/ })).toBeDisabled());
    answer(accepted());
    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('shows the backend field error next to the email', async () => {
    fetchMock.mockResolvedValue(
      json(400, { statusCode: 400, message: 'Validation failed', details: [{ field: 'email', message: 'email must be valid' }] }),
    );
    render(<ForgotPasswordForm />);
    await send('ali@example.com');
    expect(await screen.findByText('email must be valid')).toBeInTheDocument();
  });

  it('says how long to wait after too many requests', async () => {
    fetchMock.mockResolvedValue(json(429, { statusCode: 429, message: 'Too many requests. Try again later.' }, { 'Retry-After': '600' }));
    render(<ForgotPasswordForm />);
    await send('ali@example.com');
    expect(await screen.findByRole('alert')).toHaveTextContent('Please try again in 10 minutes.');
  });

  it.each([
    ['a server error', () => fetchMock.mockResolvedValueOnce(json(500, { statusCode: 500, message: 'boom' }))],
    ['a network failure', () => fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))],
  ])('offers Try again after %s', async (_name, fail) => {
    fail();
    render(<ForgotPasswordForm />);
    await send('ali@example.com');
    expect(await screen.findByRole('alert')).not.toHaveTextContent('boom');
    fetchMock.mockResolvedValueOnce(accepted());
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeInTheDocument();
  });
});
