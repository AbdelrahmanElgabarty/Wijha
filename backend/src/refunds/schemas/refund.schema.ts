import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { BookingType, RefundStatus } from '../../common';

/**
 * PAY-03: one refund on one SUCCEEDED Payment. A payment can carry several refunds, each for a
 * different reason (`refundKey`): a flight change refunds a lower fare and the booking can still be
 * cancelled later (FLT-27). What stays true: one refund per (PaymentIntent, refundKey), enforced by
 * the unique index below, and the refunds on a payment never add up to more than it took
 * (RefundsService.issue checks before every Stripe call, and Stripe refuses it too). One
 * cancellation refund may be split over several payments of the same booking (the original
 * payment and a fare-difference payment), newest first.
 */
@Schema({ timestamps: true, collection: 'refunds' })
export class Refund {
  @Prop({ type: String, enum: Object.values(BookingType), required: true })
  bookingType: BookingType;

  @Prop({ type: Types.ObjectId, required: true })
  bookingId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  /** Which Payment this refunds — the Stripe PaymentIntent id (pi_...). Not unique on its own any more (see below). */
  @Prop({ type: String, required: true })
  stripePaymentIntentId: string;

  /**
   * What this refund is for: `cancellation` (FLT-26/HTL-21/FLT-06), `unconfirmed` (a payment that
   * succeeded for a booking that will never be confirmed) or `change-<changeId>` (FLT-27 fare
   * difference). Rows written before this field existed have none and count as `cancellation`.
   */
  @Prop({ type: String })
  refundKey?: string;

  /** The Stripe Refund id (re_...). */
  @Prop({ type: String, required: true, unique: true })
  stripeRefundId: string;

  @Prop({ type: Number, required: true, min: 1 })
  amountCents: number;

  @Prop({ type: String, required: true })
  currency: string;

  @Prop({
    type: String,
    enum: Object.values(RefundStatus),
    required: true,
    default: RefundStatus.PENDING,
  })
  status: RefundStatus;

  @Prop({ type: String })
  reason?: string;
}

export type RefundDocument = HydratedDocument<Refund>;

/** As returned by `.lean()` (timestamps: true adds createdAt / updatedAt). */
export type RefundLean = Refund & {
  _id: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
};

export const RefundSchema = SchemaFactory.createForClass(Refund);

/** "Is there already a refund for this booking" — the lookup `getLatestForBooking` makes. */
RefundSchema.index({ bookingType: 1, bookingId: 1, createdAt: -1 });

/**
 * One refund per payment and reason: two concurrent `issue` calls with the same key cannot both
 * insert. Replaces the old unique index on `stripePaymentIntentId` alone, which
 * RefundsService.onModuleInit drops on databases created before (Mongoose never drops an index by itself).
 * Old rows have no `refundKey` (null here), so they stay unique per payment as before.
 */
RefundSchema.index({ stripePaymentIntentId: 1, refundKey: 1 }, { unique: true });

/** The old index name; see `dropLegacyRefundIndex`. */
export const LEGACY_REFUND_INDEX = 'stripePaymentIntentId_1';

export const CANCELLATION_REFUND_KEY = 'cancellation';
export const UNCONFIRMED_REFUND_KEY = 'unconfirmed';
export const changeRefundKey = (changeId: string): string => `change-${changeId}`;
/**
 * The refund of a flight-change payment that arrived after its change had ended. Its own key, not
 * `unconfirmed`: it starts with `change-`, so it is never read as the booking's cancellation refund.
 */
export const lateChangeRefundKey = (changeId: string): string => `change-${changeId}-unconfirmed`;
