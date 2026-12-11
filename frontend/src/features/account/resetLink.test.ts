import { afterEach, describe, expect, it, vi } from 'vitest';
import { isResetLinkUsable } from './resetLink';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

afterEach(() => vi.unstubAllGlobals());

describe('isResetLinkUsable (final test A8)', () => {
  it('sends the token in the body and returns the answer', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json(200, { valid: false }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(isResetLinkUsable('tok')).resolves.toBe(false);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/auth/reset-password/check');
    expect(JSON.parse(init.body)).toEqual({ token: 'tok' });
  });

  it('is unknown (null) when the check itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(isResetLinkUsable('tok')).resolves.toBeNull();
  });
});
