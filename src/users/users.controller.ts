import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Authenticated } from '../auth/auth.decorators.js';
import type { User } from './user.js';
import { UserPolicy } from './user.policy.js';
import {
  createUserSchema,
  listUsersQuerySchema,
  updateUserSchema,
  userIdParamSchema,
  type CreateUserDto,
  type ListUsersQuery,
  type UpdateUserDto,
} from './users.schemas.js';
import { UsersService } from './users.service.js';

@ApiTags('用户')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @Can(UserPolicy, 'list')
  @ApiOperation({ summary: '分页查询用户（仅管理员）' })
  findAll(@Query({ schema: listUsersQuerySchema }) query: ListUsersQuery) {
    return this.usersService.findAll(query);
  }

  @Get(':id')
  @Authenticated()
  @ApiOperation({ summary: '查询单个用户（管理员或本人）' })
  findOne(@CurrentUser() actor: User, @Param('id', { schema: userIdParamSchema }) id: string) {
    return this.usersService.findOne(actor, id);
  }

  @Post()
  @Can(UserPolicy, 'create')
  @ApiOperation({ summary: '创建用户（仅管理员）' })
  create(@Body({ schema: createUserSchema }) dto: CreateUserDto) {
    return this.usersService.create(dto);
  }

  @Patch(':id')
  @Authenticated()
  @ApiOperation({ summary: '更新用户（管理员或本人；role/isActive/password 仅限管理员）' })
  update(
    @CurrentUser() actor: User,
    @Param('id', { schema: userIdParamSchema }) id: string,
    @Body({ schema: updateUserSchema }) dto: UpdateUserDto,
  ) {
    return this.usersService.update(actor, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Authenticated()
  @ApiOperation({ summary: '删除用户（仅管理员，不能删除自己）' })
  remove(@CurrentUser() actor: User, @Param('id', { schema: userIdParamSchema }) id: string) {
    return this.usersService.remove(actor, id);
  }
}
