import { CabinClass } from '../common';

/**
 * The final-evaluation Seed List (docs/evaluation-seed.md), as data. Every row id of the university's Seed List
 * (U1, AL1, F4, HB2, RV1, ...) appears here under the same name, so the seed, the reset and the test all read
 * one definition. Dates are offsets in days from D, the evaluation date.
 *
 * Reference data: the provided datasets (backend/data) had no Luxor, which the Seed List needs (F1/F2 CAI-LXR, H4,
 * I1). Luxor, LXR and Karnak Temple were ADDED to the CSVs (the 8 original rows and their ids are unchanged).
 * Dubai / DXB is used where a second time zone or a non-Cairo origin is needed (F7, F8, F10/F11).
 */
export const LUXOR = {
  cityId: 'luxor',
  iata: 'LXR',
  countryCode: 'EG',
  name: 'Luxor',
} as const;
export const SECOND_CITY = {
  cityId: 'dubai',
  iata: 'DXB',
  countryCode: 'AE',
  name: 'Dubai',
} as const;
export const HOME_CITY = {
  cityId: 'cairo',
  iata: 'CAI',
  countryCode: 'EG',
  name: 'Cairo',
} as const;

/** Every seeded account uses this domain; the reset never touches an account outside it. */
export const EVAL_EMAIL_DOMAIN = 'wijha-eval.test';
const email = (local: string) => `${local}@${EVAL_EMAIL_DOMAIN}`;

export type EvalAccountKey =
  | 'U1'
  | 'U2'
  | 'U3'
  | 'U4'
  | 'U5'
  | 'U6'
  | 'U7'
  | 'M1'
  | 'M2'
  | 'M3'
  | 'M4'
  | 'M5'
  | 'M6'
  | 'W1'
  | 'W2'
  | 'W3'
  | 'W4'
  | 'W5'
  | 'W6'
  | 'W7'
  | 'W8'
  | 'W9'
  | 'W10'
  | 'W11';

export interface EvalAccount {
  key: EvalAccountKey;
  email: string;
  name: string;
  role: 'USER' | 'AIRLINE_MODERATOR' | 'HOTEL_MODERATOR';
  /** For moderators: the provider key (AL1, H1...). */
  provider?: 'AL1' | 'AL2' | 'AL4' | 'H1' | 'H2' | 'H4';
  suspended?: boolean;
  note: string;
}

export const EVAL_ACCOUNTS: EvalAccount[] = [
  {
    key: 'U1',
    email: email('u1.main'),
    name: 'Mona Hassan',
    role: 'USER',
    note: 'Traveler - main (owns I1-I5, P1, P2, FB1, FB2, FB6, HB1, HB2, HB6)',
  },
  {
    key: 'U2',
    email: email('u2.second'),
    name: 'Karim Adel',
    role: 'USER',
    note: 'Traveler - second (owns P3, I3c, I7, FB3, FB5, FB7, HB4, HB5)',
  },
  {
    key: 'U3',
    email: email('u3.suspended'),
    name: 'Salma Fathy',
    role: 'USER',
    suspended: true,
    note: 'Suspended traveler',
  },
  {
    key: 'U4',
    email: email('u4.locked'),
    name: 'Omar Nabil',
    role: 'USER',
    note: 'Locked traveler (lock re-applied by seed:eval:reapply)',
  },
  {
    key: 'U5',
    email: email('u5.disposable'),
    name: 'Laila Samir',
    role: 'USER',
    note: 'Disposable traveler (P15, I6, comment on P2, review in RV1)',
  },
  {
    key: 'U6',
    email: email('u6.suspend-me'),
    name: 'Youssef Tarek',
    role: 'USER',
    note: 'Traveler for suspension (FB4, published post P16)',
  },
  {
    key: 'U7',
    email: email('u7.admin-reset'),
    name: 'Nour Ibrahim',
    role: 'USER',
    note: 'Traveler for admin password reset',
  },
  {
    key: 'M1',
    email: email('m1.airline'),
    name: 'AL1 Moderator',
    role: 'AIRLINE_MODERATOR',
    provider: 'AL1',
    note: 'Airline moderator of AL1',
  },
  {
    key: 'M2',
    email: email('m2.airline'),
    name: 'AL2 Moderator',
    role: 'AIRLINE_MODERATOR',
    provider: 'AL2',
    note: 'Airline moderator of AL2',
  },
  {
    key: 'M3',
    email: email('m3.hotel'),
    name: 'H1 Moderator',
    role: 'HOTEL_MODERATOR',
    provider: 'H1',
    note: 'Hotel moderator of H1',
  },
  {
    key: 'M4',
    email: email('m4.hotel'),
    name: 'H2 Moderator',
    role: 'HOTEL_MODERATOR',
    provider: 'H2',
    note: 'Hotel moderator of H2',
  },
  {
    key: 'M5',
    email: email('m5.airline'),
    name: 'AL4 Moderator',
    role: 'AIRLINE_MODERATOR',
    provider: 'AL4',
    note: 'Airline moderator of AL4 (for suspension)',
  },
  {
    key: 'M6',
    email: email('m6.hotel'),
    name: 'H4 Moderator',
    role: 'HOTEL_MODERATOR',
    provider: 'H4',
    note: 'Hotel moderator of H4 (optional in the Seed List)',
  },
  // Writers of the P4-P14 search set and of the RV1 reviews (the Seed List needs 11 different authors for each).
  ...(
    [
      'Hana',
      'Tamer',
      'Rana',
      'Ziad',
      'Dina',
      'Amr',
      'Farida',
      'Sherif',
      'Mai',
      'Hesham',
      'Yara',
    ] as const
  ).map((first, index): EvalAccount => ({
    key: `W${index + 1}` as EvalAccountKey,
    email: email(`w${index + 1}.writer`),
    name: `${first} Writer`,
    role: 'USER',
    note: `Blog/review writer ${index + 1} (P${index + 4}, RV1)`,
  })),
];

