import {
  BadRequestException,
  ConflictException,
  HttpException,
  InternalServerErrorException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ClientSession, Connection, Model, PipelineStage, Types } from 'mongoose';
import {
  assertHoldAllowed,
  AuthenticatedUser,
  BookingStatus,
  BookingType,
  CabinClass,
  DEFAULT_PAGE,
  DEFAULT_PAGE_SIZE,
  FlightStatus,
  HOLD_MINUTES,
  isCalendarDate,
  NotificationType,
  PaginatedResponse,
  PassengerType,
  PLATFORM_CURRENCY,
  Role,
  toPaginated,
} from '../common';
import {
  assertOwner,
  bookingVisibilityFilter,
} from '../common/ownership';
import { AirlinesService } from '../airlines';
import { cancellationRefundDetail, NotificationsService } from '../notifications';
import { loadFlightBookingEmailDetails } from './flight-email-details';
import {
  BookingLifecycle,
  CancellationTier,
  RefundCalculator,
} from '../payments';
import { RefundsService, RefundSummary } from '../refunds';
import { changeRefundKey } from '../refunds/schemas/refund.schema';
import { PaymentsService } from '../payments/payments.service';
import { randomUUID } from 'node:crypto';
import { FlightInventoryService } from './flight-inventory.service';
import {
  FlightBookingRefundDto,
  FlightBookingSummaryResponseDto,
  FlightFareChangeDto,
  FlightBookingSummarySegmentDto,
} from './dto/flight-booking-summary-response.dto';
import {
  FlightBookingCancelResponseDto,
  FlightCancellationTierDto,
} from './dto/flight-booking-cancel-response.dto';
import { CancelFlightBookingDto } from './dto/cancel-flight-booking.dto';
import { ChangeFlightBookingDto, FlightChangeOutcome, FlightChangeResponseDto } from './dto/change-flight-booking.dto';
import {
  daysBeforeDeparture,
  selectCancellationTier,
} from './utils/cancellation-refund';
import {
  fareDifferenceCents,
  replacementTotalCents,
} from './utils/flight-change';
import {
  FlightBookingListRowDto,
  FlightBookingListRowSource,
  toFlightBookingListRow,
} from './dto/flight-booking-list-row.dto';
import {
  FlightBookingGroup,
  MyFlightBookingsQueryDto,
} from './dto/my-flight-bookings-query.dto';
import {
  FlightBookingResponseDto,
  toBookingPassengerResponse,
  toFlightBookingSegmentResponse,
  toFlightBookingResponse,
} from './dto/flight-booking-response.dto';
import { CreateFlightBookingDto } from './dto/create-flight-booking.dto';
import { FlightBookingProvider } from './flight-booking.provider';
import {
  FlightETicketFile,
  FlightETicketService,
} from './flight-eticket.service';
import {
  BookingPassenger,
  FlightBooking,
  FlightBookingLean,
  FlightBookingSegment,
  FlightPendingChange,
  getFlightBookingSegments,
} from './schemas/flight-booking.schema';
import { Flight, FlightLean } from './schemas/flight.schema';
import { toFlightResponse } from './dto/flight-response.dto';
import {
  bookingTotalCents,
  childFareCents,
  childFareRuleOf,
  infantFareCents,
  PassengerCountsInput,
  seatsNeeded,
} from './utils/booking-price';
import { PdfTheme } from '../pdf/pdf-design';

/** GEN-11: how many CONFIRMED bookings the completion sweep checks from one page at a time. */
const FLIGHT_COMPLETION_BATCH_SIZE = 100;

function inputError(field: string, message: string): BadRequestException {
  return new BadRequestException({
    message: 'Validation failed',
    details: [{ field, message }],
  });
}

function passengerTypeFor(
  dateOfBirth: string,
  departureLocalDate: string,
  passengerIndex: number,
): PassengerType {
  const field = `passengers.${passengerIndex}.dateOfBirth`;
  if (!isCalendarDate(dateOfBirth)) {
    throw inputError(field, 'dateOfBirth must be a valid calendar date');
  }
  if (!isCalendarDate(departureLocalDate)) {
    throw new InternalServerErrorException(
      'The flight has an invalid local departure date',
    );
  }
  if (dateOfBirth > departureLocalDate) {
    throw inputError(field, 'dateOfBirth must be on or before departure');
  }

  const [birthYear, birthMonth, birthDay] = dateOfBirth.split('-').map(Number);
  const [departureYear, departureMonth, departureDay] = departureLocalDate
    .split('-')
    .map(Number);
  const age =
    departureYear -
    birthYear -
    (departureMonth < birthMonth ||
    (departureMonth === birthMonth && departureDay < birthDay)
      ? 1
      : 0);

  if (age < 2) return PassengerType.INFANT;
  if (age < 12) return PassengerType.CHILD;
  return PassengerType.ADULT;
}

/** FLT-27: a checked change and its price, before anything is written. */
interface ChangePlan {
  segment: FlightBookingSegment;
  replacement: FlightLean;
  newTotalCents: number;
  differenceCents: number;
}

interface RequestedSegment {
  flightId: string;
  cabinClass: CabinClass;
}

interface PreparedSegment {
  flight: FlightLean;
  cabinClass: CabinClass;
  baggageFeeCents: number;
}

/** Everything FLT-26 needs to preview or confirm a cancellation at one point in time. */
interface CancellationContext {
  booking: FlightBookingLean;
  outbound: FlightBookingSegment;
  flight: FlightLean;
  daysBefore: number;
  refundAmountCents: number;
  appliedTier: CancellationTier | null;
}

/** Stored on the PAY-03 refund row so the traveler and support can see why it was issued. */
const CANCELLATION_REFUND_REASON = 'Flight booking cancelled by traveler';

@Injectable()
export class FlightBookingsService {
  private readonly logger = new Logger(FlightBookingsService.name);

  constructor(
    @InjectModel(FlightBooking.name)
    private readonly model: Model<FlightBooking>,
    @InjectModel(Flight.name)
    private readonly flights: Model<Flight>,
    @InjectConnection() private readonly connection: Connection,
    private readonly inventory: FlightInventoryService,
    private readonly airlines: AirlinesService,
    private readonly bookingProvider: FlightBookingProvider,
    private readonly bookingLifecycle: BookingLifecycle,
    private readonly etickets: FlightETicketService,
    private readonly refunds: RefundsService,
    private readonly notifications: NotificationsService,
    private readonly payments: PaymentsService,
  ) {}

