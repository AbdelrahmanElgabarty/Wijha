import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import HomePage from './page';

describe('placeholder pages (GEN-14)', () => {
  it('home page has an h1 and no nested main landmark', () => {
    render(<HomePage />);
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole('main')).toBeNull();
  });
});
