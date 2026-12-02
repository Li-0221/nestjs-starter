import type { Duration } from '@nestjs/authentication';
import { z } from 'zod';

type StringDuration = Exclude<Duration, number>;

const durationSchema = z
  .string()
  .regex(/^\d+(ms|s|m|h|d|w)$/, 'Expected duration like 15m, 30d, 60s')
  .transform((value) => value as StringDuration);

const booleanStringSchema = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .transform((value) => (typeof value === 'boolean' ? value : value === 'true'));

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  HOST: z.string().min(1).default('0.0.0.0'),
  TRUST_PROXY: booleanStringSchema.default(false),
  DATABASE_URL: z.url(),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  ACCESS_TOKEN_TTL: durationSchema.default('15m'),
  REFRESH_TOKEN_TTL: durationSchema.default('30d'),
  REFRESH_TOKEN_ABSOLUTE_TTL: durationSchema.default('90d'),
  CORS_ORIGINS: z
    .string()
    .default('')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.url())),
  UPLOAD_DIR: z.string().trim().min(1).default('uploads'),
  MAX_FILE_SIZE_MB: z.coerce.number().positive().max(500).default(20),
});

export type Env = z.infer<typeof envSchema>;
