import mongoose, { Connection, Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { BookingStatus } from '../common';
import { FlightBookingsService } from './flight-bookings.service';
import { FlightBookingGroup } from './dto/my-flight-bookings-query.dto';

jest.setTimeout(120000);

/** The "my flight bookings" groups, asked of a real MongoDB: cancelled, expired and lapsed holds are never upcoming. */
describe('flight booking groups (real MongoDB)', () => {
  let mongo: MongoMemoryServer;
  let db: Connection;
  const now = new Date('2026-12-11T12:00:00.000Z');
  const future = new Date('2026-12-17T07:00:00.000Z');
  const past = new Date('2026-12-01T07:00:00.000Z');
  const flightId = new Types.ObjectId();
  const pastFlightId = new Types.ObjectId();

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    db = await mongoose.createConnection(mongo.getUri()).asPromise();
    await db.collection('flights').insertMany([
      { _id: flightId, departureAt: future },
      { _id: pastFlightId, departureAt: past },
    ]);
  });
  afterAll(async () => {
    await db.close();
    await mongo.stop();
  });

  const groupOf = async (booking: Record<string, unknown>) => {
    const bookings = db.collection('flightbookings');
    await bookings.deleteMany({});
    await bookings.insertOne({ flightId, ...booking });
    const service = Object.create(FlightBookingsService.prototype) as {
      bookingGroupStages(at: Date): mongoose.PipelineStage[];
      flights: { collection: { name: string } };
    };
    service.flights = { collection: { name: 'flights' } };
    const rows = await bookings
      .aggregate<{ group: FlightBookingGroup }>(service.bookingGroupStages(now))
      .toArray();
    return rows[0].group;
  };

  it('a confirmed booking for a future flight is upcoming', async () => {
    expect(await groupOf({ status: BookingStatus.CONFIRMED })).toBe(
      FlightBookingGroup.UPCOMING,
    );
  });

  it('a confirmed booking for a flight that has left is past', async () => {
    expect(
      await groupOf({
        status: BookingStatus.CONFIRMED,
        flightId: pastFlightId,
      }),
    ).toBe(FlightBookingGroup.PAST);
  });

  it('an unpaid booking with a live hold is upcoming, so it can still be paid', async () => {
    const holdExpiresAt = new Date(now.getTime() + 5 * 60_000);
    expect(
      await groupOf({ status: BookingStatus.PENDING_PAYMENT, holdExpiresAt }),
    ).toBe(FlightBookingGroup.UPCOMING);
  });

  it('a cancelled booking is cancelled', async () => {
    expect(await groupOf({ status: BookingStatus.CANCELLED })).toBe(
      FlightBookingGroup.CANCELLED,
    );
  });

  it('an expired booking is cancelled, not upcoming', async () => {
    expect(await groupOf({ status: BookingStatus.EXPIRED })).toBe(
      FlightBookingGroup.CANCELLED,
    );
  });

  it('an unpaid booking whose hold has lapsed is cancelled, even before the sweep marks it expired', async () => {
    const holdExpiresAt = new Date(now.getTime() - 60_000);
    expect(
      await groupOf({ status: BookingStatus.PENDING_PAYMENT, holdExpiresAt }),
    ).toBe(FlightBookingGroup.CANCELLED);
  });

  it('an unpaid booking with no hold time is cancelled', async () => {
    expect(await groupOf({ status: BookingStatus.PENDING_PAYMENT })).toBe(
      FlightBookingGroup.CANCELLED,
    );
  });
});
