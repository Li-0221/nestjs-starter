import { z } from 'zod';

/** Wraps a Zod data schema with the standard API success response envelope for OpenAPI docs. */
export function apiResponseSchema<T extends z.ZodType>(dataSchema: T) {
  return z.object({
    code: z.literal(200),
    success: z.literal(true),
    message: z.string(),
    data: dataSchema,
  });
}
