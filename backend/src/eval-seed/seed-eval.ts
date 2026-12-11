import 'reflect-metadata';
import { INestApplicationContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { hash } from 'bcryptjs';
import { randomBytes, randomUUID } from 'crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import mongoose, { Connection, Types } from 'mongoose';
import { AdminSeedConfig } from '../admin/seed/admin-seed.config';
import { seedAdministrator } from '../admin/seed/seed-administrator';
import { User } from '../users/schemas/user.schema';
import sharp from 'sharp';
import Stripe from 'stripe';
import { AirlineLogoService } from '../airlines/airline-logo.service';
import { AirlinesService } from '../airlines/airlines.service';
import { AuditService } from '../audit/audit.service';
import { REFRESH_TOKEN_TTL_SECONDS } from '../auth/auth-cookies';
import { BCRYPT_SALT_ROUNDS } from '../auth/auth.service';
import { readJwtSecrets } from '../auth/jwt-secrets';
import { PostImagesService } from '../blog/post-images.service';
import {
  AccountStatus,
  AuthenticatedUser,
  BookingStatus,
  BookingType,
  CabinClass,
  ContentType,
  FlightStatus,
  LOGIN_LOCK_MINUTES,
  LOGIN_MAX_FAILED_ATTEMPTS,
  localToUtc,
  NotificationType,
  PLATFORM_CURRENCY,
  PostStatus,
  ReportStatus,
  Role,
  SESSION_INACTIVITY_MINUTES,
  utcToLocal,
  Visibility,
} from '../common';
import { FlightBookingsService } from '../flights/flight-bookings.service';
import { FlightCabinsService } from '../flights/flight-cabins.service';
import { FlightsService } from '../flights/flights.service';
import { FxService } from '../fx/fx.service';
import { HotelBookingCancellationService } from '../hotels/hotel-booking-cancellation.service';
import { HotelBookingsService } from '../hotels/hotel-bookings.service';
import { HotelPhotosService } from '../hotels/hotel-photos.service';
import { HotelReviewsService } from '../hotels/hotel-reviews.service';
import { HotelsService } from '../hotels/hotels.service';
import { RoomsService } from '../hotels/rooms.service';
import { ActivitiesService } from '../itineraries/activities.service';
import { BudgetsService } from '../itineraries/budgets.service';
import { ItineraryCloneService } from '../itineraries/itinerary-clone.service';
import { NotificationsService } from '../notifications/notifications.service';
import { BookingLifecycle } from '../payments/booking-lifecycle.service';
import { PaymentsService } from '../payments/payments.service';
import { PolicyAcceptanceService } from '../payments/policy-acceptance.service';
import { STRIPE_GATEWAY, StripeGateway } from '../payments/stripe-gateway';
import { ReferenceDataService } from '../reference-data/reference-data.service';
import { UploadService } from '../uploads/upload.service';
import {
  AVAILABILITY,
  EMPTY_CANDIDATES,
  EVAL_ACCOUNTS,
  EVAL_AIRLINES,
  EVAL_EMAIL_DOMAIN,
  EVAL_FLIGHTS,
  EVAL_HOTELS,
  EVAL_TIERS,
  EvalAccountKey,
  EvalFlightKey,
  FALLBACK_RATES_EGP,
  H1_CHECK_IN,
  H1_CHECK_OUT,
  HOME_CITY,
  ITINERARY_TITLES,
  LIVE_EMAILS,
  LIVE_PROVIDERS,
  RV1_REVIEWS,
  SEARCH_SET,
  LUXOR,
} from './eval-data';
import { EvalPaymentConfirmer } from './eval-stripe';

export class EvalSeedError extends Error {}

const DAY_MS = 86_400_000;
export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}
export function isCalendarDate(value: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
  );
}
const utcToday = (now: Date) => now.toISOString().slice(0, 10);

/** ACC-01 rules: at least 8 characters with a letter and a digit. */
export function isAcceptablePassword(value: string): boolean {
  return value.length >= 8 && /[A-Za-z]/.test(value) && /\d/.test(value);
}
/** EVAL_SEED_PASSWORD (or DEMO_SEED_PASSWORD) when set, otherwise a random one that is printed once. */
export function evalPassword(env: Record<string, unknown>): {
  password: string;
  generated: boolean;
} {
  const given = [env.EVAL_SEED_PASSWORD, env.DEMO_SEED_PASSWORD].find(
    (value) => typeof value === 'string' && value !== '',
  ) as string | undefined;
  if (given) {
    if (!isAcceptablePassword(given))
      throw new EvalSeedError(
        'EVAL_SEED_PASSWORD must have at least 8 characters with a letter and a digit.',
      );
    return { password: given, generated: false };
  }
  return {
    password: `Eval-${randomBytes(9).toString('base64url')}7a`,
    generated: true,
  };
}

/** A small JPEG or PNG made in memory (a coloured square), for logos, photos and post/activity images. */
export async function makeImage(
  seed: number,
  format: 'jpeg' | 'png' = 'jpeg',
  size = 320,
): Promise<Buffer> {
  const palette = [
    { r: 200, g: 120, b: 40 },
    { r: 30, g: 110, b: 160 },
    { r: 60, g: 150, b: 90 },
    { r: 170, g: 60, b: 80 },
    { r: 110, g: 80, b: 170 },
    { r: 220, g: 180, b: 60 },
    { r: 40, g: 160, b: 160 },
  ];
  const background = palette[seed % palette.length];
  const image = sharp({
    create: {
      width: size,
      height: Math.round(size * 0.66),
      channels: 3,
      background,
    },
  });
  return format === 'png'
    ? image.png().toBuffer()
    : image.jpeg({ quality: 80 }).toBuffer();
}
const uploadFile = async (seed: number) => {
  const buffer = await makeImage(seed);
  return { buffer, mimetype: 'image/jpeg', size: buffer.length };
};

// Collections the seed and the reset clear for eval-owned rows.
const C = {
  users: 'users',
  airlines: 'airlines',
  flights: 'flights',
  cabins: 'cabins',
  flightBookings: 'flightBookings',
  seatClaims: 'flightSeatClaims',
  hotels: 'hotels',
  rooms: 'rooms',
  hotelBookings: 'hotelBookings',
  reviews: 'hotelReviews',
  payments: 'payments',
  refunds: 'refunds',
  policies: 'policyAcceptances',
  itineraries: 'itineraries',
  activities: 'activities',
  budgets: 'budgets',
  transport: 'transportCosts',
  itineraryBookings: 'itineraryBookings',
  savedItems: 'itinerarySavedItems',
  posts: 'posts',
  comments: 'comments',
  likes: 'likes',
  reports: 'reports',
  notifications: 'notifications',
  favourites: 'favourites',
  audit: 'auditLogs',
  rates: 'exchangeRates',
  files: 'uploadedFiles',
} as const;

export interface EvalSeedOptions {
  /** D, the evaluation date (YYYY-MM-DD). */
  date: string;
  password: string;
  confirmer: EvalPaymentConfirmer;
  now?: Date;
  /**
   * How long to wait, after confirming a PaymentIntent, for the deployed backend's own webhook (Stripe dashboard
   * endpoint or `stripe listen`) to confirm the booking before the seed hands the event to the app itself. Two
   * handlers racing on the same event would make the loser refund the booking. Default 10 s; tests use 0.
   */
  webhookWaitMs?: number;
  /** ADMIN_SEED_* (seed:admin's settings): A1 is created from them when no admin exists (always after --fresh). */
  adminConfig?: AdminSeedConfig;
}

/** Everything the TA needs, printed at the end and written to docs/evaluation-seed.last-run.md (no passwords). */
export interface EvalSeedSummary {
  date: string;
  admin: { id: string; email: string };
  accounts: {
    key: string;
    id: string;
    email: string;
    role: string;
    status: string;
    note: string;
  }[];
  ids: Record<string, string>;
  facts: Record<string, string>;
  live: {
    newModeratorEmail: string;
    registrationEmail: string;
    airline: string;
    hotel: string;
  };
  stripe: { paymentIntents: string[]; refunds: string[] };
}

interface Ctx {
  app: INestApplicationContext;
  db: Connection;
  D: string;
  now: Date;
  confirmer: EvalPaymentConfirmer;
  webhookWaitMs: number;
  summary: EvalSeedSummary;
  users: Map<EvalAccountKey, Types.ObjectId>;
  airlines: Map<string, Types.ObjectId>;
  hotels: Map<string, Types.ObjectId>;
  rooms: Map<string, Types.ObjectId>;
  flights: Map<string, Types.ObjectId>;
  adminId: string;
}

const traveller = (ctx: Ctx, key: EvalAccountKey): AuthenticatedUser => ({
  userId: ctx.users.get(key)!.toString(),
  role: Role.USER,
});
const airlineActor = (ctx: Ctx, key: string): AuthenticatedUser => {
  const moderator = EVAL_ACCOUNTS.find((account) => account.provider === key)!;
  return {
    userId: ctx.users.get(moderator.key)!.toString(),
    role: Role.AIRLINE_MODERATOR,
    airlineId: ctx.airlines.get(key)!.toString(),
  };
};
const hotelActor = (ctx: Ctx, key: string): AuthenticatedUser => {
  const moderator = EVAL_ACCOUNTS.find((account) => account.provider === key);
  return moderator
    ? {
        userId: ctx.users.get(moderator.key)!.toString(),
        role: Role.HOTEL_MODERATOR,
        hotelId: ctx.hotels.get(key)!.toString(),
      }
    : { userId: ctx.adminId, role: Role.ADMIN };
};
const evalUserFilter = {
  email: { $regex: `@${EVAL_EMAIL_DOMAIN.replace('.', '\\.')}$` },
};

