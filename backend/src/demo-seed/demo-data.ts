import { CabinClass } from '../common';

/**
 * Demo data for the live site (live-test fix plan, row 6): airlines with flights and cabins, and hotels with
 * rooms and availability, in the seeded cities, plus one moderator per airline and per hotel, and demo travellers
 * with completed stays and guest reviews. Every name ends in
 * "(demo)" or starts with "Demo" so it is easy to tell apart from real data. Prices are integer cents in the platform currency.
 */

export interface DemoAirline {
  name: string;
  code: string;
  extraBagPriceCents: number;
  maxExtraBags: number;
  cancellationTiers: { daysBeforeThreshold: number; refundPercent: number }[];
}

export interface DemoRoom {
  name: string;
  type: string;
  beds: number;
  maxOccupancy: number;
  pricePerNightCents: number;
}

export interface DemoHotel {
  name: string;
  cityId: string;
  address: string;
  description: string;
  starRating: number;
  amenities: string[];
  checkInTime: string;
  checkOutTime: string;
  cancellationTiers: { daysBeforeThreshold: number; refundPercent: number }[];
  rooms: DemoRoom[];
}

export interface DemoCabin {
  cabinClass: CabinClass;
  totalSeats: number;
  priceCents: number;
  freeBags: number;
  maxBagWeightKg: number;
}

export interface DemoRoute {
  /** Index into DEMO_AIRLINES. */
  airline: number;
  /** Flight number digits after the airline code; the return leg uses number + 1. */
  number: number;
  from: string;
  to: string;
  /** Local departure time at `from`, HH:mm. */
  outboundTime: string;
  /** Local departure time of the return leg at `to`, HH:mm. */
  returnTime: string;
  durationMinutes: number;
  cabins: DemoCabin[];
  /** Days between two flights of this route; DEMO_FLIGHT_EVERY_DAYS when left out. */
  everyDays?: number;
}

export const DEMO_AIRLINES: DemoAirline[] = [
  {
    name: 'Nile Demo Airways',
    code: 'NDA',
    extraBagPriceCents: 4_000,
    maxExtraBags: 2,
    cancellationTiers: [
      { daysBeforeThreshold: 14, refundPercent: 90 },
      { daysBeforeThreshold: 3, refundPercent: 50 },
      { daysBeforeThreshold: 0, refundPercent: 0 },
    ],
  },
  {
    name: 'Skyline Demo Air',
    code: 'SDA',
    extraBagPriceCents: 5_500,
    maxExtraBags: 3,
    cancellationTiers: [
      { daysBeforeThreshold: 7, refundPercent: 80 },
      { daysBeforeThreshold: 1, refundPercent: 25 },
    ],
  },
  // Added by the bigger demo seed. New airlines are only ever APPENDED: a moderator's email is demo.airline<N>,
  // N being the position in this list, so reordering would point an existing moderator at another airline.
  {
    name: 'Desert Falcon Demo Air',
    code: 'DFD',
    extraBagPriceCents: 4_500,
    maxExtraBags: 2,
    cancellationTiers: [
      { daysBeforeThreshold: 14, refundPercent: 85 },
      { daysBeforeThreshold: 2, refundPercent: 40 },
    ],
  },
  {
    name: 'Thames Demo Airlines',
    code: 'TMD',
    extraBagPriceCents: 6_000,
    maxExtraBags: 3,
    cancellationTiers: [
      { daysBeforeThreshold: 21, refundPercent: 100 },
      { daysBeforeThreshold: 7, refundPercent: 50 },
      { daysBeforeThreshold: 0, refundPercent: 0 },
    ],
  },
  {
    name: 'Liberty Demo Airways',
    code: 'LBD',
    extraBagPriceCents: 5_000,
    maxExtraBags: 2,
    cancellationTiers: [{ daysBeforeThreshold: 10, refundPercent: 75 }],
  },
  {
    name: 'Seine Demo Aviation',
    code: 'SVD',
    extraBagPriceCents: 4_800,
    maxExtraBags: 2,
    cancellationTiers: [
      { daysBeforeThreshold: 30, refundPercent: 100 },
      { daysBeforeThreshold: 5, refundPercent: 60 },
    ],
  },
  {
    name: 'Sakura Demo Air',
    code: 'SKR',
    extraBagPriceCents: 7_000,
    maxExtraBags: 2,
    cancellationTiers: [
      { daysBeforeThreshold: 7, refundPercent: 90 },
      { daysBeforeThreshold: 1, refundPercent: 30 },
    ],
  },
  {
    name: 'Rhine Demo Airlines',
    code: 'RHD',
    extraBagPriceCents: 5_200,
    maxExtraBags: 3,
    cancellationTiers: [
      { daysBeforeThreshold: 14, refundPercent: 80 },
      { daysBeforeThreshold: 3, refundPercent: 20 },
    ],
  },
];

