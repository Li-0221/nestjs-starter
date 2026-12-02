import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { HealthCheck, HealthCheckService } from '@nestjs/terminus';
import { SkipThrottle } from '@nestjs/throttler';
import { PublicRoute } from '../auth/auth.decorators.js';
import { RawResponse } from '../common/interceptors/transform-response.interceptor.js';
import { DatabaseHealthIndicator } from './database.health.js';

@ApiTags('健康检查')
@PublicRoute()
@SkipThrottle()
@RawResponse()
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly database: DatabaseHealthIndicator,
  ) {}

  @Get('live')
  @HealthCheck()
  @ApiOperation({ summary: '存活探针' })
  live() {
    return this.health.check([]);
  }

  @Get('ready')
  @HealthCheck()
  @ApiOperation({ summary: '就绪探针（PostgreSQL 连通性）' })
  ready() {
    return this.health.check([() => this.database.isHealthy('database')]);
  }
}
