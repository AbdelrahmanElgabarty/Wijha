import 'reflect-metadata';
import { HttpException, INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import { hash } from 'bcryptjs';
import { randomBytes } from 'crypto';
import { Model, Types } from 'mongoose';
import { AirlinesService } from '../airlines/airlines.service';
import { Airline } from '../airlines/schemas/airline.schema';
import { BCRYPT_SALT_ROUNDS } from '../auth/auth.service';
import { AccountStatus, AuthenticatedUser, BookingStatus, localToUtc, PLATFORM_CURRENCY, Role, utcToLocal } from '../common';
import { FlightCabinsService } from '../flights/flight-cabins.service';
import { FlightsService } from '../flights/flights.service';
import { Cabin } from '../flights/schemas/cabin.schema';
import { Flight } from '../flights/schemas/flight.schema';
import { HotelReviewsService } from '../hotels/hotel-reviews.service';
import { HotelsService } from '../hotels/hotels.service';
import { RoomsService } from '../hotels/rooms.service';
import { HotelBooking } from '../hotels/schemas/hotel-booking.schema';
import { HotelReview } from '../hotels/schemas/hotel-review.schema';
import { Hotel } from '../hotels/schemas/hotel.schema';
import { Room } from '../hotels/schemas/room.schema';
import { ReferenceDataService } from '../reference-data/reference-data.service';
import { User } from '../users/schemas/user.schema';
import {
  DEMO_AIRLINES,
  DEMO_AVAILABILITY_DAYS,
  DEMO_FLIGHT_DAYS,
  DEMO_FLIGHT_EVERY_DAYS,
  DEMO_HOTELS,
  DEMO_REVIEWS,
  DEMO_ROUTES,
  DEMO_TRAVELLERS,
  demoModeratorEmail,
  demoTravellerEmail,
  DEMO_FORMER_ROOM_NAMES,
} from './demo-data';

/** What one run created; everything that already existed is left alone and counted as skipped. */
export interface DemoSeedSummary {
  airlines: number;
  hotels: number;
  rooms: number;
  /** Rooms that carried an older demo name and were renamed in place (see DEMO_FORMER_ROOM_NAMES). */
  roomsRenamed: number;
  availabilityRanges: number;
  flights: number;
  cabins: number;
  /** Past, paid stays made for the reviews (a review needs a completed stay). */
  reviewStays: number;
  reviews: number;
  moderatorsCreated: string[];
  moderatorsExisting: string[];
  travellersCreated: string[];
  travellersExisting: string[];
}

export class DemoSeedConfigurationError extends Error {}

/** ACC-01 rules: at least 8 characters with a letter and a digit. */
export function isAcceptablePassword(value: string): boolean {
  return value.length >= 8 && /[A-Za-z]/.test(value) && /\d/.test(value);
}

/** DEMO_SEED_PASSWORD when it is set (and follows the rules), otherwise a random one to print once. */
export function demoPassword(env: Record<string, unknown>): { password: string; generated: boolean } {
  const given = typeof env.DEMO_SEED_PASSWORD === 'string' ? env.DEMO_SEED_PASSWORD : '';
  if (given) {
    if (!isAcceptablePassword(given)) {
      throw new DemoSeedConfigurationError('DEMO_SEED_PASSWORD must have at least 8 characters with a letter and a digit.');
    }
    return { password: given, generated: false };
  }
  return { password: `Demo-${randomBytes(9).toString('base64url')}7a`, generated: true };
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** Flight routes seeded side by side: enough to hide the database round trips, few enough not to strain it. */
const ROUTES_IN_PARALLEL = 4;

function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Creates the demo data through the app's own services, so every rule (flight number prefix, local times, room
 * overlap, policies, review rules) is the one the app enforces. Besides the demo accounts (written like the admin
 * seeder writes its account), the only direct writes are the past stays behind the reviews (see below). Idempotent: an airline, hotel, room, flight, cabin, stay or review that already exists is
 * skipped, availability is only extended, and an existing moderator or traveller account is never changed.
 */
export async function runDemoSeed(
  app: INestApplicationContext,
  password: string,
  now: Date = new Date(),
): Promise<DemoSeedSummary> {
  const summary: DemoSeedSummary = {
    airlines: 0,
    hotels: 0,
    rooms: 0,
    roomsRenamed: 0,
    availabilityRanges: 0,
    flights: 0,
    cabins: 0,
    reviewStays: 0,
    reviews: 0,
    moderatorsCreated: [],
    moderatorsExisting: [],
    travellersCreated: [],
    travellersExisting: [],
  };
  const users = app.get<Model<User>>(getModelToken(User.name));
  const airlineModel = app.get<Model<Airline>>(getModelToken(Airline.name));
  const hotelModel = app.get<Model<Hotel>>(getModelToken(Hotel.name));
  const roomModel = app.get<Model<Room>>(getModelToken(Room.name));
  const flightModel = app.get<Model<Flight>>(getModelToken(Flight.name));
  const cabinModel = app.get<Model<Cabin>>(getModelToken(Cabin.name));
  const bookingModel = app.get<Model<HotelBooking>>(getModelToken(HotelBooking.name));
  const reviewModel = app.get<Model<HotelReview>>(getModelToken(HotelReview.name));
  const hotelReviews = app.get(HotelReviewsService);
  const airlines = app.get(AirlinesService);
  const flights = app.get(FlightsService);
  const cabins = app.get(FlightCabinsService);
  const hotels = app.get(HotelsService);
  const rooms = app.get(RoomsService);
  const referenceData = app.get(ReferenceDataService);
  const passwordHash = await hash(password, BCRYPT_SALT_ROUNDS);
  const today = now.toISOString().slice(0, 10);

  await assertReferenceData(referenceData);

  /** A demo account: found by email and checked, or created. An existing account is never changed. */
  const account = async (
    email: string,
    name: string,
    link: { airlineId: Types.ObjectId } | { hotelId: Types.ObjectId } | 'traveller',
  ): Promise<Types.ObjectId> => {
    const role =
      link === 'traveller' ? Role.USER : 'airlineId' in link ? Role.AIRLINE_MODERATOR : Role.HOTEL_MODERATOR;
    const [created, existingList] =
      link === 'traveller'
        ? [summary.travellersCreated, summary.travellersExisting]
        : [summary.moderatorsCreated, summary.moderatorsExisting];
    const existing = await users.findOne({ email }).select('role airlineId hotelId').lean().exec();
    if (existing) {
      const expected = link === 'traveller' ? undefined : 'airlineId' in link ? link.airlineId : link.hotelId;
      const linked = link === 'traveller' ? undefined : 'airlineId' in link ? existing.airlineId : existing.hotelId;
      if (existing.role !== role || (expected && (!linked || !linked.equals(expected)))) {
        throw new DemoSeedConfigurationError(`${email} already belongs to another account; nothing was changed for it.`);
      }
      existingList.push(email);
      return existing._id;
    }
    const user = await users.create({
      name,
      email,
      passwordHash,
      role,
      status: AccountStatus.ACTIVE,
      emailVerified: true,
      mustChangePassword: false,
      // Schema marker required by the User schema, set at creation like the admin seeder. It is NOT user consent.
      consentAcceptedAt: now,
      ...(link === 'traveller' ? {} : link),
    });
    created.push(email);
    return user._id;
  };

  const moderator = async (
    email: string,
    name: string,
    link: { airlineId: Types.ObjectId } | { hotelId: Types.ObjectId },
  ): Promise<AuthenticatedUser> => {
    const role = 'airlineId' in link ? Role.AIRLINE_MODERATOR : Role.HOTEL_MODERATOR;
    const id = await account(email, name, link);
    return 'airlineId' in link
      ? { userId: id.toString(), role, airlineId: link.airlineId.toString() }
      : { userId: id.toString(), role, hotelId: link.hotelId.toString() };
  };

  // Airlines, their moderators and policies.
  const airlineActors: AuthenticatedUser[] = [];
  for (const [index, demo] of DEMO_AIRLINES.entries()) {
    let airline = await airlineModel.findOne({ code: demo.code }).select('_id name').lean().exec();
    if (airline && airline.name !== demo.name) {
      throw new DemoSeedConfigurationError(`Airline code ${demo.code} is already used by "${airline.name}".`);
    }
    if (!airline) {
      await airlines.create({ name: demo.name, code: demo.code });
      summary.airlines += 1;
      airline = await airlineModel.findOne({ code: demo.code }).select('_id name').lean().exec();
    }
    const actor = await moderator(demoModeratorEmail('airline', index), `${demo.name} moderator`, {
      airlineId: airline!._id,
    });
    await airlines.setBaggagePolicy(actor, actor.airlineId!, {
      extraBagPriceCents: demo.extraBagPriceCents,
      maxExtraBags: demo.maxExtraBags,
    });
    await airlines.setCancellationPolicy(actor, actor.airlineId!, { cancellationTiers: demo.cancellationTiers });
    airlineActors.push(actor);
  }

  // Hotels, their moderators, policies, rooms and availability.
  const admin: AuthenticatedUser = { userId: new Types.ObjectId().toString(), role: Role.ADMIN };
  const hotelIds: Types.ObjectId[] = [];
  for (const [index, demo] of DEMO_HOTELS.entries()) {
    let hotel = await hotelModel.findOne({ nameKey: demo.name.toLowerCase() }).select('_id').lean().exec();
    if (!hotel) {
      await hotels.create(
        {
          name: demo.name,
          address: demo.address,
          cityId: demo.cityId,
          description: demo.description,
          starRating: demo.starRating,
          amenities: demo.amenities,
        },
        admin,
      );
      summary.hotels += 1;
      hotel = await hotelModel.findOne({ nameKey: demo.name.toLowerCase() }).select('_id').lean().exec();
    }
    const hotelId = hotel!._id;
    hotelIds.push(hotelId);
    const actor = await moderator(demoModeratorEmail('hotel', index), `${demo.name} moderator`, { hotelId });
    await hotels.updatePolicies(hotelId.toString(), {
      cancellationTiers: demo.cancellationTiers,
      checkInTime: demo.checkInTime,
      checkOutTime: demo.checkOutTime,
    }, actor);

    for (const demoRoom of demo.rooms) {
      let room = await roomModel
        .findOne({ hotelId, nameKey: demoRoom.name.toLowerCase() })
        .select('_id availability')
        .lean()
        .exec();
      const formerName = DEMO_FORMER_ROOM_NAMES[demoRoom.name];
      if (!room && formerName) {
        // A database seeded before the rename: give the old room its new name (rooms cannot be renamed through the app,
        // HTL-05), so it keeps its availability and bookings and no second room is created beside it.
        const renamed = await roomModel
          .findOneAndUpdate(
            { hotelId, nameKey: formerName.toLowerCase() },
            { $set: { name: demoRoom.name, nameKey: demoRoom.name.toLowerCase() } },
            { new: true },
          )
          .select('_id availability')
          .lean()
          .exec();
        if (renamed) {
          room = renamed;
          summary.roomsRenamed += 1;
        }
      }
      if (!room) {
        await rooms.create(hotelId.toString(), demoRoom, actor);
        summary.rooms += 1;
        room = await roomModel
          .findOne({ hotelId, nameKey: demoRoom.name.toLowerCase() })
          .select('_id availability')
          .lean()
          .exec();
      }
      // Extend, never overlap: the new range starts where the latest one ends (adjacent ranges are allowed).
      const until = addDays(today, DEMO_AVAILABILITY_DAYS);
      const lastEnd = (room!.availability ?? []).reduce((latest, range) => (range.endDate > latest ? range.endDate : latest), '');
      const from = lastEnd > today ? lastEnd : today;
      if (from < addDays(until, -30)) {
        await rooms.addAvailability(hotelId.toString(), room!._id.toString(), { startDate: from, endDate: until }, actor);
        summary.availabilityRanges += 1;
      }
    }
  }

  // Flights and cabins: each route both ways, every `everyDays` days from tomorrow. A few routes run side by side,
  // and what already exists is read once per route (not once per flight), so a rerun on Atlas stays quick.
  let nextRoute = 0;
  let routeFailed = false;
  const seedRoutes = async (): Promise<void> => {
    while (!routeFailed && nextRoute < DEMO_ROUTES.length) {
      try {
        await seedRoute(DEMO_ROUTES[nextRoute++]);
      } catch (error) {
        routeFailed = true; // the other workers finish their current route, then stop
        throw error;
      }
    }
  };
  const seedRoute = async (route: (typeof DEMO_ROUTES)[number]): Promise<void> => {
    const actor = airlineActors[route.airline];
    const airlineId = new Types.ObjectId(actor.airlineId);
    const code = DEMO_AIRLINES[route.airline].code;
    const [fromAirport, toAirport] = await Promise.all([
      referenceData.findAirportById(route.from),
      referenceData.findAirportById(route.to),
    ]);
    const legs = [
      { number: route.number, from: fromAirport!, to: toAirport!, time: route.outboundTime },
      { number: route.number + 1, from: toAirport!, to: fromAirport!, time: route.returnTime },
    ];
    // Departure times are local to each airport, so "tomorrow" is counted from the airports' own dates, not
    // from the UTC date: late in the UTC evening it is already tomorrow in Dubai or Tokyo, and a 02:30 departure
    // "tomorrow" there would be in the past. Starting the day after the later of the two local dates puts both
    // legs after local midnight tonight, which is in the future at any hour.
    const localToday = [fromAirport!, toAirport!].map((airport) => utcToLocal(now, airport.time_zone).slice(0, 10)).sort()[1];
    const dates: string[] = [];
    for (let day = 1; day <= DEMO_FLIGHT_DAYS; day += route.everyDays ?? DEMO_FLIGHT_EVERY_DAYS) {
      dates.push(addDays(localToday, day));
    }
    const flightNumbers = legs.map((leg) => `${code}${leg.number}`);
    const existingFlights = await flightModel
      .find({ airlineId, flightNumber: { $in: flightNumbers }, departureLocalDate: { $in: dates } })
      .select('_id flightNumber departureLocalDate')
      .lean()
      .exec();
    const flightIds = new Map(existingFlights.map((flight) => [`${flight.flightNumber}|${flight.departureLocalDate}`, flight._id]));
    const existingCabins = await cabinModel
      .find({ flightId: { $in: existingFlights.map((flight) => flight._id) } })
      .select('flightId cabinClass')
      .lean()
      .exec();
    const cabinKeys = new Set(existingCabins.map((cabin) => `${cabin.flightId.toString()}|${cabin.cabinClass}`));

    for (const date of dates) {
      for (const leg of legs) {
        const flightNumber = `${code}${leg.number}`;
        let flightId = flightIds.get(`${flightNumber}|${date}`);
        if (!flightId) {
          const departureLocalTime = `${date}T${leg.time}`;
          const departureUtc = localToUtc(departureLocalTime, leg.from.time_zone);
          if (!departureUtc) throw new DemoSeedConfigurationError(`${flightNumber}: ${departureLocalTime} does not exist in ${leg.from.time_zone}.`);
          const arrivalLocalTime = utcToLocal(
            new Date(departureUtc.getTime() + route.durationMinutes * 60_000),
            leg.to.time_zone,
          ).slice(0, 16);
          const created = await flights.create(actor, {
            flightNumber,
            departureAirport: leg.from.iata_code,
            arrivalAirport: leg.to.iata_code,
            departureLocalTime,
            arrivalLocalTime,
          }, now);
          summary.flights += 1;
          flightId = new Types.ObjectId(created.id);
        }
        for (const cabin of route.cabins) {
          if (cabinKeys.has(`${flightId.toString()}|${cabin.cabinClass}`)) continue;
          await cabins.create(actor, flightId.toString(), cabin);
          summary.cabins += 1;
        }
      }
    }
  };
  // Wait for every worker before reporting a failure, so nothing still writes after the seed has stopped.
  const outcomes = await Promise.allSettled(Array.from({ length: ROUTES_IN_PARALLEL }, () => seedRoutes()));
  const failure = outcomes.find((outcome): outcome is PromiseRejectedResult => outcome.status === 'rejected');
  if (failure) throw failure.reason;

  // Guest reviews. A review needs a completed stay, and the app cannot book dates in the past, so the seed writes
  // each stay directly as a reservation that was paid (CONFIRMED, like after a payment) and ended in the past; it
  // sends nothing and charges nothing. Everything after that goes through the app: reading the booking completes the
  // stay (BookingLifecycle), and HotelReviewsService checks the review rules and updates the hotel's average rating.
  const travellerIds: Types.ObjectId[] = [];
  for (const [index, name] of DEMO_TRAVELLERS.entries()) {
    travellerIds.push(await account(demoTravellerEmail(index), name, 'traveller'));
  }
  for (const demo of DEMO_REVIEWS) {
    const hotelId = hotelIds[demo.hotel];
    const userId = travellerIds[demo.traveller];
    const paymentRef = `demo-seed-review:${hotelId.toString()}:${demo.traveller}`;
    let bookingId = (await bookingModel.findOne({ userId, hotelId, paymentRef }).select('_id').lean().exec())?._id;
    if (!bookingId) {
      const room = await roomModel
        .findOne({ hotelId })
        .sort({ pricePerNightCents: 1, _id: 1 })
        .select('_id name type maxOccupancy pricePerNightCents')
        .lean()
        .exec();
      if (!room) throw new DemoSeedConfigurationError(`${DEMO_HOTELS[demo.hotel].name} has no rooms.`);
      const checkOut = addDays(today, -demo.checkOutDaysAgo);
      const totalCents = room.pricePerNightCents * demo.nights;
      const created = await bookingModel.create({
        userId,
        hotelId,
        checkIn: addDays(checkOut, -demo.nights),
        checkOut,
        rooms: [
          {
            roomId: room._id,
            adults: 1,
            children: 0,
            name: room.name,
            type: room.type,
            maxOccupancy: room.maxOccupancy,
            pricePerNightCents: room.pricePerNightCents,
            totalCents,
          },
        ],
        nights: demo.nights,
        totalCents,
        currency: PLATFORM_CURRENCY,
        status: BookingStatus.CONFIRMED,
        paymentRef,
        bookingReference: `HTL-${randomBytes(8).toString('hex').toUpperCase()}`,
      });
      summary.reviewStays += 1;
      bookingId = created._id;
    }
    if (await reviewModel.exists({ bookingId })) continue;
    await hotelReviews.createForBooking(
      bookingId.toString(),
      { userId: userId.toString(), role: Role.USER },
      { rating: demo.rating, comment: demo.comment },
      now,
    );
    summary.reviews += 1;
  }

  return summary;
}

async function assertReferenceData(referenceData: ReferenceDataService): Promise<void> {
  const missing: string[] = [];
  for (const cityId of new Set(DEMO_HOTELS.map((hotel) => hotel.cityId))) {
    if (!(await referenceData.findCityById(cityId))) missing.push(`city ${cityId}`);
  }
  for (const iata of new Set(DEMO_ROUTES.flatMap((route) => [route.from, route.to]))) {
    if (!(await referenceData.findAirportById(iata))) missing.push(`airport ${iata}`);
  }
  if (missing.length > 0) {
    throw new DemoSeedConfigurationError(
      `Reference data is missing (${missing.join(', ')}). Run "npm run seed" first.`,
    );
  }
}

/** The database host the seed would write to, without the user name or password. */
export function databaseHost(uri: string): string {
  const match = /^mongodb(?:\+srv)?:\/\/(?:[^@/]*@)?([^/?]+)/.exec(uri);
  return match ? match[1] : 'unknown';
}

if (require.main === module) {
  const execute = async () => {
    const uri = typeof process.env.MONGODB_URI === 'string' ? process.env.MONGODB_URI : '';
    if (!/^mongodb(\+srv)?:\/\//.test(uri)) throw new DemoSeedConfigurationError('MONGODB_URI is not set in backend/.env.');
    if (!process.argv.includes('--yes')) {
      process.stdout.write(
        `This adds demo airlines, flights, hotels, rooms, guest reviews and moderator and traveller accounts to the database at ${databaseHost(uri)}.\n` +
          'Nothing was written. Run it again with --yes to go ahead:  npm run seed:demo -- --yes\n',
      );
      return;
    }
    const { password, generated } = demoPassword(process.env);
    const { AppModule } = await import('../app.module');
    const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
    try {
      const summary = await runDemoSeed(app, password);
      process.stdout.write(
        `Demo seed done on ${databaseHost(uri)}.\n` +
          `Created: ${summary.airlines} airlines, ${summary.hotels} hotels, ${summary.rooms} rooms (${summary.roomsRenamed} renamed), ` +
          `${summary.availabilityRanges} availability ranges, ${summary.flights} flights, ${summary.cabins} cabins, ` +
          `${summary.reviewStays} past stays and ${summary.reviews} guest reviews.\n`,
      );
      const newAccounts = [...summary.moderatorsCreated, ...summary.travellersCreated];
      if (newAccounts.length > 0) {
        process.stdout.write(`New accounts (all share one password):\n  ${newAccounts.join('\n  ')}\n`);
        process.stdout.write(
          generated
            ? `Password (shown only now, keep it somewhere safe): ${password}\n`
            : 'Password: the value of DEMO_SEED_PASSWORD.\n',
        );
      }
      if (summary.moderatorsExisting.length > 0) {
        process.stdout.write(`${summary.moderatorsExisting.length} moderator accounts already existed; their passwords were not changed.\n`);
      }
      if (summary.travellersExisting.length > 0) {
        process.stdout.write(`${summary.travellersExisting.length} traveller accounts already existed; their passwords were not changed.\n`);
      }
    } finally {
      await app.close();
    }
  };
  void execute().catch((error: unknown) => {
    // Never print the database URI, driver errors with documents, or the password.
    // A rule the app refused (HttpException) is safe to show; a driver error can contain documents, so it is not.
    const message =
      error instanceof DemoSeedConfigurationError || error instanceof HttpException
        ? `Demo seed stopped: ${error.message}`
        : 'Demo seed failed: database operation failed. Check MONGODB_URI, network access and database permissions.';
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
  });
}
