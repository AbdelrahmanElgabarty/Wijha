import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { ItineraryPdfButton } from './ItineraryPdfButton';

const toast = { success: vi.fn(), error: vi.fn() };
vi.mock('@/components/ToastProvider', () => ({ useToast: () => toast }));

const apiFile = vi.fn();
vi.mock('@/lib/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/api')>()), apiFile: (...args: unknown[]) => apiFile(...args) }));

const clicked: Array<{ href: string; download: string }> = [];
const createObjectURL = vi.fn(() => 'blob:pdf-1');
const revokeObjectURL = vi.fn();

beforeEach(() => {
  clicked.length = 0;
  toast.success.mockReset();
  toast.error.mockReset();
  apiFile.mockReset();
  createObjectURL.mockClear();
  revokeObjectURL.mockClear();
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL }));
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    clicked.push({ href: this.href, download: this.download });
  });
});

afterEach(() => {
  delete document.documentElement.dataset.theme;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const button = () => screen.getByRole('button', { name: /PDF/ });
const printable = () => screen.getByRole('button', { name: 'Printable version (light)' });

describe('ItineraryPdfButton (ITN-28)', () => {
  it('downloads the itinerary as the file the server names', async () => {
    apiFile.mockResolvedValue({ blob: new Blob(['%PDF']), filename: 'two-weeks-in-egypt.pdf' });
    render(<ItineraryPdfButton id="a1" />);
    await userEvent.click(button());
    await waitFor(() => expect(clicked).toHaveLength(1));
    expect(apiFile).toHaveBeenCalledWith('/api/itineraries/a1/pdf?theme=light');
    expect(clicked[0]).toEqual({ href: 'blob:pdf-1', download: 'two-weeks-in-egypt.pdf' });
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith('blob:pdf-1'));
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('names the file itself when the server does not', async () => {
    apiFile.mockResolvedValue({ blob: new Blob(['%PDF']) });
    render(<ItineraryPdfButton id="a1" />);
    await userEvent.click(button());
    await waitFor(() => expect(clicked).toHaveLength(1));
    expect(clicked[0].download).toBe('itinerary.pdf');
  });

  it('uses the public address on a public itinerary (row 30), with the theme and the printable link', async () => {
    apiFile.mockResolvedValue({ blob: new Blob(['%PDF']) });
    document.documentElement.dataset.theme = 'dark';
    render(<ItineraryPdfButton id="a1" publicView />);
    await userEvent.click(button());
    await waitFor(() => expect(apiFile).toHaveBeenLastCalledWith('/api/itineraries/public/a1/pdf?theme=dark'));
    await userEvent.click(printable());
    await waitFor(() => expect(apiFile).toHaveBeenLastCalledWith('/api/itineraries/public/a1/pdf?theme=light'));
  });

  it('encodes the id in the address', async () => {
    apiFile.mockResolvedValue({ blob: new Blob(['%PDF']) });
    render(<ItineraryPdfButton id="a/1" />);
    await userEvent.click(button());
    await waitFor(() => expect(apiFile).toHaveBeenCalledWith('/api/itineraries/a%2F1/pdf?theme=light'));
  });

  it('follows the theme the visitor sees: forced dark, or the computer set to dark', async () => {
    apiFile.mockResolvedValue({ blob: new Blob(['%PDF']) });
    document.documentElement.dataset.theme = 'dark';
    const { unmount } = render(<ItineraryPdfButton id="a1" />);
    await userEvent.click(button());
    await waitFor(() => expect(apiFile).toHaveBeenLastCalledWith('/api/itineraries/a1/pdf?theme=dark'));
    unmount();

    // "System" theme on a dark computer.
    delete document.documentElement.dataset.theme;
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(prefers-color-scheme: dark)' }));
    render(<ItineraryPdfButton id="a1" />);
    await userEvent.click(button());
    await waitFor(() => expect(apiFile).toHaveBeenLastCalledWith('/api/itineraries/a1/pdf?theme=dark'));
  });

  it('the printable link always downloads the light PDF, even on a dark site', async () => {
    apiFile.mockResolvedValue({ blob: new Blob(['%PDF']), filename: 'trip.pdf' });
    document.documentElement.dataset.theme = 'dark';
    render(<ItineraryPdfButton id="a1" />);
    await userEvent.click(printable());
    await waitFor(() => expect(clicked).toHaveLength(1));
    expect(apiFile).toHaveBeenCalledWith('/api/itineraries/a1/pdf?theme=light');
    expect(clicked[0].download).toBe('trip.pdf');
  });

  it('waits while the file is made and cannot be pressed twice', async () => {
    let finish: (file: { blob: Blob }) => void = () => undefined;
    apiFile.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    render(<ItineraryPdfButton id="a1" />);
    await userEvent.click(button());
    expect(button()).toBeDisabled();
    expect(button()).toHaveAttribute('aria-busy', 'true');
    expect(button()).toHaveTextContent('Preparing PDF');
    await userEvent.click(button());
    expect(apiFile).toHaveBeenCalledTimes(1);
    finish({ blob: new Blob(['%PDF']) });
    await waitFor(() => expect(button()).toBeEnabled());
    expect(button()).toHaveTextContent('Download PDF');
  });

  it('shows a message when the download fails and lets the person try again', async () => {
    apiFile.mockRejectedValueOnce(new ApiError(500, 'Server error', []));
    apiFile.mockResolvedValueOnce({ blob: new Blob(['%PDF']), filename: 'trip.pdf' });
    render(<ItineraryPdfButton id="a1" />);
    await userEvent.click(button());
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(toast.error.mock.calls[0][0]).toMatch(/PDF/);
    expect(clicked).toHaveLength(0);
    expect(button()).toBeEnabled();
    await userEvent.click(button());
    await waitFor(() => expect(clicked).toHaveLength(1));
  });

  it('explains a 404 in plain words', async () => {
    apiFile.mockRejectedValue(new ApiError(404, 'Itinerary not found', []));
    render(<ItineraryPdfButton id="a1" />);
    await userEvent.click(button());
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.error.mock.calls[0][0]).toMatch(/removed/);
  });
});