/** Prepared for live scenarios; never seeded, removed by seed:eval:reset. */
export const LIVE_EMAILS = {
  newModerator: email('newmod.live'),
  registration: email('register.live'),
};
export const LIVE_PROVIDERS = {
  airline: { name: 'Wijha Live Air', code: 'WLA' },
  hotel: {
    name: 'Wijha Live Hotel',
    address: '12 Tahrir Square, Downtown, Cairo',
  },
};

const TIERS = [
  { daysBeforeThreshold: 7, refundPercent: 100 },
  { daysBeforeThreshold: 3, refundPercent: 50 },
  { daysBeforeThreshold: 1, refundPercent: 20 },
];
export const EVAL_TIERS = TIERS;

export interface EvalAirline {
  key: 'AL1' | 'AL2' | 'AL4';
  name: string;
  code: string;
  extraBagPriceCents: number;
  maxExtraBags: number;
  cancellationTiers: typeof TIERS;
  logo: boolean;
}
export const EVAL_AIRLINES: EvalAirline[] = [
  {
    key: 'AL1',
    name: 'Wijha Eval Air',
    code: 'WEA',
    extraBagPriceCents: 20_000,
    maxExtraBags: 2,
    cancellationTiers: TIERS,
    logo: true,
  },
  {
    key: 'AL2',
    name: 'Wijha Second Air',
    code: 'WEB',
    extraBagPriceCents: 25_000,
    maxExtraBags: 2,
    cancellationTiers: TIERS,
    logo: false,
  },
  {
    key: 'AL4',
    name: 'Wijha Deactivation Air',
    code: 'WED',
    extraBagPriceCents: 20_000,
    maxExtraBags: 1,
    cancellationTiers: TIERS,
    logo: false,
  },
];

export interface EvalCabin {
  cabinClass: CabinClass;
  totalSeats: number;
  priceCents: number;
  freeBags: number;
  maxBagWeightKg: number;
}
const economy = (totalSeats: number, priceCents = 100_000): EvalCabin => ({
  cabinClass: CabinClass.ECONOMY,
  totalSeats,
  priceCents,
  freeBags: 1,
  maxBagWeightKg: 23,
});
const business = (totalSeats: number, priceCents = 200_000): EvalCabin => ({
  cabinClass: CabinClass.BUSINESS,
  totalSeats,
  priceCents,
  freeBags: 2,
  maxBagWeightKg: 32,
});

export type EvalFlightKey =
  'F1' | 'F2' | 'F3' | 'F4' | 'F5' | 'F6' | 'F7' | 'F8' | 'F9' | 'F10' | 'F11';