function newSummary(date: string): EvalSeedSummary {
  return {
    date,
    admin: { id: '', email: '' },
    accounts: [],
    ids: {},
    facts: {},
    live: {
      newModeratorEmail: LIVE_EMAILS.newModerator,
      registrationEmail: LIVE_EMAILS.registration,
      airline: `${LIVE_PROVIDERS.airline.name} (code ${LIVE_PROVIDERS.airline.code})`,
      hotel: `${LIVE_PROVIDERS.hotel.name}, ${LIVE_PROVIDERS.hotel.address}`,
    },
    stripe: { paymentIntents: [], refunds: [] },
  };
}

/**
 * seed:eval. Creates every Seed List row for evaluation date D. Safe to re-run: accounts, airlines, hotels and rooms
 * are found by their stable keys (email, airline code, hotel name, room name) and put back into their seeded state;
 * everything that changes during an evaluation (flights, bookings, payments, itineraries, posts, reports...) is
 * removed for the eval accounts and providers first and created again, so nothing is ever duplicated.
 */
export async function runEvalSeed(
  app: INestApplicationContext,
  options: EvalSeedOptions,
): Promise<EvalSeedSummary> {
  const now = options.now ?? new Date();
  assertSeedPreconditions(options.date, now);
  const db = app.get<Connection>(getConnectionToken());
  const ctx: Ctx = {
    app,
    db,
    D: options.date,
    now,
    confirmer: options.confirmer,
    webhookWaitMs: options.webhookWaitMs ?? 10_000,
    summary: newSummary(options.date),
    users: new Map(),
    airlines: new Map(),
    hotels: new Map(),
    rooms: new Map(),
    flights: new Map(),
    adminId: '',
  };
  await assertReferenceData(app);
  if (
    options.adminConfig &&
    !(await db.collection(C.users).findOne({ role: Role.ADMIN }))
  ) {
    await seedAdministrator(
      app.get(getModelToken(User.name)),
      options.adminConfig,
    );
  }
  const admin = await db
    .collection(C.users)
    .findOne(
      { role: Role.ADMIN },
      { sort: { createdAt: 1 }, projection: { email: 1 } },
    );
  if (!admin)
    throw new EvalSeedError(
      'No admin account (A1). Run "npm run seed:admin" first.',
    );
  ctx.adminId = admin._id.toString();
  ctx.summary.admin = { id: ctx.adminId, email: String(admin.email) };

  await upsertAccounts(ctx, options.password);
  await upsertProviders(ctx);
  await wipeEvalActivity(ctx);
  await seedFlights(ctx);
  await seedRooms(ctx);
  await seedBookings(ctx);
  await seedReviews(ctx);
  await seedItineraries(ctx);
  await seedBlog(ctx);
  await seedReportsAuditNotifications(ctx);
  await ensureFxRates(ctx);
  await describe(ctx);
  return ctx.summary;
}

/** seed:eval:reset. Removes the live-created rows (NEW-MOD, AL3/H3, live registration), then seeds again. */
export async function runEvalReset(
  app: INestApplicationContext,
  options: EvalSeedOptions,
): Promise<EvalSeedSummary & { removed: string[] }> {
  const db = app.get<Connection>(getConnectionToken());
  const removed: string[] = [];
  const liveAirline = await db
    .collection(C.airlines)
    .findOne({ code: LIVE_PROVIDERS.airline.code });
  const liveHotel = await db
    .collection(C.hotels)
    .findOne({ name: LIVE_PROVIDERS.hotel.name });
  const uploads = app.get(UploadService);
  if (liveAirline) {
    const flights = await db
      .collection(C.flights)
      .find({ airlineId: liveAirline._id })
      .project({ _id: 1 })
      .toArray();
    await db
      .collection(C.cabins)
      .deleteMany({ flightId: { $in: flights.map((flight) => flight._id) } });
    await db.collection(C.flights).deleteMany({ airlineId: liveAirline._id });
    await removeUploads(db, uploads, 'airline', [liveAirline._id.toString()]);
    await db.collection(C.airlines).deleteOne({ _id: liveAirline._id });
    removed.push(`airline ${LIVE_PROVIDERS.airline.code}`);
  }
  if (liveHotel) {
    await db.collection(C.rooms).deleteMany({ hotelId: liveHotel._id });
    await removeUploads(db, uploads, 'hotel', [liveHotel._id.toString()]);
    await db.collection(C.hotels).deleteOne({ _id: liveHotel._id });
    removed.push(`hotel ${LIVE_PROVIDERS.hotel.name}`);
  }
  for (const email of [LIVE_EMAILS.newModerator, LIVE_EMAILS.registration]) {
    const user = await db.collection(C.users).findOne({ email });
    if (!user) continue;
    await removeUserContent(db, uploads, [user._id]);
    await db.collection(C.users).deleteOne({ _id: user._id });
    removed.push(`account ${email}`);
  }
  // Any other account the evaluation created inside the eval domain (not one of the Seed List accounts).
  const known = new Set([...EVAL_ACCOUNTS.map((account) => account.email)]);
  const others = (
    await db
      .collection(C.users)
      .find(evalUserFilter)
      .project({ email: 1 })
      .toArray()
  ).filter((user) => !known.has(String(user.email)));
  for (const user of others) {
    await removeUserContent(db, uploads, [user._id]);
    await db.collection(C.users).deleteOne({ _id: user._id });
    removed.push(`account ${String(user.email)}`);
  }
  const summary = await runEvalSeed(app, options);
  return { ...summary, removed };
}

export interface ReapplyResult {
  u4: { email: string; lockedUntil: string };
  s1: {
    email: string;
    accessToken: string;
    refreshToken: string;
    lastActivity: string;
  };
  holdF5: { bookingId: string; holdExpiresAt: string; paymentIntentId: string };
  fx: string;
}

/** seed:eval:reapply. Re-creates the rows that expire (U4 lock, S1 session, HOLD-F5) right before the slot. */
export async function runEvalReapply(
  app: INestApplicationContext,
  options: { now?: Date; dropTodaysFx?: boolean } = {},
): Promise<ReapplyResult> {
  const now = options.now ?? new Date();
  const db = app.get<Connection>(getConnectionToken());
  const find = async (key: EvalAccountKey) => {
    const email = EVAL_ACCOUNTS.find((account) => account.key === key)!.email;
    const user = await db.collection(C.users).findOne({ email });
    if (!user)
      throw new EvalSeedError(
        `${key} (${email}) does not exist. Run "npm run seed:eval -- --date YYYY-MM-DD --yes" first.`,
      );
    return user;
  };

  // U4: five consecutive failed logins, lock running for the next 15 minutes (what the 5th failure writes).
  const u4 = await find('U4');
  const lockedUntil = new Date(now.getTime() + LOGIN_LOCK_MINUTES * 60_000);
  await db.collection(C.users).updateOne(
    { _id: u4._id },
    {
      $set: {
        failedAttempts: LOGIN_MAX_FAILED_ATTEMPTS,
        lockedUntil,
        status: AccountStatus.ACTIVE,
      },
    },
  );

  // S1: a U2 session whose last authenticated request was 31 minutes ago. The session is stateless (JWT cookies);
  // every request refreshes it, so "last activity" is when its tokens were issued. Both are signed as the app signs
  // them, backdated, so the refresh token's 30-minute window has already closed.
  const u2 = await find('U2');
  const config = app.get(ConfigService);
  const jwt = app.get(JwtService);
  const issuedAt =
    Math.floor(now.getTime() / 1000) - (SESSION_INACTIVITY_MINUTES + 1) * 60;
  const tokenVersion =
    typeof u2.tokenVersion === 'number' ? u2.tokenVersion : 0;
  const accessToken = await jwt.signAsync({
    sub: u2._id.toString(),
    tokenVersion,
    role: Role.USER,
    iat: issuedAt,
  });
  const refreshToken = await jwt.signAsync(
    { sub: u2._id.toString(), tokenVersion, iat: issuedAt },
    {
      secret: readJwtSecrets(config).refresh,
      expiresIn: REFRESH_TOKEN_TTL_SECONDS,
      jwtid: randomUUID(),
    },
  );

  // HOLD-F5: a fresh 10-minute Pending Payment hold on F5, by U2, waiting at checkout (PaymentIntent created).
  const al1 = await db.collection(C.airlines).findOne({
    code: EVAL_AIRLINES.find((airline) => airline.key === 'AL1')!.code,
  });
  const f5Def = EVAL_FLIGHTS.find((flight) => flight.key === 'F5')!;
  const f5 =
    al1 &&
    (await db.collection(C.flights).findOne(
      {
        airlineId: al1._id,
        flightNumber: `${EVAL_AIRLINES[0].code}${f5Def.number}`,
        status: FlightStatus.SCHEDULED,
      },
      { sort: { departureAt: -1 } },
    ));
  if (!f5)
    throw new EvalSeedError(
      'F5 is missing or no longer Scheduled. Run seed:eval:reset first.',
    );
  const user: AuthenticatedUser = {
    userId: u2._id.toString(),
    role: Role.USER,
  };
  const payments = app.get(PaymentsService);
  const oldHolds = await db
    .collection(C.flightBookings)
    .find({
      flightId: f5._id,
      userId: u2._id,
      status: BookingStatus.PENDING_PAYMENT,
    })
    .toArray();
  for (const old of oldHolds)
    await payments
      .releaseHold(user, BookingType.FLIGHT, old._id.toString())
      .catch(() => undefined);
  const hold = await app.get(FlightBookingsService).create(user, {
    flightId: f5._id.toString(),
    cabinClass: CabinClass.ECONOMY,
    passengers: [
      {
        fullName: 'Karim Adel',
        dateOfBirth: '1994-04-12',
        passportOrIdNumber: 'A1234502',
      },
    ],
  });
  await app
    .get(PolicyAcceptanceService)
    .acceptPolicies(user, BookingType.FLIGHT, hold.id);
  const payment = await payments.create(user, {
    bookingType: BookingType.FLIGHT,
    bookingId: hold.id,
  });
  const paymentRow = await db
    .collection(C.payments)
    .findOne({ _id: new Types.ObjectId(payment.id) });
  const booking = await db
    .collection(C.flightBookings)
    .findOne({ _id: new Types.ObjectId(hold.id) });

  // FX1 must be cached for the evaluation day itself; FXF (--fx-fail) drops today's row so the next conversion calls the API.
  let fx: string;
  if (options.dropTodaysFx) {
    await db
      .collection(C.rates)
      .deleteOne({ base: PLATFORM_CURRENCY, rateDate: utcToday(now) });
    fx = `today's ${PLATFORM_CURRENCY} rates removed: the next conversion calls the FX API (set FX_FORCE_FAIL=true on the backend to make it fail).`;
  } else {
    fx = await ensureTodaysFx(app, db, now);
  }
  return {
    u4: { email: String(u4.email), lockedUntil: lockedUntil.toISOString() },
    s1: {
      email: String(u2.email),
      accessToken,
      refreshToken,
      lastActivity: new Date(issuedAt * 1000).toISOString(),
    },
    holdF5: {
      bookingId: hold.id,
      holdExpiresAt: (booking?.holdExpiresAt as Date).toISOString(),
      paymentIntentId: String(paymentRow?.stripePaymentIntentId),
    },
    fx,
  };
}

