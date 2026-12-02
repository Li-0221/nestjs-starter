import { randomUUID } from 'node:crypto';
import { ConsoleLogger, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';

async function bootstrap() {
  const production = process.env.NODE_ENV === 'production';
  const trustProxy = process.env.TRUST_PROXY === 'true';

  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter({
      trustProxy,
      genReqId: () => randomUUID(),
    }),
    {
      logger: new ConsoleLogger({
        json: production,
        redact: [
          'password',
          'passwordHash',
          'currentPassword',
          'newPassword',
          'authorization',
          'accessToken',
          'refreshToken',
        ],
      }),
    },
  );

  const config = configureApp(app);
  const port = config.get('PORT', { infer: true });
  const host = config.get('HOST', { infer: true });
  await app.listen(port, host);

  const logger = new Logger('Bootstrap');
  logger.log(`Server listening on http://${host}:${port}/api/v1`);
  if (!production) {
    logger.log(`OpenAPI docs available at http://${host}:${port}/docs`);
  }
}

await bootstrap();