export interface EvalFlight {
  key: EvalFlightKey;
  airline: EvalAirline['key'];
  number: string;
  from: string;
  to: string;
  /** Days after D of the LOCAL departure date at `from`. Negative = in the past (written directly, DEPARTED). */
  day: number;
  /** Local departure time at `from`. */
  time: string;
  durationMinutes: number;
  cabins: EvalCabin[];
}
export const EVAL_FLIGHTS: EvalFlight[] = [
  {
    key: 'F1',
    airline: 'AL1',
    number: '101',
    from: HOME_CITY.iata,
    to: LUXOR.iata,
    day: 5,
    time: '09:00',
    durationMinutes: 70,
    cabins: [economy(30), business(8)],
  },
  {
    key: 'F2',
    airline: 'AL1',
    number: '102',
    from: LUXOR.iata,
    to: HOME_CITY.iata,
    day: 9,
    time: '15:00',
    durationMinutes: 70,
    cabins: [economy(30), business(8)],
  },
  {
    key: 'F3',
    airline: 'AL1',
    number: '301',
    from: HOME_CITY.iata,
    to: 'RUH',
    day: 12,
    time: '10:00',
    durationMinutes: 165,
    cabins: [economy(1), business(4)],
  },
  {
    key: 'F4',
    airline: 'AL1',
    number: '401',
    from: HOME_CITY.iata,
    to: 'LHR',
    day: 5,
    time: '08:00',
    durationMinutes: 330,
    cabins: [economy(20), business(6)],
  },
  {
    key: 'F5',
    airline: 'AL1',
    number: '501',
    from: HOME_CITY.iata,
    to: 'CDG',
    day: 14,
    time: '11:00',
    durationMinutes: 300,
    cabins: [economy(20), business(6)],
  },
  {
    key: 'F6',
    airline: 'AL1',
    number: '601',
    from: HOME_CITY.iata,
    to: 'FRA',
    day: -3,
    time: '07:30',
    durationMinutes: 285,
    cabins: [economy(20)],
  },
  {
    key: 'F7',
    airline: 'AL1',
    number: '701',
    from: HOME_CITY.iata,
    to: SECOND_CITY.iata,
    day: 10,
    time: '23:10',
    durationMinutes: 210,
    cabins: [economy(20), business(6)],
  },
  {
    key: 'F8',
    airline: 'AL2',
    number: '801',
    from: HOME_CITY.iata,
    to: SECOND_CITY.iata,
    day: 6,
    time: '13:00',
    durationMinutes: 210,
    cabins: [economy(20)],
  },
  {
    key: 'F9',
    airline: 'AL4',
    number: '901',
    from: HOME_CITY.iata,
    to: 'JFK',
    day: 7,
    time: '13:00',
    durationMinutes: 720,
    cabins: [economy(20), business(6)],
  },
  {
    key: 'F10',
    airline: 'AL2',
    number: '110',
    from: SECOND_CITY.iata,
    to: HOME_CITY.iata,
    day: 5,
    time: '07:00',
    durationMinutes: 210,
    cabins: [economy(20)],
  },
  {
    key: 'F11',
    airline: 'AL2',
    number: '111',
    from: HOME_CITY.iata,
    to: SECOND_CITY.iata,
    day: 8,
    time: '18:00',
    durationMinutes: 210,
    cabins: [economy(20)],
  },
];

/**
 * EMPTY: candidate (from, to, day) triples with no eval flight; the seed picks the first one with no flight of ANY
 * airline on that local date (the demo seed only flies to and from Cairo) and prints it.
 */
export const EMPTY_CANDIDATES = [
  { from: 'HND', to: 'FRA', day: 4 },
  { from: 'JFK', to: 'RUH', day: 4 },
  { from: 'FRA', to: 'HND', day: 6 },
];