const economy = (priceCents: number): DemoCabin => ({
  cabinClass: CabinClass.ECONOMY,
  totalSeats: 120,
  priceCents,
  freeBags: 1,
  maxBagWeightKg: 23,
});
const business = (priceCents: number): DemoCabin => ({
  cabinClass: CabinClass.BUSINESS,
  totalSeats: 24,
  priceCents,
  freeBags: 2,
  maxBagWeightKg: 32,
});
const premiumEconomy = (priceCents: number): DemoCabin => ({
  cabinClass: CabinClass.PREMIUM_ECONOMY,
  totalSeats: 36,
  priceCents,
  freeBags: 2,
  maxBagWeightKg: 23,
});
const first = (priceCents: number): DemoCabin => ({
  cabinClass: CabinClass.FIRST,
  totalSeats: 8,
  priceCents,
  freeBags: 3,
  maxBagWeightKg: 32,
});

type Extra = 'PE' | 'B' | 'F';
const roundTo500 = (cents: number) => Math.round(cents / 500) * 500;

/**
 * Cabins for a route of this length: economy always; premium economy, business and first only where asked.
 * Prices grow with the flight time and differ per airline (`factor`), so a route has cheaper and dearer carriers.
 */
function cabinsFor(durationMinutes: number, factor: number, extras: Extra[]): DemoCabin[] {
  const base = roundTo500((9_000 + durationMinutes * 110) * factor);
  return [
    economy(base),
    ...(extras.includes('PE') ? [premiumEconomy(roundTo500(base * 1.6))] : []),
    ...(extras.includes('B') ? [business(roundTo500(base * 3.5))] : []),
    ...(extras.includes('F') ? [first(roundTo500(base * 6))] : []),
  ];
}

/** New routes fly every 3 days, to keep the first run on the shared database short. */
const NEW_ROUTE_EVERY_DAYS = 3;
const hubRoutes = (
  airline: number,
  factor: number,
  routes: [number, string, string, string, string, number, Extra[]][],
): DemoRoute[] =>
  routes.map(([number, from, to, outboundTime, returnTime, durationMinutes, extras]) => ({
    airline,
    number,
    from,
    to,
    outboundTime,
    returnTime,
    durationMinutes,
    cabins: cabinsFor(durationMinutes, factor, extras),
    everyDays: NEW_ROUTE_EVERY_DAYS,
  }));

