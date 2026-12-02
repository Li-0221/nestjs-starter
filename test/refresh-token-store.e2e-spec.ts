import { fileURLToPath } from 'node:url';
import { AuthenticationStorage } from '@nestjs/authentication';
import { authenticationStoreContract } from '@nestjs/authentication/testing';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { DrizzleRefreshTokenStore } from '../src/auth/drizzle-refresh-token.store.js';
import type { Database } from '../src/database/database.types.js';
import * as schema from '../src/database/schema.js';

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!testDatabaseUrl)('DrizzleRefreshTokenStore (PostgreSQL contract)', () => {
  const pool = new Pool({ connectionString: testDatabaseUrl });
  const db = drizzle(pool, { schema }) as unknown as Database;

  beforeAll(async () => {
    await migrate(db, {
      migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)),
    });
  });

  afterAll(async () => {
    await pool.end();
  });

  async function emptyStore() {
    await pool.query('TRUNCATE refresh_tokens');
    return { refreshTokens: new DrizzleRefreshTokenStore(db, new AuthenticationStorage()) };
  }

  for (const contractTest of authenticationStoreContract(emptyStore, {
    contracts: ['refreshTokens'],
    concurrent: true,
  })) {
    it(contractTest.name, () => contractTest.run());
  }
});