export type EvalRoomKey = 'R1' | 'R2' | 'R3' | 'R4' | 'R5' | 'R6' | 'R7' | 'R8';
export interface EvalRoom {
  key: string;
  name: string;
  type: string;
  beds: number;
  maxOccupancy: number;
  pricePerNightCents: number;
  /** R5: blocked date range [start, end) in days after D. */
  blocked?: [number, number];
}
export interface EvalHotel {
  key: 'H1' | 'H2' | 'H4';
  name: string;
  cityId: string;
  address: string;
  description: string;
  starRating: number;
  amenities: string[];
  photos: number;
  rooms: EvalRoom[];
}
const room = (
  key: string,
  name: string,
  pricePerNightCents: number,
  extra: Partial<EvalRoom> = {},
): EvalRoom => ({
  key,
  name,
  type: 'Double',
  beds: 1,
  maxOccupancy: 2,
  pricePerNightCents,
  ...extra,
});
export const EVAL_HOTELS: EvalHotel[] = [
  {
    key: 'H1',
    name: 'Wijha Eval Grand Cairo',
    cityId: HOME_CITY.cityId,
    address: '1 Corniche El Nil, Garden City, Cairo',
    description:
      'Evaluation hotel on the Nile with river-view rooms, a spa and a rooftop restaurant.',
    starRating: 5,
    amenities: [
      'Free Wi-Fi',
      'Pool',
      'Spa',
      'Airport shuttle',
      'Breakfast included',
    ],
    photos: 3,
    rooms: [
      room('R1', 'Room 101', 100_000),
      room('R2', 'Room 102', 150_000),
      room('R3', 'Room 103', 120_000),
      room('R4', 'Room 104', 110_000),
      room('R5', 'Room 105', 100_000, { blocked: [5, 9] }),
      room('R6', 'Room 106', 200_000, { type: 'Suite' }),
      room('R7', 'Room 107', 200_000, { type: 'Suite' }),
      room('R8', 'Room 108', 90_000),
    ],
  },
  {
    key: 'H2',
    name: 'Wijha Eval Unrated Inn',
    cityId: HOME_CITY.cityId,
    address: '25 Talaat Harb Street, Downtown, Cairo',
    description: 'A new evaluation hotel with no reviews yet.',
    starRating: 3,
    amenities: ['Free Wi-Fi', 'Breakfast included'],
    photos: 0,
    rooms: [
      room('H2-R1', 'Room 201', 80_000),
      room('H2-R2', 'Room 202', 80_000),
    ],
  },
  {
    key: 'H4',
    name: `Wijha Eval ${LUXOR.name} Hotel`,
    cityId: LUXOR.cityId,
    address: 'Corniche El Nil, East Bank, Luxor',
    description: 'Evaluation hotel in the second city of the itinerary.',
    starRating: 4,
    amenities: ['Free Wi-Fi', 'Pool'],
    photos: 0,
    rooms: [
      room('H4-R1', 'Room 401', 120_000),
      room('H4-R2', 'Room 402', 130_000),
    ],
  },
];
export const H1_CHECK_IN = '14:00';
export const H1_CHECK_OUT = '12:00';
/** Rooms are open from D+1 to D+30 (end exclusive date D+31, so the night of D+30 is bookable). */
export const AVAILABILITY = { from: 1, to: 31 };

/** RV1 stays: writer + U5, ratings, days before D the stay ended. 11 reviews, all different users. */
export const RV1_REVIEWS: {
  author: EvalAccountKey;
  rating: number;
  checkOutDaysAgo: number;
  comment: string;
}[] = [
  ...(
    ['W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'W7', 'W8', 'W9', 'W10'] as const
  ).map((author, index) => ({
    author,
    rating: [5, 4, 5, 3, 4, 5, 4, 2, 5, 4][index],
    checkOutDaysAgo: 10 + index * 3,
    comment: [
      'Beautiful Nile view and very friendly staff.',
      'Comfortable rooms, breakfast could be better.',
      'Perfect location for exploring Cairo.',
      'Good stay but the check-in queue was long.',
      'Clean, quiet and close to the river.',
      'The spa was the highlight of our trip.',
      'Great value for a five-star hotel.',
      'Room was noisy at night.',
      'Excellent service from arrival to departure.',
      'Rooftop dinner with a view of the city lights.',
    ][index],
  })),
  {
    author: 'U5',
    rating: 4,
    checkOutDaysAgo: 45,
    comment: 'Lovely hotel, would stay again.',
  },
];

/** P4-P14 scores (likes + comments): distinct, except P13 and P14 which tie and differ only by date. */
export const SEARCH_SET = [
  { post: 'P4', author: 'W1', likes: 9, comments: 2 },
  { post: 'P5', author: 'W2', likes: 8, comments: 2 },
  { post: 'P6', author: 'W3', likes: 8, comments: 1 },
  { post: 'P7', author: 'W4', likes: 7, comments: 1 },
  { post: 'P8', author: 'W5', likes: 6, comments: 1 },
  { post: 'P9', author: 'W6', likes: 5, comments: 1 },
  { post: 'P10', author: 'W7', likes: 4, comments: 1 },
  { post: 'P11', author: 'W8', likes: 3, comments: 1 },
  { post: 'P12', author: 'W9', likes: 2, comments: 1 },
  { post: 'P13', author: 'W10', likes: 1, comments: 1 },
  { post: 'P14', author: 'W11', likes: 2, comments: 0 },
] as const;

export const ITINERARY_TITLES = {
  I1: 'Cairo and Luxor in 4 days',
  I2: 'Nile and pyramids: 5 days in Cairo',
  I3: '60 days of Egypt',
  I4: 'Budget weekend in Cairo',
  I5: 'Mixed-currency Cairo trip',
  I6: 'Old Cairo walking tour',
  I7: 'Cairo food trail',
} as const;

/** FX1: rates cached for today, base EGP (the platform currency). Used only if the live FX API cannot be reached. */
export const FALLBACK_RATES_EGP: Record<string, number> = {
  EGP: 1,
  USD: 0.0205,
  EUR: 0.0189,
  GBP: 0.0162,
  AED: 0.0753,
  SAR: 0.0769,
  JPY: 3.08,
};
