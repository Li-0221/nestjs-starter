import { Injectable } from '@nestjs/common';
import { AuthenticationRegistry, JwtBearerProvider, type JwtClaims } from '@nestjs/authentication';
import { z } from 'zod';
import type { User } from '../users/user.js';
import { UsersRepository } from '../users/users.repository.js';

const uuidSchema = z.uuid();

@Injectable()
export class JwtAuthProvider extends JwtBearerProvider<User> {
  constructor(
    private readonly usersRepository: UsersRepository,
    registry: AuthenticationRegistry,
  ) {
    super({ realm: 'nestjs-starter' });
    registry.registerProvider(this);
  }

  async validate({ sub }: JwtClaims): Promise<User | null> {
    if (!sub || !uuidSchema.safeParse(sub).success) {
      return null;
    }
    const user = await this.usersRepository.findById(sub);
    if (!user || !user.isActive) {
      return null;
    }
    return user;
  }
}
