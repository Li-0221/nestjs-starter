import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PasswordHasher, TokenService } from '@nestjs/authentication';
import { AuthorizationService } from '@nestjs/authorization';
import type { PaginatedUsers, User } from './user.js';
import { UserPolicy } from './user.policy.js';
import type { CreateUserDto, ListUsersQuery, UpdateUserDto } from './users.schemas.js';
import { UsersRepository } from './users.repository.js';

@Injectable()
export class UsersService {
  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly passwordHasher: PasswordHasher,
    private readonly authorizationService: AuthorizationService,
    private readonly tokenService: TokenService,
  ) {}

  findAll(query: ListUsersQuery): Promise<PaginatedUsers> {
    return this.usersRepository.findAll(query);
  }

  async findOne(actor: User, id: string): Promise<User> {
    const user = await this.findExistingUser(id);
    await this.authorizationService.authorize(UserPolicy, 'read', actor, user);
    return user;
  }

  async create(dto: CreateUserDto): Promise<User> {
    const passwordHash = await this.passwordHasher.hash(dto.password);
    const created = await this.usersRepository.create({
      email: dto.email,
      name: dto.name,
      passwordHash,
      role: dto.role,
      isActive: dto.isActive,
    });
    if (!created) {
      throw new ConflictException('Email already registered');
    }
    return created;
  }

  async update(actor: User, id: string, dto: UpdateUserDto): Promise<User> {
    if (Object.keys(dto).length === 0) {
      throw new BadRequestException('At least one field must be provided for update');
    }

    const target = await this.findExistingUser(id);
    await this.authorizationService.authorize(UserPolicy, 'update', actor, target);

    if (dto.role !== undefined || dto.isActive !== undefined || dto.password !== undefined) {
      await this.authorizationService.authorize(UserPolicy, 'manageAdminFields', actor);
    }

    const passwordHash =
      dto.password !== undefined ? await this.passwordHasher.hash(dto.password) : undefined;

    const updated = await this.usersRepository.update(id, {
      email: dto.email,
      name: dto.name,
      passwordHash,
      role: dto.role,
      isActive: dto.isActive,
    });
    if (!updated) {
      throw new NotFoundException('User not found');
    }

    if (dto.isActive === false || dto.password !== undefined) {
      await this.tokenService.revokeAll(id);
    }

    return updated;
  }

  async remove(actor: User, id: string): Promise<void> {
    await this.authorizationService.authorize(UserPolicy, 'manageAdminFields', actor);
    const target = await this.findExistingUser(id);
    await this.authorizationService.authorize(UserPolicy, 'delete', actor, target);

    const removed = await this.usersRepository.remove(id);
    if (!removed) {
      throw new NotFoundException('User not found');
    }
    await this.tokenService.revokeAll(id);
  }

  private async findExistingUser(id: string): Promise<User> {
    const user = await this.usersRepository.findById(id);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return user;
  }
}