/** Checked before anything is written (and before --fresh deletes anything). */
export function assertSeedPreconditions(
  date: string,
  now: Date = new Date(),
): void {
  if (!isCalendarDate(date))
    throw new EvalSeedError(
      `--date must be a calendar date YYYY-MM-DD (got "${date}").`,
    );
  if (date < utcToday(now))
    throw new EvalSeedError(
      `D (${date}) is in the past; give the evaluation date.`,
    );
  // The effective currency the app uses (common/constants.ts), not a default: a wrong env must never seed other prices.
  if (PLATFORM_CURRENCY !== 'EGP')
    throw new EvalSeedError(
      `The platform currency is ${PLATFORM_CURRENCY}; the evaluation needs EGP. Set PLATFORM_CURRENCY=EGP in backend/.env (and on the deployed backend). Nothing was written.`,
    );
}

export async function assertReferenceData(
  app: INestApplicationContext,
): Promise<void> {
  const reference = app.get(ReferenceDataService);
  const missing: string[] = [];
  for (const cityId of [HOME_CITY.cityId, LUXOR.cityId, 'dubai'])
    if (!(await reference.findCityById(cityId))) missing.push(`city ${cityId}`);
  const airports = new Set(
    EVAL_FLIGHTS.flatMap((flight) => [flight.from, flight.to]).concat(
      EMPTY_CANDIDATES.flatMap((c) => [c.from, c.to]),
    ),
  );
  for (const iata of airports)
    if (!(await reference.findAirportById(iata)))
      missing.push(`airport ${iata}`);
  for (const code of ['EGP', 'USD'])
    if (!(await reference.findCurrencyById(code)))
      missing.push(`currency ${code}`);
  if (missing.length > 0)
    throw new EvalSeedError(
      `Reference data is missing (${missing.join(', ')}). Run "npm run seed" first.`,
    );
}

async function upsertAccounts(ctx: Ctx, password: string): Promise<void> {
  const passwordHash = await hash(password, BCRYPT_SALT_ROUNDS);
  for (const account of EVAL_ACCOUNTS) {
    const existing = await ctx.db
      .collection(C.users)
      .findOne({ email: account.email });
    if (existing && existing.role !== account.role) {
      throw new EvalSeedError(
        `${account.email} exists with role ${String(existing.role)}; expected ${account.role}. Nothing was changed for it.`,
      );
    }
    const set = {
      name: account.name,
      email: account.email,
      passwordHash,
      passwordHistory: [],
      role: account.role,
      status: account.suspended
        ? AccountStatus.SUSPENDED
        : AccountStatus.ACTIVE,
      emailVerified: true,
      mustChangePassword: false,
      preferredCurrency: 'EGP',
      failedAttempts: 0,
      updatedAt: ctx.now,
    };
    if (existing) {
      await ctx.db.collection(C.users).updateOne(
        { _id: existing._id },
        {
          $set: set,
          // A new tokenVersion ends any session left over from the previous evaluation run.
          $inc: { tokenVersion: 1 },
          $unset: {
            lockedUntil: 1,
            temporaryPasswordExpiresAt: 1,
            temporaryPasswordConsumed: 1,
            anonymizedAt: 1,
            airlineId: 1,
            hotelId: 1,
          },
        },
      );
      ctx.users.set(account.key, existing._id);
    } else {
      const inserted = await ctx.db.collection(C.users).insertOne({
        ...set,
        tokenVersion: 0,
        consentAcceptedAt: ctx.now,
        createdAt: ctx.now,
      });
      ctx.users.set(account.key, inserted.insertedId);
    }
  }
}

async function upsertProviders(ctx: Ctx): Promise<void> {
  const airlines = ctx.app.get(AirlinesService);
  for (const airline of EVAL_AIRLINES) {
    let row = await ctx.db
      .collection(C.airlines)
      .findOne({ code: airline.code });
    if (!row) {
      await airlines.create({ name: airline.name, code: airline.code });
      row = await ctx.db.collection(C.airlines).findOne({ code: airline.code });
    }
    await ctx.db
      .collection(C.airlines)
      .updateOne(
        { _id: row!._id },
        { $set: { name: airline.name, isActive: true } },
      );
    ctx.airlines.set(airline.key, row!._id);
    const moderator = EVAL_ACCOUNTS.find(
      (account) => account.provider === airline.key,
    )!;
    await ctx.db
      .collection(C.users)
      .updateOne(
        { _id: ctx.users.get(moderator.key) },
        { $set: { airlineId: row!._id } },
      );
    const actor = airlineActor(ctx, airline.key);
    await airlines.setBaggagePolicy(actor, actor.airlineId!, {
      extraBagPriceCents: airline.extraBagPriceCents,
      maxExtraBags: airline.maxExtraBags,
    });
    await airlines.setCancellationPolicy(actor, actor.airlineId!, {
      cancellationTiers: airline.cancellationTiers,
    });
    // Logo: removed and uploaded again, so the airline ends with exactly the seeded one.
    const logoService = ctx.app.get(AirlineLogoService);
    const current = await ctx.db
      .collection(C.airlines)
      .findOne({ _id: row!._id }, { projection: { logoId: 1 } });
    if (current?.logoId)
      await logoService.remove(actor.airlineId!, actor).catch(() => undefined);
    await removeUploads(ctx.db, ctx.app.get(UploadService), 'airline', [
      row!._id.toString(),
    ]);
    await ctx.db
      .collection(C.airlines)
      .updateOne({ _id: row!._id }, { $unset: { logoId: 1, logoUrl: 1 } });
    if (airline.logo)
      await logoService.attach(actor.airlineId!, actor, await uploadFile(1));
  }

  const hotels = ctx.app.get(HotelsService);
  const admin: AuthenticatedUser = { userId: ctx.adminId, role: Role.ADMIN };
  for (const hotel of EVAL_HOTELS) {
    let row = await ctx.db
      .collection(C.hotels)
      .findOne({ nameKey: hotel.name.toLowerCase() });
    if (!row) {
      await hotels.create(
        {
          name: hotel.name,
          address: hotel.address,
          cityId: hotel.cityId,
          description: hotel.description,
          starRating: hotel.starRating,
          amenities: hotel.amenities,
        },
        admin,
      );
      row = await ctx.db
        .collection(C.hotels)
        .findOne({ nameKey: hotel.name.toLowerCase() });
    }
    ctx.hotels.set(hotel.key, row!._id);
    await ctx.db.collection(C.hotels).updateOne(
      { _id: row!._id },
      {
        $set: {
          isActive: true,
          address: hotel.address,
          description: hotel.description,
          starRating: hotel.starRating,
          amenities: hotel.amenities,
          averageRating: null,
          reviewCount: 0,
        },
      },
    );
    const moderator = EVAL_ACCOUNTS.find(
      (account) => account.provider === hotel.key,
    );
    if (moderator)
      await ctx.db
        .collection(C.users)
        .updateOne(
          { _id: ctx.users.get(moderator.key) },
          { $set: { hotelId: row!._id } },
        );
    const actor = hotelActor(ctx, hotel.key);
    await hotels.updatePolicies(
      row!._id.toString(),
      {
        cancellationTiers: EVAL_TIERS,
        checkInTime: H1_CHECK_IN,
        checkOutTime: H1_CHECK_OUT,
      },
      actor,
    );
    await removeUploads(ctx.db, ctx.app.get(UploadService), 'hotel', [
      row!._id.toString(),
    ]);
    await ctx.db
      .collection(C.hotels)
      .updateOne({ _id: row!._id }, { $set: { photos: [] } });
    const photos = ctx.app.get(HotelPhotosService);
    for (let index = 0; index < hotel.photos; index++)
      await photos.attach(
        row!._id.toString(),
        actor,
        await uploadFile(index + 2),
      );
  }
}

async function removeUploads(
  db: Connection,
  uploads: UploadService,
  kind: string,
  ownerIds: string[],
): Promise<void> {
  if (ownerIds.length === 0) return;
  const files = await db
    .collection(C.files)
    .find({ kind, ownerId: { $in: ownerIds } })
    .project({ _id: 1 })
    .toArray();
  for (const file of files)
    await uploads.remove(file._id.toString()).catch(() => undefined);
  await db.collection(C.files).deleteMany({ kind, ownerId: { $in: ownerIds } });
}

