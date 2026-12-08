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
import { AccountStatus, AuthenticatedUser, localToUtc, Role, utcToLocal } from '../common';
import { FlightCabinsService } from '../flights/flight-cabins.service';
import { FlightsService } from '../flights/flights.service';
import { Cabin } from '../flights/schemas/cabin.schema';
import { Flight } from '../flights/schemas/flight.schema';
import { HotelsService } from '../hotels/hotels.service';
import { RoomsService } from '../hotels/rooms.service';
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
  DEMO_ROUTES,
  demoModeratorEmail,
} from './demo-data';

/** What one run created; everything that already existed is left alone and counted as skipped. */
export interface DemoSeedSummary {
  airlines: number;
  hotels: number;
  rooms: number;
  availabilityRanges: number;
  flights: number;
  cabins: number;
  moderatorsCreated: string[];
  moderatorsExisting: string[];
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

function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Creates the demo data through the app's own services, so every rule (flight number prefix, local times, room
 * overlap, policies) is the one the app enforces. Idempotent: an airline, hotel, room, flight or cabin that already
 * exists is skipped, availability is only extended, and an existing moderator account is never changed.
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
    availabilityRanges: 0,
    flights: 0,
    cabins: 0,
    moderatorsCreated: [],
    moderatorsExisting: [],
  };
  const users = app.get<Model<User>>(getModelToken(User.name));
  const airlineModel = app.get<Model<Airline>>(getModelToken(Airline.name));
  const hotelModel = app.get<Model<Hotel>>(getModelToken(Hotel.name));
  const roomModel = app.get<Model<Room>>(getModelToken(Room.name));
  const flightModel = app.get<Model<Flight>>(getModelToken(Flight.name));
  const cabinModel = app.get<Model<Cabin>>(getModelToken(Cabin.name));
  const airlines = app.get(AirlinesService);
  const flights = app.get(FlightsService);
  const cabins = app.get(FlightCabinsService);
  const hotels = app.get(HotelsService);
  const rooms = app.get(RoomsService);
  const referenceData = app.get(ReferenceDataService);
  const passwordHash = await hash(password, BCRYPT_SALT_ROUNDS);
  const today = now.toISOString().slice(0, 10);

  await assertReferenceData(referenceData);

  const moderator = async (
    email: string,
    name: string,
    link: { airlineId: Types.ObjectId } | { hotelId: Types.ObjectId },
  ): Promise<AuthenticatedUser> => {
    const role = 'airlineId' in link ? Role.AIRLINE_MODERATOR : Role.HOTEL_MODERATOR;
    const existing = await users.findOne({ email }).select('role airlineId hotelId').lean().exec();
    let id: Types.ObjectId;
    if (existing) {
      const linked = 'airlineId' in link ? existing.airlineId : existing.hotelId;
      if (existing.role !== role || !linked || !linked.equals('airlineId' in link ? link.airlineId : link.hotelId)) {
        throw new DemoSeedConfigurationError(`${email} already belongs to another account; nothing was changed for it.`);
      }
      summary.moderatorsExisting.push(email);
      id = existing._id;
    } else {
      const created = await users.create({
        name,
        email,
        passwordHash,
        role,
        status: AccountStatus.ACTIVE,
        emailVerified: true,
        mustChangePassword: false,
        // Schema marker required by the User schema, set at creation like the admin seeder. It is NOT user consent.
        consentAcceptedAt: now,
        ...link,
      });
      summary.moderatorsCreated.push(email);
      id = created._id;
    }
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

  // Flights and cabins: each route both ways, every DEMO_FLIGHT_EVERY_DAYS days from tomorrow.
  for (const route of DEMO_ROUTES) {
    const actor = airlineActors[route.airline];
    const code = DEMO_AIRLINES[route.airline].code;
    const legs = [
      { number: route.number, from: route.from, to: route.to, time: route.outboundTime },
      { number: route.number + 1, from: route.to, to: route.from, time: route.returnTime },
    ];
    for (let day = 1; day <= DEMO_FLIGHT_DAYS; day += DEMO_FLIGHT_EVERY_DAYS) {
      const date = addDays(today, day);
      for (const leg of legs) {
        const flightNumber = `${code}${leg.number}`;
        let flight = await flightModel
          .findOne({ airlineId: new Types.ObjectId(actor.airlineId), flightNumber, departureLocalDate: date })
          .select('_id')
          .lean()
          .exec();
        if (!flight) {
          const [departure, arrival] = await Promise.all([
            referenceData.findAirportById(leg.from),
            referenceData.findAirportById(leg.to),
          ]);
          const departureLocalTime = `${date}T${leg.time}`;
          const departureUtc = localToUtc(departureLocalTime, departure!.time_zone);
          if (!departureUtc) throw new DemoSeedConfigurationError(`${flightNumber}: ${departureLocalTime} does not exist in ${departure!.time_zone}.`);
          const arrivalLocalTime = utcToLocal(
            new Date(departureUtc.getTime() + route.durationMinutes * 60_000),
            arrival!.time_zone,
          ).slice(0, 16);
          await flights.create(actor, {
            flightNumber,
            departureAirport: leg.from,
            arrivalAirport: leg.to,
            departureLocalTime,
            arrivalLocalTime,
          }, now);
          summary.flights += 1;
          flight = await flightModel
            .findOne({ airlineId: new Types.ObjectId(actor.airlineId), flightNumber, departureLocalDate: date })
            .select('_id')
            .lean()
            .exec();
        }
        for (const cabin of route.cabins) {
          const exists = await cabinModel.exists({ flightId: flight!._id, cabinClass: cabin.cabinClass });
          if (exists) continue;
          await cabins.create(actor, flight!._id.toString(), cabin);
          summary.cabins += 1;
        }
      }
    }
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
        `This adds demo airlines, flights, hotels, rooms and moderator accounts to the database at ${databaseHost(uri)}.\n` +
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
          `Created: ${summary.airlines} airlines, ${summary.hotels} hotels, ${summary.rooms} rooms, ` +
          `${summary.availabilityRanges} availability ranges, ${summary.flights} flights, ${summary.cabins} cabins.\n`,
      );
      if (summary.moderatorsCreated.length > 0) {
        process.stdout.write(`New moderator accounts (all share one password):\n  ${summary.moderatorsCreated.join('\n  ')}\n`);
        process.stdout.write(
          generated
            ? `Password (shown only now, keep it somewhere safe): ${password}\n`
            : 'Password: the value of DEMO_SEED_PASSWORD.\n',
        );
      }
      if (summary.moderatorsExisting.length > 0) {
        process.stdout.write(`${summary.moderatorsExisting.length} moderator accounts already existed; their passwords were not changed.\n`);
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
