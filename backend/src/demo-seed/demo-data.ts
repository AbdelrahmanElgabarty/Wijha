import { CabinClass } from '../common';

/**
 * Demo data for the live site (live-test fix plan, row 6): airlines with flights and cabins, and hotels with
 * rooms and availability, in the seeded cities, plus one moderator per airline and per hotel. Every name ends in
 * "(demo)" or starts with "Demo" so it is easy to tell apart from real data. Prices are integer cents (USD).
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

/** Cairo to every other seeded airport and back, split between the two airlines. */
export const DEMO_ROUTES: DemoRoute[] = [
  { airline: 0, number: 100, from: 'CAI', to: 'DXB', outboundTime: '08:30', returnTime: '15:00', durationMinutes: 210, cabins: [economy(25_000), business(90_000)] },
  { airline: 0, number: 110, from: 'CAI', to: 'RUH', outboundTime: '10:15', returnTime: '16:45', durationMinutes: 165, cabins: [economy(21_000), business(75_000)] },
  { airline: 0, number: 120, from: 'CAI', to: 'CDG', outboundTime: '09:00', returnTime: '16:20', durationMinutes: 300, cabins: [economy(38_000), business(140_000)] },
  { airline: 0, number: 130, from: 'CAI', to: 'FRA', outboundTime: '11:40', returnTime: '18:30', durationMinutes: 285, cabins: [economy(36_000), business(130_000)] },
  { airline: 1, number: 200, from: 'CAI', to: 'LHR', outboundTime: '07:45', returnTime: '14:30', durationMinutes: 330, cabins: [economy(42_000), business(160_000)] },
  { airline: 1, number: 210, from: 'CAI', to: 'JFK', outboundTime: '13:00', returnTime: '22:00', durationMinutes: 720, cabins: [economy(85_000), business(320_000)] },
  { airline: 1, number: 220, from: 'CAI', to: 'HND', outboundTime: '23:10', returnTime: '22:40', durationMinutes: 780, cabins: [economy(95_000), business(380_000)] },
];

/** Flights run every this many days, starting tomorrow, for DEMO_FLIGHT_DAYS days. */
export const DEMO_FLIGHT_EVERY_DAYS = 2;
export const DEMO_FLIGHT_DAYS = 60;
/** Rooms are bookable from today for this many days. */
export const DEMO_AVAILABILITY_DAYS = 180;

const standardRooms = (base: number): DemoRoom[] => [
  { name: '101 Standard Double', type: 'Double', beds: 1, maxOccupancy: 2, pricePerNightCents: base },
  { name: '102 Standard Twin', type: 'Twin', beds: 2, maxOccupancy: 2, pricePerNightCents: base + 1_000 },
  { name: '201 Family Room', type: 'Family', beds: 3, maxOccupancy: 4, pricePerNightCents: base * 2 },
  { name: '301 Suite', type: 'Suite', beds: 2, maxOccupancy: 3, pricePerNightCents: base * 3 },
];

const flexible = [
  { daysBeforeThreshold: 7, refundPercent: 100 },
  { daysBeforeThreshold: 2, refundPercent: 50 },
];
const strict = [{ daysBeforeThreshold: 14, refundPercent: 50 }];

/** Two hotels in each seeded city: one mid-range, one upscale. */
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
]);

/** Moderator login for an airline or hotel: a reserved example.com address, so no real mailbox gets mail. */
export function demoModeratorEmail(kind: 'airline' | 'hotel', index: number): string {
  return `demo.${kind}${index + 1}@example.com`;
}