/** Cairo to every other seeded airport and back, split between the two airlines. */
export const DEMO_ROUTES: DemoRoute[] = [
  { airline: 0, number: 100, from: 'CAI', to: 'DXB', outboundTime: '08:30', returnTime: '15:00', durationMinutes: 210, cabins: [economy(25_000), business(90_000)] },
  { airline: 0, number: 110, from: 'CAI', to: 'RUH', outboundTime: '10:15', returnTime: '16:45', durationMinutes: 165, cabins: [economy(21_000), business(75_000)] },
  { airline: 0, number: 120, from: 'CAI', to: 'CDG', outboundTime: '09:00', returnTime: '16:20', durationMinutes: 300, cabins: [economy(38_000), business(140_000)] },
  { airline: 0, number: 130, from: 'CAI', to: 'FRA', outboundTime: '11:40', returnTime: '18:30', durationMinutes: 285, cabins: [economy(36_000), business(130_000)] },
  { airline: 1, number: 200, from: 'CAI', to: 'LHR', outboundTime: '07:45', returnTime: '14:30', durationMinutes: 330, cabins: [economy(42_000), business(160_000)] },
  { airline: 1, number: 210, from: 'CAI', to: 'JFK', outboundTime: '13:00', returnTime: '22:00', durationMinutes: 720, cabins: [economy(85_000), business(320_000)] },
  { airline: 1, number: 220, from: 'CAI', to: 'HND', outboundTime: '23:10', returnTime: '22:40', durationMinutes: 780, cabins: [economy(95_000), business(380_000)] },
  // Added by the bigger demo seed: one hub airline each for Dubai, London, New York, Paris, Tokyo and Frankfurt,
  // so every city has between 3 and 6 carriers. No departure is between 00:00 and 03:00 local time in a city with
  // daylight saving time, so no flight lands in a missing hour. [number, from, to, out, back, minutes, cabins]
  ...hubRoutes(2, 1.05, [
    [300, 'DXB', 'CAI', '07:20', '13:10', 210, ['B']],
    [310, 'DXB', 'RUH', '09:00', '12:30', 120, ['B']],
    [320, 'DXB', 'LHR', '14:15', '09:40', 465, ['PE', 'B', 'F']],
    [330, 'DXB', 'HND', '02:30', '22:30', 580, ['B', 'F']],
  ]),
  ...hubRoutes(3, 1.15, [
    [400, 'LHR', 'JFK', '10:30', '18:45', 480, ['PE', 'B', 'F']],
    [410, 'LHR', 'CDG', '08:05', '11:20', 75, ['B']],
    [420, 'LHR', 'FRA', '12:40', '16:10', 100, ['B']],
    [430, 'LHR', 'DXB', '21:15', '08:30', 420, ['PE', 'B']],
  ]),
  ...hubRoutes(4, 1.1, [
    [500, 'JFK', 'CDG', '18:30', '11:15', 445, ['PE', 'B']],
    [510, 'JFK', 'FRA', '17:45', '10:50', 490, ['B']],
    [520, 'JFK', 'HND', '11:50', '17:05', 840, ['PE', 'B', 'F']],
    [530, 'JFK', 'CAI', '20:10', '09:30', 660, ['B']],
  ]),
  ...hubRoutes(5, 1.0, [
    [600, 'CDG', 'CAI', '13:30', '04:20', 270, ['B']],
    [610, 'CDG', 'RUH', '10:50', '02:10', 370, ['B']],
    [620, 'CDG', 'HND', '22:00', '10:30', 760, ['PE', 'B']],
    [630, 'CDG', 'FRA', '07:10', '19:30', 75, []],
  ]),
  ...hubRoutes(6, 1.2, [
    [700, 'HND', 'DXB', '22:30', '03:10', 650, ['B']],
    [710, 'HND', 'FRA', '11:15', '21:00', 780, ['PE', 'B', 'F']],
    [720, 'HND', 'LHR', '10:40', '19:15', 840, ['PE', 'B']],
  ]),
  ...hubRoutes(7, 0.95, [
    [800, 'FRA', 'CAI', '10:20', '16:30', 250, ['B']],
    [810, 'FRA', 'RUH', '13:45', '03:00', 340, ['B']],
    [820, 'FRA', 'DXB', '21:40', '09:15', 375, ['PE', 'B']],
    [830, 'FRA', 'LHR', '06:55', '09:30', 100, ['B']],
  ]),
];

/** Flights run every this many days, starting tomorrow, for DEMO_FLIGHT_DAYS days. */
export const DEMO_FLIGHT_EVERY_DAYS = 2;
export const DEMO_FLIGHT_DAYS = 60;
/** Rooms are bookable from today for this many days. */
export const DEMO_AVAILABILITY_DAYS = 180;

/**
 * Rooms were first seeded with the room type in their name ("B1 Single Room"), which the pages print again after the
 * type. They are named without it now; the seed renames an old-named room in place (new name -> the name it had),
 * so a database seeded before keeps its rooms, availability and bookings instead of getting the new rooms beside them.
 */