/** Removes everything that belongs to these accounts (bookings, payments, itineraries, posts...). */
async function removeUserContent(
  db: Connection,
  uploads: UploadService,
  userIds: Types.ObjectId[],
): Promise<void> {
  const ids = { $in: userIds };
  const itineraries = (
    await db
      .collection(C.itineraries)
      .find({ authorId: ids })
      .project({ _id: 1 })
      .toArray()
  ).map((row) => row._id);
  const activities = (
    await db
      .collection(C.activities)
      .find({ itineraryId: { $in: itineraries } })
      .project({ _id: 1 })
      .toArray()
  ).map((row) => row._id.toString());
  await removeUploads(db, uploads, 'activity', activities);
  for (const name of [
    C.activities,
    C.budgets,
    C.transport,
    C.itineraryBookings,
    C.savedItems,
  ])
    await db.collection(name).deleteMany({ itineraryId: { $in: itineraries } });
  await db.collection(C.itineraries).deleteMany({ _id: { $in: itineraries } });
  const posts = (
    await db
      .collection(C.posts)
      .find({ authorId: ids })
      .project({ _id: 1 })
      .toArray()
  ).map((row) => row._id);
  await removeUploads(
    db,
    uploads,
    'post',
    posts.map((id) => id.toString()),
  );
  await db
    .collection(C.comments)
    .deleteMany({ $or: [{ postId: { $in: posts } }, { authorId: ids }] });
  await db
    .collection(C.likes)
    .deleteMany({ $or: [{ postId: { $in: posts } }, { userId: ids }] });
  await db.collection(C.posts).deleteMany({ _id: { $in: posts } });
  const flightBookings = (
    await db
      .collection(C.flightBookings)
      .find({ userId: ids })
      .project({ _id: 1 })
      .toArray()
  ).map((row) => row._id);
  await db
    .collection(C.seatClaims)
    .deleteMany({ bookingId: { $in: flightBookings } });
  await db
    .collection(C.flightBookings)
    .deleteMany({ _id: { $in: flightBookings } });
  const hotelBookings = (
    await db
      .collection(C.hotelBookings)
      .find({ userId: ids })
      .project({ _id: 1 })
      .toArray()
  ).map((row) => row._id);
  await db.collection(C.reviews).deleteMany({
    $or: [{ bookingId: { $in: hotelBookings } }, { authorId: ids }],
  });
  await db
    .collection(C.hotelBookings)
    .deleteMany({ _id: { $in: hotelBookings } });
  for (const name of [C.payments, C.refunds, C.policies])
    await db.collection(name).deleteMany({
      $or: [
        { userId: ids },
        { bookingId: { $in: [...flightBookings, ...hotelBookings] } },
      ],
    });
  await db.collection(C.reports).deleteMany({ reporterId: ids });
  await db.collection(C.notifications).deleteMany({ userId: ids });
  await db.collection(C.favourites).deleteMany({ userId: ids });
}

/** Clears what an evaluation changes: everything owned by the eval accounts, and every flight/booking of the eval providers. */
async function wipeEvalActivity(ctx: Ctx): Promise<void> {
  const uploads = ctx.app.get(UploadService);
  const userIds = [...ctx.users.values()];
  await removeUserContent(ctx.db, uploads, userIds);
  const airlineIds = [...ctx.airlines.values()];
  const flights = (
    await ctx.db
      .collection(C.flights)
      .find({ airlineId: { $in: airlineIds } })
      .project({ _id: 1 })
      .toArray()
  ).map((row) => row._id);
  const otherFlightBookings = (
    await ctx.db
      .collection(C.flightBookings)
      .find({
        $or: [
          { flightId: { $in: flights } },
          { 'segments.flightId': { $in: flights } },
        ],
      })
      .project({ _id: 1 })
      .toArray()
  ).map((row) => row._id);
  for (const name of [C.payments, C.refunds, C.policies])
    await ctx.db.collection(name).deleteMany({
      bookingType: BookingType.FLIGHT,
      bookingId: { $in: otherFlightBookings },
    });
  await ctx.db
    .collection(C.seatClaims)
    .deleteMany({ flightId: { $in: flights } });
  await ctx.db
    .collection(C.flightBookings)
    .deleteMany({ _id: { $in: otherFlightBookings } });
  await ctx.db.collection(C.cabins).deleteMany({ flightId: { $in: flights } });
  await ctx.db.collection(C.flights).deleteMany({ _id: { $in: flights } });
  const hotelIds = [...ctx.hotels.values()];
  const otherHotelBookings = (
    await ctx.db
      .collection(C.hotelBookings)
      .find({ hotelId: { $in: hotelIds } })
      .project({ _id: 1 })
      .toArray()
  ).map((row) => row._id);
  for (const name of [C.payments, C.refunds, C.policies])
    await ctx.db.collection(name).deleteMany({
      bookingType: BookingType.HOTEL,
      bookingId: { $in: otherHotelBookings },
    });
  await ctx.db.collection(C.reviews).deleteMany({ hotelId: { $in: hotelIds } });
  await ctx.db
    .collection(C.hotelBookings)
    .deleteMany({ _id: { $in: otherHotelBookings } });
  await ctx.db.collection(C.reports).deleteMany({ evalSeed: true });
  await ctx.db.collection(C.audit).deleteMany({ 'details.seed': 'eval' });
}

const flightNumber = (flight: (typeof EVAL_FLIGHTS)[number]) =>
  `${EVAL_AIRLINES.find((airline) => airline.key === flight.airline)!.code}${flight.number}`;

async function seedFlights(ctx: Ctx): Promise<void> {
  const reference = ctx.app.get(ReferenceDataService);
  const flights = ctx.app.get(FlightsService);
  const cabins = ctx.app.get(FlightCabinsService);
  const pastBase =
    ctx.D < utcToday(ctx.now)
      ? ctx.D
      : utcToday(ctx.now) < ctx.D
        ? utcToday(ctx.now)
        : ctx.D;
  for (const def of EVAL_FLIGHTS) {
    const [from, to] = await Promise.all([
      reference.findAirportById(def.from),
      reference.findAirportById(def.to),
    ]);
    const localDate = addDays(def.day < 0 ? pastBase : ctx.D, def.day);
    const departureLocalTime = `${localDate}T${def.time}`;
    const departureAt = localToUtc(departureLocalTime, from!.time_zone);
    if (!departureAt)
      throw new EvalSeedError(
        `${flightNumber(def)}: ${departureLocalTime} does not exist in ${from!.time_zone}.`,
      );
    const arrivalAt = new Date(
      departureAt.getTime() + def.durationMinutes * 60_000,
    );
    const arrivalLocalTime = utcToLocal(arrivalAt, to!.time_zone).slice(0, 16);
    let id: Types.ObjectId;
    if (def.day < 0) {
      // F6: in the past, so the app cannot create it; written as the status job leaves a flight that has departed.
      const inserted = await ctx.db.collection(C.flights).insertOne({
        airlineId: ctx.airlines.get(def.airline),
        flightNumber: flightNumber(def),
        departureAirport: def.from,
        arrivalAirport: def.to,
        departureAt,
        arrivalAt,
        departureTimeZone: from!.time_zone,
        arrivalTimeZone: to!.time_zone,
        departureLocalDate: localDate,
        status: FlightStatus.DEPARTED,
        createdAt: ctx.now,
        updatedAt: ctx.now,
      });
      id = inserted.insertedId;
      for (const cabin of def.cabins) {
        await ctx.db.collection(C.cabins).insertOne({
          flightId: id,
          ...cabin,
          bookedSeats: 0,
          heldSeats: 0,
          createdAt: ctx.now,
          updatedAt: ctx.now,
        });
      }
    } else {
      const actor = airlineActor(ctx, def.airline);
      const created = await flights.create(
        actor,
        {
          flightNumber: flightNumber(def),
          departureAirport: def.from,
          arrivalAirport: def.to,
          departureLocalTime,
          arrivalLocalTime,
        },
        ctx.now,
      );
      id = new Types.ObjectId(created.id);
      for (const cabin of def.cabins)
        await cabins.create(actor, id.toString(), cabin);
    }
    ctx.flights.set(def.key, id);
    ctx.summary.ids[def.key] = id.toString();
    ctx.summary.facts[def.key] =
      `${flightNumber(def)} ${def.from} -> ${def.to}; departs ${departureLocalTime} local (${from!.time_zone}) = ${departureAt.toISOString()} UTC; ` +
      `arrives ${arrivalLocalTime} local (${to!.time_zone}) = ${arrivalAt.toISOString()} UTC; ` +
      def.cabins
        .map(
          (cabin) =>
            `${cabin.cabinClass} ${cabin.totalSeats} seats ${cabin.priceCents / 100} EGP`,
        )
        .join(', ');
  }
  for (const candidate of EMPTY_CANDIDATES) {
    const date = addDays(ctx.D, candidate.day);
    const taken = await ctx.db.collection(C.flights).countDocuments({
      departureAirport: candidate.from,
      arrivalAirport: candidate.to,
      departureLocalDate: date,
    });
    if (taken === 0) {
      ctx.summary.facts.EMPTY = `${candidate.from} -> ${candidate.to} on ${date} (D+${candidate.day}): no flights`;
      break;
    }
  }
  ctx.summary.facts.EMPTY ??=
    'no empty candidate found; pick a route with no flights';
}

