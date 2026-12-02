import { rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { PasswordHasher } from '@nestjs/authentication';
import { getDrizzleToken } from '@nestjs/drizzle';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import type { Database } from '../src/database/database.types.js';
import * as schema from '../src/database/schema.js';
import { users } from '../src/database/schema.js';

interface AuthPayload {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  tokenType: 'Bearer';
  user: {
    id: string;
    email: string;
    name: string;
    role: 'admin' | 'user';
    isActive: boolean;
    lastLoginAt: string | null;
    createdAt: string;
    updatedAt: string;
  };
}

function createMultipartBody(
  fieldName: string,
  filename: string,
  content: string | Buffer,
  contentType = 'text/plain',
) {
  const boundary = '----nestjsStarterBoundary7d9a';
  const header = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="${fieldName}"; filename="${filename}"\r\n` +
      `Content-Type: ${contentType}\r\n\r\n`,
  );
  const body = typeof content === 'string' ? Buffer.from(content) : content;
  const footer = Buffer.from(`\r\n--${boundary}--\r\n`);
  return {
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
    payload: Buffer.concat([header, body, footer]),
  };
}

describe('NestJS Fastify Drizzle Starter (e2e)', () => {
  const pglite = new PGlite();
  let db: ReturnType<typeof drizzle<typeof schema>>;
  let app: NestFastifyApplication;

  beforeAll(async () => {
    db = drizzle(pglite, { schema });
    await migrate(db, {
      migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)),
    });

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(getDrizzleToken())
      .useValue(db as unknown as Database)
      .overrideProvider(PasswordHasher)
      .useValue(new PasswordHasher({ logN: 10 }))
      .compile();

    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    await configureApp(app);

    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app.close();
    await pglite.close();
    await rm(path.resolve(process.cwd(), process.env.UPLOAD_DIR ?? '.test-uploads'), {
      recursive: true,
      force: true,
    });
  });

  async function registerUser(email: string, name: string, password = 'StrongPassword123!') {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { email, name, password },
    });
    expect(res.statusCode).toBe(201);
    return res.json<AuthPayload>();
  }

  it('serves health probes with built-in security headers', async () => {
    const live = await app.inject({ method: 'GET', url: '/api/v1/health/live' });
    expect(live.statusCode).toBe(200);
    expect(live.json()).toMatchObject({ status: 'ok' });
    expect(live.headers['x-content-type-options']).toBe('nosniff');
    expect(live.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(live.headers['x-powered-by']).toBeUndefined();

    const ready = await app.inject({ method: 'GET', url: '/api/v1/health/ready' });
    expect(ready.statusCode).toBe(200);
    expect(ready.json()).toMatchObject({
      status: 'ok',
      info: { database: { status: 'up' } },
    });
  });

  it('generates OpenAPI JSON schema and Swagger UI on Fastify', async () => {
    const docs = await app.inject({ method: 'GET', url: '/docs-json' });
    expect(docs.statusCode).toBe(200);
    const spec = docs.json<{
      paths: Record<string, unknown>;
    }>();
    expect(spec.paths['/api/v1/auth/register']).toBeDefined();
    expect(spec.paths['/api/v1/auth/login']).toBeDefined();
    expect(spec.paths['/api/v1/users']).toBeDefined();
    expect(spec.paths['/api/v1/users/{id}']).toBeDefined();
    expect(spec.paths['/api/v1/upload/file']).toBeDefined();
    expect(spec.paths['/api/v1/upload/chunk']).toBeDefined();
    expect(spec.paths['/api/v1/upload/merge']).toBeDefined();

    const ui = await app.inject({ method: 'GET', url: '/docs' });
    expect(ui.statusCode).toBe(200);
    expect(ui.body).toContain('Swagger UI');
  });

  it('rejects unauthenticated requests and returns structured validation errors', async () => {
    const unauthMe = await app.inject({ method: 'GET', url: '/api/v1/auth/me' });
    expect(unauthMe.statusCode).toBe(401);

    const unauthUsers = await app.inject({ method: 'GET', url: '/api/v1/users' });
    expect(unauthUsers.statusCode).toBe(401);

    const badRegister = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { email: 'not-an-email', name: '', password: '123' },
    });
    expect(badRegister.statusCode).toBe(400);
    expect(badRegister.json()).toMatchObject({
      statusCode: 400,
      path: '/api/v1/auth/register',
    });
    expect(badRegister.json<{ timestamp: string }>().timestamp).toBeDefined();
  });

  it('registers, logs in (updating lastLoginAt), rotates refresh tokens, and detects reuse', async () => {
    const registered = await registerUser('Ada@Example.com', 'Ada Lovelace');
    expect(registered.tokenType).toBe('Bearer');
    expect(registered.user.email).toBe('ada@example.com');
    expect(registered.user.role).toBe('user');
    expect(registered.user.lastLoginAt).toBeNull();
    expect((registered.user as Record<string, unknown>).passwordHash).toBeUndefined();

    const duplicate = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { email: 'ada@example.com', name: 'Ada', password: 'StrongPassword123!' },
    });
    expect(duplicate.statusCode).toBe(409);

    const loggedIn = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'ADA@example.com', password: 'StrongPassword123!' },
    });
    expect(loggedIn.statusCode).toBe(200);
    const loginPayload = loggedIn.json<AuthPayload>();
    expect(loginPayload.user.lastLoginAt).not.toBeNull();

    const me = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${registered.accessToken}` },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({
      id: registered.user.id,
      email: 'ada@example.com',
      name: 'Ada Lovelace',
    });
    expect(me.json<{ lastLoginAt: string | null }>().lastLoginAt).toBe(
      loginPayload.user.lastLoginAt,
    );

    // Rotate refresh token once
    const refreshed = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: loginPayload.refreshToken },
    });
    expect(refreshed.statusCode).toBe(200);
    const nextPair = refreshed.json<{ refreshToken: string; accessToken: string }>();
    expect(nextPair.refreshToken).not.toBe(loginPayload.refreshToken);

    // Reusing the spent refresh token revokes the whole token family
    const reused = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: loginPayload.refreshToken },
    });
    expect(reused.statusCode).toBe(401);

    const successorAfterReuse = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: nextPair.refreshToken },
    });
    expect(successorAfterReuse.statusCode).toBe(401);

    // Logout revokes the token cleanly
    const logoutRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      payload: { refreshToken: registered.refreshToken },
    });
    expect(logoutRes.statusCode).toBe(204);

    const refreshAfterLogout = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: registered.refreshToken },
    });
    expect(refreshAfterLogout.statusCode).toBe(401);
  });

  it('changes password and revokes existing refresh tokens', async () => {
    const user = await registerUser('grace@example.com', 'Grace Hopper');

    const wrongCurrent = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/change-password',
      headers: { authorization: `Bearer ${user.accessToken}` },
      payload: { currentPassword: 'WrongPassword!', newPassword: 'NewStrongPassword123!' },
    });
    expect(wrongCurrent.statusCode).toBe(401);

    const changed = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/change-password',
      headers: { authorization: `Bearer ${user.accessToken}` },
      payload: { currentPassword: 'StrongPassword123!', newPassword: 'NewStrongPassword123!' },
    });
    expect(changed.statusCode).toBe(204);

    const oldRefresh = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: user.refreshToken },
    });
    expect(oldRefresh.statusCode).toBe(401);

    const newLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'grace@example.com', password: 'NewStrongPassword123!' },
    });
    expect(newLogin.statusCode).toBe(200);
    const latestPair = newLogin.json<AuthPayload>();

    const logoutAll = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout-all',
      headers: { authorization: `Bearer ${latestPair.accessToken}` },
    });
    expect(logoutAll.statusCode).toBe(204);

    const refreshAfterLogoutAll = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: latestPair.refreshToken },
    });
    expect(refreshAfterLogoutAll.statusCode).toBe(401);
  });

  it('enforces RBAC policies and full user CRUD with date/sort filters', async () => {
    const alice = await registerUser('alice@example.com', 'Alice');
    const bob = await registerUser('bob@example.com', 'Bob');
    const adminSeed = await registerUser('admin@example.com', 'Super Admin');

    await db.update(users).set({ role: 'admin' }).where(eq(users.id, adminSeed.user.id));

    const asAlice = { authorization: `Bearer ${alice.accessToken}` };
    const asAdmin = { authorization: `Bearer ${adminSeed.accessToken}` };

    expect(
      (await app.inject({ method: 'GET', url: '/api/v1/users', headers: asAlice })).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/users',
          headers: asAlice,
          payload: { email: 'x@example.com', name: 'X', password: 'Password123!' },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (await app.inject({ method: 'GET', url: `/api/v1/users/${bob.user.id}`, headers: asAlice }))
        .statusCode,
    ).toBe(403);

    const selfRead = await app.inject({
      method: 'GET',
      url: `/api/v1/users/${alice.user.id}`,
      headers: asAlice,
    });
    expect(selfRead.statusCode).toBe(200);

    const selfUpdate = await app.inject({
      method: 'PATCH',
      url: `/api/v1/users/${alice.user.id}`,
      headers: asAlice,
      payload: { name: 'Alice Updated' },
    });
    expect(selfUpdate.statusCode).toBe(200);
    expect(selfUpdate.json()).toMatchObject({ name: 'Alice Updated' });

    const escalate = await app.inject({
      method: 'PATCH',
      url: `/api/v1/users/${alice.user.id}`,
      headers: asAlice,
      payload: { role: 'admin' },
    });
    expect(escalate.statusCode).toBe(403);

    const createdByAdmin = await app.inject({
      method: 'POST',
      url: '/api/v1/users',
      headers: asAdmin,
      payload: {
        email: 'charlie@example.com',
        name: 'Charlie',
        password: 'Password123!',
        role: 'user',
      },
    });
    expect(createdByAdmin.statusCode).toBe(201);
    const charlie = createdByAdmin.json<{ id: string; email: string }>();
    expect(charlie.email).toBe('charlie@example.com');

    const nowIso = new Date(Date.now() + 60_000).toISOString();
    const listed = await app.inject({
      method: 'GET',
      url: `/api/v1/users?search=charlie&role=user&isActive=true&createdTo=${encodeURIComponent(nowIso)}&sortBy=name&sortOrder=asc&page=1&limit=10`,
      headers: asAdmin,
    });
    expect(listed.statusCode).toBe(200);
    expect(listed.json()).toMatchObject({
      meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });
    expect(listed.json<{ items: Array<{ id: string }> }>().items[0]?.id).toBe(charlie.id);

    const deactivated = await app.inject({
      method: 'PATCH',
      url: `/api/v1/users/${bob.user.id}`,
      headers: asAdmin,
      payload: { isActive: false },
    });
    expect(deactivated.statusCode).toBe(200);
    expect(deactivated.json()).toMatchObject({ isActive: false });

    const bobMeAfterDisable = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${bob.accessToken}` },
    });
    expect(bobMeAfterDisable.statusCode).toBe(401);

    const selfDelete = await app.inject({
      method: 'DELETE',
      url: `/api/v1/users/${adminSeed.user.id}`,
      headers: asAdmin,
    });
    expect(selfDelete.statusCode).toBe(403);

    const deleted = await app.inject({
      method: 'DELETE',
      url: `/api/v1/users/${charlie.id}`,
      headers: asAdmin,
    });
    expect(deleted.statusCode).toBe(204);

    const afterDelete = await app.inject({
      method: 'GET',
      url: `/api/v1/users/${charlie.id}`,
      headers: asAdmin,
    });
    expect(afterDelete.statusCode).toBe(404);
  });

  it('supports Fastify multipart single upload, chunked upload/merge, and static serving', async () => {
    const uploader = await registerUser('uploader@example.com', 'Uploader');
    const authHeader = { authorization: `Bearer ${uploader.accessToken}` };

    // Unauthenticated upload is blocked
    const singlePart = createMultipartBody('file', '../../hello world.txt', 'hello fastify');
    const unauthUpload = await app.inject({
      method: 'POST',
      url: '/api/v1/upload/file',
      headers: singlePart.headers,
      payload: singlePart.payload,
    });
    expect(unauthUpload.statusCode).toBe(401);

    // Single file upload sanitizes filename and serves via /uploads/
    const uploaded = await app.inject({
      method: 'POST',
      url: '/api/v1/upload/file',
      headers: { ...authHeader, ...singlePart.headers },
      payload: singlePart.payload,
    });
    expect(uploaded.statusCode).toBe(201);
    const uploadedJson = uploaded.json<{
      filename: string;
      originalName: string;
      size: number;
      url: string;
    }>();
    expect(uploadedJson.originalName).toBe('hello_world.txt');
    expect(uploadedJson.size).toBe(Buffer.byteLength('hello fastify'));
    expect(uploadedJson.url).toMatch(/^\/uploads\//);

    const fetched = await app.inject({ method: 'GET', url: uploadedJson.url });
    expect(fetched.statusCode).toBe(200);
    expect(fetched.body).toBe('hello fastify');

    // Reject path traversal hash in chunk upload
    const badChunk = createMultipartBody('file', 'chunk', 'abc');
    const badHashRes = await app.inject({
      method: 'POST',
      url: '/api/v1/upload/chunk?hash=../escape&index=0',
      headers: { ...authHeader, ...badChunk.headers },
      payload: badChunk.payload,
    });
    expect(badHashRes.statusCode).toBe(400);

    // Chunked upload + merge
    const fileHash = 'sha256_demo_hash_1234';
    const chunk0 = createMultipartBody('file', 'part0', 'Hello, ');
    const chunk1 = createMultipartBody('file', 'part1', 'Chunked Fastify!');

    const res0 = await app.inject({
      method: 'POST',
      url: `/api/v1/upload/chunk?hash=${fileHash}&index=0`,
      headers: { ...authHeader, ...chunk0.headers },
      payload: chunk0.payload,
    });
    expect(res0.statusCode).toBe(201);

    const res1 = await app.inject({
      method: 'POST',
      url: `/api/v1/upload/chunk?hash=${fileHash}&index=1`,
      headers: { ...authHeader, ...chunk1.headers },
      payload: chunk1.payload,
    });
    expect(res1.statusCode).toBe(201);

    const merged = await app.inject({
      method: 'POST',
      url: '/api/v1/upload/merge',
      headers: authHeader,
      payload: { hash: fileHash, filename: 'greeting.txt' },
    });
    expect(merged.statusCode).toBe(201);
    const mergedJson = merged.json<{ url: string; size: number }>();
    expect(mergedJson.size).toBe(Buffer.byteLength('Hello, Chunked Fastify!'));

    const mergedFetched = await app.inject({ method: 'GET', url: mergedJson.url });
    expect(mergedFetched.statusCode).toBe(200);
    expect(mergedFetched.body).toBe('Hello, Chunked Fastify!');
  });

  it('rate-limits repeated failed login attempts per account', async () => {
    const email = 'throttled@example.com';
    await registerUser(email, 'Throttled User');

    for (let i = 0; i < 5; i++) {
      const attempt = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email, password: 'WrongPassword123!' },
      });
      expect(attempt.statusCode).toBe(401);
    }

    const sixth = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email, password: 'WrongPassword123!' },
    });
    expect(sixth.statusCode).toBe(429);
  });
});
