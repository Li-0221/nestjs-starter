import { applyDecorators, SetMetadata } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiSecurity } from '@nestjs/swagger';
import { Throttle, minutes } from '@nestjs/throttler';

export const ACCOUNT_THROTTLE_KEY = 'throttle_account';

export const PublicRoute = () => applyDecorators(Public(), ApiSecurity({}));

/** 允许任意已登录用户访问（记录级权限请在 Service 中校验） */
export const Authenticated = () => Can.Anyone();

/** 启用按账号（email + IP）维度的限流 */
export const ThrottleByAccount = (limit = 5, ttl = minutes(15)) =>
  applyDecorators(SetMetadata(ACCOUNT_THROTTLE_KEY, true), Throttle({ account: { limit, ttl } }));
