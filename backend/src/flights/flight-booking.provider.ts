import { ConflictException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { randomBytes } from 'node:crypto';
import { ClientSession, Connection, Model, Types } from 'mongoose';
import { BookingStatus, BookingType, FlightStatus, NotificationType } from '../common';
import { effectiveFlightStatus } from './utils/flight-status';
import { AirlinesService } from '../airlines';
import { FlightInventoryService } from './flight-inventory.service';
import { NotificationsService } from '../notifications';
import {
  BookingPolicies,
  BookingProvider,
  BookingStatusSnapshot,
} from '../payments/booking-provider.interface';
import { BookingProviderRegistry } from '../payments/booking-provider.registry';
import { UpcomingBookingsChecker, UpcomingBookingsRegistry } from '../users/upcoming-bookings';
import {
  FlightBooking,
  FlightBookingLean,
  getFlightBookingSegments,
} from './schemas/flight-booking.schema';
import { Flight } from './schemas/flight.schema';
import { loadFlightBookingEmailDetails } from './flight-email-details';

export interface FlightPayable {
  amountCents: number;
  currency: string;
  status: BookingStatus;
  holdExpiresAt: Date | null;
}

/** How many times a confirmation is retried when the generated reference collides. */
const BOOKING_REFERENCE_ATTEMPTS = 5;
const DUPLICATE_KEY_CODE = 11000;

/**
 * FLT-23: an opaque, upper-case flight booking reference. Uniqueness is guaranteed by the
 * sparse unique index on `bookingReference`, not by reading first (another confirmation can
 * be generating one at the same moment).
 */
export function generateBookingReference(): string {
  return `FLT-${randomBytes(8).toString('hex').toUpperCase()}`;
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    ((error as { code?: unknown }).code === DUPLICATE_KEY_CODE ||
      (error instanceof Error && error.message.includes('E11000')))
  );
}

type ConfirmationOutcome = {
  kind: 'CONFIRMED_NOW' | 'ALREADY' | 'REFUSED';
  booking: FlightBookingLean | null;
};

/**
 * Flights B's side of the booking-provider contract (docs/contracts.md section 7): what BookingLifecycle,
 * the hold-expiry sweep and Payments call. Every seat change happens in the same MongoDB transaction as
 * the status change, so a booking and its seat counters can never disagree.
 */
@Injectable()
export class FlightBookingProvider implements BookingProvider, UpcomingBookingsChecker, OnModuleInit {
  private readonly logger = new Logger(FlightBookingProvider.name);

  constructor(
    @InjectModel(FlightBooking.name)
    private readonly model: Model<FlightBooking>,
    @InjectModel(Flight.name)
    private readonly flights: Model<Flight>,
    @InjectConnection() private readonly connection: Connection,
    private readonly inventory: FlightInventoryService,
    private readonly notifications: NotificationsService,
    private readonly registry: BookingProviderRegistry,
    private readonly airlines: AirlinesService,
    private readonly upcomingBookings: UpcomingBookingsRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register(BookingType.FLIGHT, this);
    this.upcomingBookings.register(BookingType.FLIGHT, this);
  }

  /**
   * ACC-12: true when the user has a CONFIRMED booking with at least one leg that has not departed yet
   * (`departureAt >= now`, UTC instants). A round trip counts while ANY leg is still ahead; PENDING_PAYMENT,
   * CANCELLED, EXPIRED, COMPLETED and fully departed bookings do not. ONE aggregation, stopped at the first match:
   * it starts from the (userId, ...) index, reads only the flight ids of each booking (`segments.flightId`, or the
   * legacy top-level `flightId` when there are no segments) and joins them to the flights by `_id`. It never
   * catches a database error: the caller must see it and refuse the deactivation.
   */
  async hasUpcomingConfirmedBookings(userId: string, now: Date): Promise<boolean> {
    if (!Types.ObjectId.isValid(userId)) return false;
    const rows = await this.model.aggregate<{ _id: Types.ObjectId }>([
      { $match: { userId: new Types.ObjectId(userId), status: BookingStatus.CONFIRMED } },
      {
        $project: {
          flightIds: {
            $cond: [{ $gt: [{ $size: { $ifNull: ['$segments', []] } }, 0] }, '$segments.flightId', ['$flightId']],
          },
        },
      },
      { $lookup: { from: this.flights.collection.name, localField: 'flightIds', foreignField: '_id', as: 'legs' } },
      { $match: { 'legs.departureAt': { $gte: now } } },
      { $limit: 1 },
      { $project: { _id: 1 } },
    ]);
    return rows.length > 0;
  }