  /** FLT-19: derive passenger types from date of birth and create the pending booking with baggage details. */
  async create(
    user: AuthenticatedUser,
    dto: CreateFlightBookingDto,
    now: Date = new Date(),
  ): Promise<FlightBookingResponseDto> {
    const requestedSegments = this.requestedSegments(dto);
    const flights = await Promise.all(
      requestedSegments.map((segment) =>
        this.inventory.loadBookableFlight(segment.flightId, now),
      ),
    );
    if (flights.length === 2) {
      const [outbound, returning] = flights;
      if (
        outbound.departureAirport !== returning.arrivalAirport ||
        outbound.arrivalAirport !== returning.departureAirport
      ) {
        throw inputError(
          'segments.1.flightId',
          'return flight must reverse the outbound route',
        );
      }
      if (returning.departureAt.getTime() <= outbound.arrivalAt.getTime()) {
        throw inputError(
          'segments.1.flightId',
          'return flight must depart after the outbound flight arrives',
        );
      }
    }

    const outbound = flights[0];
    const passengerTypes = dto.passengers.map((passenger, index) =>
      passengerTypeFor(
        passenger.dateOfBirth,
        outbound.departureLocalDate,
        index,
      ),
    );
    const passengerCounts: PassengerCountsInput = {
      adults: passengerTypes.filter((type) => type === PassengerType.ADULT)
        .length,
      children: passengerTypes.filter((type) => type === PassengerType.CHILD)
        .length,
      infants: passengerTypes.filter((type) => type === PassengerType.INFANT)
        .length,
    };
    if (passengerCounts.adults === 0) {
      throw inputError(
        'passengers',
        'at least one passenger aged 12 or older is required',
      );
    }
    if (passengerCounts.infants > passengerCounts.adults) {
      throw inputError(
        'passengers',
        'infants must not be more than adults (at most one infant per adult)',
      );
    }

    const hasExtraBags = dto.passengers.some(
      (passenger) => (passenger.extraBags?.length ?? 0) > 0,
    );
    const baggagePolicies = hasExtraBags
      ? await Promise.all(
          flights.map((flight) =>
            this.airlines.getBaggagePolicy(flight.airlineId.toString()),
          ),
        )
      : flights.map(() => null);
    if (hasExtraBags && baggagePolicies.some((policy) => policy === null)) {
      throw inputError(
        'passengers',
        'extra baggage must be available for every flight segment',
      );
    }

    const passengers: BookingPassenger[] = dto.passengers.map(
      (passenger, index) => {
        const extraBags = passenger.extraBags ?? [];
        let baggageFeeCents = 0;
        baggagePolicies.forEach((policy) => {
          if (!policy) return;
          if (extraBags.length > policy.maxExtraBags) {
            throw inputError(
              `passengers.${index}.extraBags`,
              `no more than ${policy.maxExtraBags} extra bags may be added per passenger on each flight segment`,
            );
          }
          baggageFeeCents +=
            extraBags.length * policy.extraBagPriceCents;
        });
        if (!Number.isSafeInteger(baggageFeeCents)) {
          throw inputError(
            `passengers.${index}.extraBags`,
            'the baggage fee exceeds the supported amount',
          );
        }
        return {
          fullName: passenger.fullName,
          dateOfBirth: passenger.dateOfBirth,
          passportOrIdNumber: passenger.passportOrIdNumber,
          passengerType: passengerTypes[index],
          extraBags,
          baggageFeeCents,
        };
      },
    );
    const baggageFeeCents = passengers.reduce(
      (total, passenger) => total + passenger.baggageFeeCents,
      0,
    );
    if (!Number.isSafeInteger(baggageFeeCents)) {
      throw inputError(
        'passengers',
        'the baggage fee exceeds the supported amount',
      );
    }

    const segments: PreparedSegment[] = flights.map((flight, index) => ({
      flight,
      cabinClass: requestedSegments[index].cabinClass,
      baggageFeeCents: passengers.reduce(
        (total, passenger) =>
          total +
          passenger.extraBags.length *
            (baggagePolicies[index]?.extraBagPriceCents ?? 0),
        0,
      ),
    }));
    return this.createPendingBooking(
      user,
      segments,
      passengerCounts,
      passengers,
      now,
    );
  }

  private requestedSegments(dto: CreateFlightBookingDto): RequestedSegment[] {
    if (dto.segments !== undefined) {
      if (dto.flightId !== undefined || dto.cabinClass !== undefined) {
        throw inputError(
          'segments',
          'use either segments or the one-way flightId and cabinClass fields',
        );
      }
      if (dto.segments.length !== 2) {
        throw inputError(
          'segments',
          'a round-trip booking must contain outbound and return legs',
        );
      }
      return dto.segments;
    }

    if (dto.flightId === undefined || dto.cabinClass === undefined) {
      throw inputError(
        'flightId',
        'provide flightId and cabinClass for a one-way booking, or two segments for a round trip',
      );
    }
    return [{ flightId: dto.flightId, cabinClass: dto.cabinClass }];
  }

  /**
   * FLT-25: the traveler's own bookings, grouped UPCOMING / PAST / CANCELLED and paginated.
   *
   * Ownership is part of the database query: the shared visibility helper is narrowed to role USER,
   * so no caller can widen "my bookings" to an admin/moderator view by passing an id. The group is
   * computed in MongoDB from the outbound segment's flight `departureAt` (one `$lookup`), so skip,
   * limit and the total are correct without loading the whole collection into memory. Rows are
   * newest first (`createdAt`, then `_id`) so pages are deterministic and stable.
   * `now` is a parameter only so tests can fix the clock.
   */
  async listMine(
    user: AuthenticatedUser,
    query: MyFlightBookingsQueryDto,
    now: Date = new Date(),
  ): Promise<PaginatedResponse<FlightBookingListRowDto>> {
    const page = query.page ?? DEFAULT_PAGE;
    const limit = query.limit ?? DEFAULT_PAGE_SIZE;
    const filter = this.myBookingsFilter(user);

    const pageStages: PipelineStage[] = [
      { $match: filter },
      // Newest first; `_id` breaks ties so a row never shows on two pages.
      { $sort: { createdAt: -1, _id: -1 } },
    ];
    if (query.group) {
      // Filtering needs the computed group, so it must happen before skip/limit.
      pageStages.push(
        ...this.bookingGroupStages(now),
        { $match: { group: query.group } },
      );
    }
    pageStages.push({ $skip: (page - 1) * limit }, { $limit: limit });
    if (!query.group) {
      // Without a filter the group only labels the page rows, so it is computed after the limit.
      pageStages.push(...this.bookingGroupStages(now));
    }
    pageStages.push({
      $project: {
        outboundFlight: 0,
        outboundFlightId: 0,
        outboundDepartureAt: 0,
      },
    });

    const [rows, total] = await Promise.all([
      this.model.aggregate<FlightBookingListRowSource>(pageStages),
      this.countMyBookings(filter, query.group, now),
    ]);

    const flightIds = new Set<string>();
    for (const row of rows) {
      for (const segment of getFlightBookingSegments(row)) {
        flightIds.add(segment.flightId.toString());
      }
    }
    const flightDocs = flightIds.size
      ? await this.flights
          .find({
            _id: { $in: [...flightIds].map((id) => new Types.ObjectId(id)) },
          })
          .lean<FlightLean[]>()
          .exec()
      : [];
    const flightsById = new Map(
      flightDocs.map((flight) => [flight._id.toString(), flight]),
    );

    // A cancellation records what it owes; with no refund on record that amount can still be retried.
    const refundDue = new Map<string, number>();
    for (const row of rows) {
      const owed = row.cancellationRefundCents ?? 0;
      if (row.status !== BookingStatus.CANCELLED || owed <= 0) continue;
      if (!(await this.refunds.getLatestForBooking(BookingType.FLIGHT, row._id.toString()))) {
        refundDue.set(row._id.toString(), owed);
      }
    }

    const items = rows.map((row) => {
      const segments: FlightBookingSummarySegmentDto[] =
        getFlightBookingSegments(row).map((segment) => {
          const flight = flightsById.get(segment.flightId.toString());
          if (!flight) {
            throw new NotFoundException('A booked flight segment was not found');
          }
          return {
            ...toFlightBookingSegmentResponse(segment),
            flight: toFlightResponse(flight, now),
          };
        });
      const [outbound] = segments;
      if (!outbound) {
        throw new InternalServerErrorException(
          'The flight booking has no outbound segment',
        );
      }
      const due = refundDue.get(row._id.toString());
      return {
        ...toFlightBookingListRow(row, segments, outbound.flight),
        ...(due ? { refundDueCents: due } : {}),
      };
    });

    return toPaginated(items, total, page, limit);
  }

  /**
   * "My bookings" is owner-only. A USER's shared visibility filter is their own `userId`; any other
   * role would match broader data, so it is matched to nothing here as well as by the route's
   * `@Roles(Role.USER)`. Aggregation pipelines bypass Mongoose casting, so the id is cast explicitly.
   */
  private myBookingsFilter(user: AuthenticatedUser): Record<string, unknown> {
    const scope = bookingVisibilityFilter(user);
    if (user.role !== Role.USER || typeof scope.userId !== 'string') {
      return { _id: { $in: [] } };
    }
    return { userId: new Types.ObjectId(scope.userId) };
  }

  /**
   * The stages that derive each booking's group from the outbound segment's flight. `segments` is
   * optional on legacy one-way records, so the top-level `flightId` is the fallback. The departure
   * date is read from the flight document; the booking itself stores no departure date.
   */
  private bookingGroupStages(now: Date): PipelineStage[] {
    return [
      {
        $addFields: {
          outboundFlightId: {
            $ifNull: [{ $arrayElemAt: ['$segments.flightId', 0] }, '$flightId'],
          },
        },
      },
      {
        $lookup: {
          from: this.flights.collection.name,
          let: { outboundFlightId: '$outboundFlightId' },
          pipeline: [
            { $match: { $expr: { $eq: ['$_id', '$$outboundFlightId'] } } },
            { $project: { departureAt: 1 } },
          ],
          as: 'outboundFlight',
        },
      },
      {
        $addFields: {
          outboundDepartureAt: {
            $arrayElemAt: ['$outboundFlight.departureAt', 0],
          },
        },
      },
      {
        $addFields: {
          group: {
            $switch: {
              branches: [
                {
                  // Cancelled and expired bookings, and an unpaid hold that has lapsed (the lifecycle sweep may
                  // not have marked it EXPIRED yet), can no longer be used: they are never "upcoming".
                  case: {
                    $or: [
                      {
                        $in: [
                          '$status',
                          [BookingStatus.CANCELLED, BookingStatus.EXPIRED],
                        ],
                      },
                      {
                        $and: [
                          { $eq: ['$status', BookingStatus.PENDING_PAYMENT] },
                          {
                            $not: [{ $gt: [{ $ifNull: ['$holdExpiresAt', null] }, now] }],
                          },
                        ],
                      },
                    ],
                  },
                  then: FlightBookingGroup.CANCELLED,
                },
                {
                  case: { $gt: ['$outboundDepartureAt', now] },
                  then: FlightBookingGroup.UPCOMING,
                },
              ],
              default: FlightBookingGroup.PAST,
            },
          },
        },
      },
    ];
  }