async function seedRooms(ctx: Ctx): Promise<void> {
  const rooms = ctx.app.get(RoomsService);
  for (const hotel of EVAL_HOTELS) {
    const hotelId = ctx.hotels.get(hotel.key)!;
    const actor = hotelActor(ctx, hotel.key);
    const names = new Set(hotel.rooms.map((room) => room.name.toLowerCase()));
    // Rooms the evaluator added live are removed; seeded rooms (R6 may have been deleted) come back.
    await ctx.db
      .collection(C.rooms)
      .deleteMany({ hotelId, nameKey: { $nin: [...names] } });
    for (const def of hotel.rooms) {
      let room = await ctx.db
        .collection(C.rooms)
        .findOne({ hotelId, nameKey: def.name.toLowerCase() });
      if (!room) {
        await rooms.create(
          hotelId.toString(),
          {
            name: def.name,
            type: def.type,
            beds: def.beds,
            maxOccupancy: def.maxOccupancy,
            pricePerNightCents: def.pricePerNightCents,
          },
          actor,
        );
        room = await ctx.db
          .collection(C.rooms)
          .findOne({ hotelId, nameKey: def.name.toLowerCase() });
      }
      await ctx.db.collection(C.rooms).updateOne(
        { _id: room!._id },
        {
          $set: {
            type: def.type,
            beds: def.beds,
            maxOccupancy: def.maxOccupancy,
            pricePerNightCents: def.pricePerNightCents,
            isActive: true,
            availability: [
              {
                _id: new Types.ObjectId(),
                startDate: addDays(ctx.D, AVAILABILITY.from),
                endDate: addDays(ctx.D, AVAILABILITY.to),
              },
            ],
            blockedRanges: def.blocked
              ? [
                  {
                    _id: new Types.ObjectId(),
                    startDate: addDays(ctx.D, def.blocked[0]),
                    endDate: addDays(ctx.D, def.blocked[1]),
                  },
                ]
              : [],
          },
        },
      );
      ctx.rooms.set(def.key, room!._id);
      ctx.summary.ids[def.key] = room!._id.toString();
    }
    ctx.summary.ids[hotel.key] = hotelId.toString();
  }
  ctx.summary.facts.H1 = `${EVAL_HOTELS[0].name}, Cairo; check-in ${H1_CHECK_IN} / check-out ${H1_CHECK_OUT}; tiers 7d=100%, 3d=50%, 1d=20%; rooms R1-R8 open ${addDays(ctx.D, 1)} to ${addDays(ctx.D, 30)}; R5 blocked ${addDays(ctx.D, 5)} to ${addDays(ctx.D, 8)}`;
  ctx.summary.facts.H2 = `${EVAL_HOTELS[1].name}, Cairo; no reviews; 2 rooms (occupancy 2, 800 EGP/night) free ${addDays(ctx.D, 5)} to ${addDays(ctx.D, 8)}`;
  ctx.summary.facts.H4 = `${EVAL_HOTELS[2].name}, Luxor; rooms free ${addDays(ctx.D, 7)} to ${addDays(ctx.D, 9)}`;
}

/** Pays a hold the way the app does: policies accepted, PaymentIntent created by PaymentsService, confirmed in Stripe test mode, webhook handled. */
async function pay(
  ctx: Ctx,
  user: AuthenticatedUser,
  bookingType: BookingType,
  bookingId: string,
): Promise<string> {
  await ctx.app
    .get(PolicyAcceptanceService)
    .acceptPolicies(user, bookingType, bookingId);
  const payments = ctx.app.get(PaymentsService);
  const payment = await payments.create(user, { bookingType, bookingId });
  const row = await ctx.db
    .collection(C.payments)
    .findOne({ _id: new Types.ObjectId(payment.id) });
  const intent = await ctx.confirmer.confirm(
    String(row!.stripePaymentIntentId),
  );
  // Another backend on the same database may get Stripe's webhook for this intent: let it finish first.
  const deadline = Date.now() + ctx.webhookWaitMs;
  let handled = false;
  while (!handled && Date.now() < deadline) {
    await new Promise((done) => setTimeout(done, 500));
    const current = await ctx.db
      .collection(C.payments)
      .findOne({ _id: row!._id }, { projection: { status: 1 } });
    handled = current?.status === 'SUCCEEDED';
  }
  if (!handled) {
    await payments.handleWebhookEvent({
      type: 'payment_intent.succeeded',
      data: { object: intent },
    } as unknown as Stripe.Event);
  }
  const collection =
    bookingType === BookingType.FLIGHT ? C.flightBookings : C.hotelBookings;
  const booking = await ctx.db
    .collection(collection)
    .findOne({ _id: new Types.ObjectId(bookingId) });
  if (booking?.status !== BookingStatus.CONFIRMED)
    throw new EvalSeedError(
      `${bookingType} booking ${bookingId} was not confirmed after payment.`,
    );
  ctx.summary.stripe.paymentIntents.push(intent.id);
  return intent.id;
}

const passenger = (name: string, index: number) => ({
  fullName: name,
  dateOfBirth: '1992-06-15',
  passportOrIdNumber: `A12345${String(index).padStart(2, '0')}`,
});

async function holdFlight(
  ctx: Ctx,
  key: EvalAccountKey,
  flight: EvalFlightKey,
  cabinClass = CabinClass.ECONOMY,
) {
  const account = EVAL_ACCOUNTS.find((row) => row.key === key)!;
  return ctx.app.get(FlightBookingsService).create(traveller(ctx, key), {
    flightId: ctx.flights.get(flight)!.toString(),
    cabinClass,
    passengers: [passenger(account.name, EVAL_ACCOUNTS.indexOf(account))],
  });
}
async function holdRoom(
  ctx: Ctx,
  key: EvalAccountKey,
  room: string,
  from: number,
  to: number,
) {
  return ctx.app.get(HotelBookingsService).create(traveller(ctx, key), {
    checkIn: addDays(ctx.D, from),
    checkOut: addDays(ctx.D, to),
    rooms: [
      { roomId: ctx.rooms.get(room)!.toString(), adults: 1, children: 0 },
    ],
  });
}

/** A real, paid PaymentIntent for a booking the app cannot create (dates in the past), recorded like the app records it. */
async function paidIntentFor(
  ctx: Ctx,
  bookingType: BookingType,
  bookingId: Types.ObjectId,
  userId: Types.ObjectId,
  amountCents: number,
): Promise<string> {
  const gateway = ctx.app.get<StripeGateway>(STRIPE_GATEWAY);
  const created = await gateway.createPaymentIntent(
    amountCents,
    PLATFORM_CURRENCY,
    { bookingType, bookingId: bookingId.toString(), userId: userId.toString() },
  );
  await ctx.db.collection(C.payments).insertOne({
    bookingType,
    bookingId,
    userId,
    stripePaymentIntentId: created.id,
    amountCents,
    currency: PLATFORM_CURRENCY,
    status: 'SUCCEEDED',
    createdAt: ctx.now,
    updatedAt: ctx.now,
  });
  await ctx.confirmer.confirm(created.id);
  ctx.summary.stripe.paymentIntents.push(created.id);
  return created.id;
}

async function backdateAndExpire(
  ctx: Ctx,
  bookingType: BookingType,
  bookingId: string,
): Promise<void> {
  const collection =
    bookingType === BookingType.FLIGHT ? C.flightBookings : C.hotelBookings;
  // The hold was taken 15 minutes ago and ran out 5 minutes ago; the app's own expiry then cancels the PaymentIntent
  // at Stripe and releases the seat or room, exactly as its minute-by-minute sweep would.
  await ctx.db.collection(collection).updateOne(
    { _id: new Types.ObjectId(bookingId) },
    {
      $set: {
        createdAt: new Date(ctx.now.getTime() - 15 * 60_000),
        holdExpiresAt: new Date(ctx.now.getTime() - 5 * 60_000),
      },
    },
  );
  await ctx.app
    .get(BookingLifecycle)
    .expireIfDue(bookingType, bookingId, ctx.now);
  const booking = await ctx.db
    .collection(collection)
    .findOne({ _id: new Types.ObjectId(bookingId) });
  if (booking?.status !== BookingStatus.EXPIRED)
    throw new EvalSeedError(`${bookingType} hold ${bookingId} did not expire.`);
}

