import { ConfigService } from '@nestjs/config';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { Env } from './config/env.schema.js';

/** Applies security headers, graceful shutdown, global prefix, CORS, and OpenAPI docs. */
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
