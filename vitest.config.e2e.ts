import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    env: {
      NODE_ENV: 'test',
      PORT: '3000',
      HOST: '127.0.0.1',
      TRUST_PROXY: 'false',
      DATABASE_URL: 'postgres://postgres:postgres@localhost:5432/nestjs_starter_test',
      JWT_SECRET: 'test-only-jwt-secret-of-at-least-32-bytes',
      CORS_ORIGINS: 'http://localhost:3000',
      UPLOAD_DIR: '.test-uploads',
      MAX_FILE_SIZE_MB: '5',
    },
  },
});
