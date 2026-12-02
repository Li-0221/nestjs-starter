import { Module, StandardSchemaValidationPipe } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE, Reflector } from '@nestjs/core';
import { AuthenticationModule } from '@nestjs/authentication';
import { AuthorizationModule } from '@nestjs/authorization';
import { DrizzleModule } from '@nestjs/drizzle';
import { ThrottlerGuard, ThrottlerModule, minutes, normalizeIp } from '@nestjs/throttler';
import { drizzle } from 'drizzle-orm/node-postgres';
import { ACCOUNT_THROTTLE_KEY } from './auth/auth.decorators.js';
import { AuthModule } from './auth/auth.module.js';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';
import { TransformResponseInterceptor } from './common/interceptors/transform-response.interceptor.js';
import { envSchema, type Env } from './config/env.schema.js';
import * as schema from './database/schema.js';
import { HealthModule } from './health/health.module.js';
import { normalizeEmail } from './users/user.js';
import { UsersModule } from './users/users.module.js';

const reflector = new Reflector();

function getClientIp(req: Record<string, any>): string {
  const proxied = Array.isArray(req.ips) && typeof req.ips[0] === 'string' ? req.ips[0] : undefined;
  const rawIp = proxied ?? (typeof req.ip === 'string' ? req.ip : '');
  return normalizeIp(rawIp);
}

function accountEmail(req: { body?: { email?: unknown } }): string {
  const email = req.body?.email;
  return typeof email === 'string' ? normalizeEmail(email) : '';
}

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: process.env.NODE_ENV === 'test',
      validationSchema: envSchema,
    }),
    DrizzleModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        drizzle,
        connection: config.get('DATABASE_URL', { infer: true }),
        schema,
      }),
    }),
    AuthenticationModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        accessToken: {
          key: config.get('JWT_SECRET', { infer: true }),
          issuer: 'nestjs-starter',
          audience: 'nestjs-starter',
          ttl: config.get('ACCESS_TOKEN_TTL', { infer: true }),
        },
        refreshToken: {
          ttl: config.get('REFRESH_TOKEN_TTL', { infer: true }),
          absoluteTtl: config.get('REFRESH_TOKEN_ABSOLUTE_TTL', { infer: true }),
        },
      }),
    }),
    AuthorizationModule.forRoot(),
    ThrottlerModule.forRoot([
      {
        name: 'default',
        ttl: minutes(1),
        limit: 100,
        getTracker: (req) => getClientIp(req),
      },
      {
        name: 'account',
        ttl: minutes(15),
        limit: 5,
        skipIf: (context) => {
          const enabled = reflector.getAllAndOverride<boolean>(ACCOUNT_THROTTLE_KEY, [
            context.getHandler(),
            context.getClass(),
          ]);
          return !enabled || !accountEmail(context.switchToHttp().getRequest());
        },
        getTracker: (req) => `${accountEmail(req)}|${getClientIp(req)}`,
      },
    ]),
    HealthModule,
    UsersModule,
    AuthModule,
  ],
  providers: [
    { provide: APP_PIPE, useClass: StandardSchemaValidationPipe },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_INTERCEPTOR, useClass: TransformResponseInterceptor },
    ThrottlerGuard,
    { provide: APP_GUARD, useExisting: ThrottlerGuard },
  ],
})
export class AppModule {}
