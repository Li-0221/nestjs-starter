import { Module } from '@nestjs/common';
import type { User } from '../users/user.js';
import { UsersModule } from '../users/users.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { DrizzleRefreshTokenStore } from './drizzle-refresh-token.store.js';
import { JwtAuthProvider } from './jwt-auth.provider.js';

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: User;
  }
}

@Module({
  imports: [UsersModule],
  controllers: [AuthController],
  providers: [JwtAuthProvider, DrizzleRefreshTokenStore, AuthService],
  exports: [AuthService],
})
export class AuthModule {}