async function seedBookings(ctx: Ctx): Promise<void> {
  const ids = ctx.summary.ids;
  const book = async (
    seedId: string,
    key: EvalAccountKey,
    flight: EvalFlightKey,
  ) => {
    const hold = await holdFlight(ctx, key, flight);
    ids[seedId] = hold.id;
    await pay(ctx, traveller(ctx, key), BookingType.FLIGHT, hold.id);
    return hold.id;
  };
  await book('FB1', 'U1', 'F4');
  await book('FB3', 'U2', 'F4');
  await book('FB4', 'U6', 'F9');
  await book('FB5', 'U2', 'F5');
  // FB2: paid, then cancelled by U1 through the app, so a real Stripe refund exists (STR).
  const fb2 = await book('FB2', 'U1', 'F7');
  const flightBookings = ctx.app.get(FlightBookingsService);
  const fb2Preview = await flightBookings.cancel(
    traveller(ctx, 'U1'),
    fb2,
    { confirm: false },
    ctx.now,
  );
  await flightBookings.cancel(
    traveller(ctx, 'U1'),
    fb2,
    { confirm: true, expectedRefundAmountCents: fb2Preview.refundAmountCents },
    ctx.now,
  );
  ctx.summary.facts.FB2 =
    'U1, F7, cancelled by U1 through the app (real Stripe refund, see the Stripe section)';
  // FB7: U2 held F3's only Economy seat and never paid; the hold ran out (EXPIRED, seat released, PaymentIntent cancelled).
  const fb7 = await holdFlight(ctx, 'U2', 'F3');
  ids.FB7 = fb7.id;
  await ctx.app
    .get(PolicyAcceptanceService)
    .acceptPolicies(traveller(ctx, 'U2'), BookingType.FLIGHT, fb7.id);
  const fb7Payment = await ctx.app
    .get(PaymentsService)
    .create(traveller(ctx, 'U2'), {
      bookingType: BookingType.FLIGHT,
      bookingId: fb7.id,
    });
  await backdateAndExpire(ctx, BookingType.FLIGHT, fb7.id);
  const fb7Row = await ctx.db
    .collection(C.payments)
    .findOne({ _id: new Types.ObjectId(fb7Payment.id) });
  ctx.summary.facts.FB7 = `EXPIRED hold on F3; PaymentIntent ${String(fb7Row?.stripePaymentIntentId)} cancelled (payment ${String(fb7Row?.status)})`;

  // FB6: U1's past trip on F6 (departed), written directly because the app cannot book the past; paid for real.
  const f6 = EVAL_FLIGHTS.find((flight) => flight.key === 'F6')!;
  const fb6Id = new Types.ObjectId();
  const u1 = ctx.users.get('U1')!;
  const fare = f6.cabins[0].priceCents;
  const fb6Intent = await paidIntentFor(
    ctx,
    BookingType.FLIGHT,
    fb6Id,
    u1,
    fare,
  );
  await ctx.db.collection(C.flightBookings).insertOne({
    _id: fb6Id,
    userId: u1,
    airlineId: ctx.airlines.get('AL1'),
    flightId: ctx.flights.get('F6'),
    cabinClass: CabinClass.ECONOMY,
    passengerCounts: { adults: 1, children: 0, infants: 0 },
    passengers: [
      {
        ...passenger('Mona Hassan', 0),
        passengerType: 'ADULT',
        extraBags: [],
        baggageFeeCents: 0,
      },
    ],
    seats: 1,
    farePerPassengerCents: fare,
    infantFareCents: Math.round(fare / 10),
    childFareCents: Math.round(fare / 2),
    totalCents: fare,
    baggageFeeCents: 0,
    currency: PLATFORM_CURRENCY,
    status: BookingStatus.CONFIRMED,
    paymentRef: fb6Intent,
    bookingReference: `FLT-${randomBytes(8).toString('hex').toUpperCase()}`,
    createdAt: new Date(ctx.now.getTime() - 20 * DAY_MS),
    updatedAt: ctx.now,
  });
  await ctx.db
    .collection(C.cabins)
    .updateOne(
      { flightId: ctx.flights.get('F6'), cabinClass: CabinClass.ECONOMY },
      { $inc: { bookedSeats: 1 } },
    );
  await ctx.app.get(FlightBookingsService).completePastFlights(ctx.now);
  ids.FB6 = fb6Id.toString();

  // Hotel reservations.
  const reserve = async (
    seedId: string,
    key: EvalAccountKey,
    room: string,
    from: number,
    to: number,
  ) => {
    const hold = await holdRoom(ctx, key, room, from, to);
    ids[seedId] = hold.id;
    await pay(ctx, traveller(ctx, key), BookingType.HOTEL, hold.id);
    return hold.id;
  };
  await reserve('HB2', 'U1', 'R1', 20, 22);
  await reserve('HB4', 'U2', 'R8', 5, 6);
  await reserve('HB5', 'U2', 'R4', 6, 7);
  const hb6 = await reserve('HB6', 'U1', 'R2', 25, 26);
  await ctx.app
    .get(HotelBookingCancellationService)
    .cancel(traveller(ctx, 'U1'), hb6, undefined, ctx.now);
  const hb3 = await holdRoom(ctx, 'U7', 'R3', 10, 11);
  ids.HB3 = hb3.id;
  await ctx.app
    .get(PolicyAcceptanceService)
    .acceptPolicies(traveller(ctx, 'U7'), BookingType.HOTEL, hb3.id);
  await ctx.app.get(PaymentsService).create(traveller(ctx, 'U7'), {
    bookingType: BookingType.HOTEL,
    bookingId: hb3.id,
  });
  await backdateAndExpire(ctx, BookingType.HOTEL, hb3.id);

  // HB1: U1's completed stay in R7 (ended 2 days before D), no review yet. Past dates, so written directly; paid for real.
  ids.HB1 = (await pastStay(ctx, 'U1', 'R7', 2, 2)).toString();
  await ctx.app.get(HotelBookingsService).completePastStays(ctx.now);

  const refunds = await ctx.db
    .collection(C.refunds)
    .find({ userId: { $in: [...ctx.users.values()] } })
    .toArray();
  ctx.summary.stripe.refunds = refunds.map(
    (refund) =>
      `${String(refund.stripeRefundId)} (${Number(refund.amountCents) / 100} ${String(refund.currency)}, ${String(refund.status)})`,
  );
}

async function pastStay(
  ctx: Ctx,
  key: EvalAccountKey,
  roomKey: string,
  checkOutDaysAgo: number,
  nights: number,
): Promise<Types.ObjectId> {
  const today = utcToday(ctx.now);
  const base = today < ctx.D ? today : ctx.D;
  const checkOut = addDays(base, -checkOutDaysAgo);
  const room = await ctx.db
    .collection(C.rooms)
    .findOne({ _id: ctx.rooms.get(roomKey) });
  const totalCents = Number(room!.pricePerNightCents) * nights;
  const id = new Types.ObjectId();
  const userId = ctx.users.get(key)!;
  const paymentRef = await paidIntentFor(
    ctx,
    BookingType.HOTEL,
    id,
    userId,
    totalCents,
  );
  await ctx.db.collection(C.hotelBookings).insertOne({
    _id: id,
    userId,
    hotelId: room!.hotelId,
    checkIn: addDays(checkOut, -nights),
    checkOut,
    rooms: [
      {
        roomId: room!._id,
        adults: 1,
        children: 0,
        name: room!.name,
        type: room!.type,
        maxOccupancy: room!.maxOccupancy,
        pricePerNightCents: room!.pricePerNightCents,
        totalCents,
      },
    ],
    nights,
    totalCents,
    currency: PLATFORM_CURRENCY,
    status: BookingStatus.CONFIRMED,
    paymentRef,
    bookingReference: `HTL-${randomBytes(8).toString('hex').toUpperCase()}`,
    createdAt: new Date(Date.parse(`${checkOut}T00:00:00Z`) - 30 * DAY_MS),
    updatedAt: ctx.now,
  });
  return id;
}

async function seedReviews(ctx: Ctx): Promise<void> {
  const reviews = ctx.app.get(HotelReviewsService);
  for (const review of RV1_REVIEWS) {
    const bookingId = await pastStay(
      ctx,
      review.author,
      'R2',
      review.checkOutDaysAgo,
      2,
    );
    const created = await reviews.createForBooking(
      bookingId.toString(),
      traveller(ctx, review.author),
      { rating: review.rating, comment: review.comment },
      ctx.now,
    );
    // Spread the review dates like real guests writing after each stay.
    const checkOut = addDays(
      utcToday(ctx.now) < ctx.D ? utcToday(ctx.now) : ctx.D,
      -review.checkOutDaysAgo,
    );
    await ctx.db
      .collection(C.reviews)
      .updateOne(
        { _id: new Types.ObjectId(created.id) },
        { $set: { createdAt: new Date(`${checkOut}T18:00:00Z`) } },
      );
    if (review.author === 'U5') ctx.summary.ids.RV1_U5_REVIEW = created.id;
    if (review.author === 'W4')
      ctx.summary.ids.RV1_REPORTED_REVIEW = created.id;
  }
  const h1 = await ctx.db
    .collection(C.hotels)
    .findOne({ _id: ctx.hotels.get('H1') });
  ctx.summary.facts.RV1 = `${RV1_REVIEWS.length} reviews on H1 from completed stays by ${RV1_REVIEWS.length} different users (incl. U5); average ${Number(h1?.averageRating).toFixed(2)}, count ${String(h1?.reviewCount)}`;
}

async function insertItinerary(
  ctx: Ctx,
  key: EvalAccountKey,
  data: {
    title: string;
    startDay: number;
    visibility: Visibility;
    countryCodes: string[];
    cities: string[];
    notes?: (index: number) => string;
  },
) {
  const days = data.cities.map((cityId, index) => ({
    _id: new Types.ObjectId(),
    cityId,
    notes: data.notes ? data.notes(index) : '',
  }));
  const inserted = await ctx.db.collection(C.itineraries).insertOne({
    authorId: ctx.users.get(key),
    title: data.title,
    countryCodes: data.countryCodes,
    startDate: addDays(ctx.D, data.startDay),
    visibility: data.visibility,
    isHidden: false,
    days,
    createdAt: ctx.now,
    updatedAt: ctx.now,
  });
  return { id: inserted.insertedId, days };
}
async function addActivity(
  ctx: Ctx,
  key: EvalAccountKey,
  itineraryId: Types.ObjectId,
  dayId: Types.ObjectId,
  name: string,
  extra: { time?: string; costCents?: number; images?: number } = {},
) {
  const inserted = await ctx.db.collection(C.activities).insertOne({
    itineraryId,
    dayId,
    ownerId: ctx.users.get(key),
    name,
    description: `${name} - planned for the evaluation itinerary.`,
    images: [],
    ...(extra.time ? { time: extra.time } : {}),
    ...(extra.costCents !== undefined ? { costCents: extra.costCents } : {}),
    createdAt: ctx.now,
    updatedAt: ctx.now,
  });
  for (let index = 0; index < (extra.images ?? 0); index++) {
    await ctx.app
      .get(ActivitiesService)
      .attachImage(
        traveller(ctx, key),
        inserted.insertedId.toString(),
        await uploadFile(index + 3),
      );
  }
  return inserted.insertedId;
}
async function addBudget(
  ctx: Ctx,
  key: EvalAccountKey,
  itineraryId: Types.ObjectId,
  dayId: Types.ObjectId,
  category: string,
  amountCents: number,
  currency = 'EGP',
) {
  await ctx.db.collection(C.budgets).insertOne({
    itineraryId,
    dayId,
    ownerId: ctx.users.get(key),
    category,
    amountCents,
    currency,
    createdAt: ctx.now,
    updatedAt: ctx.now,
  });
}
async function addTransport(
  ctx: Ctx,
  key: EvalAccountKey,
  itineraryId: Types.ObjectId,
  dayId: Types.ObjectId,
  mode: string,
  fromCityId: string,
  toCityId: string,
  amountCents: number,
) {
  await ctx.db.collection(C.transport).insertOne({
    itineraryId,
    dayId,
    ownerId: ctx.users.get(key),
    mode,
    fromCityId,
    toCityId,
    amountCents,
    currency: 'EGP',
    createdAt: ctx.now,
    updatedAt: ctx.now,
  });
}

