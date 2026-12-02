import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  SerializeOptions,
  StandardSchemaSerializerInterceptor,
  UseInterceptors,
} from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { SkipThrottle, Throttle, hours, minutes } from '@nestjs/throttler';
import type { User } from '../users/user.js';
import { userResponseSchema } from '../users/users.schemas.js';
import {
  authResponseSchema,
  changePasswordSchema,
  loginSchema,
  refreshTokenSchema,
  registerSchema,
  tokenPairResponseSchema,
  type ChangePasswordDto,
  type LoginDto,
  type RefreshTokenDto,
  type RegisterDto,
} from './auth.schemas.js';
import { AuthService } from './auth.service.js';

@ApiTags('Auth')
@UseInterceptors(StandardSchemaSerializerInterceptor)
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @ApiSecurity({})
  @SkipThrottle({ account: true })
  @Throttle({ default: { limit: 10, ttl: hours(1) } })
  @Post('register')
  @SerializeOptions({ schema: authResponseSchema })
  @ApiOperation({ summary: 'Register a new user account' })
  @ApiCreatedResponse({ standardSchema: authResponseSchema })
  register(@Body({ schema: registerSchema }) dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Public()
  @ApiSecurity({})
  @HttpCode(HttpStatus.OK)
  @Throttle({
    default: { limit: 30, ttl: minutes(15) },
    account: { limit: 5, ttl: minutes(15) },
  })
  @Post('login')
  @SerializeOptions({ schema: authResponseSchema })
  @ApiOperation({ summary: 'Sign in with email and password' })
  @ApiOkResponse({ standardSchema: authResponseSchema })
  login(@Body({ schema: loginSchema }) dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Public()
  @ApiSecurity({})
  @HttpCode(HttpStatus.OK)
  @Post('refresh')
  @SerializeOptions({ schema: tokenPairResponseSchema })
  @ApiOperation({ summary: 'Rotate refresh token and issue a new token pair' })
  @ApiOkResponse({ standardSchema: tokenPairResponseSchema })
  refresh(@Body({ schema: refreshTokenSchema }) dto: RefreshTokenDto) {
    return this.authService.refresh(dto.refreshToken);
  }

  @Public()
  @ApiSecurity({})
  @HttpCode(HttpStatus.NO_CONTENT)
  @Post('logout')
  @ApiOperation({ summary: 'Revoke a refresh token family (single device logout)' })
  @ApiNoContentResponse({ description: 'Session revoked' })
  logout(@Body({ schema: refreshTokenSchema }) dto: RefreshTokenDto) {
    return this.authService.logout(dto.refreshToken);
  }

  @Get('me')
  @Can.Anyone()
  @ApiBearerAuth()
  @SerializeOptions({ schema: userResponseSchema })
  @ApiOperation({ summary: 'Get the currently authenticated user profile' })
  @ApiOkResponse({ standardSchema: userResponseSchema })
  me(@CurrentUser() user: User) {
    return user;
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Can.Anyone()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke all refresh token families for the current user' })
  @ApiNoContentResponse({ description: 'All sessions revoked' })
  logoutAll(@CurrentUser('id') userId: string) {
    return this.authService.logoutAll(userId);
  }

  @Post('change-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Can.Anyone()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Change password and revoke existing refresh tokens' })
  @ApiNoContentResponse({ description: 'Password updated' })
  changePassword(
    @CurrentUser() user: User,
    @Body({ schema: changePasswordSchema }) dto: ChangePasswordDto,
  ) {
    return this.authService.changePassword(user, dto);
  }
}
