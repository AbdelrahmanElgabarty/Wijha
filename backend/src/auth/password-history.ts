import { compare } from 'bcryptjs';
import { UsersService } from '../users/users.service';

/** ACC-08 (Ahmed's decision, 2026-12-08): the field error when a new password repeats a recent one. */
export const PASSWORD_REUSED_MESSAGE = `new password must not be one of your last ${UsersService.PASSWORD_HISTORY_SIZE} passwords`;

/** True when `plain` matches one of the bcrypt `hashes`. Checked one by one; the list holds at most five. */
export async function matchesAnyPasswordHash(plain: string, hashes: readonly string[]): Promise<boolean> {
  for (const stored of hashes) {
    if (await compare(plain, stored)) return true;
  }
  return false;
}
