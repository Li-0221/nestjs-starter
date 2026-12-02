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
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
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

@ApiTags('Users')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @Can(UserPolicy, 'list')
  @ApiOperation({ summary: 'List users (admin only)' })
  @ApiOkResponse({ description: 'Paginated list of users' })
  findAll(@Query({ schema: listUsersQuerySchema }) query: ListUsersQuery) {
    return this.usersService.findAll(query);
  }

  @Get(':id')
  @Authenticated()
  @ApiOperation({ summary: 'Get user by ID (admin or self)' })
  @ApiOkResponse({ description: 'User profile' })
  findOne(@CurrentUser() actor: User, @Param('id', { schema: userIdParamSchema }) id: string) {
    return this.usersService.findOne(actor, id);
  }

  @Post()
  @Can(UserPolicy, 'create')
  @ApiOperation({ summary: 'Create a user (admin only)' })
  @ApiCreatedResponse({ description: 'User created' })
  create(@Body({ schema: createUserSchema }) dto: CreateUserDto) {
    return this.usersService.create(dto);
  }

  @Patch(':id')
  @Authenticated()
  @ApiOperation({ summary: 'Update a user (admin or self; role/status/password require admin)' })
  @ApiOkResponse({ description: 'Updated user profile' })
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
  @ApiOperation({ summary: 'Delete a user (admin only, cannot delete self)' })
  @ApiNoContentResponse({ description: 'User deleted' })
  remove(@CurrentUser() actor: User, @Param('id', { schema: userIdParamSchema }) id: string) {
    return this.usersService.remove(actor, id);
  }
}
