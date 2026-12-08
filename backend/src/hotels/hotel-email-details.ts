import { Model, Types } from 'mongoose';
import { EmailDetail, hotelBookingDetails } from '../notifications';
import { ReferenceDataService } from '../reference-data/reference-data.service';
import { HotelBookingLean } from './schemas/hotel-booking.schema';
import { Hotel } from './schemas/hotel.schema';

/**
 * The email details of a hotel reservation (reference, hotel, city, dates, rooms, guests, total), with the hotel
 * and its city name loaded. Never throws: the details only decorate an email, so a failed read leaves them out
 * (undefined) and the notification still goes out.
 */
export async function loadHotelBookingEmailDetails(
  hotels: Model<Hotel>,
  referenceData: ReferenceDataService | undefined,
  booking: HotelBookingLean,
  paidLabel?: string,
  extra: EmailDetail[] = [],
): Promise<EmailDetail[] | undefined> {
  try {
    const hotel = await hotels
      .findById(new Types.ObjectId(booking.hotelId.toString()))
      .select('name cityId')
      .lean<Pick<Hotel, 'name' | 'cityId'>>()
      .exec();
    const city = hotel && referenceData ? await referenceData.findCityById(hotel.cityId) : null;
    return [
      ...hotelBookingDetails(booking, hotel ? { name: hotel.name, cityName: city?.name ?? null } : null, paidLabel),
      ...extra,
    ];
  } catch {
    return undefined;
  }
}
