import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { PasswordHasher, TokenService } from '@nestjs/authentication';
import type { User } from '../users/user.js';
import { UsersRepository } from '../users/users.repository.js';
import type { ChangePasswordDto, LoginDto, RegisterDto } from './auth.schemas.js';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly passwordHasher: PasswordHasher,
    private readonly tokenService: TokenService,
  ) {}

  async register(dto: RegisterDto) {
    const passwordHash = await this.passwordHasher.hash(dto.password);
    const user = await this.usersRepository.create({
      email: dto.email,
      name: dto.name,
      passwordHash,
      role: 'user',
      isActive: true,
    });
    if (!user) {
      throw new ConflictException('Email already registered');
    }

    const tokens = await this.tokenService.issue(user.id, {
      method: 'password',
      claims: { role: user.role },
    });
    return {
      ...tokens,
      tokenType: 'Bearer' as const,
      user,
    };
  }

  async login(dto: LoginDto) {
    const found = await this.usersRepository.findCredentials(dto.email);
    const valid = await this.passwordHasher.verify(dto.password, found?.passwordHash);
    if (!valid || !found) {
      this.logger.warn('Login failed', { email: dto.email });
      throw new UnauthorizedException('Invalid email or password');
    }

    if (!found.user.isActive) {
      throw new ForbiddenException('Account is disabled');
    }

    if (this.passwordHasher.needsRehash(found.passwordHash)) {
      const upgradedHash = await this.passwordHasher.hash(dto.password);
      await this.usersRepository.updatePasswordHash(found.user.id, upgradedHash);
    }

    const lastLoginAt = await this.usersRepository.touchLastLogin(found.user.id);

    const tokens = await this.tokenService.issue(found.user.id, {
      method: 'password',
      claims: { role: found.user.role },
    });
    return {
      ...tokens,
      tokenType: 'Bearer' as const,
      user: {
        ...found.user,
        lastLoginAt,
      },
    };
  }

  async refresh(refreshToken: string) {
    const tokens = await this.tokenService.refresh(refreshToken);
    return {
      ...tokens,
      tokenType: 'Bearer' as const,
    };
  }

  async logout(refreshToken: string): Promise<void> {
    await this.tokenService.revoke(refreshToken);
  }

  async logoutAll(userId: string): Promise<void> {
    await this.tokenService.revokeAll(userId);
  }

  async changePassword(user: User, dto: ChangePasswordDto): Promise<void> {
    const found = await this.usersRepository.findCredentials(user.email);
    const valid = await this.passwordHasher.verify(dto.currentPassword, found?.passwordHash);
    if (!valid || !found) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    const newHash = await this.passwordHasher.hash(dto.newPassword);
    await this.usersRepository.updatePasswordHash(user.id, newHash);
    await this.tokenService.revokeAll(user.id);
  }
}
