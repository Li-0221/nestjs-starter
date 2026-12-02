import { applyDecorators, SetMetadata } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiSecurity } from '@nestjs/swagger';
import { Throttle, minutes } from '@nestjs/throttler';

export const ACCOUNT_THROTTLE_KEY = 'throttle_account';

/** Marks a route or controller as public for auth guards and OpenAPI docs. */
export const PublicRoute = () => applyDecorators(Public(), ApiSecurity({}));

/** Allows any authenticated user to access a route (pair with service-level record checks). */
export const Authenticated = () => Can.Anyone();

/** Enables the per-account (`email + ip`) rate limiter on a route. */
export const ThrottleByAccount = (limit = 5, ttl = minutes(15)) =>
  applyDecorators(SetMetadata(ACCOUNT_THROTTLE_KEY, true), Throttle({ account: { limit, ttl } }));
