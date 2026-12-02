import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { PasswordHasher, TokenService } from '@nestjs/authentication';
import { getDrizzleToken } from '@nestjs/drizzle';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import * as schema from '../src/database/schema.js';
import { type Database, users } from '../src/database/schema.js';

interface Envelope<T> {
  code: number;
  success: boolean;
  message: string;
  data: T;
}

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
    configureApp(app);

    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app.close();
    await pglite.close();
  });

  async function registerUser(email: string, name: string, password = 'StrongPassword123!') {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { email, name, password },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json<Envelope<AuthPayload>>();
    expect(body).toMatchObject({ code: 201, success: true, message: 'OK' });
    return body.data;
  }

  it('serves raw health probes with built-in security headers and request id', async () => {
    const live = await app.inject({ method: 'GET', url: '/api/v1/health/live' });
    expect(live.statusCode).toBe(200);
    expect(live.json()).toMatchObject({ status: 'ok' });
    expect(live.headers['x-content-type-options']).toBe('nosniff');
    expect(live.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(live.headers['x-powered-by']).toBeUndefined();
    expect(live.headers['x-request-id']).toBeTruthy();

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

    const ui = await app.inject({ method: 'GET', url: '/docs' });
    expect(ui.statusCode).toBe(200);
    expect(ui.body).toContain('Swagger UI');
  });

  it('wraps unauthenticated and validation failures in unified error envelope', async () => {
    const unauthMe = await app.inject({ method: 'GET', url: '/api/v1/auth/me' });
    expect(unauthMe.statusCode).toBe(401);
    expect(unauthMe.headers['x-request-id']).toBeTruthy();
    expect(unauthMe.json()).toMatchObject({
      code: 401,
      success: false,
      data: null,
      path: '/api/v1/auth/me',
    });

    const tokenService = app.get(TokenService);
    const nonUuidToken = await tokenService.issue('not-a-uuid');
    const badSubMe = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${nonUuidToken.accessToken}` },
    });
    expect(badSubMe.statusCode).toBe(401);

    const unauthUsers = await app.inject({ method: 'GET', url: '/api/v1/users' });
    expect(unauthUsers.statusCode).toBe(401);
    expect(unauthUsers.json()).toMatchObject({ code: 401, success: false, data: null });

    const badRegister = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { email: 'not-an-email', name: '', password: '123' },
    });
    expect(badRegister.statusCode).toBe(400);
    expect(badRegister.json()).toMatchObject({
      code: 400,
      success: false,
      error: 'Bad Request',
      data: null,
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
    expect(duplicate.json()).toMatchObject({ code: 409, success: false, data: null });

    const loggedIn = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'ADA@example.com', password: 'StrongPassword123!' },
    });
    expect(loggedIn.statusCode).toBe(200);
    const loginBody = loggedIn.json<Envelope<AuthPayload>>();
    expect(loginBody).toMatchObject({ code: 200, success: true });
    const loginPayload = loginBody.data;
    expect(loginPayload.user.lastLoginAt).not.toBeNull();

    const me = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${registered.accessToken}` },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({
      code: 200,
      success: true,
      data: {
        id: registered.user.id,
        email: 'ada@example.com',
        name: 'Ada Lovelace',
        lastLoginAt: loginPayload.user.lastLoginAt,
      },
    });

    // Rotate refresh token once
    const refreshed = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: loginPayload.refreshToken },
    });
    expect(refreshed.statusCode).toBe(200);
    const nextPair = refreshed.json<Envelope<{ refreshToken: string; accessToken: string }>>().data;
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
    const latestPair = newLogin.json<Envelope<AuthPayload>>().data;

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

    const forbiddenList = await app.inject({
      method: 'GET',
      url: '/api/v1/users',
      headers: asAlice,
    });
    expect(forbiddenList.statusCode).toBe(403);
    expect(forbiddenList.json()).toMatchObject({ code: 403, success: false, data: null });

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
    expect(selfRead.json()).toMatchObject({
      code: 200,
      success: true,
      data: { id: alice.user.id },
    });

    const selfUpdate = await app.inject({
      method: 'PATCH',
      url: `/api/v1/users/${alice.user.id}`,
      headers: asAlice,
      payload: { name: 'Alice Updated' },
    });
    expect(selfUpdate.statusCode).toBe(200);
    expect(selfUpdate.json()).toMatchObject({
      code: 200,
      success: true,
      data: { name: 'Alice Updated' },
    });

    const escalate = await app.inject({
      method: 'PATCH',
      url: `/api/v1/users/${alice.user.id}`,
      headers: asAlice,
      payload: { role: 'admin' },
    });
    expect(escalate.statusCode).toBe(403);

    const selfPasswordBypass = await app.inject({
      method: 'PATCH',
      url: `/api/v1/users/${alice.user.id}`,
      headers: asAlice,
      payload: { password: 'BypassedPassword123!' },
    });
    expect(selfPasswordBypass.statusCode).toBe(403);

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
    expect(createdByAdmin.json()).toMatchObject({ code: 201, success: true, message: 'OK' });
    const charlie = createdByAdmin.json<Envelope<{ id: string; email: string }>>().data;
    expect(charlie.email).toBe('charlie@example.com');

    // Admin password reset via PATCH /users/:id revokes target refresh tokens
    const aliceLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'alice@example.com', password: 'StrongPassword123!' },
    });
    expect(aliceLogin.statusCode).toBe(200);
    const aliceRefresh = aliceLogin.json<Envelope<AuthPayload>>().data.refreshToken;

    const resetByAdmin = await app.inject({
      method: 'PATCH',
      url: `/api/v1/users/${alice.user.id}`,
      headers: asAdmin,
      payload: { password: 'AdminResetPassword123!' },
    });
    expect(resetByAdmin.statusCode).toBe(200);

    const aliceRefreshAfterReset = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: aliceRefresh },
    });
    expect(aliceRefreshAfterReset.statusCode).toBe(401);

    const aliceLoginAfterReset = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'alice@example.com', password: 'AdminResetPassword123!' },
    });
    expect(aliceLoginAfterReset.statusCode).toBe(200);

    const nowIso = new Date(Date.now() + 60_000).toISOString();
    const listed = await app.inject({
      method: 'GET',
      url: `/api/v1/users?search=charlie&role=user&isActive=true&createdTo=${encodeURIComponent(nowIso)}&sortBy=name&sortOrder=asc&page=1&limit=10`,
      headers: asAdmin,
    });
    expect(listed.statusCode).toBe(200);
    expect(listed.json()).toMatchObject({
      code: 200,
      success: true,
      data: {
        meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
      },
    });
    expect(listed.json<Envelope<{ items: Array<{ id: string }> }>>().data.items[0]?.id).toBe(
      charlie.id,
    );

    const deactivated = await app.inject({
      method: 'PATCH',
      url: `/api/v1/users/${bob.user.id}`,
      headers: asAdmin,
      payload: { isActive: false },
    });
    expect(deactivated.statusCode).toBe(200);
    expect(deactivated.json()).toMatchObject({
      code: 200,
      success: true,
      data: { isActive: false },
    });

    const bobMeAfterDisable = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${bob.accessToken}` },
    });
    expect(bobMeAfterDisable.statusCode).toBe(401);

    const nonAdminDelete = await app.inject({
      method: 'DELETE',
      url: '/api/v1/users/00000000-0000-4000-8000-000000000099',
      headers: asAlice,
    });
    expect(nonAdminDelete.statusCode).toBe(403);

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
    expect(afterDelete.json()).toMatchObject({ code: 404, success: false, data: null });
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
    expect(sixth.json()).toMatchObject({ code: 429, success: false, data: null });
  });

  it('does not apply per-account login throttling to other endpoints with email bodies', async () => {
    const admin = await registerUser('admin-throttle-check@example.com', 'Admin');
    await db.update(users).set({ role: 'admin' }).where(eq(users.id, admin.user.id));

    for (let i = 0; i < 6; i++) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/users',
        headers: { authorization: `Bearer ${admin.accessToken}` },
        payload: {
          email: 'same-target@example.com',
          name: 'Repeated',
          password: 'Password123!',
        },
      });
      expect(res.statusCode).toBe(i === 0 ? 201 : 409);
    }
  });
});
