import { z } from 'zod';
import { paginationQuerySchema, sortOrderSchema } from '../common/pagination.js';

export const userRoleSchema = z.enum(['admin', 'user']);

const emailField = z.email().trim().max(255);
const nameField = z.string().trim().min(1).max(100);
const passwordField = z.string().min(8).max(128);

export const userIdParamSchema = z.uuid();

export const listUsersQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().min(1).max(100).optional(),
  role: userRoleSchema.optional(),
  isActive: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
  createdFrom: z.iso.datetime().optional(),
  createdTo: z.iso.datetime().optional(),
  sortBy: z.enum(['createdAt', 'lastLoginAt', 'name']).default('createdAt'),
  sortOrder: sortOrderSchema,
});
export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;

export const createUserSchema = z.object({
  email: emailField,
  name: nameField,
  password: passwordField,
  role: userRoleSchema.default('user'),
  isActive: z.boolean().default(true),
});
export type CreateUserDto = z.infer<typeof createUserSchema>;

export const updateUserSchema = z.object({
  email: emailField.optional(),
  name: nameField.optional(),
  password: passwordField.optional(),
  role: userRoleSchema.optional(),
  isActive: z.boolean().optional(),
});
export type UpdateUserDto = z.infer<typeof updateUserSchema>;
