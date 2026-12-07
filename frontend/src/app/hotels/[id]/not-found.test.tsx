import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import HotelNotFound from './not-found';

describe('/hotels/[id] not found', () => {
  it('says the hotel is gone in plain words and offers the hotel search', () => {
    render(<HotelNotFound />);

    expect(screen.getByRole('heading', { level: 1, name: 'Hotel not found' })).toBeInTheDocument();
    expect(screen.getByText(/This hotel may have been removed/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Search hotels' })).toHaveAttribute('href', '/hotels');
  });
});
