# NestJS 12 Fastify + PostgreSQL + Drizzle Starter

A modern, production-ready NestJS 12 starter template built with **native ESM**, **Fastify 5** (no Express), **PostgreSQL**, **Drizzle ORM**, **Docker**, **Zod v4 Standard Schema**, **JWT Authentication + Refresh Token Rotation**, and **Policy-based RBAC Authorization**.

## Tech Stack

- **Framework**: NestJS 12 (`@nestjs/core`, `@nestjs/common`) with native ESM (`"type": "module"`, TypeScript 6 `nodenext`)
- **HTTP Adapter**: `@nestjs/platform-fastify` + Fastify 5 + `@fastify/static` (Swagger UI assets; zero Express dependencies)
- **Database**: PostgreSQL 17 + `@nestjs/drizzle` + Drizzle ORM + `drizzle-kit` + `pg`
- **Validation**: Native NestJS 12 `StandardSchemaValidationPipe` powered by Zod v4 (responses stay strictly projected via Drizzle columns)
- **OpenAPI / Swagger**: `@nestjs/swagger` (natively converting Zod v4 Standard JSON Schemas)
- **Authentication**: `@nestjs/authentication` (OWASP scrypt `PasswordHasher`, HS256 JWT access tokens, rotating refresh tokens stored in PostgreSQL with reuse/family revocation, `lastLoginAt` tracking)
- **Authorization**: `@nestjs/authorization` (`@Policy()`, `@Can()`, record-level `AuthorizationService`)
- **Security & Observability**: Built-in `app.useSecurityHeaders()`, Zod-validated CORS, `@nestjs/throttler` (proxy-aware IP + per-account login throttling), [`HttpLoggingInterceptor`](src/common/interceptors/http-logging.interceptor.ts), [`TransformResponseInterceptor`](src/common/interceptors/transform-response.interceptor.ts), [`AllExceptionsFilter`](src/common/filters/all-exceptions.filter.ts), `@nestjs/terminus` health checks
- **Testing & Tooling**: Vitest 5 + PGlite (in-process PostgreSQL E2E tests), `oxlint` (`--type-aware`), `prettier`, multi-stage `Dockerfile`, and `compose.yaml`

## Project Structure

```text
├── compose.yaml                     # PostgreSQL + auto-migrate + API containers
├── Dockerfile                       # Multi-stage Node 24 + pnpm production image
├── drizzle.config.ts                # Drizzle Kit CLI configuration
├── drizzle/                         # Generated SQL migrations
├── src/
│   ├── auth/                        # Register, login, refresh rotation, logout, me, password change
│   ├── common/
│   │   ├── decorators/              # @RawResponse() opt-out for response wrapping
│   │   ├── filters/                 # Global Fastify + PostgreSQL exception envelope filter
│   │   ├── interceptors/            # HTTP request logger & unified response envelope
│   │   └── schemas/                 # OpenAPI response envelope helper
│   ├── config/                      # Zod-validated environment schema
│   ├── database/                    # Drizzle schema, DB types, migrator, seed script
│   ├── health/                      # Terminus liveness & PostgreSQL readiness probes
│   ├── users/                       # User CRUD + UserPolicy (admin & self access control)
│   ├── app.module.ts                # Root module wiring Drizzle, Auth, AuthZ, Throttler, Pipes
│   ├── app.setup.ts                 # Shared security headers, CORS, Swagger setup
│   └── main.ts                      # Fastify 5 bootstrap & structured logger
└── test/
    ├── app.e2e-spec.ts              # Full Fastify + PGlite E2E test suite
    └── refresh-token-store.e2e-spec.ts  # Concurrent PostgreSQL store contract tests
```

## Quick Start

### 1. Start PostgreSQL with Docker

```bash
docker compose up -d postgres
```

### 2. Configure Environment

Copy `.env.example` to `.env` if needed (`.env.example` includes development defaults; in production replace `JWT_SECRET` with a random 32+ character secret such as `openssl rand -base64 32`).

```bash
cp .env.example .env
```

### 3. Install, Migrate & Seed

```bash
pnpm install
pnpm db:migrate
pnpm db:seed       # Optional: creates admin@example.com / Admin123456!
```

### 4. Run the App

```bash
pnpm start:dev
```

- API base URL: `http://localhost:3000/api/v1`
- Swagger UI: `http://localhost:3000/docs`
- OpenAPI JSON: `http://localhost:3000/docs-json`

### Full Docker Stack (PostgreSQL + Migrate + API)

```bash
docker compose up --build
```

## Available Scripts

| Command | Description |
| --- | --- |
| `pnpm start:dev` | Start NestJS with Fastify in watch mode |
| `pnpm build` | Build TypeScript (`dist/`) via `nest build` |
| `pnpm start:prod` | Run production build (`node dist/main.js`) |
| `pnpm typecheck` | Run `tsc --noEmit` |
| `pnpm lint` | Run type-aware `oxlint` across `src/` and `test/` |
| `pnpm format` | Format codebase with Prettier |
| `pnpm test` | Run unit tests (`vitest run`) |
| `pnpm test:e2e` | Run E2E tests against in-process PGlite PostgreSQL |
| `pnpm db:generate` | Generate Drizzle SQL migrations from `src/database/schema.ts` |
| `pnpm db:migrate` | Apply pending migrations with `drizzle-kit migrate` |
| `pnpm db:seed` | Seed an initial admin account (`SEED_ADMIN_*` env overrides supported) |

## API Response Format

All business API endpoints return a unified JSON envelope (while `/health/*` probes stay raw for container orchestration and `204 No Content` responses have no body):

- **Success**: `{ "code": 200, "success": true, "message": "OK", "data": ... }`
- **Failure**: `{ "code": 400, "success": false, "error": "Bad Request", "message": "...", "data": null, "timestamp": "...", "path": "..." }`

## API Endpoints

### Health
- `GET /api/v1/health/live` — Liveness probe
- `GET /api/v1/health/ready` — Readiness probe (verifies PostgreSQL `SELECT 1`)

### Auth
- `POST /api/v1/auth/register` — Public user registration (returns access + refresh tokens and user)
- `POST /api/v1/auth/login` — Email/password login (rate-limited per IP and per account; updates `lastLoginAt`)
- `POST /api/v1/auth/refresh` — Rotate refresh token (revokes token family on reuse)
- `POST /api/v1/auth/logout` — Revoke current refresh token family
- `GET /api/v1/auth/me` — Get current authenticated user
- `POST /api/v1/auth/logout-all` — Revoke all refresh tokens for current user
- `POST /api/v1/auth/change-password` — Change password and revoke existing refresh tokens

### Users (RBAC via `UserPolicy`)
- `GET /api/v1/users` — Paginated user list with `search`, `role`, `isActive`, `createdFrom`, `createdTo`, `sortBy`, `sortOrder` filters *(admin only)*
- `POST /api/v1/users` — Create user *(admin only)*
- `GET /api/v1/users/:id` — Get user by UUID *(admin or self)*
- `PATCH /api/v1/users/:id` — Update user *(admin or self; `role` / `isActive` require admin)*
- `DELETE /api/v1/users/:id` — Delete user *(admin only; cannot delete self)*
