import { describe, expect, it } from 'vitest';
import { tripFirst } from './pickers';

const city = (value: string, label: string, detail: string) => ({ value, label, detail });

describe('tripFirst (final test G5)', () => {
  it("lists the trip's cities in day order, then its countries' cities, then the rest, each once", () => {
    const options = [city('a', 'Alexandria', 'EG'), city('c', 'Cairo', 'EG'), city('d', 'Dubai', 'AE'), city('l', 'Luxor', 'EG'), city('p', 'Paris', 'FR')];
    const sorted = tripFirst(options, { cityIds: ['l', 'c', 'l'], countryCodes: ['EG'] });
    expect(sorted.map((o) => [o.value, o.group])).toEqual([
      ['l', 'In this trip'],
      ['c', 'In this trip'],
      ['a', "In this trip's countries"],
      ['d', 'Other cities'],
      ['p', 'Other cities'],
    ]);
  });
});