  /** FLT-21/PAY-01: expose the stored booking total through the documented payable shape. */
  async getPayable(id: string, userId: string): Promise<FlightPayable | null> {
    if (!Types.ObjectId.isValid(id) || !Types.ObjectId.isValid(userId)) {
      return null;
    }
    const booking = await this.model
      .findOne({
        _id: new Types.ObjectId(id),
        userId: new Types.ObjectId(userId),
      })
      .select('totalCents currency status holdExpiresAt flightId segments passengers')
      .lean<
        Pick<
          FlightBookingLean,
          | 'totalCents'
          | 'currency'
          | 'status'
          | 'holdExpiresAt'
          | 'flightId'
          | 'segments'
          | 'passengers'
        >
      >()
      .exec();
    if (!booking) return null;
    // Only a hold that is still waiting for payment can be blocked: a CONFIRMED booking on a flight
    // that has since left must stay readable (summary, itinerary link).
    if (booking.status === BookingStatus.PENDING_PAYMENT) {
      if (!booking.passengers?.length) {
        throw new ConflictException('This booking has no passenger details, so it cannot be paid');
      }
      await this.assertFlightsStillOpen(booking);
    }
    return {
      amountCents: booking.totalCents,
      currency: booking.currency,
      status: booking.status,
      holdExpiresAt: booking.holdExpiresAt ?? null,
    };
  }

  /** A held seat on a flight that departed (or was cancelled) in the meantime must not be paid for. */
  private async assertFlightsStillOpen(
    booking: Pick<FlightBookingLean, 'flightId' | 'segments'>,
  ): Promise<void> {
    const flightIds = booking.segments?.length
      ? booking.segments.map((segment) => segment.flightId)
      : [booking.flightId];
    const legs = await this.flights
      .find({ _id: { $in: flightIds } })
      .select('status departureAt')
      .lean<Pick<Flight, 'status' | 'departureAt'>[]>()
      .exec();
    const closed = legs.find(
      (leg) => effectiveFlightStatus(leg) !== FlightStatus.SCHEDULED,
    );
    if (closed) {
      throw new ConflictException(
        `This flight is no longer open for payment (it is ${effectiveFlightStatus(closed)})`,
      );
    }
  }

