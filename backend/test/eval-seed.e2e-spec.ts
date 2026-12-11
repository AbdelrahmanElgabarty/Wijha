import './helpers/eval-seed-env';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import mongoose, { Connection, Types } from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { FakeStripeGateway } from '../src/payments/fake-stripe-gateway';
import { STRIPE_GATEWAY } from '../src/payments/stripe-gateway';
import { setupApp } from '../src/setup-app';
import {
  TEST_ACCESS_SECRET,
  TEST_REFRESH_SECRET,
} from './helpers/auth-test-app';

/**
 * The evaluation seed (docs/evaluation-seed.md) against an in-memory replica set and the real AppModule, with
 * Stripe faked: every payment goes through PaymentsService and the webhook handler, only the Stripe calls are fake.
 */
jest.setTimeout(600_000);

describe('evaluation seed (Seed List), real AppModule, Stripe mocked', () => {
  let app: INestApplication;
  let mongo: MongoMemoryReplSet;
  let db: Connection;
  let uploadRoot: string;
  const stripe = new FakeStripeGateway();
  const confirmer = {
    confirm: async (id: string) => {
      stripe.setStatus(id, 'succeeded');
      const intent = stripe.intents.get(id)!;
      return {
        id,
        amount: intent.amountCents,
        currency: intent.currency.toLowerCase(),
        status: 'succeeded',
      };
    },
  };
  const D = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  let seed: typeof import('../src/eval-seed/seed-eval');
  let data: typeof import('../src/eval-seed/eval-data');
  const PASSWORD = 'EvalPass123';

  const userId = async (key: string) => {
    const email = data.EVAL_ACCOUNTS.find(
      (account) => account.key === key,
    )!.email;
    return (await db.collection('users').findOne({ email }))!._id;
  };
  const flight = async (key: string) => {
    const def = data.EVAL_FLIGHTS.find((row) => row.key === key)!;
    const code = data.EVAL_AIRLINES.find(
      (airline) => airline.key === def.airline,
    )!.code;
    return (await db
      .collection('flights')
      .findOne({ flightNumber: `${code}${def.number}` }))!;
  };

  beforeAll(async () => {
    mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    uploadRoot = mkdtempSync(join(tmpdir(), 'eval-seed-uploads-'));
    process.env.MONGODB_URI = mongo.getUri();
    process.env.JWT_ACCESS_SECRET = TEST_ACCESS_SECRET;
    process.env.JWT_REFRESH_SECRET = TEST_REFRESH_SECRET;
    process.env.PLATFORM_CURRENCY = 'EGP';
    process.env.UPLOAD_STORAGE_ROOT = uploadRoot;
    process.env.FX_FORCE_FAIL = 'true'; // no network in tests: the seed falls back to its fixed rates
    expect(process.env.MONGODB_URI).toMatch(/^mongodb:\/\/127\.0\.0\.1:/);
    const { AppModule } = await import('../src/app.module');
    seed = await import('../src/eval-seed/seed-eval');
    data = await import('../src/eval-seed/eval-data');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(STRIPE_GATEWAY)
      .useValue(stripe)
      .compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    db = app.get<Connection>(getConnectionToken());

    // Official reference data (backend/data) and the admin account (seed:admin).
    const countries = {
      EG: 'EGP',
      AE: 'AED',
      GB: 'GBP',
      US: 'USD',
      FR: 'EUR',
      JP: 'JPY',
      SA: 'SAR',
      DE: 'EUR',
    };
    await db.collection('countries').insertMany(
      Object.entries(countries).map(([code, currency]) => ({
        code,
        name: code,
        currency,
      })),
    );
    await db
      .collection('currencies')
      .insertMany(
        [...new Set(Object.values(countries))].map((code) => ({ code })),
      );
    const airports: [string, string, string, string][] = [
      ['CAI', 'cairo', 'EG', 'Africa/Cairo'],
      ['DXB', 'dubai', 'AE', 'Asia/Dubai'],
      ['LHR', 'london', 'GB', 'Europe/London'],
      ['JFK', 'new_york', 'US', 'America/New_York'],
      ['CDG', 'paris', 'FR', 'Europe/Paris'],
      ['HND', 'tokyo', 'JP', 'Asia/Tokyo'],
      ['RUH', 'riyadh', 'SA', 'Asia/Riyadh'],
      ['FRA', 'frankfurt', 'DE', 'Europe/Berlin'],
      ['LXR', 'luxor', 'EG', 'Africa/Cairo'],
    ];
    await db.collection('cities').insertMany(
      airports.map(([, city_id, country_code]) => ({
        city_id,
        name: city_id,
        country_code,
      })),
    );
    await db.collection('airports').insertMany(
      airports.map(([iata_code, city_id, country_code, time_zone]) => ({
        iata_code,
        name: iata_code,
        city_id,
        country_code,
        time_zone,
      })),
    );
    await db.collection('users').insertOne({
      name: 'Admin',
      email: 'admin@example.test',
      passwordHash: 'x',
      role: 'ADMIN',
      status: 'ACTIVE',
      emailVerified: true,
      mustChangePassword: false,
      tokenVersion: 0,
      consentAcceptedAt: new Date(),
      createdAt: new Date(),
    });
  }, 180_000);

  afterAll(async () => {
    await app?.close();
    await mongo?.stop();
    if (uploadRoot) rmSync(uploadRoot, { recursive: true, force: true });
  });

  let first: Awaited<ReturnType<typeof seed.runEvalSeed>>;

  it('creates every Seed List row with the key numbers', async () => {
    first = await seed.runEvalSeed(app, {
      date: D,
      password: PASSWORD,
      confirmer,
      webhookWaitMs: 0,
    });

    // ACC-LIST: A1 + U1-U7 + M1-M5 (and the writers) - at least 11 accounts.
    expect(
      await db.collection('users').countDocuments(),
    ).toBeGreaterThanOrEqual(11);
    expect(
      (await db.collection('users').findOne({ _id: await userId('U3') }))!
        .status,
    ).toBe('SUSPENDED');

    // AL1 policies.
    const al1 = (await db.collection('airlines').findOne({ code: 'WEA' }))!;
    expect(al1.cancellationTiers).toEqual([
      { daysBeforeThreshold: 7, refundPercent: 100 },
      { daysBeforeThreshold: 3, refundPercent: 50 },
      { daysBeforeThreshold: 1, refundPercent: 20 },
    ]);
    expect(al1.baggagePolicy).toEqual({
      extraBagPriceCents: 20_000,
      maxExtraBags: 2,
    });
    expect(al1.logoId).toBeTruthy();

    // H1 tiers, times, 3 photos.
    const h1 = (await db
      .collection('hotels')
      .findOne({ name: 'Wijha Eval Grand Cairo' }))!;
    expect(h1.cancellationTiers).toEqual(al1.cancellationTiers);
    expect([h1.checkInTime, h1.checkOutTime, h1.photos.length]).toEqual([
      '14:00',
      '12:00',
      3,
    ]);

    // F1 D+5 local, F3 exactly 1 free Economy seat, F6 departed.
    const f1 = await flight('F1');
    expect(f1.departureLocalDate).toBe(seed.addDays(D, 5));
    const f3Economy = (await db
      .collection('cabins')
      .findOne({ flightId: (await flight('F3'))._id, cabinClass: 'ECONOMY' }))!;
    expect(
      f3Economy.totalSeats - f3Economy.bookedSeats - f3Economy.heldSeats,
    ).toBe(1);
    expect((await flight('F6')).status).toBe('DEPARTED');

    // Bookings and payments.
    const fb3 = (await db
      .collection('flightBookings')
      .findOne({ _id: new Types.ObjectId(first.ids.FB3) }))!;
    expect([fb3.status, fb3.totalCents, fb3.seats]).toEqual([
      'CONFIRMED',
      100_000,
      1,
    ]);
    expect(stripe.intents.get(fb3.paymentRef)!.status).toBe('succeeded');
    for (const key of ['FB1', 'FB4', 'FB5']) {
      expect(
        (await db
          .collection('flightBookings')
          .findOne({ _id: new Types.ObjectId(first.ids[key]) }))!.status,
      ).toBe('CONFIRMED');
    }
    expect(
      (await db
        .collection('flightBookings')
        .findOne({ _id: new Types.ObjectId(first.ids.FB2) }))!.status,
    ).toBe('CANCELLED');
    expect(
      (await db
        .collection('flightBookings')
        .findOne({ _id: new Types.ObjectId(first.ids.FB6) }))!.status,
    ).toBe('COMPLETED');
    const fb7 = (await db
      .collection('flightBookings')
      .findOne({ _id: new Types.ObjectId(first.ids.FB7) }))!;
    expect(fb7.status).toBe('EXPIRED');
    const fb7Payment = (await db
      .collection('payments')
      .findOne({ bookingId: fb7._id }))!;
    expect(stripe.intents.get(fb7Payment.stripePaymentIntentId)!.status).toBe(
      'canceled',
    );
    const hb4 = (await db
      .collection('hotelBookings')
      .findOne({ _id: new Types.ObjectId(first.ids.HB4) }))!;
    expect([hb4.status, hb4.totalCents, hb4.checkIn, hb4.checkOut]).toEqual([
      'CONFIRMED',
      90_000,
      seed.addDays(D, 5),
      seed.addDays(D, 6),
    ]);
    expect(
      (await db
        .collection('hotelBookings')
        .findOne({ _id: new Types.ObjectId(first.ids.HB1) }))!.status,
    ).toBe('COMPLETED');
    expect(
      (await db
        .collection('hotelBookings')
        .findOne({ _id: new Types.ObjectId(first.ids.HB3) }))!.status,
    ).toBe('EXPIRED');
    expect(
      (await db
        .collection('hotelBookings')
        .findOne({ _id: new Types.ObjectId(first.ids.HB6) }))!.status,
    ).toBe('CANCELLED');
    // STR: at least one real refund (FB2 and HB6, both refunded in full by the 7-day tier).
    expect(
      await db.collection('refunds').countDocuments(),
    ).toBeGreaterThanOrEqual(2);
    expect(stripe.refunds.size).toBeGreaterThanOrEqual(2);

    // FB3 / HB4 fallback refunds on D: 5 days before -> 3-day tier, 50%.
    const D_NOON = new Date(`${D}T10:00:00Z`);
    const u2 = {
      userId: (await userId('U2')).toString(),
      role: 'USER',
    } as never;
    const { FlightBookingsService } =
      await import('../src/flights/flight-bookings.service');
    const { HotelBookingCancellationService } =
      await import('../src/hotels/hotel-booking-cancellation.service');
    const fb3Preview = await app
      .get(FlightBookingsService)
      .cancel(u2, first.ids.FB3, { confirm: false }, D_NOON);
    expect(JSON.stringify(fb3Preview)).toContain('50000');
    const hb4Preview = await app
      .get(HotelBookingCancellationService)
      .preview(u2, first.ids.HB4, D_NOON);
    expect(JSON.stringify(hb4Preview)).toContain('45000');

    // RV1: 11+ reviews on H1 from different users, one by U5.
    const reviews = await db
      .collection('hotelReviews')
      .find({ hotelId: h1._id })
      .toArray();
    expect(reviews.length).toBeGreaterThanOrEqual(11);
    expect(
      new Set(reviews.map((review) => review.authorId.toString())).size,
    ).toBe(reviews.length);
    expect(reviews.map((review) => review.authorId.toString())).toContain(
      (await userId('U5')).toString(),
    );
    const h2 = (await db
      .collection('hotels')
      .findOne({ name: 'Wijha Eval Unrated Inn' }))!;
    expect(
      await db.collection('hotelReviews').countDocuments({ hotelId: h2._id }),
    ).toBe(0);

    // I3 exactly 60 days, cloned by U2; I4 total 4,500 EGP.
    const i3 = (await db
      .collection('itineraries')
      .findOne({ _id: new Types.ObjectId(first.ids.I3) }))!;
    expect(i3.days).toHaveLength(60);
    const i3c = (await db
      .collection('itineraries')
      .findOne({ _id: new Types.ObjectId(first.ids.I3c) }))!;
    expect(i3c.authorId.toString()).toBe((await userId('U2')).toString());
    const { BudgetsService } =
      await import('../src/itineraries/budgets.service');
    const i4 = (await db
      .collection('itineraries')
      .findOne({ _id: new Types.ObjectId(first.ids.I4) }))!;
    const i4Summary = await app.get(BudgetsService).summaryOf(i4 as never);
    expect(
      i4Summary.totals.map((block) => [block.currency, block.totalCents]),
    ).toEqual([['EGP', 450_000]]);

    // P4-P14: distinct scores except the P13/P14 tie, on different dates.
    const scores = await Promise.all(
      data.SEARCH_SET.map(async (row) => {
        const post = (await db
          .collection('posts')
          .findOne({ _id: new Types.ObjectId(first.ids[row.post]) }))!;
        expect(post.tags).toContain('luxor');
        expect(post.body).toContain('Luxor');
        expect(
          await db.collection('likes').countDocuments({ postId: post._id }),
        ).toBe(post.likeCount);
        expect(
          await db.collection('comments').countDocuments({ postId: post._id }),
        ).toBe(post.commentCount);
        return {
          post: row.post,
          score: post.likeCount + post.commentCount,
          date: post.createdAt as Date,
          author: post.authorId.toString(),
        };
      }),
    );
    const p13 = scores.find((row) => row.post === 'P13')!;
    const p14 = scores.find((row) => row.post === 'P14')!;
    expect(p13.score).toBe(p14.score);
    expect(p13.date.getTime()).not.toBe(p14.date.getTime());
    const others = scores
      .filter((row) => row.post !== 'P14')
      .map((row) => row.score);
    expect(new Set(others).size).toBe(others.length);
    expect(new Set(scores.map((row) => row.author)).size).toBe(11);

    // P2: 2 images, C1 + L1 by U2. Reports, audit, notifications, FX.
    const p2 = (await db
      .collection('posts')
      .findOne({ _id: new Types.ObjectId(first.ids.P2) }))!;
    expect(p2.images).toHaveLength(2);
    expect(
      await db
        .collection('likes')
        .countDocuments({ postId: p2._id, userId: await userId('U2') }),
    ).toBe(1);
    expect(
      await db.collection('reports').countDocuments({ status: 'OPEN' }),
    ).toBe(4);
    expect(
      await db.collection('auditLogs').countDocuments(),
    ).toBeGreaterThanOrEqual(3);
    const u1Types = await db
      .collection('notifications')
      .distinct('type', { userId: await userId('U1'), isRead: false });
    expect(u1Types).toEqual(
      expect.arrayContaining(['BOOKING_CONFIRMED', 'FLIGHT_SCHEDULE_CHANGED']),
    );
    expect(
      u1Types.some(
        (type: string) =>
          type === 'BOOKING_CANCELLED' || type === 'REFUND_UPDATE',
      ),
    ).toBe(true);
    const today = new Date().toISOString().slice(0, 10);
    const rates = (await db
      .collection('exchangeRates')
      .findOne({ base: 'EGP', rateDate: today }))!;
    expect(rates.rates.USD).toBeGreaterThan(0);
  });

  it('re-running it updates the same rows and never duplicates them', async () => {
    const counts = async () =>
      Object.fromEntries(
        await Promise.all(
          [
            'users',
            'airlines',
            'hotels',
            'rooms',
            'flights',
            'cabins',
            'flightBookings',
            'hotelBookings',
            'hotelReviews',
            'itineraries',
            'posts',
            'comments',
            'likes',
            'reports',
            'auditLogs',
          ].map(async (name) => [
            name,
            await db.collection(name).countDocuments(),
          ]),
        ),
      );
    const before = await counts();
    await seed.runEvalSeed(app, {
      date: D,
      password: PASSWORD,
      confirmer,
      webhookWaitMs: 0,
    });
    expect(await counts()).toEqual(before);
  });

  it('reapply: U4 locked for 15 minutes, S1 session expired, fresh 10-minute hold on F5', async () => {
    const result = await seed.runEvalReapply(app);
    const u4 = (await db
      .collection('users')
      .findOne({ _id: await userId('U4') }))!;
    expect(u4.failedAttempts).toBe(5);
    expect(u4.lockedUntil.getTime()).toBeGreaterThan(Date.now() + 14 * 60_000);
    const jwt = app.get(JwtService);
    await expect(
      jwt.verifyAsync(result.s1.refreshToken, { secret: TEST_REFRESH_SECRET }),
    ).rejects.toThrow(/expired/);
    const decoded = jwt.decode<{ iat: number; sub: string }>(
      result.s1.refreshToken,
    );
    expect(Date.now() / 1000 - decoded.iat).toBeGreaterThan(30 * 60);
    expect(decoded.sub).toBe((await userId('U2')).toString());
    const hold = (await db
      .collection('flightBookings')
      .findOne({ _id: new Types.ObjectId(result.holdF5.bookingId) }))!;
    expect(hold.status).toBe('PENDING_PAYMENT');
    expect(hold.flightId.toString()).toBe((await flight('F5'))._id.toString());
    expect(hold.holdExpiresAt.getTime() - Date.now()).toBeGreaterThan(
      9 * 60_000,
    );
  });

  it('reset removes the live-created rows and restores the seeded ones', async () => {
    await db.collection('users').insertOne({
      name: 'Live',
      email: data.LIVE_EMAILS.registration,
      passwordHash: 'x',
      role: 'USER',
      status: 'ACTIVE',
      mustChangePassword: false,
      tokenVersion: 0,
      consentAcceptedAt: new Date(),
      createdAt: new Date(),
    });
    await db.collection('airlines').insertOne({
      name: data.LIVE_PROVIDERS.airline.name,
      code: data.LIVE_PROVIDERS.airline.code,
      isActive: true,
    });
    await db
      .collection('users')
      .updateOne(
        { _id: await userId('U6') },
        { $set: { status: 'SUSPENDED' } },
      );
    await db.collection('rooms').deleteOne({ nameKey: 'room 106' });
    const result = await seed.runEvalReset(app, {
      date: D,
      password: PASSWORD,
      confirmer,
      webhookWaitMs: 0,
    });
    expect(result.removed).toEqual(
      expect.arrayContaining([
        `airline ${data.LIVE_PROVIDERS.airline.code}`,
        `account ${data.LIVE_EMAILS.registration}`,
      ]),
    );
    expect(
      await db
        .collection('users')
        .countDocuments({ email: data.LIVE_EMAILS.registration }),
    ).toBe(0);
    expect(
      (await db.collection('users').findOne({ _id: await userId('U6') }))!
        .status,
    ).toBe('ACTIVE');
    expect(
      await db.collection('rooms').countDocuments({ nameKey: 'room 106' }),
    ).toBe(1);
  });
  it('--fresh backs up and empties every non-reference collection; afterwards only reference data and Seed List rows remain', async () => {
    // Demo-like leftovers of earlier testing.
    await db
      .collection('airlines')
      .insertOne({ name: 'Nile Demo Airways', code: 'NDA', isActive: true });
    await db.collection('users').insertOne({
      name: 'Demo',
      email: 'demo.traveller1@example.com',
      passwordHash: 'x',
      role: 'USER',
      status: 'ACTIVE',
      mustChangePassword: false,
      tokenVersion: 0,
      consentAcceptedAt: new Date(),
      createdAt: new Date(),
    });
    await db.collection('revokedTokens').insertOne({ jti: 'old-session' });
    await db
      .collection('passwordResetTokens')
      .insertOne({ tokenHash: 'old-token' });
    const citiesBefore = await db.collection('cities').countDocuments();
    const ratesBefore = await db.collection('exchangeRates').countDocuments();

    const plan = await seed.planFreshWipe(db);
    const names = plan.map((row) => row.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'users',
        'airlines',
        'flights',
        'posts',
        'revokedTokens',
        'passwordResetTokens',
      ]),
    );
    for (const kept of [
      'countries',
      'cities',
      'airports',
      'attractions',
      'currencies',
      'exchangeRates',
    ])
      expect(names).not.toContain(kept);

    const dir = mkdtempSync(join(tmpdir(), 'eval-fresh-backup-'));
    try {
      await seed.backupAndWipe(db, plan, dir);
      expect(existsSync(join(dir, 'manifest.json'))).toBe(true);
      for (const row of plan) {
        const saved = mongoose.mongo.BSON.EJSON.parse(
          readFileSync(join(dir, `${row.name}.json`), 'utf8'),
        ) as { _id: unknown }[];
        expect(saved).toHaveLength(row.count);
      }
      const users = mongoose.mongo.BSON.EJSON.parse(
        readFileSync(join(dir, 'users.json'), 'utf8'),
      ) as { email: string }[];
      expect(users.map((user) => user.email)).toContain(
        'demo.traveller1@example.com',
      );
      for (const row of plan)
        expect(await db.collection(row.name).countDocuments()).toBe(0);
      expect(await db.collection('cities').countDocuments()).toBe(citiesBefore);
      expect(await db.collection('exchangeRates').countDocuments()).toBe(
        ratesBefore,
      );

      // A1 comes back from ADMIN_SEED_* (seed:admin's settings), then the Seed List.
      await seed.runEvalSeed(app, {
        date: D,
        password: PASSWORD,
        confirmer,
        webhookWaitMs: 0,
        adminConfig: {
          name: 'Fixture Administrator',
          email: 'admin.eval@example.test',
          password: 'TestAdmin9Password!',
        },
      });
      const emails = (await db.collection('users').find({}).toArray()).map(
        (user) => String(user.email),
      );
      expect(emails).toContain('admin.eval@example.test');
      expect(
        emails
          .filter((email) => email !== 'admin.eval@example.test')
          .every((email) => email.endsWith(`@${data.EVAL_EMAIL_DOMAIN}`)),
      ).toBe(true);
      const codes = (await db.collection('airlines').find({}).toArray())
        .map((airline) => String(airline.code))
        .sort();
      expect(codes).toEqual(
        data.EVAL_AIRLINES.map((airline) => airline.code).sort(),
      );
      expect(await db.collection('revokedTokens').countDocuments()).toBe(0);
      expect(await db.collection('passwordResetTokens').countDocuments()).toBe(
        0,
      );
      const f1 = await flight('F1');
      expect([f1.departureAirport, f1.arrivalAirport]).toEqual(['CAI', 'LXR']);
      const i1 = (await db
        .collection('itineraries')
        .findOne({ title: data.ITINERARY_TITLES.I1 }))!;
      expect(i1.days.map((day: { cityId: string }) => day.cityId)).toEqual([
        'cairo',
        'cairo',
        'luxor',
        'luxor',
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
