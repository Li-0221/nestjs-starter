import type { Paginated } from '../common/pagination.js';
import type { UserRow } from '../database/schema.js';

export type UserRole = UserRow['role'];
export type User = Omit<UserRow, 'passwordHash'>;
export type PaginatedUsers = Paginated<User>;

export function normalizeEmail(email: string): string {
  return email.trim().normalize('NFC').toLowerCase();
}
