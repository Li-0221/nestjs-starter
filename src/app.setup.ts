import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { normalizeIp } from '@nestjs/throttler';
import type { Env } from './config/env.schema.js';

/** Applies security headers, graceful shutdown, request logging, CORS, and OpenAPI docs. */
export function configureApp(app: NestFastifyApplication): ConfigService<Env, true> {
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  const production = config.get('NODE_ENV', { infer: true }) === 'production';

  app.useSecurityHeaders();
  app.enableShutdownHooks();
  app.setGlobalPrefix('api/v1');

  const corsOrigins = config.get('CORS_ORIGINS', { infer: true });
  app.enableCors({
    origin: corsOrigins.length > 0 ? corsOrigins : false,
  });

  const httpLogger = new Logger('HTTP');
  const fastify = app.getHttpAdapter().getInstance();

  fastify.addHook('onRequest', (request, reply, done) => {
    reply.header('x-request-id', request.id);
    done();
  });

  fastify.addHook('onResponse', (request, reply, done) => {
    const rawIp = request.ips?.[0] ?? request.ip ?? '';
    const ip = rawIp ? normalizeIp(rawIp) : '-';
    const durationMs = Math.round(reply.elapsedTime);
    const summary = `[${request.id}] ${request.method} ${request.url} ${reply.statusCode} - ${ip} +${durationMs}ms`;

    if (reply.statusCode >= 500) {
      httpLogger.error(summary);
    } else if (reply.statusCode >= 400) {
      httpLogger.warn(summary);
    } else {
      httpLogger.log(summary);
    }
    done();
  });

  if (!production) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('NestJS Starter API')
      .setDescription(
        'Modern NestJS 12 + Fastify 5 + PostgreSQL + Drizzle ORM + Zod starter template',
      )
      .setVersion('1.0.0')
      .addBearerAuth()
      .addSecurityRequirements('bearer')
      .build();

    const documentFactory = () => SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('docs', app, documentFactory, {
      jsonDocumentUrl: 'docs-json',
    });
  }

  return config;
}
