import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ItineraryTabs } from './ItineraryTabs';

describe('ItineraryTabs', () => {
  it.each(['days', 'hotels', 'flights', 'bookings', 'budget'] as const)('on the %s tab shows all five tabs, Budget included', (current) => {
    render(<ItineraryTabs id="a1" current={current} />);
    const nav = screen.getByRole('navigation', { name: 'Itinerary sections' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Days', '/itineraries/a1'],
      ['Hotels', '/itineraries/a1/hotels'],
      ['Flights', '/itineraries/a1/flights'],
      ['Bookings', '/itineraries/a1/bookings'],
      ['Budget', '/itineraries/a1/budget'],
    ]);
    const marked = links.filter((link) => link.getAttribute('aria-current') === 'page');
    expect(marked).toHaveLength(1);
    expect(marked[0]).toHaveAttribute('href', current === 'days' ? '/itineraries/a1' : `/itineraries/a1/${current}`);
  });

  it('draws the links as tabs, not as small action buttons', () => {
    render(<ItineraryTabs id="a1" current="days" />);
    for (const link of screen.getAllByRole('link')) {
      expect(link).toHaveClass('itinerary-tab');
      expect(link).not.toHaveClass('btn');
    }
  });
});
