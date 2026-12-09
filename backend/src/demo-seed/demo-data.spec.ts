import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateAirlineDto } from '../airlines/dto/create-airline.dto';
import { SetBaggagePolicyDto } from '../airlines/dto/baggage-policy.dto';
import { SetCancellationPolicyDto } from '../airlines/dto/cancellation-policy.dto';
import { CreateCabinDto } from '../flights/dto/create-cabin.dto';
import { CreateHotelDto } from '../hotels/dto/create-hotel.dto';
import { CreateRoomDto } from '../hotels/dto/create-room.dto';
import { UpdateHotelPoliciesDto } from '../hotels/dto/update-hotel-policies.dto';
import { HOTEL_REVIEW_MAX_LENGTH } from '../hotels/hotels.constants';
import {
  DEMO_AIRLINES,
  DEMO_FORMER_ROOM_NAMES,
  DEMO_HOTELS,
  DEMO_REVIEWS,
  DEMO_ROUTES,
  DEMO_TRAVELLERS,
  demoModeratorEmail,
  demoTravellerEmail,
} from './demo-data';
import { databaseHost, demoPassword, DemoSeedConfigurationError, isAcceptablePassword } from './seed-demo';

function errorsOf<T extends object>(dto: new () => T, value: object): string[] {
  return validateSync(plainToInstance(dto, value) as object).map((error) => error.property);
}

describe('demo seed data', () => {
  it('every airline, policy, hotel, room and cabin passes the same DTO rules as the API', () => {
    for (const airline of DEMO_AIRLINES) {
      expect(errorsOf(CreateAirlineDto, { name: airline.name, code: airline.code })).toEqual([]);
      expect(errorsOf(SetBaggagePolicyDto, { extraBagPriceCents: airline.extraBagPriceCents, maxExtraBags: airline.maxExtraBags })).toEqual([]);
      expect(errorsOf(SetCancellationPolicyDto, { cancellationTiers: airline.cancellationTiers })).toEqual([]);
    }
    for (const hotel of DEMO_HOTELS) {
      const { rooms, checkInTime, checkOutTime, cancellationTiers, ...profile } = hotel;
      expect(errorsOf(CreateHotelDto, profile)).toEqual([]);
      expect(errorsOf(UpdateHotelPoliciesDto, { checkInTime, checkOutTime, cancellationTiers })).toEqual([]);
      for (const room of rooms) expect(errorsOf(CreateRoomDto, room)).toEqual([]);
    }
    for (const route of DEMO_ROUTES) for (const cabin of route.cabins) expect(errorsOf(CreateCabinDto, cabin)).toEqual([]);
  });

  it('has unique hotel names, airline codes and flight numbers, so a rerun can find what it made', () => {
    expect(new Set(DEMO_HOTELS.map((hotel) => hotel.name.toLowerCase())).size).toBe(DEMO_HOTELS.length);
    expect(new Set(DEMO_AIRLINES.map((airline) => airline.code)).size).toBe(DEMO_AIRLINES.length);
    const numbers = DEMO_ROUTES.flatMap((route) => [`${route.airline}:${route.number}`, `${route.airline}:${route.number + 1}`]);
    expect(new Set(numbers).size).toBe(numbers.length);
  });

  it('gives moderators and travellers reserved example.com addresses', () => {
    expect(demoModeratorEmail('hotel', 0)).toBe('demo.hotel1@example.com');
    expect(demoModeratorEmail('airline', 1)).toBe('demo.airline2@example.com');
    expect(demoTravellerEmail(7)).toBe('demo.traveller8@example.com');
  });

  it('keeps the providers from the first demo seed in their places, so their moderator emails still match', () => {
    // Moderator emails are numbered by position: new airlines and hotels may only be appended.
    expect(DEMO_AIRLINES.slice(0, 2).map((airline) => airline.code)).toEqual(['NDA', 'SDA']);
    const cities = ['Cairo', 'Dubai', 'London', 'New York', 'Paris', 'Tokyo', 'Riyadh', 'Frankfurt'];
    expect(DEMO_HOTELS.slice(0, 16).map((hotel) => hotel.name)).toEqual(
      cities.flatMap((city) => [`${city} Central Inn (demo)`, `${city} Grand Palace (demo)`]),
    );
  });

  it('has about 8 airlines, and every city is served by at least 3 of them', () => {
    expect(DEMO_AIRLINES).toHaveLength(8);
    const carriers = new Map<string, Set<number>>();
    for (const route of DEMO_ROUTES) {
      for (const airport of [route.from, route.to]) {
        carriers.set(airport, (carriers.get(airport) ?? new Set()).add(route.airline));
      }
    }
    expect(carriers.size).toBe(8);
    for (const [, airlines] of carriers) expect(airlines.size).toBeGreaterThanOrEqual(3);
    // Every airline flies somewhere.
    expect(new Set(DEMO_ROUTES.map((route) => route.airline)).size).toBe(DEMO_AIRLINES.length);
  });

  it('has 6 hotels per city with a spread of star classes and room types', () => {
    const byCity = new Map<string, typeof DEMO_HOTELS>();
    for (const hotel of DEMO_HOTELS) byCity.set(hotel.cityId, [...(byCity.get(hotel.cityId) ?? []), hotel]);
    expect(byCity.size).toBe(8);
    for (const [, hotels] of byCity) {
      expect(hotels).toHaveLength(6);
      expect([...new Set(hotels.map((hotel) => hotel.starRating))].sort()).toEqual([2, 3, 4, 5]);
      expect(new Set(hotels.flatMap((hotel) => hotel.rooms.map((room) => room.type))).size).toBeGreaterThanOrEqual(8);
    }
    for (const hotel of DEMO_HOTELS) {
      expect(new Set(hotel.rooms.map((room) => room.name.toLowerCase())).size).toBe(hotel.rooms.length);
    }
  });

  it('gives every hotel 2 to 6 valid reviews, each by a different traveller, about a stay in the past', () => {
    for (const [index] of DEMO_HOTELS.entries()) {
      const reviews = DEMO_REVIEWS.filter((review) => review.hotel === index);
      expect(reviews.length).toBeGreaterThanOrEqual(2);
      expect(reviews.length).toBeLessThanOrEqual(6);
      expect(new Set(reviews.map((review) => review.traveller)).size).toBe(reviews.length);
    }
    for (const review of DEMO_REVIEWS) {
      expect(Number.isInteger(review.rating) && review.rating >= 1 && review.rating <= 5).toBe(true);
      expect(review.comment.length).toBeLessThanOrEqual(HOTEL_REVIEW_MAX_LENGTH);
      expect(review.traveller).toBeLessThan(DEMO_TRAVELLERS.length);
      expect(review.checkOutDaysAgo).toBeGreaterThan(review.nights);
      expect(review.nights).toBeGreaterThanOrEqual(1);
    }
    // The averages differ between hotels, so a minimum-rating filter shows a difference.
    const averages = DEMO_HOTELS.map((_, index) => {
      const ratings = DEMO_REVIEWS.filter((review) => review.hotel === index).map((review) => review.rating);
      return ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length;
    });
    expect(Math.min(...averages)).toBeLessThan(3.5);
    expect(Math.max(...averages)).toBeGreaterThan(4.5);
  });
});

