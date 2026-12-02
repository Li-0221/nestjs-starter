import { Body, Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle, hours, minutes } from '@nestjs/throttler';
import type { User } from '../users/user.js';
import { Authenticated, PublicRoute, ThrottleByAccount } from './auth.decorators.js';
import {
  changePasswordSchema,
  loginSchema,
  refreshTokenSchema,
  registerSchema,
  type ChangePasswordDto,
  type LoginDto,
  type RefreshTokenDto,
  type RegisterDto,
} from './auth.schemas.js';
import { AuthService } from './auth.service.js';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @PublicRoute()
  @Throttle({ default: { limit: 10, ttl: hours(1) } })
  @Post('register')
  @ApiOperation({ summary: 'Register a new user account' })
  @ApiCreatedResponse({ description: 'Account registered and tokens issued' })
  register(@Body({ schema: registerSchema }) dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @PublicRoute()
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: minutes(15) } })
  @ThrottleByAccount(5, minutes(15))
  @Post('login')
  @ApiOperation({ summary: 'Sign in with email and password' })
  @ApiOkResponse({ description: 'Authenticated and tokens issued' })
  login(@Body({ schema: loginSchema }) dto: LoginDto) {
    return this.authService.login(dto);
  }

  @PublicRoute()
  @HttpCode(HttpStatus.OK)
  @Post('refresh')
  @ApiOperation({ summary: 'Rotate refresh token and issue a new token pair' })
  @ApiOkResponse({ description: 'New token pair issued' })
  refresh(@Body({ schema: refreshTokenSchema }) dto: RefreshTokenDto) {
    return this.authService.refresh(dto.refreshToken);
  }

  @PublicRoute()
  @HttpCode(HttpStatus.NO_CONTENT)
  @Post('logout')
  @ApiOperation({ summary: 'Revoke a refresh token family (single device logout)' })
  @ApiNoContentResponse({ description: 'Session revoked' })
  logout(@Body({ schema: refreshTokenSchema }) dto: RefreshTokenDto) {
    return this.authService.logout(dto.refreshToken);
  }

  @Get('me')
  @Authenticated()
  @ApiOperation({ summary: 'Get the currently authenticated user profile' })
  @ApiOkResponse({ description: 'Current user profile' })
  me(@CurrentUser() user: User) {
    return user;
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Authenticated()
  @ApiOperation({ summary: 'Revoke all refresh token families for the current user' })
  @ApiNoContentResponse({ description: 'All sessions revoked' })
  logoutAll(@CurrentUser('id') userId: string) {
    return this.authService.logoutAll(userId);
  }

  @Post('change-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Authenticated()
  @ApiOperation({ summary: 'Change password and revoke existing refresh tokens' })
  @ApiNoContentResponse({ description: 'Password updated' })
  changePassword(
    @CurrentUser() user: User,
    @Body({ schema: changePasswordSchema }) dto: ChangePasswordDto,
  ) {
    return this.authService.changePassword(user, dto);
  }
}