export const DEMO_FORMER_ROOM_NAMES: Readonly<Record<string, string>> = {
  '101': '101 Standard Double',
  '102': '102 Standard Twin',
  '201': '201 Family Room',
  '301': '301 Suite',
  B1: 'B1 Single Room',
  B2: 'B2 Double Room',
  B3: 'B3 Triple Room',
  Executive: 'Executive Room',
  'Superior (city view)': 'Superior King',
  'Superior (garden view)': 'Superior Twin',
  'Executive Lounge': 'Executive Suite',
  S1: 'Studio',
  'One-Bedroom': 'One-Bedroom Apartment',
  'Two-Bedroom': 'Two-Bedroom Apartment',
  'Deluxe (city view)': 'Deluxe King',
  'Deluxe (garden view)': 'Deluxe Twin',
  Junior: 'Junior Suite',
  Presidential: 'Presidential Suite',
};

const standardRooms = (base: number): DemoRoom[] => [
  { name: '101', type: 'Double', beds: 1, maxOccupancy: 2, pricePerNightCents: base },
  { name: '102', type: 'Twin', beds: 2, maxOccupancy: 2, pricePerNightCents: base + 1_000 },
  { name: '201', type: 'Family', beds: 3, maxOccupancy: 4, pricePerNightCents: base * 2 },
  { name: '301', type: 'Suite', beds: 2, maxOccupancy: 3, pricePerNightCents: base * 3 },
];

const flexible = [
  { daysBeforeThreshold: 7, refundPercent: 100 },
  { daysBeforeThreshold: 2, refundPercent: 50 },
];
const strict = [{ daysBeforeThreshold: 14, refundPercent: 50 }];
const moderate = [
  { daysBeforeThreshold: 3, refundPercent: 100 },
  { daysBeforeThreshold: 1, refundPercent: 50 },
];
const longStay = [
  { daysBeforeThreshold: 30, refundPercent: 100 },
  { daysBeforeThreshold: 7, refundPercent: 30 },
];

/** The first demo seed's two hotels in each seeded city (one mid-range, one upscale), then four more per city. */
const cities: { cityId: string; city: string; area: string; budget: number }[] = [
  { cityId: 'cairo', city: 'Cairo', area: 'Zamalek', budget: 6_000 },
  { cityId: 'dubai', city: 'Dubai', area: 'Dubai Marina', budget: 11_000 },
  { cityId: 'london', city: 'London', area: 'South Kensington', budget: 14_000 },
  { cityId: 'new_york', city: 'New York', area: 'Midtown Manhattan', budget: 16_000 },
  { cityId: 'paris', city: 'Paris', area: 'Le Marais', budget: 13_000 },
  { cityId: 'tokyo', city: 'Tokyo', area: 'Shinjuku', budget: 12_000 },
  { cityId: 'riyadh', city: 'Riyadh', area: 'Olaya', budget: 9_000 },
  { cityId: 'frankfurt', city: 'Frankfurt', area: 'Sachsenhausen', budget: 10_000 },
];

