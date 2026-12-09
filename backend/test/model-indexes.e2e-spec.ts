import { getConnectionToken, MongooseModule } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Connection } from 'mongoose';
import {
  ItinerarySavedItem,
  ItinerarySavedItemSchema,
} from '../src/itineraries/schemas/itinerary-saved-item.schema';

/**
 * Guards the shared setup (test/helpers/await-model-indexes.ts): a built test module already has its unique indexes,
 * so a duplicate-rejection test cannot race the background index build (develop CI, saved-hotels 409 vs 201).
 */
describe('model indexes in a built test module', () => {
  let mongo: MongoMemoryServer;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
  });

  afterAll(async () => {
    await mongo?.stop();
  });

  it('exist as soon as compile() returns', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        MongooseModule.forRoot(mongo.getUri()),
        MongooseModule.forFeature([
          { name: ItinerarySavedItem.name, schema: ItinerarySavedItemSchema },
        ]),
      ],
    }).compile();
    try {
      const connection = moduleRef.get<Connection>(getConnectionToken());
      const indexes = await connection.collection('itinerarySavedItems').indexes();
      expect(indexes.filter((index) => index.unique === true)).toHaveLength(1);
    } finally {
      await moduleRef.close();
    }
  });
});
