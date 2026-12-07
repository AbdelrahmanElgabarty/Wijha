import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { getConnectionToken, MongooseModule } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { hashSync } from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Connection, Types } from 'mongoose';
import request from 'supertest';
import { AuthModule } from '../src/auth/auth.module';
import { Role } from '../src/common';
import configuration from '../src/config/configuration';
import {
  EXCHANGE_RATE_PROVIDER,
  FetchedRates,
} from '../src/fx/exchange-rate-provider';
import { ItinerariesModule } from '../src/itineraries';
import { setupApp } from '../src/setup-app';
import {
  TEST_ACCESS_SECRET,
  TEST_REFRESH_SECRET,
} from './helpers/auth-test-app';

describe('saved hotels and flights (ITN-25, ITN-26) over HTTP (e2e)', () => {
  let app: INestApplication;
  let mongo: MongoMemoryServer;
  let connection: Connection;

  const PASSWORD = 'Passw0rdOK';
  const http = () => request(app.getHttpServer());
  const hotelId = new Types.ObjectId();
  const flightId = new Types.ObjectId();
  let alice: string;
  let bob: string;
  let itineraryId: string;

  async function loginAs(email: string) {
    await connection.collection('users').insertOne({
      name: 'Seeded',
      email,
      passwordHash: hashSync(PASSWORD, 4),
      role: Role.USER,
      status: 'ACTIVE',
      consentAcceptedAt: new Date(),
      preferredCurrency: 'USD',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const res = await http()
      .post('/api/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    const cookies = res.headers['set-cookie'] as unknown as string[];
    return cookies.map((c) => c.split(';')[0]).join('; ');
  }

  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET = TEST_ACCESS_SECRET;
    process.env.JWT_REFRESH_SECRET = TEST_REFRESH_SECRET;
    process.env.COOKIE_SECURE = 'false';
    mongo = await MongoMemoryServer.create();
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [configuration],
        }),
        MongooseModule.forRoot(mongo.getUri()),
        AuthModule,
        ItinerariesModule,
      ],
    })
      .overrideProvider(EXCHANGE_RATE_PROVIDER)
      .useValue({
        fetchLatest: (base: string): Promise<FetchedRates> =>
          Promise.resolve({
            base,
            rateDate: '2026-12-01',
            rates: { EGP: 48 },
          }),
      })
      .compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    connection = app.get<Connection>(getConnectionToken());
    await connection.model('User').init();
    await connection
      .collection('countries')
      .insertMany([{ code: 'EG', name: 'Egypt', currency: 'EGP' }]);
    await connection
      .collection('cities')
      .insertMany([{ city_id: 'cairo', name: 'Cairo', country_code: 'EG' }]);
    await connection.collection('hotels').insertOne({
      _id: hotelId,
      name: 'Nile Palace',
      nameKey: 'nile palace',
      address: '1 Test Street',
      cityId: 'cairo',
      countryCode: 'EG',
      description: 'Hotel.',
      photos: [],
      starRating: 4,
      amenities: [],
      cancellationTiers: [],
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await connection.collection('flights').insertOne({
      _id: flightId,
      airlineId: new Types.ObjectId(),
      flightNumber: 'BA1',
      departureAirport: 'LHR',
      arrivalAirport: 'CAI',
      departureAt: new Date('2030-03-01T12:00:00.000Z'),
      arrivalAt: new Date('2030-03-01T14:00:00.000Z'),
      departureTimeZone: 'Europe/London',
      arrivalTimeZone: 'Africa/Cairo',
    });
    alice = await loginAs('alice-saved@example.test');
    bob = await loginAs('bob-saved@example.test');
    const created = await http()
      .post('/api/itineraries')
      .set('Cookie', alice)
      .send({ title: 'Cairo', countryCodes: ['EG'], startDate: '2030-03-01' })
      .expect(201);
    itineraryId = (created.body as { id: string }).id;
    await http()
      .post(`/api/itineraries/${itineraryId}/days`)
      .set('Cookie', alice)
      .send({ cityId: 'cairo' })
      .expect(201);
  });

  afterAll(async () => {
    await app?.close();
    await mongo?.stop();
  });

  it('saves, lists and removes a hotel', async () => {
    const base = `/api/itineraries/${itineraryId}/saved-hotels`;
    const created = await http()
      .post(base)
      .set('Cookie', alice)
      .send({ hotelId: hotelId.toString(), fromDayNumber: 1 })
      .expect(201);
    expect(created.body).toMatchObject({
      kind: 'HOTEL',
      name: 'Nile Palace',
      checkIn: '2030-03-01',
      checkOut: '2030-03-02',
    });
    await http()
      .post(base)
      .set('Cookie', alice)
      .send({ hotelId: hotelId.toString(), fromDayNumber: 1 })
      .expect(409);

    const listed = await http().get(base).set('Cookie', alice).expect(200);
    expect((listed.body as { total: number }).total).toBe(1);

    const id = (created.body as { id: string }).id;
    await http().delete(`${base}/${id}`).set('Cookie', bob).expect(404);
    await http().delete(`${base}/${id}`).set('Cookie', alice).expect(204);
    await http().delete(`${base}/${id}`).set('Cookie', alice).expect(404);
  });

  it('saves, lists and removes a flight', async () => {
    const base = `/api/itineraries/${itineraryId}/saved-flights`;
    const created = await http()
      .post(base)
      .set('Cookie', alice)
      .send({ flightId: flightId.toString() })
      .expect(201);
    expect(created.body).toMatchObject({
      kind: 'FLIGHT',
      name: 'BA1 LHR to CAI',
      departureAt: '2030-03-01T12:00:00.000Z',
      departureTimeZone: 'Europe/London',
    });
    const listed = await http().get(base).set('Cookie', alice).expect(200);
    expect((listed.body as { total: number }).total).toBe(1);
    const id = (created.body as { id: string }).id;
    await http().delete(`${base}/${id}`).set('Cookie', alice).expect(204);
  });

  it('hides the itinerary from other users and rejects bad input', async () => {
    const base = `/api/itineraries/${itineraryId}`;
    await http()
      .post(`${base}/saved-flights`)
      .set('Cookie', bob)
      .send({ flightId: flightId.toString() })
      .expect(404);
    await http().get(`${base}/saved-hotels`).set('Cookie', bob).expect(404);
    await http()
      .post(`${base}/saved-hotels`)
      .set('Cookie', alice)
      .send({ hotelId: 'nope', fromDayNumber: 1 })
      .expect(400);
    await http()
      .post(`${base}/saved-flights`)
      .set('Cookie', alice)
      .send({ flightId: flightId.toString(), extra: true })
      .expect(400);
    await http().post(`${base}/saved-flights`).send({}).expect(401);
  });
});
