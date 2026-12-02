import { PasswordHasher } from '@nestjs/authentication';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { users } from './schema.js';
import { normalizeEmail } from '../users/users.repository.js';

async function seed() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL environment variable is required');
  }

  const adminEmail = normalizeEmail(process.env.SEED_ADMIN_EMAIL ?? 'admin@example.com');
  const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? 'Admin123456!';
  const adminName = process.env.SEED_ADMIN_NAME ?? 'Administrator';

  const pool = new Pool({ connectionString: databaseUrl });
  try {
    const db = drizzle(pool);
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, adminEmail));

    if (existing) {
      console.log(`Admin user already exists: ${adminEmail}`);
      return;
    }

    const hasher = new PasswordHasher();
    const passwordHash = await hasher.hash(adminPassword);
    const [created] = await db
      .insert(users)
      .values({
        email: adminEmail,
        name: adminName,
        passwordHash,
        role: 'admin',
        isActive: true,
      })
      .returning({ id: users.id, email: users.email, role: users.role });

    console.log('Seeded initial admin user:', created);
  } finally {
    await pool.end();
  }
}

void seed();