async function seedItineraries(ctx: Ctx): Promise<void> {
  const ids = ctx.summary.ids;
  const cairo = HOME_CITY.cityId;
  const luxor = LUXOR.cityId;
  // I1: Cairo, Cairo, Luxor, Luxor (official city ids; Luxor was added to the reference data).
  const i1 = await insertItinerary(ctx, 'U1', {
    title: ITINERARY_TITLES.I1,
    startDay: 5,
    visibility: Visibility.PRIVATE,
    countryCodes: [HOME_CITY.countryCode],
    cities: [cairo, cairo, luxor, luxor],
    notes: (index) =>
      [
        'Arrive and settle in.',
        'Pyramids day.',
        'Fly to Luxor (F1-style CAI -> LXR).',
        'Free day, fly home tomorrow.',
      ][index],
  });
  for (const [index, day] of i1.days.entries())
    await addActivity(
      ctx,
      'U1',
      i1.id,
      day._id,
      [
        'Egyptian Museum',
        'Giza Pyramids',
        'Karnak Temple',
        'Valley of the Kings',
      ][index],
      { time: '10:00' },
    );
  ids.I1 = i1.id.toString();

  // I2: public, "Nile" in the title, 5 days, activities with images, budget and transport entries.
  const i2 = await insertItinerary(ctx, 'U1', {
    title: ITINERARY_TITLES.I2,
    startDay: 15,
    visibility: Visibility.PUBLIC,
    countryCodes: ['EG'],
    cities: [cairo, cairo, cairo, cairo, cairo],
    notes: (index) => `Day ${index + 1} on the Nile.`,
  });
  for (const [index, day] of i2.days.entries()) {
    await addActivity(
      ctx,
      'U1',
      i2.id,
      day._id,
      [
        'Felucca ride on the Nile',
        'Giza Pyramids',
        'Khan el-Khalili',
        'Coptic Cairo',
        'Nile dinner cruise',
      ][index],
      { time: '17:00', costCents: 30_000, images: index < 2 ? 1 : 0 },
    );
    await addBudget(ctx, 'U1', i2.id, day._id, 'FOOD', 40_000);
  }
  await addTransport(
    ctx,
    'U1',
    i2.id,
    i2.days[0]._id,
    'CAR',
    cairo,
    cairo,
    25_000,
  );
  ids.I2 = i2.id.toString();

  // I3: public, exactly 60 days; U2 cloned it through the app (I3c).
  const i3 = await insertItinerary(ctx, 'U1', {
    title: ITINERARY_TITLES.I3,
    startDay: 3,
    visibility: Visibility.PUBLIC,
    countryCodes: ['EG'],
    cities: Array.from({ length: 60 }, () => cairo),
  });
  await addActivity(ctx, 'U1', i3.id, i3.days[0]._id, 'Welcome walk', {
    time: '09:00',
  });
  ids.I3 = i3.id.toString();
  const clone = await ctx.app
    .get(ItineraryCloneService)
    .clone(traveller(ctx, 'U2'), ids.I3);
  ids.I3c = clone.id;

  // I4: private, EGP only: food 500 + accommodation 2,000 + local transport 300 + one activity 700 + intercity 1,000 = 4,500.
  const i4 = await insertItinerary(ctx, 'U1', {
    title: ITINERARY_TITLES.I4,
    startDay: 6,
    visibility: Visibility.PRIVATE,
    countryCodes: ['EG'],
    cities: [cairo, cairo],
  });
  const [i4d1, i4d2] = i4.days;
  await addBudget(ctx, 'U1', i4.id, i4d1._id, 'FOOD', 50_000);
  await addBudget(ctx, 'U1', i4.id, i4d1._id, 'ACCOMMODATION', 200_000);
  await addBudget(ctx, 'U1', i4.id, i4d2._id, 'IN_CITY_TRANSPORT', 30_000);
  await addActivity(ctx, 'U1', i4.id, i4d2._id, 'Sound and light show', {
    time: '19:00',
    costCents: 70_000,
  });
  await addTransport(
    ctx,
    'U1',
    i4.id,
    i4d1._id,
    'TRAIN',
    cairo,
    cairo,
    100_000,
  );
  ids.I4 = i4.id.toString();

  // I5: food 1,000 EGP + an activity of 50 USD. An activity's cost is always in the platform currency in this app,
  // so the 50 USD activity is a budget entry of category ACTIVITIES in USD.
  const i5 = await insertItinerary(ctx, 'U1', {
    title: ITINERARY_TITLES.I5,
    startDay: 8,
    visibility: Visibility.PRIVATE,
    countryCodes: ['EG'],
    cities: [cairo],
  });
  await addBudget(ctx, 'U1', i5.id, i5.days[0]._id, 'FOOD', 100_000, 'EGP');
  await addBudget(ctx, 'U1', i5.id, i5.days[0]._id, 'ACTIVITIES', 5_000, 'USD');
  ids.I5 = i5.id.toString();

  const i6 = await insertItinerary(ctx, 'U5', {
    title: ITINERARY_TITLES.I6,
    startDay: 4,
    visibility: Visibility.PUBLIC,
    countryCodes: ['EG'],
    cities: [cairo, cairo],
  });
  await addActivity(ctx, 'U5', i6.id, i6.days[0]._id, 'Al-Muizz Street', {
    time: '11:00',
  });
  ids.I6 = i6.id.toString();
  const i7 = await insertItinerary(ctx, 'U2', {
    title: ITINERARY_TITLES.I7,
    startDay: 4,
    visibility: Visibility.PUBLIC,
    countryCodes: ['EG'],
    cities: [cairo],
  });
  await addActivity(ctx, 'U2', i7.id, i7.days[0]._id, 'Koshary tasting', {
    time: '13:00',
    costCents: 15_000,
  });
  ids.I7 = i7.id.toString();

  const summary = await ctx.app
    .get(BudgetsService)
    .summaryOf(
      (await ctx.db.collection(C.itineraries).findOne({ _id: i4.id })) as never,
    );
  ctx.summary.facts.I4 = `budget total ${summary.totals.map((block) => `${block.totalCents / 100} ${block.currency}`).join(' + ')}; expected 4,500 EGP = food 500 + accommodation 2,000 + local transport 300 + activity 700 + intercity 1,000`;
  ctx.summary.facts.I3 = '60 days exactly; U2 clone = I3c';
  ctx.summary.facts.I5 =
    'food 1,000 EGP + activities budget 50 USD (converted with FX1)';
}

async function insertPost(
  ctx: Ctx,
  key: EvalAccountKey,
  data: {
    title: string;
    body: string;
    tags: string[];
    status: PostStatus;
    daysAgo: number;
    images?: number;
    likes?: EvalAccountKey[];
    comments?: { by: EvalAccountKey; body: string }[];
  },
) {
  const createdAt = new Date(ctx.now.getTime() - data.daysAgo * DAY_MS);
  const inserted = await ctx.db.collection(C.posts).insertOne({
    authorId: ctx.users.get(key),
    title: data.title,
    body: data.body,
    tags: data.tags,
    images: [],
    status: data.status,
    ...(data.status === PostStatus.PUBLISHED ? { publishedAt: createdAt } : {}),
    isHidden: false,
    likeCount: data.likes?.length ?? 0,
    commentCount: data.comments?.length ?? 0,
    createdAt,
    updatedAt: createdAt,
  });
  const postId = inserted.insertedId;
  for (const liker of data.likes ?? [])
    await ctx.db.collection(C.likes).insertOne({
      postId,
      userId: ctx.users.get(liker),
      createdAt,
      updatedAt: createdAt,
    });
  const commentIds: Types.ObjectId[] = [];
  for (const [index, comment] of (data.comments ?? []).entries()) {
    const at = new Date(createdAt.getTime() + (index + 1) * 3_600_000);
    const row = await ctx.db.collection(C.comments).insertOne({
      postId,
      authorId: ctx.users.get(comment.by),
      body: comment.body,
      isHidden: false,
      createdAt: at,
      updatedAt: at,
    });
    commentIds.push(row.insertedId);
  }
  for (let index = 0; index < (data.images ?? 0); index++) {
    await ctx.app
      .get(PostImagesService)
      .attach(
        postId.toString(),
        traveller(ctx, key),
        await uploadFile(index + 4),
      );
  }
  return { postId, commentIds };
}

async function seedBlog(ctx: Ctx): Promise<void> {
  const ids = ctx.summary.ids;
  const p1 = await insertPost(ctx, 'U1', {
    title: 'Draft: my favourite Cairo street food',
    body: 'Notes for a post about koshary, feteer and ful.',
    tags: ['cairo', 'food'],
    status: PostStatus.DRAFT,
    daysAgo: 1,
    images: 1,
  });
  ids.P1 = p1.postId.toString();
  const p2 = await insertPost(ctx, 'U1', {
    title: 'Five days on the Nile',
    body: 'Sailing the Nile in Egypt: feluccas at sunset, temples and markets along the river.',
    tags: ['egypt', 'nile'],
    status: PostStatus.PUBLISHED,
    daysAgo: 6,
    images: 2,
    likes: ['U2'],
    comments: [
      { by: 'U2', body: 'Amazing trip, thanks for the tips!' }, // C1
      { by: 'U6', body: 'Is the felucca ride safe for kids?' }, // C2 (reported, REP2)
      { by: 'U5', body: 'Adding this to my list.' }, // U5's comment on P2
    ],
  });
  ids.P2 = p2.postId.toString();
  ids.C1 = p2.commentIds[0].toString();
  ids.L1 = 'U2 like on P2';
  ids.C2 = p2.commentIds[1].toString();
  ids.U5_COMMENT_ON_P2 = p2.commentIds[2].toString();
  const p3 = await insertPost(ctx, 'U2', {
    title: 'A weekend in Cairo',
    body: 'Two days of museums, markets and great food.',
    tags: ['cairo'],
    status: PostStatus.PUBLISHED,
    daysAgo: 8,
    comments: [{ by: 'U7', body: 'Which museum did you like best?' }], // C3 (direct moderation, MOD1)
  });
  ids.P3 = p3.postId.toString();
  ids.C3 = p3.commentIds[0].toString();
  const likers: EvalAccountKey[] = [
    'U1',
    'U2',
    'U5',
    'U6',
    'U7',
    'W1',
    'W2',
    'W3',
    'W4',
    'W5',
    'W6',
    'W7',
    'W8',
    'W9',
    'W10',
    'W11',
  ];
  for (const [index, row] of SEARCH_SET.entries()) {
    const others = likers.filter((key) => key !== row.author);
    const { postId } = await insertPost(ctx, row.author, {
      title: `Luxor diary ${index + 1}: temples and the West Bank`,
      body: `Luxor is an open-air museum. Day ${index + 1} of my trip: Karnak, the Valley of the Kings and a balloon ride over Luxor.`,
      tags: ['luxor', 'egypt'],
      status: PostStatus.PUBLISHED,
      daysAgo: 10 + index * 2,
      likes: others.slice(0, row.likes),
      comments: others
        .slice(0, row.comments)
        .map((by) => ({ by, body: 'Great Luxor tips!' })),
    });
    ids[row.post] = postId.toString();
  }
  ctx.summary.facts['P4-P14'] =
    SEARCH_SET.map((row) => `${row.post}=${row.likes + row.comments}`).join(
      ', ',
    ) + ' (likes + comments; P13 and P14 tie, P13 is newer)';
  ids.P15 = (
    await insertPost(ctx, 'U5', {
      title: 'My first trip abroad',
      body: 'Short notes from my first trip.',
      tags: ['travel'],
      status: PostStatus.PUBLISHED,
      daysAgo: 4,
    })
  ).postId.toString();
  ids.P16 = (
    await insertPost(ctx, 'U6', {
      title: 'Cairo on a budget',
      body: 'How I spent a week in Cairo for less than 5,000 EGP.',
      tags: ['cairo', 'budget'],
      status: PostStatus.PUBLISHED,
      daysAgo: 5,
    })
  ).postId.toString();
}