  /** The total after the optional group filter, without counting rows in the application. */
  private async countMyBookings(
    filter: Record<string, unknown>,
    group: FlightBookingGroup | undefined,
    now: Date,
  ): Promise<number> {
    if (!group) return this.model.countDocuments(filter).exec();
    const rows = await this.model.aggregate<{ count: number }>([
      { $match: filter },
      ...this.bookingGroupStages(now),
      { $match: { group } },
      { $count: 'count' },
    ]);
    return rows[0]?.count ?? 0;
  }

  /**
   * FLT-21/FLT-23: show the booking only to its owner, resolving an overdue hold first. While the booking
   * waits for payment the response is the unchanged pending summary; once it is confirmed the same shape is
   * returned with the booking reference, status CONFIRMED and a null hold expiry. Another owner and an
   * unknown id both answer 404. A completed, cancelled or expired booking is shown too (m2), with its refund,
   * so the BOOKING_CANCELLED notification link opens it; only a stale read (status changed meanwhile) is a 409.
   */
  async getSummary(
    user: AuthenticatedUser,
    id: string,
    now: Date = new Date(),
  ): Promise<FlightBookingSummaryResponseDto> {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Flight booking not found');
    }
    const userId = new Types.ObjectId(user.userId);
    const ownerFilter = { _id: new Types.ObjectId(id), userId };
    const owned = await this.model
      .findOne(ownerFilter)
      .lean<FlightBookingLean>()
      .exec();
    if (!owned) throw new NotFoundException('Flight booking not found');

    await this.bookingLifecycle.expireIfDue(BookingType.FLIGHT, id, now);

    const booking = await this.model
      .findOne(ownerFilter)
      .lean<FlightBookingLean>()
      .exec();
    if (!booking) throw new NotFoundException('Flight booking not found');
    const payable = await this.bookingProvider.getPayable(id, user.userId);
    if (!payable) throw new NotFoundException('Flight booking not found');
    if (payable.status !== booking.status) {
      throw new ConflictException('The booking changed while it was being read. Please try again.');
    }

