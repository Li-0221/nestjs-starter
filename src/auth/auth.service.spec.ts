import { ConflictException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { PasswordHasher, TokenService } from '@nestjs/authentication';
import { Test } from '@nestjs/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '../users/user.js';
import { UsersRepository } from '../users/users.repository.js';
import { AuthService } from './auth.service.js';

const mockUser: User = {
  id: '00000000-0000-4000-8000-000000000010',
  email: 'ada@example.com',
  name: 'Ada Lovelace',
  role: 'user',
  isActive: true,
  lastLoginAt: null,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
};

describe('AuthService', () => {
  let authService: AuthService;
  let usersRepository: {
    create: ReturnType<typeof vi.fn>;
    findCredentials: ReturnType<typeof vi.fn>;
    updatePasswordHash: ReturnType<typeof vi.fn>;
    touchLastLogin: ReturnType<typeof vi.fn>;
  };
  let passwordHasher: {
    hash: ReturnType<typeof vi.fn>;
    verify: ReturnType<typeof vi.fn>;
    needsRehash: ReturnType<typeof vi.fn>;
  };
  let tokenService: {
    issue: ReturnType<typeof vi.fn>;
    refresh: ReturnType<typeof vi.fn>;
    revoke: ReturnType<typeof vi.fn>;
    revokeAll: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    usersRepository = {
      create: vi.fn(),
      findCredentials: vi.fn(),
      updatePasswordHash: vi.fn(),
      touchLastLogin: vi.fn().mockResolvedValue(new Date('2026-01-02T00:00:00.000Z')),
    };
    passwordHasher = {
      hash: vi.fn(),
      verify: vi.fn(),
      needsRehash: vi.fn().mockReturnValue(false),
    };
    tokenService = {
      issue: vi.fn().mockResolvedValue({
        accessToken: 'access.jwt.token',
        refreshToken: 'refresh-token',
        expiresIn: 900,
      }),
      refresh: vi.fn(),
      revoke: vi.fn(),
      revokeAll: vi.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersRepository, useValue: usersRepository },
        { provide: PasswordHasher, useValue: passwordHasher },
        { provide: TokenService, useValue: tokenService },
      ],
    }).compile();

    authService = moduleRef.get(AuthService);
  });

  it('registers a new user and issues tokens', async () => {
    passwordHasher.hash.mockResolvedValue('hashed-pw');
    usersRepository.create.mockResolvedValue(mockUser);

    const result = await authService.register({
      email: 'ada@example.com',
      name: 'Ada Lovelace',
      password: 'correct horse battery',
    });

    expect(passwordHasher.hash).toHaveBeenCalledWith('correct horse battery');
    expect(usersRepository.create).toHaveBeenCalledWith({
      email: 'ada@example.com',
      name: 'Ada Lovelace',
      passwordHash: 'hashed-pw',
      role: 'user',
      isActive: true,
    });
    expect(result).toEqual({
      accessToken: 'access.jwt.token',
      refreshToken: 'refresh-token',
      expiresIn: 900,
      tokenType: 'Bearer',
      user: mockUser,
    });
  });

  it('throws ConflictException when registering an existing email', async () => {
    passwordHasher.hash.mockResolvedValue('hashed-pw');
    usersRepository.create.mockResolvedValue(null);

    await expect(
      authService.register({
        email: 'ada@example.com',
        name: 'Ada',
        password: 'password123',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('always calls passwordHasher.verify even when user is missing', async () => {
    usersRepository.findCredentials.mockResolvedValue(null);
    passwordHasher.verify.mockResolvedValue(false);

    await expect(
      authService.login({ email: 'missing@example.com', password: 'password123' }),
    ).rejects.toThrow(UnauthorizedException);

    expect(passwordHasher.verify).toHaveBeenCalledWith('password123', undefined);
  });

  it('rejects disabled users after verifying password', async () => {
    usersRepository.findCredentials.mockResolvedValue({
      user: { ...mockUser, isActive: false },
      passwordHash: 'stored-hash',
    });
    passwordHasher.verify.mockResolvedValue(true);

    await expect(
      authService.login({ email: 'ada@example.com', password: 'password123' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('upgrades weak password hashes on successful login', async () => {
    usersRepository.findCredentials.mockResolvedValue({
      user: mockUser,
      passwordHash: 'legacy-hash',
    });
    passwordHasher.verify.mockResolvedValue(true);
    passwordHasher.needsRehash.mockReturnValue(true);
    passwordHasher.hash.mockResolvedValue('upgraded-hash');

    await authService.login({ email: 'ada@example.com', password: 'password123' });

    expect(usersRepository.updatePasswordHash).toHaveBeenCalledWith(mockUser.id, 'upgraded-hash');
  });
});
