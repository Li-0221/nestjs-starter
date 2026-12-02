import { Body, Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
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

@ApiTags('认证')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @PublicRoute()
  @Throttle({ default: { limit: 10, ttl: hours(1) } })
  @Post('register')
  @ApiOperation({ summary: '注册账号' })
  register(@Body({ schema: registerSchema }) dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @PublicRoute()
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: minutes(15) } })
  @ThrottleByAccount(5, minutes(15))
  @Post('login')
  @ApiOperation({ summary: '邮箱密码登录' })
  login(@Body({ schema: loginSchema }) dto: LoginDto) {
    return this.authService.login(dto);
  }

  @PublicRoute()
  @HttpCode(HttpStatus.OK)
  @Post('refresh')
  @ApiOperation({ summary: '轮换刷新令牌' })
  refresh(@Body({ schema: refreshTokenSchema }) dto: RefreshTokenDto) {
    return this.authService.refresh(dto.refreshToken);
  }

  @PublicRoute()
  @HttpCode(HttpStatus.NO_CONTENT)
  @Post('logout')
  @ApiOperation({ summary: '退出当前设备登录' })
  logout(@Body({ schema: refreshTokenSchema }) dto: RefreshTokenDto) {
    return this.authService.logout(dto.refreshToken);
  }

  @Get('me')
  @Authenticated()
  @ApiOperation({ summary: '获取当前登录用户信息' })
  me(@CurrentUser() user: User) {
    return user;
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Authenticated()
  @ApiOperation({ summary: '吊销当前用户所有会话' })
  logoutAll(@CurrentUser('id') userId: string) {
    return this.authService.logoutAll(userId);
  }

  @Post('change-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Authenticated()
  @ApiOperation({ summary: '修改密码并吊销已有刷新令牌' })
  changePassword(
    @CurrentUser() user: User,
    @Body({ schema: changePasswordSchema }) dto: ChangePasswordDto,
  ) {
    return this.authService.changePassword(user, dto);
  }
}
