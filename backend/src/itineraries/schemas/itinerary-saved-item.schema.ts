import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

/** What kind of thing the owner saved to the itinerary. */
export enum SavedItemKind {
  HOTEL = 'HOTEL',
  FLIGHT = 'FLIGHT',
}

/**
 * A hotel or a flight the owner saved to an itinerary from its Hotels or Flights tab (ITN-25, ITN-26), collection
 * `itinerarySavedItems`. It is a shortlist, not a booking: it has no price that counts in the budget, and it is not in
 * the public view, the clones or the PDF. Display fields are a snapshot taken when it was saved, so the list does not
 * depend on the hotel or flight still being there.
 */
@Schema({ timestamps: true, collection: 'itinerarySavedItems' })
export class ItinerarySavedItem {
  @Prop({ type: Types.ObjectId, ref: 'Itinerary', required: true })
  itineraryId: Types.ObjectId;

  /** The itinerary's author, copied here so removing is one atomic query (`_id` AND `ownerId`). */
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  ownerId: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(SavedItemKind), required: true })
  kind: SavedItemKind;

  /** The `_id` of the hotel or the flight. */
  @Prop({ type: Types.ObjectId, required: true })
  refId: Types.ObjectId;

  /** The hotel name, or the flight number with its two airports. */
  @Prop({ type: String, required: true })
  name: string;

  /** Hotel only: the stay of the city group it was saved for (`YYYY-MM-DD`), taken from the days at that moment. */
  @Prop({ type: String })
  checkIn?: string;

  @Prop({ type: String })
  checkOut?: string;

  /** Flight only: when it departs. */
  @Prop({ type: Date })
  departureAt?: Date;

  /** Flight only: the IANA time zone of the departure airport, so the time is shown as the airport's own clock. */
  @Prop({ type: String })
  departureTimeZone?: string;
}

export type ItinerarySavedItemDocument = HydratedDocument<ItinerarySavedItem>;

/** A saved item as returned by `.lean()`. */
export type ItinerarySavedItemLean = ItinerarySavedItem & {
  _id: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
};

export const ItinerarySavedItemSchema =
  SchemaFactory.createForClass(ItinerarySavedItem);

// The same hotel for the same stay, or the same flight, is saved once: atomic, so two simultaneous requests cannot
// both insert. (A flight has no stay, so its missing `checkIn` is the same value every time.)
ItinerarySavedItemSchema.index(
  { itineraryId: 1, kind: 1, refId: 1, checkIn: 1 },
  { unique: true },
);
// "All saved items of an itinerary of one kind".
ItinerarySavedItemSchema.index({ itineraryId: 1, kind: 1, _id: 1 });