describe('demo room names', () => {
  it('do not repeat the room type, which the pages print before the name ("Single room B1 Single Room")', () => {
    for (const hotel of DEMO_HOTELS) {
      for (const room of hotel.rooms) {
        const words = room.name.toLowerCase().split(/[^a-z0-9]+/);
        expect([hotel.name, room.name, words.includes(room.type.toLowerCase())]).toEqual([hotel.name, room.name, false]);
      }
    }
  });
});

describe('former demo room names', () => {
  const seeded = new Set(DEMO_HOTELS.flatMap((hotel) => hotel.rooms.map((room) => room.name)));

  it('map every renamed room of the seed to the name it had, and nothing else', () => {
    const renamed = Object.keys(DEMO_FORMER_ROOM_NAMES);
    for (const name of renamed) expect([name, seeded.has(name)]).toEqual([name, true]);
    // Every seeded name is either one the old seed already used (not renamed) or has a former name here.
    expect(new Set(Object.values(DEMO_FORMER_ROOM_NAMES)).size).toBe(renamed.length);
    for (const former of Object.values(DEMO_FORMER_ROOM_NAMES)) expect([former, seeded.has(former)]).toEqual([former, false]);
  });
});

describe('demo seed password and target', () => {
  it('uses DEMO_SEED_PASSWORD when it follows the account rules', () => {
    expect(demoPassword({ DEMO_SEED_PASSWORD: 'Demo1234' })).toEqual({ password: 'Demo1234', generated: false });
  });

  it('refuses a DEMO_SEED_PASSWORD that breaks the rules', () => {
    expect(() => demoPassword({ DEMO_SEED_PASSWORD: 'short1' })).toThrow(DemoSeedConfigurationError);
    expect(() => demoPassword({ DEMO_SEED_PASSWORD: 'lettersonly' })).toThrow(DemoSeedConfigurationError);
  });

  it('generates a different valid password when none is given', () => {
    const first = demoPassword({});
    const second = demoPassword({});
    expect(first.generated).toBe(true);
    expect(isAcceptablePassword(first.password)).toBe(true);
    expect(first.password).not.toBe(second.password);
  });

  it('names only the host of the database, never the user name or password', () => {
    expect(databaseHost('mongodb+srv://someone:secret@cluster0.abc.mongodb.net/travel?retryWrites=true')).toBe('cluster0.abc.mongodb.net');
    expect(databaseHost('mongodb://127.0.0.1:27017/travel')).toBe('127.0.0.1:27017');
  });
});
