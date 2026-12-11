import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UploadedImage } from './UploadedImage';

afterEach(() => vi.unstubAllGlobals());

describe('UploadedImage (final test A12)', () => {
  it('after a failed load, refreshes the session once and loads the image again', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 'u1' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    render(<UploadedImage src="/uploads/abc.jpg" alt="photo" width={10} height={10} unoptimized />);
    const img = screen.getByAltText('photo');
    expect(img.getAttribute('src')).toMatch(/\/uploads\/abc\.jpg$/);
    fireEvent.error(img);
    await waitFor(() => expect(screen.getByAltText('photo').getAttribute('src')).toMatch(/\/uploads\/abc\.jpg\?retry=1$/));
    expect(String(fetchMock.mock.calls[0][0])).toContain('/auth/me');
    fireEvent.error(screen.getByAltText('photo'));
    expect(fetchMock).toHaveBeenCalledTimes(1); // only one retry
  });
});