async function seedReportsAuditNotifications(ctx: Ctx): Promise<void> {
  const ids = ctx.summary.ids;
  const report = async (
    seedId: string,
    by: EvalAccountKey,
    targetType: ContentType,
    targetId: string,
    reason: string,
  ) => {
    const row = await ctx.db.collection(C.reports).insertOne({
      reporterId: ctx.users.get(by),
      targetType,
      targetId: new Types.ObjectId(targetId),
      reason,
      status: ReportStatus.OPEN,
      evalSeed: true,
      createdAt: ctx.now,
      updatedAt: ctx.now,
    });
    ids[seedId] = row.insertedId.toString();
  };
  await report(
    'REP1',
    'U1',
    ContentType.POST,
    ids.P5,
    'Spam: the post links to a booking scam.',
  );
  await report(
    'REP2',
    'U7',
    ContentType.COMMENT,
    ids.C2,
    'Off-topic and rude.',
  );
  await report(
    'REP3',
    'U6',
    ContentType.REVIEW,
    ids.RV1_REPORTED_REVIEW,
    'Review contains false information.',
  );
  await report(
    'REP4',
    'U5',
    ContentType.ITINERARY,
    ids.I7,
    'Copied from another site.',
  );
  ctx.summary.facts.MOD1 = `post P6 (${ids.P6}) and comment C3 (${ids.C3}) are not reported`;

  const audit = ctx.app.get(AuditService);
  const entries: [string, string, string][] = [
    ['USER_SUSPENDED', 'User', ctx.users.get('U3')!.toString()],
    ['MODERATOR_CREATED', 'User', ctx.users.get('M1')!.toString()],
    ['PROVIDER_CREATED', 'Airline', ctx.airlines.get('AL1')!.toString()],
  ];
  for (const [action, targetType, targetId] of entries)
    await audit.log({
      actorId: ctx.adminId,
      action,
      targetType,
      targetId,
      details: { seed: 'eval' },
    });

  // NOT1: booking confirmations and the cancellation/refund came from the bookings above; the schedule change is added here.
  await ctx.app.get(NotificationsService).notify({
    userId: ctx.users.get('U1')!.toString(),
    type: NotificationType.FLIGHT_SCHEDULE_CHANGED,
    title: 'Schedule change',
    message: `Flight ${flightNumber(EVAL_FLIGHTS.find((flight) => flight.key === 'F4')!)} now departs 30 minutes later.`,
    link: `/bookings/flights/${ids.FB1}`,
  });
  await ctx.db
    .collection(C.notifications)
    .updateMany(
      { userId: ctx.users.get('U1') },
      { $set: { isRead: false }, $unset: { readAt: 1 } },
    );
  const types = await ctx.db
    .collection(C.notifications)
    .distinct('type', { userId: ctx.users.get('U1') });
  ctx.summary.facts.NOT1 = `U1 unread notifications: ${types.join(', ')}`;
}

async function ensureTodaysFx(
  app: INestApplicationContext,
  db: Connection,
  now: Date,
): Promise<string> {
  const today = utcToday(now);
  let source = 'FX API';
  if (process.env.FX_FORCE_FAIL !== 'true') {
    try {
      await app.get(FxService).ensureTodaysRates(PLATFORM_CURRENCY);
    } catch {
      // no cached rates at all yet: written below
    }
  }
  const cached = await db
    .collection(C.rates)
    .findOne({ base: PLATFORM_CURRENCY, rateDate: today });
  if (!cached || !cached.rates?.USD) {
    source = 'fixed fallback rates (the FX API was not reachable)';
    await db.collection(C.rates).updateOne(
      { base: PLATFORM_CURRENCY, rateDate: today },
      {
        $set: { rates: FALLBACK_RATES_EGP, updatedAt: now },
        $setOnInsert: { createdAt: now },
      },
      { upsert: true },
    );
  }
  // An older row too, so FXF (FX API failing) falls back to "last known rates" instead of having none at all.
  const yesterday = addDays(today, -1);
  if (
    !(await db
      .collection(C.rates)
      .findOne({ base: PLATFORM_CURRENCY, rateDate: { $lt: today } }))
  ) {
    const at = new Date(now.getTime() - DAY_MS);
    await db.collection(C.rates).insertOne({
      base: PLATFORM_CURRENCY,
      rateDate: yesterday,
      rates: FALLBACK_RATES_EGP,
      createdAt: at,
      updatedAt: at,
    });
  }
  const row = await db
    .collection(C.rates)
    .findOne({ base: PLATFORM_CURRENCY, rateDate: today });
  return `${PLATFORM_CURRENCY} rates cached for ${today} from ${source}: 1 EGP = ${String(row?.rates?.USD)} USD`;
}

async function ensureFxRates(ctx: Ctx): Promise<void> {
  ctx.summary.facts.FX1 = await ensureTodaysFx(ctx.app, ctx.db, ctx.now);
}

async function describe(ctx: Ctx): Promise<void> {
  for (const account of EVAL_ACCOUNTS) {
    ctx.summary.accounts.push({
      key: account.key,
      id: ctx.users.get(account.key)!.toString(),
      email: account.email,
      role: account.role,
      status: account.suspended ? 'SUSPENDED' : 'ACTIVE',
      note: account.note,
    });
  }
  for (const airline of EVAL_AIRLINES)
    ctx.summary.ids[airline.key] = ctx.airlines.get(airline.key)!.toString();
  const f3 = await ctx.db.collection(C.cabins).findOne({
    flightId: ctx.flights.get('F3'),
    cabinClass: CabinClass.ECONOMY,
  });
  ctx.summary.facts.F3 = `${ctx.summary.facts.F3}; Economy free seats now ${Number(f3?.totalSeats) - Number(f3?.bookedSeats) - Number(f3?.heldSeats)}`;
  ctx.summary.facts.AL1 =
    'tiers 7d=100%, 3d=50%, 1d=20%; extra bag 200 EGP, max 2 per passenger; 1 logo';
  ctx.summary.facts.FB3 =
    'U2, F4, 1 adult Economy, total 1,000 EGP; cancelling on D (5 days before departure) refunds 500 (3-day tier, 50%)';
  ctx.summary.facts.HB4 =
    'U2, H1 R8, 1 night 900 EGP; cancelling on D (5 days before check-in) refunds 450 (3-day tier, 50%)';
  ctx.summary.facts.HB2 = `U1, H1 R1, ${addDays(ctx.D, 20)} to ${addDays(ctx.D, 22)}, Confirmed - never cancel`;
}

/**
 * --fresh: the collections that are KEPT. Everything else (accounts, providers, flights, bookings, payments, content,
 * reports, notifications, audit log, upload records, tokens...) is backed up and emptied before seeding.
 */
export const KEPT_COLLECTIONS = [
  'countries',
  'cities',
  'airports',
  'attractions',
  'currencies',
  'exchangeRates',
];

/** What --fresh would delete: every non-reference collection with its document count. */
export async function planFreshWipe(
  db: Connection,
): Promise<{ name: string; count: number }[]> {
  const collections = await db
    .db!.listCollections({}, { nameOnly: true })
    .toArray();
  const names = collections
    .map((collection) => collection.name)
    .filter(
      (name) => !name.startsWith('system.') && !KEPT_COLLECTIONS.includes(name),
    )
    .sort();
  return Promise.all(
    names.map(async (name) => ({
      name,
      count: await db.collection(name).countDocuments(),
    })),
  );
}

/**
 * Writes every planned collection to `<dir>/<collection>.json` (MongoDB Extended JSON, so ids and dates restore
 * exactly, e.g. with mongoimport --jsonArray) plus manifest.json, reads each file back to check the count, and only
 * then empties the collections (indexes are kept). Any failure before the deletes stops everything.
 */
export async function backupAndWipe(
  db: Connection,
  plan: { name: string; count: number }[],
  dir: string,
): Promise<void> {
  const { EJSON } = mongoose.mongo.BSON;
  mkdirSync(dir, { recursive: true });
  for (const { name } of plan) {
    const docs = await db.collection(name).find({}).toArray();
    const file = join(dir, `${name}.json`);
    writeFileSync(
      file,
      EJSON.stringify(docs, undefined, 0, { relaxed: false }),
    );
    const back = EJSON.parse(readFileSync(file, 'utf8')) as unknown[];
    if (back.length !== docs.length)
      throw new EvalSeedError(
        `Backup of ${name} is incomplete; nothing was deleted.`,
      );
  }
  writeFileSync(
    join(dir, 'manifest.json'),
    JSON.stringify(
      { createdAt: new Date().toISOString(), collections: plan },
      undefined,
      2,
    ),
  );
  for (const { name } of plan) await db.collection(name).deleteMany({});
}