  async getStatus(id: string): Promise<BookingStatusSnapshot | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    const booking = await this.model
      .findById(id)
      .select('status holdExpiresAt')
      .lean<Pick<FlightBookingLean, 'status' | 'holdExpiresAt'>>()
      .exec();
    if (!booking) return null;
    return {
      status: booking.status,
      holdExpiresAt: booking.holdExpiresAt ?? null,
    };
  }

  /**
   * Set the status to `to` only if it is still `from`, and give the seats back in the SAME transaction:
   * EXPIRED returns held seats, CANCELLED returns booked seats. Returns false if the booking changed first.
   */
  async applyStatus(
    id: string,
    from: BookingStatus,
    to: BookingStatus,
  ): Promise<boolean> {
    if (!Types.ObjectId.isValid(id)) return false;

    let applied = false;
    await this.connection.transaction(async (session) => {
      applied = false; // a retried transaction starts again from scratch
      // Without { new: true } this returns the booking as it was just before the update.
      const before = await this.model
        .findOneAndUpdate(
          { _id: id, status: from },
          // FLT-27: a change still waiting for its payment or refund ends with the booking.
          { $set: { status: to }, $unset: { holdExpiresAt: '', pendingChange: '' } },
          { session },
        )
        .lean<FlightBookingLean>()
        .exec();
      if (!before) return;

      if (before.pendingChange) {
        const held = before.pendingChange.segment;
        await this.inventory.releaseHeldSeats(held.flightId, held.cabinClass, held.seats, session);
      }

      if (
        to === BookingStatus.EXPIRED ||
        to === BookingStatus.CANCELLED
      ) {
        for (const segment of getFlightBookingSegments(before)) {
          if (to === BookingStatus.EXPIRED) {
            await this.inventory.releaseHeldSeats(
              segment.flightId,
              segment.cabinClass,
              segment.seats,
              session,
            );
          } else {
            await this.inventory.returnBookedSeats(
              segment.flightId,
              segment.cabinClass,
              segment.seats,
              session,
            );
          }
        }
      }
      applied = true;
    });
    return applied;
  }

  /** FLT-27 (BookingProvider): the fare difference was paid; see `applyPendingChange`. */
  applyPaidChange(id: string, changeId: string, paymentRef: string): Promise<boolean> {
    return this.applyPendingChange(id, changeId, paymentRef);
  }

  /**
   * FLT-27: move the booking to the replacement of its pending change `changeId`, in ONE transaction:
   * the booking is updated only while it is CONFIRMED with that change pending, the replacement's held
   * seats become booked and the old flight's booked seats are returned. Seats chosen on the old flight
   * do not carry over (FLT-28). True when the change is applied afterwards, including when it already
   * was (a repeated webhook); false, changing nothing, when that change is no longer pending.
   * `paymentRef` is only logged: the booking keeps its original payment reference.
   */
  async applyPendingChange(id: string, changeId: string, paymentRef?: string): Promise<boolean> {
    if (!Types.ObjectId.isValid(id)) return false;
    let applied = false;
    let closed = false;
    await this.connection.transaction(async (session) => {
      applied = false;
      closed = false;
      // The airline may have cancelled the replacement (FLT-06 only cancels bookings ON that flight) or
      // the old flight may have left while the payment was waiting: then the change is released instead,
      // and a paid difference goes back through the caller (onFlightChangePaid refunds it).
      const current = await this.model
        .findOne({ _id: id, status: BookingStatus.CONFIRMED, 'pendingChange.changeId': changeId })
        .session(session)
        .lean<FlightBookingLean>()
        .exec();
      if (!current?.pendingChange) return;
      if (!(await this.changeFlightsOpen(current, session))) {
        closed = await this.releaseInSession(id, changeId, session);
        return;
      }
      const before = await this.model
        .findOneAndUpdate(
          { _id: id, status: BookingStatus.CONFIRMED, 'pendingChange.changeId': changeId },
          [
            {
              $set: {
                flightId: '$pendingChange.segment.flightId',
                airlineId: '$pendingChange.segment.airlineId',
                segments: ['$pendingChange.segment'],
                farePerPassengerCents: '$pendingChange.segment.farePerPassengerCents',
                infantFareCents: '$pendingChange.segment.infantFareCents',
                childFareCents: '$pendingChange.segment.childFareCents',
                totalCents: '$pendingChange.newTotalCents',
                appliedChangeIds: { $concatArrays: [{ $ifNull: ['$appliedChangeIds', []] }, [changeId]] },
              },
            },
            { $unset: ['pendingChange', 'seatSelections'] },
          ],
          { session },
        )
        .lean<FlightBookingLean>()
        .exec();
      if (!before?.pendingChange) return;
      const [old] = getFlightBookingSegments(before);
      const next = before.pendingChange.segment;
      await this.inventory.confirmHeldSeats(next.flightId, next.cabinClass, next.seats, session);
      if (old) await this.inventory.returnBookedSeats(old.flightId, old.cabinClass, old.seats, session);
      applied = true;
    });
    if (applied) return true;
    if (closed) {
      this.logger.warn(`Flight change ${changeId} of booking ${id} was released: a flight is no longer scheduled`);
      return false;
    }
    const already = await this.model.exists({ _id: id, appliedChangeIds: changeId }).exec();
    if (already && paymentRef) {
      this.logger.log(`Flight change ${changeId} of booking ${id} was already applied (payment ${paymentRef})`);
    }
    return already !== null;
  }

  /**
   * FLT-27: drop the booking's pending change `changeId` and give its held replacement seats back, in
   * one transaction. False when that change is no longer pending (already applied or released).
   */
  async releasePendingChange(id: string, changeId: string): Promise<boolean> {
    let released = false;
    await this.connection.transaction(async (session) => {
      released = await this.releaseInSession(id, changeId, session);
    });
    return released;
  }

  /**
   * FLT-27: true while both the booked flight and the replacement of the pending change `changeId` are
   * still scheduled and have not left. False when that change is no longer pending.
   */
  async pendingChangeOpen(id: string, changeId: string): Promise<boolean> {
    if (!Types.ObjectId.isValid(id)) return false;
    const booking = await this.model
      .findOne({ _id: id, status: BookingStatus.CONFIRMED, 'pendingChange.changeId': changeId })
      .lean<FlightBookingLean>()
      .exec();
    return !!booking?.pendingChange && (await this.changeFlightsOpen(booking));
  }

  private async changeFlightsOpen(booking: FlightBookingLean, session?: ClientSession): Promise<boolean> {
    if (!booking.pendingChange) return false;
    const [old] = getFlightBookingSegments(booking);
    const ids = [booking.pendingChange.segment.flightId, ...(old ? [old.flightId] : [])];
    const legs = await this.flights
      .find({ _id: { $in: ids } })
      .select('status departureAt')
      .session(session ?? null)
      .lean<Pick<Flight, 'status' | 'departureAt'>[]>()
      .exec();
    return legs.length === new Set(ids.map(String)).size && legs.every((leg) => effectiveFlightStatus(leg) === FlightStatus.SCHEDULED);
  }

  private async releaseInSession(id: string, changeId: string, session: ClientSession): Promise<boolean> {
    const before = await this.model
      .findOneAndUpdate({ _id: id, 'pendingChange.changeId': changeId }, { $unset: { pendingChange: '' } }, { session })
      .lean<FlightBookingLean>()
      .exec();
    if (!before?.pendingChange) return false;
    const held = before.pendingChange.segment;
    await this.inventory.releaseHeldSeats(held.flightId, held.cabinClass, held.seats, session);
    return true;
  }

  /**
   * Payment succeeded: PENDING_PAYMENT -> CONFIRMED with the payment reference and a unique booking
   * reference, held seats become booked seats, all in one transaction (FLT-23). Idempotent:
   * confirming an already confirmed booking with the SAME reference is a successful no-op (the
   * webhook and the late-paid expiry path can both arrive) and never changes the reference, the
   * inventory or the notification count. A different payment reference never reconfirms it.
   * False if the booking does not exist or is no longer waiting for payment.
   */
  async markConfirmed(id: string, paymentRef: string): Promise<boolean> {
    if (!Types.ObjectId.isValid(id)) return false;

    const outcome = await this.confirmWithUniqueReference(id, paymentRef);

    if (outcome.kind === 'CONFIRMED_NOW' && outcome.booking) {
      // After the commit, and never throws: telling the traveler must not undo a confirmed booking.
      // The confirmed booking is read again for the email details: `outcome.booking` is the version before the update.
      const confirmed = await this.model
        .findById(id)
        .lean<FlightBookingLean>()
        .exec()
        .catch(() => null);
      await this.notifications.notify({
        userId: outcome.booking.userId.toString(),
        type: NotificationType.BOOKING_CONFIRMED,
        title: 'Flight booking confirmed',
        message:
          'Your payment was received and your flight booking is confirmed.',
        link: `/bookings/flights/${id}`,
        details: confirmed
          ? await loadFlightBookingEmailDetails(this.flights, confirmed)
          : undefined,
      });
    }
    return outcome.kind !== 'REFUSED';
  }

  /**
   * One transaction confirms the booking and assigns its reference. If the sparse unique index
   * rejects a freshly generated reference, the whole transaction rolls back and a new reference is
   * tried, so a collision can never leave a booking confirmed without its seat conversion.
   */
  private async confirmWithUniqueReference(
    id: string,
    paymentRef: string,
  ): Promise<ConfirmationOutcome> {
    for (let attempt = 1; ; attempt++) {
      // A holder object (not loose variables) because the callback below may run more than once.
      const outcome: ConfirmationOutcome = { kind: 'REFUSED', booking: null };
      try {
        await this.connection.transaction(async (session) => {
          outcome.kind = 'REFUSED';
          outcome.booking = null;
          const before = await this.model
            .findOneAndUpdate(
              { _id: id, status: BookingStatus.PENDING_PAYMENT },
              {
                $set: {
                  status: BookingStatus.CONFIRMED,
                  paymentRef,
                  bookingReference: generateBookingReference(),
                },
                $unset: { holdExpiresAt: '' },
              },
              { session },
            )
            .lean<FlightBookingLean>()
            .exec();

          if (before) {
            for (const segment of getFlightBookingSegments(before)) {
              await this.inventory.confirmHeldSeats(
                segment.flightId,
                segment.cabinClass,
                segment.seats,
                session,
              );
            }
            outcome.booking = before;
            outcome.kind = 'CONFIRMED_NOW';
            return;
          }

          const existing = await this.model
            .findById(id)
            .session(session)
            .select('status paymentRef')
            .lean<Pick<FlightBookingLean, 'status' | 'paymentRef'>>()
            .exec();
          if (
            existing?.status === BookingStatus.CONFIRMED &&
            existing.paymentRef === paymentRef
          ) {
            outcome.kind = 'ALREADY';
          }
        });
        return outcome;
      } catch (error) {
        if (
          !isDuplicateKeyError(error) ||
          attempt >= BOOKING_REFERENCE_ATTEMPTS
        ) {
          throw error;
        }
      }
    }
  }

  /**
   * PAY-02: this booking's owner plus its airline's cancellation tiers and baggage policy,
   * fetched through Airlines' own exported getters (FLT-09/FLT-08) — Payments never reads
   * airline data directly.
   */
  async getPolicies(id: string): Promise<BookingPolicies | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    const booking = await this.model
      .findById(id)
      .select('userId airlineId')
      .lean<Pick<FlightBookingLean, 'userId' | 'airlineId'>>()
      .exec();
    if (!booking) return null;

    const airlineId = booking.airlineId.toString();
    const [cancellationTiers, baggagePolicy] = await Promise.all([
      this.airlines.getCancellationTiers(airlineId),
      this.airlines.getBaggagePolicy(airlineId),
    ]);
    return {
      ownerId: booking.userId.toString(),
      cancellationTiers,
      baggagePolicy,
    };
  }

  async findExpiredHolds(
    now: Date,
    limit: number,
    afterId?: string,
  ): Promise<string[]> {
    if (afterId !== undefined && !Types.ObjectId.isValid(afterId)) return [];
    const rows = await this.model
      .find({
        status: BookingStatus.PENDING_PAYMENT,
        holdExpiresAt: { $lte: now },
        ...(afterId ? { _id: { $gt: new Types.ObjectId(afterId) } } : {}),
      })
      .sort({ _id: 1 })
      .limit(limit)
      .select('_id')
      .lean<{ _id: Types.ObjectId }[]>()
      .exec();
    return rows.map((row) => row._id.toString());
  }
}
