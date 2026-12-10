import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { AccountStatus, PLATFORM_CURRENCY, Role } from '../../common';

/**
 * The shared User schema (collection `users`). Other modules (Admin, Blog, Itineraries, bookings)
 * reference it by `_id`, so do not rename these fields without telling the team.
 */
@Schema({ collection: 'users', timestamps: true })
export class User {
  @Prop({ required: true, trim: true })
  name: string;

  // unique: true creates a unique index; lowercase + trim keep "A@x.com " and "a@x.com" the same account.
  @Prop({ required: true, unique: true, trim: true, lowercase: true })
  email: string;

  // select: false -> the hash is NOT loaded by default; code that needs it must ask with .select('+passwordHash').
  @Prop({ required: true, select: false })
  passwordHash: string;

  // ACC-08 (Ahmed's decision, 2026-12-08): the hashes of the user's previous passwords, newest last, at most
  // PASSWORD_HISTORY_SIZE - 1 of them (the current hash is the fifth). A new password may not match any of them.
  // Temporary passwords issued by an admin are never added. Hidden like passwordHash.
  @Prop({ type: [String], select: false, default: undefined })
  passwordHistory?: string[];

  // ACC-02. Only an explicit `false` means "unverified" (set at registration). No default on purpose: users without
  // the field (existing, seeded, admin-created moderators) count as verified, so nothing else changes behaviour.
  @Prop({ type: Boolean })
  emailVerified?: boolean;

  @Prop({ type: Boolean, default: false })
  mustChangePassword: boolean;

  @Prop({ type: Number, default: 0, min: 0 })
  tokenVersion: number;

  @Prop({ type: Date, select: false })
  temporaryPasswordExpiresAt?: Date;

  @Prop({ type: Boolean, select: false })
  temporaryPasswordConsumed?: boolean;

  @Prop({ type: String, enum: Object.values(Role), default: Role.USER })
  role: Role;

  @Prop({ type: String, enum: Object.values(AccountStatus), default: AccountStatus.ACTIVE })
  status: AccountStatus;

  // A moderator has exactly one of these (set by Admin when the moderator is created).
  @Prop({ type: Types.ObjectId })
  airlineId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId })
  hotelId?: Types.ObjectId;

  // When the user accepted the terms / privacy policy at registration.
  @Prop({ required: true })
  consentAcceptedAt: Date;

  @Prop({ default: PLATFORM_CURRENCY })
  preferredCurrency: string;

  // m10: set when the user deleted their own account (ACC-12). The name became "Deleted user" and the email a placeholder,
  // so their comments and reviews show without naming them and the address is free to register again. Their posts and
  // public itineraries are hidden (ACC-12). Accounts
  // deactivated before this existed have no marker and keep their real name, so their content stays hidden.
  @Prop({ type: Date })
  anonymizedAt?: Date;

  // Optional contact number (ACC-09), stored normalized: optional "+" and 7 to 15 digits. Absent when never set or removed.
  @Prop({ type: String })
  phone?: string;

  // Login lockout (ACC-05). Consecutive wrong passwords; reset to 0 by a successful login.
  @Prop({ type: Number, default: 0 })
  failedAttempts: number;

  // While this is in the future, login is rejected with 423 even for the right password.
  @Prop({ type: Date })
  lockedUntil?: Date;

  // Added by `timestamps: true`; declared so TypeScript knows about them.
  createdAt?: Date;
  updatedAt?: Date;
}

export type UserDocument = HydratedDocument<User>;
export const UserSchema = SchemaFactory.createForClass(User);
