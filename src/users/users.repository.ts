import { ConflictException, Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, count, desc, eq, gte, ilike, lte, or, type SQL } from 'drizzle-orm';
import type { Database } from '../database/database.types.js';
import { isUniqueViolation } from '../database/postgres-errors.js';
import { users } from '../database/schema.js';
import type { PaginatedUsers, User, UserRole } from './user.js';
import type { ListUsersQuery } from './users.schemas.js';

const publicUserColumns = {
  id: users.id,
  email: users.email,
  name: users.name,
  role: users.role,
  isActive: users.isActive,
  lastLoginAt: users.lastLoginAt,
  createdAt: users.createdAt,
  updatedAt: users.updatedAt,
};

export interface CreateUserRecordInput {
  email: string;
  name: string;
  passwordHash: string;
  role?: UserRole;
  isActive?: boolean;
}

export interface UpdateUserRecordInput {
  email?: string;
  name?: string;
  passwordHash?: string;
  role?: UserRole;
  isActive?: boolean;
}

/**
 * Data access layer for users. Password hashes never leave this repository
 * except via `findCredentials()` for authentication checks.
 */
@Injectable()
export class UsersRepository {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  async findAll(query: ListUsersQuery): Promise<PaginatedUsers> {
    const conditions: SQL[] = [];

    if (query.role !== undefined) {
      conditions.push(eq(users.role, query.role));
    }
    if (query.isActive !== undefined) {
      conditions.push(eq(users.isActive, query.isActive));
    }
    if (query.search) {
      const pattern = `%${escapeLike(query.search)}%`;
      const searchFilter = or(ilike(users.email, pattern), ilike(users.name, pattern));
      if (searchFilter) {
        conditions.push(searchFilter);
      }
    }
    if (query.createdFrom) {
      conditions.push(gte(users.createdAt, new Date(query.createdFrom)));
    }
    if (query.createdTo) {
      conditions.push(lte(users.createdAt, new Date(query.createdTo)));
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;
    const offset = (query.page - 1) * query.limit;
    const sortColumn = SORT_COLUMNS[query.sortBy];
    const orderDirection = query.sortOrder === 'asc' ? asc : desc;

    const [items, [{ total }]] = await Promise.all([
      this.db
        .select(publicUserColumns)
        .from(users)
        .where(where)
        .orderBy(orderDirection(sortColumn), desc(users.id))
        .limit(query.limit)
        .offset(offset),
      this.db.select({ total: count() }).from(users).where(where),
    ]);

    return {
      items,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
      },
    };
  }

  async findById(id: string): Promise<User | null> {
    const [user] = await this.db.select(publicUserColumns).from(users).where(eq(users.id, id));
    return user ?? null;
  }

  async findCredentials(email: string): Promise<{ user: User; passwordHash: string } | null> {
    const [row] = await this.db
      .select()
      .from(users)
      .where(eq(users.email, normalizeEmail(email)));
    if (!row) {
      return null;
    }
    const { passwordHash, ...user } = row;
    return { user, passwordHash };
  }

  async create(input: CreateUserRecordInput): Promise<User | null> {
    const [created] = await this.db
      .insert(users)
      .values({
        email: normalizeEmail(input.email),
        name: input.name.trim(),
        passwordHash: input.passwordHash,
        role: input.role ?? 'user',
        isActive: input.isActive ?? true,
      })
      .onConflictDoNothing({ target: users.email })
      .returning(publicUserColumns);

    return created ?? null;
  }

  async update(id: string, input: UpdateUserRecordInput): Promise<User | null> {
    const values: Partial<typeof users.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (input.email !== undefined) {
      values.email = normalizeEmail(input.email);
    }
    if (input.name !== undefined) {
      values.name = input.name.trim();
    }
    if (input.passwordHash !== undefined) {
      values.passwordHash = input.passwordHash;
    }
    if (input.role !== undefined) {
      values.role = input.role;
    }
    if (input.isActive !== undefined) {
      values.isActive = input.isActive;
    }

    try {
      const [updated] = await this.db
        .update(users)
        .set(values)
        .where(eq(users.id, id))
        .returning(publicUserColumns);

      return updated ?? null;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Email already registered');
      }
      throw error;
    }
  }

  async updatePasswordHash(id: string, passwordHash: string): Promise<void> {
    await this.db
      .update(users)
      .set({ passwordHash, updatedAt: new Date() })
      .where(eq(users.id, id));
  }

  async touchLastLogin(id: string): Promise<Date> {
    const now = new Date();
    await this.db.update(users).set({ lastLoginAt: now, updatedAt: now }).where(eq(users.id, id));
    return now;
  }

  async remove(id: string): Promise<boolean> {
    const deleted = await this.db.delete(users).where(eq(users.id, id)).returning({ id: users.id });
    return deleted.length > 0;
  }
}

const SORT_COLUMNS = {
  createdAt: users.createdAt,
  lastLoginAt: users.lastLoginAt,
  name: users.name,
} as const;

export function normalizeEmail(email: string): string {
  return email.trim().normalize('NFC').toLowerCase();
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}
