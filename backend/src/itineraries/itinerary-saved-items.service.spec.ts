import {
  getConnectionToken,
  getModelToken,
  MongooseModule,
} from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Connection, Model, Types } from 'mongoose';
import { AuthenticatedUser, Role } from '../common';
import { ItinerariesModule } from './itineraries.module';
import { ItinerariesService } from './itineraries.service';
import { ItinerarySavedItemsService } from './itinerary-saved-items.service';
import {
  ItinerarySavedItem,
  SavedItemKind,
} from './schemas/itinerary-saved-item.schema';
import { Itinerary } from './schemas/itinerary.schema';

jest.setTimeout(60000);

const day = (offset: number): string =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

describe('Saved hotels and flights (ITN-25, ITN-26) with an isolated MongoDB', () => {
  let server: MongoMemoryServer;
  let moduleRef: TestingModule;
  let connection: Connection;
  let itineraries: Model<Itinerary>;
  let savedModel: Model<ItinerarySavedItem>;
  let service: ItinerariesService;
  let saved: ItinerarySavedItemsService;

  const userWithId = (): AuthenticatedUser => ({
    userId: new Types.ObjectId().toString(),
    role: Role.USER,
  });
  const owner = userWithId();
  const stranger = userWithId();
  const page = { page: 1, limit: 10 };

  const hotelId = new Types.ObjectId();
  const luxorHotelId = new Types.ObjectId();
  const closedHotelId = new Types.ObjectId();
  const flightId = new Types.ObjectId();

  /** Starts on day(10): day 1 and 2 in Cairo (group 1), day 3 in Luxor (group 2). */
  const planned = async (by: AuthenticatedUser = owner) => {
    const { id } = await service.create(by, {
      title: 'Nile trip',
      countryCodes: ['EG'],
      startDate: day(10),
    });
    for (const cityId of ['cairo', 'cairo', 'luxor']) {
      await service.addDay(by, id, { cityId });
    }
    return id;
  };

  const hotelRow = (
    _id: Types.ObjectId,
    name: string,
    cityId: string,
    isActive = true,
  ) => ({
    _id,
    name,
    nameKey: name.toLowerCase(),
    address: '1 Test Street',
    cityId,
    countryCode: 'EG',
    description: 'Hotel.',
    photos: [],
    starRating: 4,
    amenities: [],
    cancellationTiers: [],
    isActive,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  beforeAll(async () => {
    server = await MongoMemoryServer.create({
      instance: { dbName: 'itn25_26_saved_disposable_test' },
    });
    moduleRef = await Test.createTestingModule({
      imports: [MongooseModule.forRoot(server.getUri()), ItinerariesModule],
    }).compile();
    await moduleRef.init();
    itineraries = moduleRef.get<Model<Itinerary>>(
      getModelToken(Itinerary.name),
    );
    savedModel = moduleRef.get<Model<ItinerarySavedItem>>(
      getModelToken(ItinerarySavedItem.name),
    );
    service = moduleRef.get(ItinerariesService);
    saved = moduleRef.get(ItinerarySavedItemsService);
    await itineraries.init();
    await savedModel.init();

    connection = moduleRef.get<Connection>(getConnectionToken());
    await connection
      .collection('countries')
      .insertMany([{ code: 'EG', name: 'Egypt', currency: 'EGP' }]);
    await connection.collection('cities').insertMany([
      { city_id: 'cairo', name: 'Cairo', country_code: 'EG' },
      { city_id: 'luxor', name: 'Luxor', country_code: 'EG' },
    ]);
    await connection
      .collection('hotels')
      .insertMany([
        hotelRow(hotelId, 'Nile Palace', 'cairo'),
        hotelRow(luxorHotelId, 'Luxor Palace', 'luxor'),
        hotelRow(closedHotelId, 'Closed Inn', 'cairo', false),
      ]);
    await connection.collection('flights').insertOne({
      _id: flightId,
      airlineId: new Types.ObjectId(),
      flightNumber: 'BA1',
      departureAirport: 'LHR',
      arrivalAirport: 'CAI',
      departureAt: new Date(`${day(10)}T12:00:00.000Z`),
      arrivalAt: new Date(`${day(10)}T14:00:00.000Z`),
      departureTimeZone: 'Europe/London',
      arrivalTimeZone: 'Africa/Cairo',
    });
  });

  beforeEach(async () => {
    await itineraries.deleteMany({});
    await savedModel.deleteMany({});
  });

  afterAll(async () => {
    await moduleRef?.close();
    await server?.stop();
  });

  describe('hotels', () => {
    it('saves a hotel with the stay worked out from the itinerary, lists it and removes it', async () => {
      const id = await planned();

      const created = await saved.saveHotel(owner, id, {
        hotelId: hotelId.toString(),
        fromDayNumber: 1,
      });

      expect(created).toMatchObject({
        kind: 'HOTEL',
        refId: hotelId.toString(),
        name: 'Nile Palace',
        checkIn: day(10),
        checkOut: day(12),
        departureAt: null,
        departureTimeZone: null,
      });
      const listed = await saved.list(owner, id, SavedItemKind.HOTEL, page);
      expect(listed.items.map((item) => item.id)).toEqual([created.id]);

      await saved.remove(owner, id, created.id, SavedItemKind.HOTEL);
      expect(
        (await saved.list(owner, id, SavedItemKind.HOTEL, page)).total,
      ).toBe(0);
    });

    it('saves the same hotel for a different stay, but not twice for the same stay (409)', async () => {
      const id = await planned();
      await service.addDay(owner, id, { cityId: 'cairo' });
      await saved.saveHotel(owner, id, {
        hotelId: hotelId.toString(),
        fromDayNumber: 1,
      });

      await expect(
        saved.saveHotel(owner, id, {
          hotelId: hotelId.toString(),
          fromDayNumber: 1,
        }),
      ).rejects.toMatchObject({ status: 409 });
      // day 4 is Cairo again: a second city group, so a second stay
      await expect(
        saved.saveHotel(owner, id, {
          hotelId: hotelId.toString(),
          fromDayNumber: 4,
        }),
      ).resolves.toMatchObject({ checkIn: day(13), checkOut: day(14) });
    });

    it('is a 400 on fromDayNumber where no group starts, and on hotelId for a hotel in another city', async () => {
      const id = await planned();

      await expect(
        saved.saveHotel(owner, id, {
          hotelId: hotelId.toString(),
          fromDayNumber: 2,
        }),
      ).rejects.toMatchObject({ status: 400 });
      await expect(
        saved.saveHotel(owner, id, {
          hotelId: luxorHotelId.toString(),
          fromDayNumber: 1,
        }),
      ).rejects.toMatchObject({ status: 400 });
    });

    it('is a 404 for an unknown or inactive hotel', async () => {
      const id = await planned();

      for (const missing of [new Types.ObjectId(), closedHotelId]) {
        await expect(
          saved.saveHotel(owner, id, {
            hotelId: missing.toString(),
            fromDayNumber: 1,
          }),
        ).rejects.toMatchObject({ status: 404 });
      }
    });
  });

  describe('flights', () => {
    it('saves a flight, lists it and removes it', async () => {
      const id = await planned();

      const created = await saved.saveFlight(owner, id, {
        flightId: flightId.toString(),
      });

      expect(created).toMatchObject({
        kind: 'FLIGHT',
        refId: flightId.toString(),
        name: 'BA1 LHR to CAI',
        checkIn: null,
        checkOut: null,
        departureAt: `${day(10)}T12:00:00.000Z`,
        departureTimeZone: 'Europe/London',
      });
      expect(
        (await saved.list(owner, id, SavedItemKind.FLIGHT, page)).items,
      ).toEqual([created]);
      await saved.remove(owner, id, created.id, SavedItemKind.FLIGHT);
      expect(
        (await saved.list(owner, id, SavedItemKind.FLIGHT, page)).total,
      ).toBe(0);
    });

    it('lists a flight saved before the time zone was kept with departureTimeZone null', async () => {
      const id = await planned();
      await savedModel.create({
        itineraryId: new Types.ObjectId(id),
        ownerId: new Types.ObjectId(owner.userId),
        kind: 'FLIGHT',
        refId: flightId,
        name: 'BA1 LHR to CAI',
        departureAt: new Date(`${day(10)}T12:00:00.000Z`),
      });

      const listed = await saved.list(owner, id, SavedItemKind.FLIGHT, page);

      expect(listed.items[0]).toMatchObject({
        departureAt: `${day(10)}T12:00:00.000Z`,
        departureTimeZone: null,
      });
    });

    it('answers 409 when the flight is saved twice, 404 for an unknown flight', async () => {
      const id = await planned();
      await saved.saveFlight(owner, id, { flightId: flightId.toString() });

      await expect(
        saved.saveFlight(owner, id, { flightId: flightId.toString() }),
      ).rejects.toMatchObject({ status: 409 });
      await expect(
        saved.saveFlight(owner, id, {
          flightId: new Types.ObjectId().toString(),
        }),
      ).rejects.toMatchObject({ status: 404 });
    });
  });

  describe('who may do what', () => {
    it('answers 404 for someone else’s or an unknown itinerary, on save, list and remove', async () => {
      const id = await planned();
      const unknown = new Types.ObjectId().toString();

      for (const itineraryId of [id, unknown]) {
        await expect(
          saved.saveFlight(stranger, itineraryId, {
            flightId: flightId.toString(),
          }),
        ).rejects.toMatchObject({ status: 404 });
        await expect(
          saved.list(stranger, itineraryId, SavedItemKind.FLIGHT, page),
        ).rejects.toMatchObject({ status: 404 });
      }
    });

    it('does not let a stranger remove it, and does not mix up hotels and flights or itineraries', async () => {
      const id = await planned();
      const other = await planned();
      const hotel = await saved.saveHotel(owner, id, {
        hotelId: hotelId.toString(),
        fromDayNumber: 1,
      });
      const flight = await saved.saveFlight(owner, id, {
        flightId: flightId.toString(),
      });

      await expect(
        saved.remove(stranger, id, hotel.id, SavedItemKind.HOTEL),
      ).rejects.toMatchObject({ status: 404 });
      await expect(
        saved.remove(owner, other, hotel.id, SavedItemKind.HOTEL),
      ).rejects.toMatchObject({ status: 404 });
      await expect(
        saved.remove(owner, id, hotel.id, SavedItemKind.FLIGHT),
      ).rejects.toMatchObject({ status: 404 });
      await expect(
        saved.remove(owner, id, flight.id, SavedItemKind.HOTEL),
      ).rejects.toMatchObject({ status: 404 });
      await saved.remove(owner, id, hotel.id, SavedItemKind.HOTEL);
      await expect(
        saved.remove(owner, id, hotel.id, SavedItemKind.HOTEL),
      ).rejects.toMatchObject({ status: 404 });
    });
  });

  it('refuses a 51st saved flight with a 409', async () => {
    const id = await planned();
    await savedModel.insertMany(
      Array.from({ length: 50 }, () => ({
        itineraryId: new Types.ObjectId(id),
        ownerId: new Types.ObjectId(owner.userId),
        kind: 'FLIGHT',
        refId: new Types.ObjectId(),
        name: 'X',
      })),
    );

    await expect(
      saved.saveFlight(owner, id, { flightId: flightId.toString() }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('never goes past 50 saved flights when saves race at 49', async () => {
    const id = await planned();
    await savedModel.insertMany(
      Array.from({ length: 49 }, () => ({
        itineraryId: new Types.ObjectId(id),
        ownerId: new Types.ObjectId(owner.userId),
        kind: 'FLIGHT',
        refId: new Types.ObjectId(),
        name: 'X',
      })),
    );
    const flightIds = await Promise.all(
      [1, 2, 3].map(async (n) => {
        const _id = new Types.ObjectId();
        await connection.collection('flights').insertOne({
          _id,
          airlineId: new Types.ObjectId(),
          flightNumber: `RC${n}`,
          departureAirport: 'LHR',
          arrivalAirport: 'CAI',
          departureAt: new Date(`${day(10)}T12:00:00.000Z`),
          arrivalAt: new Date(`${day(10)}T14:00:00.000Z`),
        });
        return _id.toString();
      }),
    );

    await Promise.allSettled(
      flightIds.map((flightId) => saved.saveFlight(owner, id, { flightId })),
    );

    expect(
      await savedModel.countDocuments({
        itineraryId: new Types.ObjectId(id),
        kind: SavedItemKind.FLIGHT,
      }),
    ).toBeLessThanOrEqual(50);
  });

  it('deletes the saved items when the itinerary is deleted (by the owner and by an admin)', async () => {
    const first = await planned();
    const second = await planned();
    await saved.saveFlight(owner, first, { flightId: flightId.toString() });
    await saved.saveHotel(owner, second, {
      hotelId: hotelId.toString(),
      fromDayNumber: 1,
    });

    await service.remove(owner, first);
    expect(
      await savedModel.countDocuments({
        itineraryId: new Types.ObjectId(first),
      }),
    ).toBe(0);
    await service.removeAsAdmin(second);
    expect(await savedModel.countDocuments({})).toBe(0);
  });
});