    return this.summaryResponse(
      booking,
      payable.amountCents,
      payable.currency,
      payable.status,
      payable.status === BookingStatus.PENDING_PAYMENT ? payable.holdExpiresAt ?? null : null,
      now,
    );
  }

  /** Shared FLT-21/FLT-23/FLT-27 response: the booking plus every segment's flight details. */
  private async summaryResponse(
    booking: FlightBookingLean,
    amountCents: number,
    currency: string,
    status: BookingStatus,
    holdExpiresAt: Date | null,
    now: Date,
  ): Promise<FlightBookingSummaryResponseDto> {
    const segments = getFlightBookingSegments(booking);
    const segmentFlights = await Promise.all(
      segments.map((segment) =>
        this.flights.findById(segment.flightId).lean<FlightLean>().exec(),
      ),
    );
    const summarySegments = segments.map((segment, index) => {
      const flight = segmentFlights[index];
      if (!flight) {
        throw new NotFoundException('A booked flight segment was not found');
      }
      return {
        ...toFlightBookingSegmentResponse(segment),
        flight: toFlightResponse(flight, now),
      };
    });
    const outboundSummary = summarySegments[0];
    if (!outboundSummary) {
      throw new InternalServerErrorException(
        'The flight booking has no outbound segment',
      );
    }

    // PAY-03's published read contract: the refund is its exact summary, or null when none was issued.
    const showsRefund = status !== BookingStatus.PENDING_PAYMENT;
    const refund =
      showsRefund
        ? await this.refunds.getLatestForBooking(BookingType.FLIGHT, booking._id.toString())
        : null;
    const fareChanges = showsRefund ? await this.fareChanges(booking._id.toString()) : [];

    return {
      id: booking._id.toString(),
      flight: outboundSummary.flight,
      segments: summarySegments,
      cabinClass: booking.cabinClass,
      passengerCounts: {
        adults: booking.passengerCounts.adults,
        children: booking.passengerCounts.children,
        infants: booking.passengerCounts.infants,
      },
      passengers: (booking.passengers ?? []).map(toBookingPassengerResponse),
      baggageFeeCents: booking.baggageFeeCents ?? 0,
      totalCents: amountCents,
      currency,
      status,
      holdExpiresAt: holdExpiresAt?.toISOString() ?? null,
      ...(booking.bookingReference
        ? { bookingReference: booking.bookingReference }
        : {}),
      ...(booking.seatSelections?.length
        ? {
            seatSelections: booking.seatSelections.map((s) => ({
              flightId: s.flightId.toString(),
              passengerIndex: s.passengerIndex,
              seat: s.seat,
            })),
          }
        : {}),
      ...(showsRefund
        ? { refund: refund ? this.toRefundResponse(refund) : null }
        : {}),
      ...(booking.pendingChange
        ? {
            pendingChange: {
              replacementFlightId: booking.pendingChange.segment.flightId.toString(),
              differenceCents: booking.pendingChange.differenceCents,
              newTotalCents: booking.pendingChange.newTotalCents,
              expiresAt: booking.pendingChange.expiresAt.toISOString(),
            },
          }
        : {}),
      ...(fareChanges.length ? { fareChanges } : {}),
    };
  }

  /** FLT-27: fare differences paid or refunded by flight changes, oldest first. */
  private async fareChanges(bookingId: string): Promise<FlightFareChangeDto[]> {
    const [paid, refunded] = await Promise.all([
      this.payments.listFlightChangePayments(bookingId),
      this.refunds.listForBooking(BookingType.FLIGHT, bookingId),
    ]);
    const rows: FlightFareChangeDto[] = [
      ...paid.map((p) => ({ kind: 'PAYMENT' as const, amountCents: p.amountCents, currency: p.currency, createdAt: p.createdAt.toISOString() })),
      ...refunded
        .filter((r) => r.refundKey?.startsWith('change-'))
        .map((r) => ({
          kind: 'REFUND' as const,
          amountCents: r.amountCents,
          currency: r.currency,
          refundStatus: r.status,
          createdAt: new Date(r.createdAt).toISOString(),
        })),
    ];
    return rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  private toRefundResponse(refund: RefundSummary): FlightBookingRefundDto {
    return {
      id: refund.id,
      bookingType: refund.bookingType,
      bookingId: refund.bookingId,
      status: refund.status,
      amountCents: refund.amountCents,
      currency: refund.currency,
      ...(refund.reason !== undefined ? { reason: refund.reason } : {}),
      createdAt: refund.createdAt,
    };
  }

  /**
   * FLT-27: move the owner's CONFIRMED one-way booking to another flight of the same airline, on the
   * same route and in the same cabin, previewing first and settling any fare difference.
   *
   * The replacement total is recomputed from the booking's stored passenger counts and stored segment
   * baggage fee plus the current cabin fare (children under the rule the booking was made with).
   * `confirm: false` previews it and changes nothing. A confirmed change with a different fare must
   * carry the previewed `expectedDifferenceCents`, so nothing is charged or refunded unseen.
   *
   * - Same fare: one transaction reserves the replacement's booked seats, moves the booking only while
   *   it is still CONFIRMED on the old flight and returns the old seats (as before).
   * - Higher fare: one transaction HOLDS the replacement seats and stores `pendingChange` (at most
   *   HOLD_MINUTES). Payments then opens a PaymentIntent for the difference only. The booking keeps its
   *   old flight and seats until Stripe's webhook confirms the payment (`applyPaidChange`); the sweep
   *   releases the held seats and cancels the intent when the time runs out.
   * - Lower fare: the same hold, then the difference is refunded (refund key `change-<changeId>`), then
   *   a second transaction moves the booking. A refund that fails leaves the booking on its old flight;
   *   asking again for the same flight picks the change up where it stopped.
   *
   * Round trips stay out of scope (409). A payment Stripe is still processing blocks a change (409).
   */
  async changeFlight(
    user: AuthenticatedUser,
    id: string,
    dto: ChangeFlightBookingDto,
    now: Date = new Date(),
  ): Promise<FlightChangeResponseDto> {
    if (!Types.ObjectId.isValid(dto.flightId)) {
      throw new NotFoundException('Flight not found');
    }
    const confirm = dto.confirm !== false;
    let booking = await this.loadOwnedBooking(user, id);
    if (booking.status !== BookingStatus.CONFIRMED) {
      throw new ConflictException('Only a confirmed flight booking can be changed');
    }

    // The same change asked for again while it is still waiting: pick it up instead of starting over.
    const waiting = booking.pendingChange;
    if (waiting && waiting.segment.flightId.equals(dto.flightId) && waiting.expiresAt.getTime() > now.getTime()) {
      const figures = {
        currentTotalCents: booking.totalCents,
        newTotalCents: waiting.newTotalCents,
        differenceCents: waiting.differenceCents,
      };
      if (!confirm) return this.changeResponse('PREVIEW', booking, figures, now);
      if (dto.expectedDifferenceCents !== waiting.differenceCents) {
        throw this.fareDifferenceChanged(waiting.differenceCents);
      }
      return this.continuePendingChange(user, booking, waiting, now);
    }

    const plan = await this.planChange(booking, dto.flightId, now);
    const figures = {
      currentTotalCents: booking.totalCents,
      newTotalCents: plan.newTotalCents,
      differenceCents: plan.differenceCents,
    };
    if (!confirm) return this.changeResponse('PREVIEW', booking, figures, now);
    if (plan.differenceCents !== 0 && dto.expectedDifferenceCents !== plan.differenceCents) {
      throw this.fareDifferenceChanged(plan.differenceCents);
    }
    if (await this.payments.isPaymentProcessing(BookingType.FLIGHT, id)) {
      throw new ConflictException('A payment for this booking is still being processed; try again in a moment');
    }

    // Another change was waiting (another flight, or its time ran out): end it first.
    if (waiting) {
      await this.settlePendingChange(id, waiting);
      booking = await this.loadOwnedBooking(user, id);
      if (booking.status !== BookingStatus.CONFIRMED) {
        throw new ConflictException('Only a confirmed flight booking can be changed');
      }
    }

    if (plan.differenceCents === 0) {
      const updated = await this.applyEqualFareChange(booking, plan, now);
      return this.changeResponse('CHANGED', updated, figures, now);
    }

    const pending = await this.holdReplacement(booking, plan, now);
    const held = await this.loadOwnedBooking(user, id);
    return this.continuePendingChange(user, held, pending, now);
  }

  /** FLT-27: every read-only check of a change, and its price. Seats are only checked when they are taken. */
  private async planChange(booking: FlightBookingLean, flightId: string, now: Date): Promise<ChangePlan> {
    const segments = getFlightBookingSegments(booking);
    if (segments.length !== 1) {
      throw new ConflictException(
        'Round-trip flight bookings cannot be changed yet; only one-way bookings are supported',
      );
    }
    const [segment] = segments;
    if (!segment) {
      throw new InternalServerErrorException('The flight booking has no outbound segment');
    }

    const replacementId = new Types.ObjectId(flightId);
    if (replacementId.equals(segment.flightId)) {
      throw new ConflictException('The replacement flight must be different from the booked flight');
    }

    const oldFlight = await this.flights.findById(segment.flightId).lean<FlightLean>().exec();
    if (!oldFlight) {
      throw new NotFoundException('A booked flight segment was not found');
    }
    if (now.getTime() >= oldFlight.departureAt.getTime()) {
      throw new ConflictException('A flight booking cannot be changed at or after its departure');
    }

    const replacement = await this.inventory.loadBookableFlight(flightId, now);
    if (replacement.airlineId.toString() !== segment.airlineId.toString()) {
      throw new ConflictException('The replacement flight must be operated by the same airline');
    }
    if (
      replacement.departureAirport !== oldFlight.departureAirport ||
      replacement.arrivalAirport !== oldFlight.arrivalAirport
    ) {
      throw new ConflictException('The replacement flight must use the same route');
    }

    const cabin = await this.inventory.findCabin(replacement._id, segment.cabinClass);
    if (!cabin) {
      throw new NotFoundException('The replacement flight has no such cabin');
    }
    this.assertCarriesBaggage(booking, cabin.maxBagWeightKg);
    const newTotalCents = this.replacementTotal(booking, segment, cabin.priceCents);
    return {
      segment,
      replacement,
      newTotalCents,
      differenceCents: fareDifferenceCents(booking.totalCents, newTotalCents),
    };
  }

  /** The same-fare change: one transaction, as before FLT-27's fare differences. */
  private async applyEqualFareChange(
    booking: FlightBookingLean,
    plan: ChangePlan,
    now: Date,
  ): Promise<FlightBookingLean> {
    const { segment, replacement } = plan;
    let updated: FlightBookingLean | undefined;
    await this.connection.transaction(async (session) => {
      updated = undefined;
      // FLT-06 could cancel the replacement after the pre-check and before this transaction. Re-read
      // it with the transaction's session so a cancelled/departed flight aborts everything.
      await this.inventory.loadBookableFlightInSession(replacement._id, now, session);

      const cabin = await this.inventory.reserveBookedSeats(
        replacement._id,
        segment.cabinClass,
        segment.seats,
        session,
      );
      if (!cabin) throw await this.noSeatsOrCabin(replacement._id, segment.cabinClass, session);
      this.assertCarriesBaggage(booking, cabin.maxBagWeightKg);

      const newTotalCents = this.replacementTotal(booking, segment, cabin.priceCents);
      if (newTotalCents !== booking.totalCents) throw this.fareChangedMeanwhile();

      const newSegment = this.replacementSegment(segment, replacement, cabin.priceCents);
      const changed = await this.model
        .findOneAndUpdate(
          {
            _id: booking._id,
            userId: booking.userId,
            status: BookingStatus.CONFIRMED,
            flightId: segment.flightId,
            pendingChange: { $exists: false },
          },
          {
            $set: {
              flightId: replacement._id,
              airlineId: replacement.airlineId,
              segments: [newSegment],
              cabinClass: segment.cabinClass,
              farePerPassengerCents: cabin.priceCents,
              infantFareCents: infantFareCents(cabin.priceCents),
              ...(newSegment.childFareCents !== undefined ? { childFareCents: newSegment.childFareCents } : {}),
              baggageFeeCents: segment.baggageFeeCents,
              totalCents: newTotalCents,
            },
            // FLT-28: seats were chosen on the old flight; they do not carry over.
            $unset: { seatSelections: '' },
          },
          { new: true, session },
        )
        .lean<FlightBookingLean>()
        .exec();
      if (!changed) throw this.changedByAnotherRequest();

      updated = changed;
      await this.inventory.returnBookedSeats(segment.flightId, segment.cabinClass, segment.seats, session);
    });

    if (!updated) {
      throw new InternalServerErrorException('The change transaction completed without a booking');
    }
    return updated;
  }

  /**
   * FLT-27, higher or lower fare: one transaction holds the replacement's seats (the same atomic
   * availability guard as a booking hold) and stores the pending change, only while the booking is
   * still CONFIRMED on its old flight with no other change waiting. The old seats stay booked.
   */
  private async holdReplacement(
    booking: FlightBookingLean,
    plan: ChangePlan,
    now: Date,
  ): Promise<FlightPendingChange> {
    const { segment, replacement } = plan;
    const changeId = randomUUID();
    const expiresAt = new Date(now.getTime() + HOLD_MINUTES * 60_000);
    let pending: FlightPendingChange | undefined;
    await this.connection.transaction(async (session) => {
      pending = undefined;
      await this.inventory.loadBookableFlightInSession(replacement._id, now, session);
      const cabin = await this.inventory.holdSeats(replacement._id, segment.cabinClass, segment.seats, session);
      if (!cabin) throw await this.noSeatsOrCabin(replacement._id, segment.cabinClass, session);
      this.assertCarriesBaggage(booking, cabin.maxBagWeightKg);

      const newTotalCents = this.replacementTotal(booking, segment, cabin.priceCents);
      if (newTotalCents !== plan.newTotalCents) throw this.fareChangedMeanwhile();

      const next: FlightPendingChange = {
        changeId,
        segment: this.replacementSegment(segment, replacement, cabin.priceCents),
        newTotalCents,
        differenceCents: plan.differenceCents,
        expiresAt,
      };
      const stored = await this.model
        .findOneAndUpdate(
          {
            _id: booking._id,
            userId: booking.userId,
            status: BookingStatus.CONFIRMED,
            flightId: segment.flightId,
            pendingChange: { $exists: false },
          },
          { $set: { pendingChange: next } },
          { new: true, session },
        )
        .lean<FlightBookingLean>()
        .exec();
      if (!stored?.pendingChange) throw this.changedByAnotherRequest();
      pending = stored.pendingChange;
    });
    if (!pending) {
      throw new InternalServerErrorException('The change transaction completed without a pending change');
    }
    return pending;
  }

  /**
   * FLT-27: take a held change one step further. Higher fare: open (or reopen) its payment. Lower
   * fare: send the refund of the difference (idempotent by its key), then move the booking.
   */
  private async continuePendingChange(
    user: AuthenticatedUser,
    booking: FlightBookingLean,
    pending: FlightPendingChange,
    now: Date,
  ): Promise<FlightChangeResponseDto> {
    const bookingId = booking._id.toString();
    const figures = {
      currentTotalCents: booking.totalCents,
      newTotalCents: pending.newTotalCents,
      differenceCents: pending.differenceCents,
    };

    if (pending.differenceCents > 0) {
      let start;
      try {
        start = await this.payments.startFlightChangePayment({
          userId: user.userId,
          bookingId,
          changeId: pending.changeId,
          amountCents: pending.differenceCents,
          currency: booking.currency,
        });
      } catch (error) {
        // Stripe could not open the payment: do not keep seats nobody can pay for.
        if (error instanceof ServiceUnavailableException) {
          await this.bookingProvider.releasePendingChange(bookingId, pending.changeId);
        }
        throw error;
      }
      if (!pending.paymentIntentId) {
        await this.model
          .updateOne(
            { _id: booking._id, 'pendingChange.changeId': pending.changeId },
            { $set: { 'pendingChange.paymentIntentId': start.paymentIntentId } },
          )
          .exec();
      }
      const fresh = (await this.model.findById(booking._id).lean<FlightBookingLean>().exec()) ?? booking;
      return this.changeResponse('PAYMENT_REQUIRED', fresh, figures, now, {
        payment: {
          paymentId: start.paymentId,
          clientSecret: start.clientSecret,
          amountCents: start.amountCents,
          currency: start.currency,
          expiresAt: pending.expiresAt.toISOString(),
        },
      });
    }

    // Check the flights BEFORE any money moves: a refund for a change that cannot happen is not taken back.
    if (!(await this.bookingProvider.pendingChangeOpen(bookingId, pending.changeId))) {
      await this.releaseClosedLowerFareChange(bookingId, pending);
      throw new ConflictException('The replacement flight is no longer open for booking; nothing was changed or refunded');
    }
    await this.markRefundRequested(booking._id, pending);
    const refund = await this.refundFareDifference(bookingId, pending);
    const applied = await this.bookingProvider.applyPendingChange(bookingId, pending.changeId);
    if (!applied) {
      this.logger.error(`Flight change ${pending.changeId} of booking ${bookingId} was refunded but could not be applied`);
      throw new ConflictException('The flight booking was changed by another request; the fare difference was refunded');
    }
    const changed = await this.loadOwnedBooking(user, bookingId);
    return this.changeResponse('CHANGED', changed, figures, now, { refund: this.toRefundResponse(refund) });
  }

  /**
   * FLT-27, lower fare whose replacement (or booked flight) closed before the refund was recorded: the change
   * is released and nothing more is refunded. When Stripe was already asked once, its answer is unknown (it may
   * have refunded and only the row failed), so this is logged for a person to check rather than refunded again.
   */
  private async releaseClosedLowerFareChange(bookingId: string, pending: FlightPendingChange): Promise<void> {
    await this.bookingProvider.releasePendingChange(bookingId, pending.changeId);
    if (pending.refundRequestedAt) {
      this.logger.error(
        `Flight change ${pending.changeId} of booking ${bookingId} was released because a flight closed after its refund ` +
          `was sent to Stripe; check Stripe for refund key ${changeRefundKey(pending.changeId)}`,
      );
    }
  }

  /** FLT-27, lower fare: remember that the refund is about to go to Stripe (see `refundRequestedAt`). */
  private async markRefundRequested(bookingId: Types.ObjectId, pending: FlightPendingChange): Promise<void> {
    if (pending.refundRequestedAt) return;
    pending.refundRequestedAt = new Date();
    await this.model
      .updateOne(
        { _id: bookingId, 'pendingChange.changeId': pending.changeId },
        { $set: { 'pendingChange.refundRequestedAt': pending.refundRequestedAt } },
      )
      .exec();
  }

  /** FLT-27, lower fare: refund the difference once (the key makes a retry find the same refund). */
  private async refundFareDifference(bookingId: string, pending: FlightPendingChange): Promise<RefundSummary> {
    const refundKey = changeRefundKey(pending.changeId);
    try {
      return await this.refunds.issue({
        bookingType: BookingType.FLIGHT,
        bookingId,
        amountCents: -pending.differenceCents,
        reason: 'Flight changed to a lower fare',
        refundKey,
      });
    } catch (error) {
      if (error instanceof ConflictException) {
        const issued = (await this.refunds.listForBooking(BookingType.FLIGHT, bookingId)).find(
          (r) => r.refundKey === refundKey,
        );
        if (issued) return issued;
        // Nothing of this change was refunded and it cannot be: let the seats go.
        await this.bookingProvider.releasePendingChange(bookingId, pending.changeId);
        throw error;
      }
      this.logger.error(
        `Refund of flight change ${pending.changeId} failed`,
        error instanceof Error ? error.stack : String(error),
      );
      throw new ServiceUnavailableException(
        'The refund of the fare difference could not be sent, so the booking was not changed. Try the same change again in a moment.',
      );
    }
  }

  /**
   * FLT-27: end a waiting change. Higher fare: its payment is cancelled at Stripe first (409 when Stripe
   * already took the money: its webhook then applies the change) and the held seats are released.
   * Lower fare: when its refund was already sent, the change is finished instead of released. When the
   * refund was asked of Stripe but its row is missing (Stripe answered, then saving the row failed), it is
   * asked again with the same key, so Stripe returns that same refund and the row is written; then the change
   * is finished. Only a change whose refund never went to Stripe is released.
   */
  private async settlePendingChange(bookingId: string, pending: FlightPendingChange): Promise<void> {
    if (pending.differenceCents > 0) {
      await this.payments.abandonFlightChangePayment(bookingId, pending.changeId);
      await this.bookingProvider.releasePendingChange(bookingId, pending.changeId);
      return;
    }
    const refundKey = changeRefundKey(pending.changeId);
    const refunded = (await this.refunds.listForBooking(BookingType.FLIGHT, bookingId)).some(
      (r) => r.refundKey === refundKey,
    );
    if (!refunded && pending.refundRequestedAt) {
      if (!(await this.bookingProvider.pendingChangeOpen(bookingId, pending.changeId))) {
        await this.releaseClosedLowerFareChange(bookingId, pending);
        return;
      }
      await this.refundFareDifference(bookingId, pending); // 503 when Stripe fails again: retried later
      await this.bookingProvider.applyPendingChange(bookingId, pending.changeId);
    } else if (refunded) {
      await this.bookingProvider.applyPendingChange(bookingId, pending.changeId);
    } else {
      await this.bookingProvider.releasePendingChange(bookingId, pending.changeId);
    }
  }

  /**
   * FLT-27: every minute, end the flight changes whose payment window ran out, so their held seats go
   * back on sale. A change whose payment Stripe is processing is left alone (its webhook decides).
   */
  @Cron(CronExpression.EVERY_MINUTE)
  async releaseExpiredChanges(now: Date = new Date()): Promise<number> {
    const expired = await this.model
      .find({ 'pendingChange.expiresAt': { $lte: now } })
      .sort({ 'pendingChange.expiresAt': 1 })
      .limit(100)
      .lean<FlightBookingLean[]>()
      .exec();
    let settled = 0;
    for (const booking of expired) {
      if (!booking.pendingChange) continue;
      try {
        await this.settlePendingChange(booking._id.toString(), booking.pendingChange);
        settled += 1;
      } catch (error) {
        if (error instanceof ConflictException) continue;
        this.logger.error(
          `Could not release the expired flight change of booking ${booking._id.toString()}`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
    return settled;
  }

  private replacementTotal(booking: FlightBookingLean, segment: FlightBookingSegment, fareCents: number): number {
    const total = replacementTotalCents(segment, fareCents, booking.passengerCounts);
    if (!Number.isSafeInteger(total)) {
      throw new InternalServerErrorException('The replacement flight has invalid pricing');
    }
    return total;
  }

  private replacementSegment(
    segment: FlightBookingSegment,
    replacement: FlightLean,
    fareCents: number,
  ): FlightBookingSegment {
    return {
      ...segment,
      flightId: replacement._id,
      airlineId: replacement.airlineId,
      farePerPassengerCents: fareCents,
      infantFareCents: infantFareCents(fareCents),
      // A booking keeps the child-fare rule it was made under (see ChildFareRule).
      ...(childFareRuleOf(segment) === 'HALF' ? { childFareCents: childFareCents(fareCents) } : {}),
    };
  }

  private assertCarriesBaggage(booking: FlightBookingLean, maxBagWeightKg: number): void {
    for (const passenger of booking.passengers ?? []) {
      for (const bag of passenger.extraBags) {
        if (bag.weightKg > maxBagWeightKg) {
          throw new ConflictException(
            `The replacement flight's cabin cannot carry the booked baggage (maximum ${maxBagWeightKg} kg per bag)`,
          );
        }
      }
    }
  }

  private async noSeatsOrCabin(
    flightId: Types.ObjectId,
    cabinClass: CabinClass,
    session: ClientSession,
  ): Promise<HttpException> {
    if (!(await this.inventory.cabinExists(flightId, cabinClass, session))) {
      return new NotFoundException('The replacement flight has no such cabin');
    }
    return new ConflictException('Not enough seats left on the replacement flight');
  }

  private fareDifferenceChanged(differenceCents: number): ConflictException {
    return new ConflictException({
      message: `The fare difference of this change is ${differenceCents} cents; preview the change again and confirm that amount`,
      details: [
        {
          field: 'expectedDifferenceCents',
          message: `The current fare difference is ${differenceCents} cents`,
        },
      ],
    });
  }

  private fareChangedMeanwhile(): ConflictException {
    return new ConflictException('The fare of the replacement flight changed; preview the change again');
  }

  private changedByAnotherRequest(): ConflictException {
    return new ConflictException('The flight booking was changed by another request; nothing was changed');
  }

  private async changeResponse(
    outcome: FlightChangeOutcome,
    booking: FlightBookingLean,
    figures: { currentTotalCents: number; newTotalCents: number; differenceCents: number },
    now: Date,
    extra: Pick<FlightChangeResponseDto, 'payment' | 'refund'> = {},
  ): Promise<FlightChangeResponseDto> {
    return {
      outcome,
      ...figures,
      currency: booking.currency,
      booking: await this.summaryResponse(
        booking,
        booking.totalCents,
        booking.currency,
        booking.status,
        booking.holdExpiresAt ?? null,
        now,
      ),
      ...extra,
    };
  }

  /**
   * FLT-26: preview (`confirm: false`) or cancel (`confirm: true`) the owner's CONFIRMED booking
   * before its outbound departure.
   *
   * The refund comes from the outbound segment's stored airline tiers (`AirlinesService
   * .getCancellationTiers`) and Payments' `RefundCalculator.compute`, with the full booking total
   * and fractional days remaining — a round trip is cancelled as a whole by its outbound leg.
   * The amount is computed twice: once for the preview/response and once immediately before the
   * transition, so a policy or clock change cannot cancel for an amount the traveler did not see.
   * A changed amount is a 409 that carries the current amount and changes nothing.
   *
   * The confirmed amount is then recorded on the booking — with a conditional write that only
   * matches while it is still CONFIRMED — before `BookingLifecycle.transition` releases every
   * segment's seats once, in the same transaction. Only after the transition commits is the
   * positive recorded refund issued through PAY-03; 0 is never sent to `issue` (it only accepts a
   * positive integer). If issuing fails, the booking stays CANCELLED with the amount it recorded
   * and the answer is 503; cancelling again completes the refund from that recorded amount (see
   * `completeRecordedRefund`) instead of recalculating it or returning the seats twice. MongoDB
   * cannot make the Stripe refund and the booking transaction atomic; a refund failure after the
   * commit is surfaced, never swallowed.
   */
  async cancel(
    user: AuthenticatedUser,
    id: string,
    dto: CancelFlightBookingDto,
    now: Date = new Date(),
  ): Promise<FlightBookingCancelResponseDto> {
    const booking = await this.loadOwnedBooking(user, id);

    // Already cancelled: only a confirmation can complete a refund that failed the first time.
    // A preview of a cancelled booking stays a 409, like every other non-CONFIRMED booking.
    if (booking.status === BookingStatus.CANCELLED) {
      return this.completeRecordedRefund(booking, dto, now);
    }

    const preview = await this.cancellationContext(booking, now);
    if (!dto.confirm) {
      return this.toCancellationResponse(preview, false, null);
    }
    // FLT-27: a flight change still waiting for its payment ends first (409 while Stripe is
    // processing it), so the cancellation refund is computed from the booking as it really is.
    if (booking.pendingChange) {
      await this.settlePendingChange(booking._id.toString(), booking.pendingChange);
      const settled = await this.loadOwnedBooking(user, id);
      const recheck = await this.cancellationContext(settled, now);
      if (recheck.refundAmountCents !== dto.expectedRefundAmountCents) {
        throw this.refundAmountChanged(recheck.refundAmountCents);
      }
    }
    if (dto.expectedRefundAmountCents !== preview.refundAmountCents) {
      throw this.refundAmountChanged(preview.refundAmountCents);
    }

    // Recheck status, departure and the amount immediately before the only status write. The
    // transition's own conditional update is the final guard against another request winning.
    const freshBooking = await this.loadOwnedBooking(user, id);
    const fresh = await this.cancellationContext(freshBooking, now);
    if (fresh.refundAmountCents !== dto.expectedRefundAmountCents) {
      throw this.refundAmountChanged(fresh.refundAmountCents);
    }

    // Record what this cancellation refunds while the booking is still CONFIRMED. A concurrent
    // request that already changed the booking makes this write match nothing, and an amount
    // recorded by another request is never replaced with a different one, so exactly one caller
    // reaches the transition (and therefore the refund).
    const recorded = await this.model
      .updateOne(
        {
          _id: fresh.booking._id,
          userId: fresh.booking.userId,
          status: BookingStatus.CONFIRMED,
          $or: [
            { cancellationRefundCents: { $exists: false } },
            { cancellationRefundCents: fresh.refundAmountCents },
          ],
        },
        {
          $set: {
            cancellationRefundCents: fresh.refundAmountCents,
            cancellationRequestedAt: now,
          },
        },
      )
      .exec();
    if (recorded.matchedCount !== 1) {
      throw new ConflictException(
        'The flight booking was changed by another request; nothing was cancelled',
      );
    }

    await this.bookingLifecycle.transition(
      BookingType.FLIGHT,
      id,
      BookingStatus.CANCELLED,
    );

    await this.notifyCancelled({
      ...fresh.booking,
      cancellationRefundCents: fresh.refundAmountCents,
    });

    const refund = await this.issueRecordedRefund(
      id,
      fresh.refundAmountCents,
    );
    return this.toCancellationResponse(fresh, true, refund);
  }

  /**
   * GEN-01: a distinct cancellation notice, separate from the refund notification (RefundsService
   * fires that, and only when the refund is positive — a 0% tier would otherwise notify nothing).
   * `NotificationsService.notify` already swallows its own failures, so a notification problem
   * never blocks the cancellation.
   */
  private async notifyCancelled(booking: FlightBookingLean): Promise<void> {
    await this.notifications.notify({
      userId: booking.userId.toString(),
      type: NotificationType.BOOKING_CANCELLED,
      title: 'Flight booking cancelled',
      message: booking.bookingReference
        ? `Your flight booking ${booking.bookingReference} has been cancelled.`
        : 'Your flight booking has been cancelled.',
      link: `/bookings/flights/${booking._id.toString()}`,
      details: await loadFlightBookingEmailDetails(this.flights, booking, 'Total paid', [
        cancellationRefundDetail(booking.cancellationRefundCents, booking.currency),
      ]),
    });
  }

  /**
   * The booking is already CANCELLED. When its cancellation recorded a positive refund that was
   * not issued (for example Stripe was down), this retry issues exactly that recorded amount: no
   * tier is read, no amount is recomputed or replaced, and the departure is not rechecked because
   * the cancellation itself was already valid. A preview stays a 409. A cancellation with nothing
   * to refund, a legacy cancellation with no recorded amount, and an already-issued refund are 409
   * (the hotel-cancellation precedent); none of them calls PAY-03.
   */
  private async completeRecordedRefund(
    booking: FlightBookingLean,
    dto: CancelFlightBookingDto,
    now: Date,
  ): Promise<FlightBookingCancelResponseDto> {
    if (!dto.confirm) {
      throw new ConflictException(
        'Only a confirmed flight booking can be cancelled',
      );
    }

    const recorded = booking.cancellationRefundCents;
    if (recorded === undefined) {
      throw new ConflictException(
        'This flight booking was cancelled without a recorded refund amount, so no refund can be issued from it',
      );
    }
    if (dto.expectedRefundAmountCents !== recorded) {
      throw this.refundAmountChanged(recorded);
    }
    if (recorded === 0) {
      throw new ConflictException(
        'This flight booking was cancelled without a refund; there is nothing left to refund',
      );
    }
    if (
      await this.refunds.getLatestForBooking(
        BookingType.FLIGHT,
        booking._id.toString(),
      )
    ) {
      throw new ConflictException(
        'This flight booking is already cancelled and its refund was issued',
      );
    }

    const context = await this.cancelledContext(booking, now);
    const refund = await this.issueRecordedRefund(
      booking._id.toString(),
      recorded,
    );
    return this.toCancellationResponse(context, true, refund);
  }

  /**
   * GEN-11: a CONFIRMED flight booking becomes COMPLETED once its last flight (the return leg of
   * a round trip, otherwise the single outbound leg) has arrived. Mirrors
   * HotelBookingsService.completeCheckedOutStays/completePastStays exactly (same daily schedule,
   * same cursor-batched, idempotent, exception-tolerant loop) — flights just need their arrival
   * time joined from the `flights` collection instead of reading a date already on the booking.
   */
  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT, { timeZone: 'UTC' })
  async completeArrivedBookings(): Promise<void> {
    await this.completePastFlights();
  }

  async completePastFlights(now: Date = new Date()): Promise<number> {
    let afterId: Types.ObjectId | undefined;
    let completed = 0;

    for (;;) {
      const due = await this.dueForCompletion(now, afterId);
      if (due.length === 0) return completed;

      for (const id of due) {
        try {
          await this.bookingLifecycle.transition(
            BookingType.FLIGHT,
            id.toString(),
            BookingStatus.COMPLETED,
          );
          completed += 1;
        } catch (error) {
          if (
            !(error instanceof ConflictException) &&
            !(error instanceof NotFoundException)
          ) {
            this.logger.error(
              `Could not complete flight booking ${id.toString()}`,
              error instanceof Error ? error.stack : String(error),
            );
          }
        }
        // Advance the cursor past this id regardless of outcome, same reasoning as the
        // hold-expiry sweep: a booking that keeps failing can never block the page behind it.
        afterId = id;
      }

      if (due.length < FLIGHT_COMPLETION_BATCH_SIZE) return completed;
    }
  }

  /**
   * One page of CONFIRMED booking ids whose last flight's arrivalAt is at or before `now` and
   * whose last flight is not CANCELLED, in _id order. The last flight is
   * `$arrayElemAt: [segments.flightId, -1]` (the return leg when present, otherwise the only
   * segment), falling back to the booking's own top-level `flightId` for a legacy booking with
   * no `segments` at all (pre-FLT-12 data, if any still exists).
   */
  private async dueForCompletion(
    now: Date,
    afterId?: Types.ObjectId,
  ): Promise<Types.ObjectId[]> {
    // $limit comes only after the arrival-date filter below (not right after $match/$sort): most
    // CONFIRMED bookings on any given day are future flights, and a short page must mean nothing
    // else in the whole remaining cursor is due yet, or the "< BATCH_SIZE means no more" check
    // above would stop the sweep early while later, overdue bookings are still waiting.
    const pipeline: PipelineStage[] = [
      {
        $match: {
          status: BookingStatus.CONFIRMED,
          ...(afterId ? { _id: { $gt: afterId } } : {}),
        },
      },
      { $sort: { _id: 1 } },
      {
        $addFields: {
          lastFlightId: {
            $ifNull: [{ $arrayElemAt: ['$segments.flightId', -1] }, '$flightId'],
          },
        },
      },
      {
        $lookup: {
          from: this.flights.collection.collectionName,
          localField: 'lastFlightId',
          foreignField: '_id',
          as: 'lastFlight',
        },
      },
      { $unwind: '$lastFlight' },
      {
        $match: {
          'lastFlight.arrivalAt': { $lte: now },
          // A failed cancel/refund (FLT-06) can leave a booking CONFIRMED on a CANCELLED
          // flight; completing it here would block the moderator's repeat cancel/refund,
          // which requires CONFIRMED. Leave it for that flow instead of this sweep.
          'lastFlight.status': { $ne: FlightStatus.CANCELLED },
        },
      },
      { $limit: FLIGHT_COMPLETION_BATCH_SIZE },
      { $project: { _id: 1 } },
    ];
    const rows = await this.model
      .aggregate<{ _id: Types.ObjectId }>(pipeline)
      .exec();
    return rows.map((row) => row._id);
  }

  /** The caller's own booking; another traveler and an unknown id are both 404. */
  private async loadOwnedBooking(
    user: AuthenticatedUser,
    id: string,
  ): Promise<FlightBookingLean> {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Flight booking not found');
    }
    const booking = await this.model
      .findById(id)
      .lean<FlightBookingLean>()
      .exec();
    if (!booking) throw new NotFoundException('Flight booking not found');
    assertOwner(user, { ownerId: booking.userId }, 'Flight booking not found');
    return booking;
  }

  /**
   * Checks that the booking is still CONFIRMED and inside the cancellation window and calculates
   * the current tier refund. Pure of writes: used by the preview, the confirmation and the
   * pre-transition recheck.
   */
  private async cancellationContext(
    booking: FlightBookingLean,
    now: Date,
  ): Promise<CancellationContext> {
    if (booking.status !== BookingStatus.CONFIRMED) {
      throw new ConflictException(
        'Only a confirmed flight booking can be cancelled',
      );
    }

    // The outbound segment decides the window, the airline tiers and therefore the refund; the
    // helper also supplies the legacy one-way fallback when `segments` is absent.
    const [outbound] = getFlightBookingSegments(booking);
    if (!outbound) {
      throw new InternalServerErrorException(
        'The flight booking has no outbound segment',
      );
    }
    const flight = await this.flights
      .findById(outbound.flightId)
      .lean<FlightLean>()
      .exec();
    if (!flight) {
      throw new NotFoundException('A booked flight segment was not found');
    }
    if (now.getTime() >= flight.departureAt.getTime()) {
      throw new ConflictException(
        'A flight booking cannot be cancelled at or after its outbound departure',
      );
    }

    const daysBefore = daysBeforeDeparture(flight.departureAt, now);
    const tiers = await this.airlines.getCancellationTiers(
      outbound.airlineId.toString(),
    );
    return {
      booking,
      outbound,
      flight,
      daysBefore,
      refundAmountCents: RefundCalculator.compute({
        tiers,
        daysBefore,
        totalCents: booking.totalCents,
      }),
      appliedTier: selectCancellationTier(tiers, daysBefore),
    };
  }

  /**
   * Loads the outbound flight of an already-cancelled booking for the recovery response. The
   * departure may have passed by now; `daysBefore` is then negative and the tier is not re-read.
   */
  private async cancelledContext(
    booking: FlightBookingLean,
    now: Date,
  ): Promise<CancellationContext> {
    const [outbound] = getFlightBookingSegments(booking);
    if (!outbound) {
      throw new InternalServerErrorException(
        'The flight booking has no outbound segment',
      );
    }
    const flight = await this.flights
      .findById(outbound.flightId)
      .lean<FlightLean>()
      .exec();
    if (!flight) {
      throw new NotFoundException('A booked flight segment was not found');
    }
    return {
      booking,
      outbound,
      flight,
      daysBefore: daysBeforeDeparture(flight.departureAt, now),
      refundAmountCents: booking.cancellationRefundCents ?? 0,
      appliedTier: null,
    };
  }

  /**
   * Issues the recorded refund (nothing for 0) and maps the PAY-03 summary. A transient failure
   * becomes a 503 asking the traveler to send the request again: the booking is already CANCELLED,
   * so the retry finishes the refund with the same amount and PAY-03's per-payment idempotency key.
   * If a concurrent request created the refund first, that known duplicate is returned instead of
   * an error; any other refusal from the refund rules is rethrown untouched.
   */
  private async issueRecordedRefund(
    id: string,
    amountCents: number,
  ): Promise<FlightBookingRefundDto | null> {
    if (amountCents <= 0) return null;
    try {
      const issued = await this.refunds.issue({
        bookingType: BookingType.FLIGHT,
        bookingId: id,
        amountCents,
        reason: CANCELLATION_REFUND_REASON,
      });
      return this.toRefundResponse(issued);
    } catch (error) {
      if (error instanceof ConflictException) {
        const existing = await this.refunds.getLatestForBooking(
          BookingType.FLIGHT,
          id,
        );
        if (existing) return this.toRefundResponse(existing);
      }
      if (error instanceof HttpException) throw error;
      this.logger.error(
        `Flight booking ${id} was cancelled but its refund of ${amountCents} cents could not be issued`,
        error instanceof Error ? error.stack : String(error),
      );
      throw new ServiceUnavailableException(
        'The flight booking is cancelled and its seats are released, but the refund could not be issued yet. Send the cancel request again to retry the refund.',
      );
    }
  }

  private refundAmountChanged(currentAmountCents: number): ConflictException {
    return new ConflictException({
      message: `The refund amount is now ${currentAmountCents} cents; preview again and confirm the new amount`,
      details: [
        {
          field: 'expectedRefundAmountCents',
          message: `expectedRefundAmountCents does not match the current refund of ${currentAmountCents} cents`,
        },
      ],
    });
  }

  private toCancellationResponse(
    context: CancellationContext,
    cancelled: boolean,
    refund: FlightBookingRefundDto | null,
  ): FlightBookingCancelResponseDto {
    const appliedTier: FlightCancellationTierDto | null = context.appliedTier
      ? {
          daysBeforeThreshold: context.appliedTier.daysBeforeThreshold,
          refundPercent: context.appliedTier.refundPercent,
        }
      : null;
    // On a refund-recovery retry the tier is not re-read (only the stored amount is used), so the
    // percentage is derived from that amount instead of pretending a tier was selected now.
    const refundPercent = appliedTier
      ? appliedTier.refundPercent
      : context.booking.totalCents > 0
        ? Math.round(
            (context.refundAmountCents / context.booking.totalCents) * 100,
          )
        : 0;
    return {
      id: context.booking._id.toString(),
      status: cancelled ? BookingStatus.CANCELLED : context.booking.status,
      cancelled,
      ...(context.booking.bookingReference
        ? { bookingReference: context.booking.bookingReference }
        : {}),
      currency: context.booking.currency,
      totalCents: context.booking.totalCents,
      outboundFlightId: context.outbound.flightId.toString(),
      outboundAirlineId: context.outbound.airlineId.toString(),
      outboundDepartureAt: context.flight.departureAt.toISOString(),
      daysBefore: context.daysBefore,
      refundAmountCents: context.refundAmountCents,
      refundPercent,
      appliedTier,
      refund,
    };
  }

  /**
   * FLT-23: generate the owner's e-ticket for a confirmed booking that has a reference. Someone
   * else's booking and a missing one both answer 404 (ids cannot be probed); a booking that is not
   * confirmed, or a historical confirmed booking without a reference, answers 409. The PDF is
   * rendered for this request only and never stored.
   */
  async getETicket(
    user: AuthenticatedUser,
    id: string,
    theme: PdfTheme = 'light',
  ): Promise<FlightETicketFile> {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Flight booking not found');
    }
    const booking = await this.model
      .findOne({
        _id: new Types.ObjectId(id),
        userId: new Types.ObjectId(user.userId),
      })
      .lean<FlightBookingLean>()
      .exec();
    if (!booking) throw new NotFoundException('Flight booking not found');
    if (booking.status !== BookingStatus.CONFIRMED) {
      throw new ConflictException(
        'An e-ticket is available only after the booking is confirmed',
      );
    }
    if (!booking.bookingReference) {
      throw new ConflictException('This booking has no e-ticket reference');
    }

    const segments = getFlightBookingSegments(booking);
    const segmentFlights = await Promise.all(
      segments.map((segment) =>
        this.flights.findById(segment.flightId).lean<FlightLean>().exec(),
      ),
    );
    if (segmentFlights.some((flight) => flight === null)) {
      throw new NotFoundException('A booked flight segment was not found');
    }

    const data = this.etickets.buildData(
      booking,
      segmentFlights as FlightLean[],
    );
    return {
      buffer: await this.etickets.render(data, theme),
      filename: `e-ticket-${booking.bookingReference}.pdf`,
      bookingReference: booking.bookingReference,
    };
  }

  /**
   * FLT-22: in ONE transaction the requested seats are reserved with a single conditional update (only if enough
   * remain) and a PENDING_PAYMENT booking is created, held for HOLD_MINUTES. If the hold fails nothing is written;
   * if the booking insert fails the seats are not held either. Infants take no seat.
   */
  private async createPendingBooking(
    user: AuthenticatedUser,
    requestedSegments: PreparedSegment[],
    passengerCounts: PassengerCountsInput,
    passengers: BookingPassenger[],
    now: Date,
  ): Promise<FlightBookingResponseDto> {
    const seats = seatsNeeded(passengerCounts);
    const holdExpiresAt = new Date(now.getTime() + HOLD_MINUTES * 60_000);

    // Both legs and their seat counters commit together; any failed hold aborts the transaction.
    let booking: FlightBookingLean | undefined;
    await this.connection.transaction(async (session) => {
      await assertHoldAllowed(this.connection, user.userId, now, session);
      const segments: FlightBookingSegment[] = [];
      let totalCents = 0;
      for (const [index, requested] of requestedSegments.entries()) {
        const cabin = await this.inventory.holdSeats(
          requested.flight._id,
          requested.cabinClass,
          seats,
          session,
        );
        if (!cabin) {
          if (
            !(await this.inventory.cabinExists(
              requested.flight._id,
              requested.cabinClass,
              session,
            ))
          ) {
            throw new NotFoundException(
              `Flight segment ${index + 1} has no such cabin`,
            );
          }
          throw new ConflictException(
            `Not enough seats left in flight segment ${index + 1}`,
          );
        }

        passengers.forEach((passenger, passengerIndex) => {
          passenger.extraBags.forEach((bag, bagIndex) => {
            if (bag.weightKg > cabin.maxBagWeightKg) {
              throw inputError(
                `passengers.${passengerIndex}.extraBags.${bagIndex}.weightKg`,
                `weightKg must be at most ${cabin.maxBagWeightKg} kg for flight segment ${index + 1}`,
              );
            }
          });
        });

        const fare = cabin.priceCents;
        const infantFare = infantFareCents(fare);
        const childFare = childFareCents(fare);
        segments.push({
          flightId: requested.flight._id,
          airlineId: requested.flight.airlineId,
          cabinClass: requested.cabinClass,
          seats,
          farePerPassengerCents: fare,
          infantFareCents: infantFare,
          childFareCents: childFare,
          baggageFeeCents: requested.baggageFeeCents,
        });
        totalCents += bookingTotalCents(
          fare,
          passengerCounts,
          requested.baggageFeeCents,
        );
      }

      const outbound = segments[0];
      if (!outbound || !Number.isSafeInteger(totalCents)) {
        throw new InternalServerErrorException(
          'The booking has invalid segment pricing',
        );
      }
      const baggageFeeCents = segments.reduce(
        (total, segment) => total + segment.baggageFeeCents,
        0,
      );
      if (!Number.isSafeInteger(baggageFeeCents)) {
        throw inputError(
          'passengers',
          'the baggage fee exceeds the supported amount',
        );
      }

      const [created] = await this.model.create(
        [
          {
            userId: new Types.ObjectId(user.userId),
            airlineId: outbound.airlineId,
            flightId: outbound.flightId,
            segments,
            cabinClass: outbound.cabinClass,
            passengerCounts,
            passengers,
            seats,
            farePerPassengerCents: outbound.farePerPassengerCents,
            infantFareCents: outbound.infantFareCents,
            childFareCents: outbound.childFareCents,
            baggageFeeCents,
            totalCents,
            currency: PLATFORM_CURRENCY,
            status: BookingStatus.PENDING_PAYMENT,
            holdExpiresAt,
          },
        ],
        { session },
      );
      booking = created.toObject<FlightBookingLean>();
    });

    if (!booking) {
      throw new InternalServerErrorException(
        'The booking transaction completed without creating a booking',
      );
    }
    return toFlightBookingResponse(booking);
  }
}