export const DEMO_HOTELS: DemoHotel[] = cities.flatMap(({ cityId, city, area, budget }) => [
  {
    name: `${city} Central Inn (demo)`,
    cityId,
    address: `12 Demo Street, ${area}, ${city}`,
    description: `A comfortable demo hotel in ${area}, close to public transport. Created by the demo seed for testing.`,
    starRating: 3,
    amenities: ['Free Wi-Fi', 'Breakfast', 'Air conditioning'],
    checkInTime: '14:00',
    checkOutTime: '12:00',
    cancellationTiers: flexible,
    rooms: standardRooms(budget),
  },
  {
    name: `${city} Grand Palace (demo)`,
    cityId,
    address: `1 Demo Avenue, ${area}, ${city}`,
    description: `An upscale demo hotel in ${area} with a pool and a spa. Created by the demo seed for testing.`,
    starRating: 5,
    amenities: ['Free Wi-Fi', 'Pool', 'Spa', 'Gym', 'Restaurant', 'Airport shuttle'],
    checkInTime: '15:00',
    checkOutTime: '11:00',
    cancellationTiers: strict,
    rooms: standardRooms(budget * 2),
  },
]).concat(
  // Added by the bigger demo seed: four more hotels per city, so each city has six (2 to 5 stars). APPENDED after
  // the first sixteen on purpose: a moderator's email is demo.hotel<N>, N being the position in this list.
  cities.flatMap(({ cityId, city, area, budget }) => [
    {
      name: `${city} Backpackers Lodge (demo)`,
      cityId,
      address: `45 Demo Lane, ${area}, ${city}`,
      description: `A simple, friendly budget stay in ${area} with a shared kitchen. Created by the demo seed for testing.`,
      starRating: 2,
      amenities: ['Free Wi-Fi', 'Shared kitchen', '24-hour reception'],
      checkInTime: '13:00',
      checkOutTime: '11:00',
      cancellationTiers: flexible,
      rooms: [
        { name: 'B1', type: 'Single', beds: 1, maxOccupancy: 1, pricePerNightCents: roundTo500(budget * 0.45) },
        { name: 'B2', type: 'Double', beds: 1, maxOccupancy: 2, pricePerNightCents: roundTo500(budget * 0.6) },
        { name: 'B3', type: 'Triple', beds: 3, maxOccupancy: 3, pricePerNightCents: roundTo500(budget * 0.8) },
      ],
    },
    {
      name: `${city} Business Hotel (demo)`,
      cityId,
      address: `88 Demo Boulevard, ${area}, ${city}`,
      description: `A modern business hotel in ${area} with meeting rooms and a gym. Created by the demo seed for testing.`,
      starRating: 4,
      amenities: ['Free Wi-Fi', 'Gym', 'Business centre', 'Restaurant', 'Parking', 'Air conditioning'],
      checkInTime: '14:00',
      checkOutTime: '12:00',
      cancellationTiers: moderate,
      rooms: [
        { name: 'Superior (city view)', type: 'King', beds: 1, maxOccupancy: 2, pricePerNightCents: roundTo500(budget * 1.4) },
        { name: 'Superior (garden view)', type: 'Twin', beds: 2, maxOccupancy: 2, pricePerNightCents: roundTo500(budget * 1.4) },
        { name: 'Executive', type: 'King', beds: 1, maxOccupancy: 2, pricePerNightCents: roundTo500(budget * 2) },
        { name: 'Executive Lounge', type: 'Suite', beds: 2, maxOccupancy: 3, pricePerNightCents: roundTo500(budget * 3.2) },
      ],
    },
    {
      name: `${city} Residence Apartments (demo)`,
      cityId,
      address: `7 Demo Court, ${area}, ${city}`,
      description: `Serviced apartments in ${area} with a full kitchen, good for families and long stays. Created by the demo seed for testing.`,
      starRating: 4,
      amenities: ['Free Wi-Fi', 'Kitchen', 'Washing machine', 'Parking', 'Family rooms'],
      checkInTime: '15:00',
      checkOutTime: '11:00',
      cancellationTiers: longStay,
      rooms: [
        { name: 'S1', type: 'Studio', beds: 1, maxOccupancy: 2, pricePerNightCents: roundTo500(budget * 1.1) },
        { name: 'One-Bedroom', type: 'Apartment', beds: 2, maxOccupancy: 4, pricePerNightCents: roundTo500(budget * 1.7) },
        { name: 'Two-Bedroom', type: 'Apartment', beds: 3, maxOccupancy: 6, pricePerNightCents: roundTo500(budget * 2.5) },
      ],
    },
    {
      name: `${city} Royal Resort & Spa (demo)`,
      cityId,
      address: `2 Demo Promenade, ${area}, ${city}`,
      description: `A luxury resort in ${area} with a rooftop pool, spa and fine dining. Created by the demo seed for testing.`,
      starRating: 5,
      amenities: ['Free Wi-Fi', 'Pool', 'Spa', 'Gym', 'Fine dining', 'Butler service', 'Airport shuttle'],
      checkInTime: '15:00',
      checkOutTime: '12:00',
      cancellationTiers: strict,
      rooms: [
        { name: 'Deluxe (city view)', type: 'King', beds: 1, maxOccupancy: 2, pricePerNightCents: roundTo500(budget * 3) },
        { name: 'Deluxe (garden view)', type: 'Twin', beds: 2, maxOccupancy: 2, pricePerNightCents: roundTo500(budget * 3) },
        { name: 'Junior', type: 'Suite', beds: 2, maxOccupancy: 3, pricePerNightCents: roundTo500(budget * 5) },
        { name: 'Presidential', type: 'Suite', beds: 3, maxOccupancy: 4, pricePerNightCents: roundTo500(budget * 12) },
      ],
    },
  ]),
);

