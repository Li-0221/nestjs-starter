import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import fastifyCompress from '@fastify/compress';
import fastifyMultipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { ConfigService } from '@nestjs/config';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { Env } from './config/env.schema.js';

/** Applies Fastify plugins, security headers, CORS, OpenAPI docs, and static upload serving. */
export async function configureApp(app: NestFastifyApplication): Promise<ConfigService<Env, true>> {
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  const production = config.get('NODE_ENV', { infer: true }) === 'production';

  app.useSecurityHeaders();
  app.enableShutdownHooks();
  app.setGlobalPrefix('api/v1');

  await app.register(fastifyCompress);

  const maxFileSizeBytes = config.get('MAX_FILE_SIZE_MB', { infer: true }) * 1024 * 1024;
  await app.register(fastifyMultipart, {
    limits: {
      fileSize: maxFileSizeBytes,
      files: 1,
    },
  });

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

  const uploadDir = path.resolve(process.cwd(), config.get('UPLOAD_DIR', { infer: true }));
  await mkdir(uploadDir, { recursive: true });
  await app.register(fastifyStatic, {
    root: uploadDir,
    prefix: '/uploads/',
    decorateReply: false,
  });

  return config;
}
