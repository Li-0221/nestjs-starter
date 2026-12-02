import { z } from 'zod';

const safeHashSchema = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9_-]{8,128}$/, 'hash must be 8-128 alphanumeric, underscore, or hyphen chars');

export const uploadChunkQuerySchema = z.object({
  hash: safeHashSchema,
  index: z.coerce.number().int().min(0).max(100_000),
});
export type UploadChunkQuery = z.infer<typeof uploadChunkQuerySchema>;

export const mergeChunksSchema = z.object({
  hash: safeHashSchema,
  filename: z.string().trim().min(1).max(200),
});
export type MergeChunksDto = z.infer<typeof mergeChunksSchema>;

export const uploadResponseSchema = z.object({
  filename: z.string(),
  originalName: z.string(),
  mimetype: z.string(),
  size: z.number().int().nonnegative(),
  url: z.string(),
});

export const chunkUploadResponseSchema = z.object({
  hash: z.string(),
  index: z.number().int().nonnegative(),
  size: z.number().int().nonnegative(),
});

export const mergeResponseSchema = z.object({
  filename: z.string(),
  size: z.number().int().nonnegative(),
  url: z.string(),
});