/** Demo travellers who write the guest reviews. They log in with the same password as the demo moderators. */
export const DEMO_TRAVELLERS: string[] = [
  'Layla Hassan',
  'Omar Farouk',
  'Sophie Martin',
  'Lukas Weber',
  'Aiko Tanaka',
  'James Carter',
  'Nour Saleh',
  'Emma Clarke',
].map((name) => `${name} (demo)`);

export function demoTravellerEmail(index: number): string {
  return `demo.traveller${index + 1}@example.com`;
}

const REVIEW_COMMENTS: Record<number, string[]> = {
  1: ['Disappointing stay: the room was not clean and the staff did not help.', 'Noisy and not as described. Would not stay again.'],
  2: ['Below expectations. The location is fine but the room needs work.', 'Small room and slow check-in, but the bed was comfortable.'],
  3: ['An okay stay for the price. Nothing special, nothing wrong.', 'Decent room and helpful staff; breakfast could be better.'],
  4: ['Very good stay: clean, quiet and close to everything.', 'Friendly staff and a comfortable room. Would come back.'],
  5: ['Excellent in every way. The staff went out of their way for us.', 'Perfect stay, spotless room and a great view. Highly recommended.'],
};

export interface DemoReview {
  /** Index into DEMO_HOTELS. */
  hotel: number;
  /** Index into DEMO_TRAVELLERS. */
  traveller: number;
  rating: number;
  comment: string;
  /** The completed stay the review is about: it ended this many days before the seed runs. */
  checkOutDaysAgo: number;
  nights: number;
}

/** Rating offsets around a hotel's usual score, so averages differ and the rating filter has something to filter. */
const RATING_OFFSETS = [0, -1, 1, 0, -2, 1, 0, -1];

/**
 * Two to six reviews per hotel, each by a different traveller, about a stay that ended in the past. A hotel's usual
 * score follows its star class (2 stars: 3, 3 stars: 4, 4 stars: 4, 5 stars: 5), and the offsets spread it out.
 */
export const DEMO_REVIEWS: DemoReview[] = DEMO_HOTELS.flatMap((hotel, hotelIndex) => {
  const usual = hotel.starRating >= 5 ? 5 : hotel.starRating >= 3 ? 4 : 3;
  const count = 2 + (hotelIndex % 5);
  return Array.from({ length: count }, (_, step) => {
    const traveller = (hotelIndex + step) % DEMO_TRAVELLERS.length;
    const rating = Math.min(5, Math.max(1, usual + RATING_OFFSETS[(hotelIndex * 3 + step) % RATING_OFFSETS.length]));
    const comments = REVIEW_COMMENTS[rating];
    return {
      hotel: hotelIndex,
      traveller,
      rating,
      comment: comments[(hotelIndex + step) % comments.length],
      checkOutDaysAgo: 10 + step * 9 + (hotelIndex % 7),
      nights: 1 + ((hotelIndex + step) % 3),
    };
  });
});

/** Moderator login for an airline or hotel: a reserved example.com address, so no real mailbox gets mail. */
export function demoModeratorEmail(kind: 'airline' | 'hotel', index: number): string {
  return `demo.${kind}${index + 1}@example.com`;
}
