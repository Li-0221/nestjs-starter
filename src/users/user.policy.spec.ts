import { describe, expect, it } from 'vitest';
import type { User } from './user.js';
import { UserPolicy } from './user.policy.js';

const now = new Date('2026-01-01T00:00:00.000Z');

const admin: User = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'admin@example.com',
  name: 'Admin',
  role: 'admin',
  isActive: true,
  lastLoginAt: null,
  createdAt: now,
  updatedAt: now,
};

const alice: User = {
  id: '00000000-0000-4000-8000-000000000002',
  email: 'alice@example.com',
  name: 'Alice',
  role: 'user',
  isActive: true,
  lastLoginAt: null,
  createdAt: now,
  updatedAt: now,
};

const bob: User = {
  id: '00000000-0000-4000-8000-000000000003',
  email: 'bob@example.com',
  name: 'Bob',
  role: 'user',
  isActive: true,
  lastLoginAt: null,
  createdAt: now,
  updatedAt: now,
};

describe('UserPolicy', () => {
  const policy = new UserPolicy();

  it('allows only admins to list and create users', () => {
    expect(policy.list(null)).toBe(false);
    expect(policy.list(alice)).toBe(false);
    expect(policy.list(admin)).toBe(true);

    expect(policy.create(null)).toBe(false);
    expect(policy.create(alice)).toBe(false);
    expect(policy.create(admin)).toBe(true);
  });

  it('allows admins or the user themselves to read and update', () => {
    expect(policy.read(alice, alice)).toBe(true);
    expect(policy.read(alice, bob)).toBe(false);
    expect(policy.read(admin, alice)).toBe(true);

    expect(policy.update(alice, alice)).toBe(true);
    expect(policy.update(alice, bob)).toBe(false);
    expect(policy.update(admin, alice)).toBe(true);
  });

  it('restricts role/status changes and deletions to admins', () => {
    expect(policy.manageAdminFields(alice)).toBe(false);
    expect(policy.manageAdminFields(admin)).toBe(true);

    expect(policy.delete(alice, alice)).toBe(false);
    expect(policy.delete(alice, bob)).toBe(false);
    expect(policy.delete(admin, alice)).toBe(true);
    expect(policy.delete(admin, admin)).toBe(false);
  });
});
