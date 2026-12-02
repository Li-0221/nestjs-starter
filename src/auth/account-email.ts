import { normalizeEmail } from '../users/users.repository.js';

/** Extracts a normalized email from the request body for per-account rate limiting. */
export function accountEmail(req: { body?: { email?: unknown } }): string {
  const email = req.body?.email;
  return typeof email === 'string' ? normalizeEmail(email) : '';
}
