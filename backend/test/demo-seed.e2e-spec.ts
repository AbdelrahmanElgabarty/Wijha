import { INestApplication } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Connection } from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import {
  DEMO_AIRLINES,
  DEMO_FLIGHT_DAYS,
  DEMO_FLIGHT_EVERY_DAYS,
  DEMO_HOTELS,
  DEMO_REVIEWS,
  DEMO_ROUTES,
  DEMO_TRAVELLERS,
  demoModeratorEmail,
  demoTravellerEmail,
} from '../src/demo-seed/demo-data';
import { DemoSeedConfigurationError, runDemoSeed } from '../src/demo-seed/seed-demo';
import { setupApp } from '../src/setup-app';
import { TEST_ACCESS_SECRET, TEST_REFRESH_SECRET } from './helpers/auth-test-app';

/** A full seed run makes over 1,300 flights; with the other suites running in parallel it needs more than the 60 s default. */
const SEED_TIMEOUT_MS = 300_000;
const PASSWORD = 'DemoPass123';
const NOW = new Date('2097-03-10T09:00:00Z');
const day = (offset: number) => new Date(NOW.getTime() + offset * 86_400_000).toISOString().slice(0, 10);

describe('demo seed (live-test plan row 6), real AppModule', () => {
  let app: INestApplication;
  let mongo: MongoMemoryReplSet;
  let db: Connection;

  const legsOf = (route: (typeof DEMO_ROUTES)[number]) =>
    2 * Math.ceil(DEMO_FLIGHT_DAYS / (route.everyDays ?? DEMO_FLIGHT_EVERY_DAYS));
  const expectedFlights = DEMO_ROUTES.reduce((sum, route) => sum + legsOf(route), 0);
  const expectedCabins = DEMO_ROUTES.reduce((sum, route) => sum + route.cabins.length * legsOf(route), 0);
  const expectedRooms = DEMO_HOTELS.reduce((sum, hotel) => sum + hotel.rooms.length, 0);

  beforeAll(async () => {
    // A replica set, like Atlas: completing a stay and writing a review use transactions.
    mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    // Set BEFORE AppModule is imported so nothing from backend/.env (e.g. the shared Atlas URI) can win.
    process.env.MONGODB_URI = mongo.getUri();
    process.env.JWT_ACCESS_SECRET = TEST_ACCESS_SECRET;
    process.env.JWT_REFRESH_SECRET = TEST_REFRESH_SECRET;
    expect(process.env.MONGODB_URI).toMatch(/^mongodb:\/\/127\.0\.0\.1:/);
    const { AppModule } = await import('../src/app.module');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    db = app.get<Connection>(getConnectionToken());
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await mongo?.stop();
  });

  it('stops before writing anything when the reference data is missing', async () => {
    await expect(runDemoSeed(app, PASSWORD, NOW)).rejects.toThrow(DemoSeedConfigurationError);
    expect(await db.collection('airlines').countDocuments()).toBe(0);
    expect(await db.collection('users').countDocuments()).toBe(0);
  });

  describe('with the seeded cities and airports', () => {
    beforeAll(async () => {
      await db.collection('countries').insertMany(
        ['EG', 'AE', 'GB', 'US', 'FR', 'JP', 'SA', 'DE'].map((code) => ({ code, name: code, currency: 'USD' })),
      );
      await db.collection('cities').insertMany([
        { city_id: 'cairo', name: 'Cairo', country_code: 'EG' },
        { city_id: 'dubai', name: 'Dubai', country_code: 'AE' },
        { city_id: 'london', name: 'London', country_code: 'GB' },
        { city_id: 'new_york', name: 'New York', country_code: 'US' },
        { city_id: 'paris', name: 'Paris', country_code: 'FR' },
        { city_id: 'tokyo', name: 'Tokyo', country_code: 'JP' },
        { city_id: 'riyadh', name: 'Riyadh', country_code: 'SA' },
        { city_id: 'frankfurt', name: 'Frankfurt', country_code: 'DE' },
      ]);
      await db.collection('airports').insertMany([
        { iata_code: 'CAI', name: 'Cairo', city_id: 'cairo', country_code: 'EG', time_zone: 'Africa/Cairo' },
        { iata_code: 'DXB', name: 'Dubai', city_id: 'dubai', country_code: 'AE', time_zone: 'Asia/Dubai' },
        { iata_code: 'LHR', name: 'Heathrow', city_id: 'london', country_code: 'GB', time_zone: 'Europe/London' },
        { iata_code: 'JFK', name: 'JFK', city_id: 'new_york', country_code: 'US', time_zone: 'America/New_York' },
        { iata_code: 'CDG', name: 'CDG', city_id: 'paris', country_code: 'FR', time_zone: 'Europe/Paris' },
        { iata_code: 'HND', name: 'Haneda', city_id: 'tokyo', country_code: 'JP', time_zone: 'Asia/Tokyo' },
        { iata_code: 'RUH', name: 'Riyadh', city_id: 'riyadh', country_code: 'SA', time_zone: 'Asia/Riyadh' },
        { iata_code: 'FRA', name: 'Frankfurt', city_id: 'frankfurt', country_code: 'DE', time_zone: 'Europe/Berlin' },
      ]);
    });

    it('creates the airlines, hotels, rooms, availability, flights, cabins and one moderator per provider', async () => {
      const summary = await runDemoSeed(app, PASSWORD, NOW);
      expect(summary).toMatchObject({
        airlines: DEMO_AIRLINES.length,
        hotels: DEMO_HOTELS.length,
        rooms: expectedRooms,
        availabilityRanges: expectedRooms,
        flights: expectedFlights,
        cabins: expectedCabins,
        reviewStays: DEMO_REVIEWS.length,
        reviews: DEMO_REVIEWS.length,
        moderatorsExisting: [],
        travellersExisting: [],
      });
      expect(summary.moderatorsCreated).toHaveLength(DEMO_AIRLINES.length + DEMO_HOTELS.length);
      expect(summary.travellersCreated).toHaveLength(DEMO_TRAVELLERS.length);
      const moderator = await db.collection('users').findOne({ email: demoModeratorEmail('hotel', 0) });
      expect(moderator).toMatchObject({ role: 'HOTEL_MODERATOR', status: 'ACTIVE', emailVerified: true, mustChangePassword: false });
      expect(moderator?.passwordHash).not.toContain(PASSWORD);
      expect(await db.collection('airlines').findOne({ code: 'NDA' })).toMatchObject({
        baggagePolicy: { extraBagPriceCents: 4_000, maxExtraBags: 2 },
      });
    }, SEED_TIMEOUT_MS);

    it('a second run creates nothing and leaves the moderators alone', async () => {
      const before = await db.collection('users').findOne({ email: demoModeratorEmail('airline', 0) });
      const summary = await runDemoSeed(app, 'AnotherPass456', NOW);
      expect(summary).toMatchObject({
        airlines: 0,
        hotels: 0,
        rooms: 0,
        availabilityRanges: 0,
        flights: 0,
        cabins: 0,
        reviewStays: 0,
        reviews: 0,
        moderatorsCreated: [],
        travellersCreated: [],
      });
      expect(summary.moderatorsExisting).toHaveLength(DEMO_AIRLINES.length + DEMO_HOTELS.length);
      expect(summary.travellersExisting).toHaveLength(DEMO_TRAVELLERS.length);
      const after = await db.collection('users').findOne({ email: demoModeratorEmail('airline', 0) });
      expect(after?.passwordHash).toBe(before?.passwordHash);
      expect(await db.collection('flights').countDocuments()).toBe(expectedFlights);
      expect(await db.collection('hotelReviews').countDocuments()).toBe(DEMO_REVIEWS.length);
    }, SEED_TIMEOUT_MS);

    it('a later run adds only what is missing', async () => {
      const hotel = await db.collection('hotels').findOne({ name: DEMO_HOTELS[20].name });
      await db.collection('hotelReviews').deleteOne({ hotelId: hotel!._id });
      await db.collection('flights').deleteOne({ flightNumber: 'RHD831' });
      const summary = await runDemoSeed(app, PASSWORD, NOW);
      expect(summary).toMatchObject({ hotels: 0, reviewStays: 0, reviews: 1, flights: 1, moderatorsCreated: [], travellersCreated: [] });
      expect(await db.collection('hotelReviews').countDocuments()).toBe(DEMO_REVIEWS.length);
    }, SEED_TIMEOUT_MS);

    it('renames a room that still has its older demo name in place, without creating a second room', async () => {
      const demoHotel = DEMO_HOTELS.find((candidate) => candidate.rooms.some((entry) => entry.name === 'B1'))!;
      const hotel = await db.collection('hotels').findOne({ name: demoHotel.name });
      const room = await db.collection('rooms').findOne({ hotelId: hotel!._id, nameKey: 'b1' });
      expect(room).not.toBeNull();
      await db.collection('rooms').updateOne({ _id: room!._id }, { $set: { name: 'B1 Single Room', nameKey: 'b1 single room' } });
      const roomsBefore = await db.collection('rooms').countDocuments();

      const summary = await runDemoSeed(app, PASSWORD, NOW);

      expect(summary).toMatchObject({ rooms: 0, roomsRenamed: 1 });
      expect(await db.collection('rooms').countDocuments()).toBe(roomsBefore);
      const after = await db.collection('rooms').findOne({ _id: room!._id });
      expect(after).toMatchObject({ name: 'B1', nameKey: 'b1' });
      expect(after!.availability).toEqual(room!.availability);
      expect(await db.collection('rooms').countDocuments({ hotelId: hotel!._id, nameKey: 'b1 single room' })).toBe(0);
    }, SEED_TIMEOUT_MS);

    it('the reviews went through the review rules: completed stays and hotel averages', async () => {
      const stays = await db.collection('hotelBookings').find({}).toArray();
      expect(stays).toHaveLength(DEMO_REVIEWS.length);
      // Reading the booking through the app completed every stay; nothing is left half-way.
      expect(new Set(stays.map((stay) => stay.status))).toEqual(new Set(['COMPLETED']));
      for (const stay of stays) expect(stay.checkOut < day(0)).toBe(true);
      const [index] = [...DEMO_HOTELS.entries()].find(([, hotel]) => hotel.name === 'Cairo Grand Palace (demo)')!;
      const ratings = DEMO_REVIEWS.filter((review) => review.hotel === index).map((review) => review.rating);
      const hotel = await db.collection('hotels').findOne({ name: 'Cairo Grand Palace (demo)' });
      expect(hotel).toMatchObject({ reviewCount: ratings.length });
      expect(hotel!.averageRating).toBeCloseTo(ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length, 1);
    });

    it('the demo hotels show up in a real hotel search, and a moderator can log in', async () => {
      const search = await request(app.getHttpServer())
        .get('/api/hotels/search')
        .query({ cityId: 'cairo', checkIn: day(5), checkOut: day(8), guests: 2 })
        .expect(200);
      expect(search.body.items.map((hotel: { name: string }) => hotel.name).sort()).toEqual(
        DEMO_HOTELS.filter((hotel) => hotel.cityId === 'cairo').map((hotel) => hotel.name).sort(),
      );
      const rated = await request(app.getHttpServer())
        .get('/api/hotels/search')
        .query({ cityId: 'cairo', checkIn: day(5), checkOut: day(8), guests: 2, minRating: 4.5 })
        .expect(200);
      expect(rated.body.items.length).toBeGreaterThan(0);
      expect(rated.body.items.length).toBeLessThan(search.body.items.length);
      for (const email of [demoModeratorEmail('hotel', 0), demoModeratorEmail('airline', 7), demoTravellerEmail(0)]) {
        await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: PASSWORD }).expect(200);
      }
    });

    it('works late in the UTC evening, when it is already tomorrow in Dubai and Tokyo', async () => {
      // 23:30 UTC is 03:30 the next day in Dubai and 02:30 in Riyadh: counted from the UTC date, DXB330 (02:30 local)
      // and the 02:10 and 03:10 return legs from Riyadh and Dubai would be "tomorrow" but already in the past.
      const late = new Date('2097-06-20T23:30:00Z');
      await expect(runDemoSeed(app, PASSWORD, late)).resolves.toBeDefined();
      const past = await db
        .collection('flights')
        .countDocuments({ departureLocalDate: { $gte: '2097-06-20' }, departureAt: { $lte: late } });
      expect(past).toBe(0);
      const first = await db
        .collection('flights')
        .find({ flightNumber: { $regex: '330$' }, departureLocalDate: { $gte: '2097-06-20' } })
        .sort({ departureAt: 1 })
        .limit(1)
        .next();
      expect(first?.departureLocalDate).toBe('2097-06-22');
      expect((first?.departureAt as Date).getTime()).toBeGreaterThan(late.getTime());
    }, SEED_TIMEOUT_MS);

    it('refuses a moderator email that belongs to another kind of account, without changing it', async () => {
      await db.collection('users').updateOne({ email: demoModeratorEmail('hotel', 1) }, { $set: { role: 'USER' } });
      await expect(runDemoSeed(app, PASSWORD, NOW)).rejects.toThrow('already belongs to another account');
      expect(await db.collection('users').findOne({ email: demoModeratorEmail('hotel', 1) })).toMatchObject({ role: 'USER' });
    }, SEED_TIMEOUT_MS);
  });
});
