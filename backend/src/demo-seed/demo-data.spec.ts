import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateAirlineDto } from '../airlines/dto/create-airline.dto';
import { SetBaggagePolicyDto } from '../airlines/dto/baggage-policy.dto';
import { SetCancellationPolicyDto } from '../airlines/dto/cancellation-policy.dto';
import { CreateCabinDto } from '../flights/dto/create-cabin.dto';
import { CreateHotelDto } from '../hotels/dto/create-hotel.dto';
import { CreateRoomDto } from '../hotels/dto/create-room.dto';
import { UpdateHotelPoliciesDto } from '../hotels/dto/update-hotel-policies.dto';
import { DEMO_AIRLINES, DEMO_HOTELS, DEMO_ROUTES, demoModeratorEmail } from './demo-data';
import { databaseHost, demoPassword, DemoSeedConfigurationError, isAcceptablePassword } from './seed-demo';

function errorsOf<T extends object>(dto: new () => T, value: object): string[] {
  return validateSync(plainToInstance(dto, value) as object).map((error) => error.property);
}

describe('demo seed data', () => {
  it('every airline, policy, hotel, room and cabin passes the same DTO rules as the API', () => {
    for (const airline of DEMO_AIRLINES) {
      expect(errorsOf(CreateAirlineDto, { name: airline.name, code: airline.code })).toEqual([]);
      expect(errorsOf(SetBaggagePolicyDto, { extraBagPriceCents: airline.extraBagPriceCents, maxExtraBags: airline.maxExtraBags })).toEqual([]);
      expect(errorsOf(SetCancellationPolicyDto, { cancellationTiers: airline.cancellationTiers })).toEqual([]);
    }
    for (const hotel of DEMO_HOTELS) {
      const { rooms, checkInTime, checkOutTime, cancellationTiers, ...profile } = hotel;
      expect(errorsOf(CreateHotelDto, profile)).toEqual([]);
      expect(errorsOf(UpdateHotelPoliciesDto, { checkInTime, checkOutTime, cancellationTiers })).toEqual([]);
      for (const room of rooms) expect(errorsOf(CreateRoomDto, room)).toEqual([]);
    }
    for (const route of DEMO_ROUTES) for (const cabin of route.cabins) expect(errorsOf(CreateCabinDto, cabin)).toEqual([]);
  });

  it('has unique hotel names, airline codes and flight numbers, so a rerun can find what it made', () => {
    expect(new Set(DEMO_HOTELS.map((hotel) => hotel.name.toLowerCase())).size).toBe(DEMO_HOTELS.length);
    expect(new Set(DEMO_AIRLINES.map((airline) => airline.code)).size).toBe(DEMO_AIRLINES.length);
    const numbers = DEMO_ROUTES.flatMap((route) => [`${route.airline}:${route.number}`, `${route.airline}:${route.number + 1}`]);
    expect(new Set(numbers).size).toBe(numbers.length);
  });

  it('gives moderators reserved example.com addresses', () => {
    expect(demoModeratorEmail('hotel', 0)).toBe('demo.hotel1@example.com');
    expect(demoModeratorEmail('airline', 1)).toBe('demo.airline2@example.com');
  });
});

describe('demo seed password and target', () => {
  it('uses DEMO_SEED_PASSWORD when it follows the account rules', () => {
    expect(demoPassword({ DEMO_SEED_PASSWORD: 'Demo1234' })).toEqual({ password: 'Demo1234', generated: false });
  });

  it('refuses a DEMO_SEED_PASSWORD that breaks the rules', () => {
    expect(() => demoPassword({ DEMO_SEED_PASSWORD: 'short1' })).toThrow(DemoSeedConfigurationError);
    expect(() => demoPassword({ DEMO_SEED_PASSWORD: 'lettersonly' })).toThrow(DemoSeedConfigurationError);
  });

  it('generates a different valid password when none is given', () => {
    const first = demoPassword({});
    const second = demoPassword({});
    expect(first.generated).toBe(true);
    expect(isAcceptablePassword(first.password)).toBe(true);
    expect(first.password).not.toBe(second.password);
  });

  it('names only the host of the database, never the user name or password', () => {
    expect(databaseHost('mongodb+srv://someone:secret@cluster0.abc.mongodb.net/travel?retryWrites=true')).toBe('cluster0.abc.mongodb.net');
    expect(databaseHost('mongodb://127.0.0.1:27017/travel')).toBe('127.0.0.1:27017');
  });
});
