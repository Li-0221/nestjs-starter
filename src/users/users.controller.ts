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
  SerializeOptions,
  StandardSchemaSerializerInterceptor,
  UseInterceptors,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { User } from './user.js';
import { UserPolicy } from './user.policy.js';
import {
  createUserSchema,
  listUsersQuerySchema,
  paginatedUsersResponseSchema,
  updateUserSchema,
  userIdParamSchema,
  userResponseSchema,
  type CreateUserDto,
  type ListUsersQuery,
  type UpdateUserDto,
} from './users.schemas.js';
import { UsersService } from './users.service.js';

@ApiTags('Users')
@ApiBearerAuth()
@UseInterceptors(StandardSchemaSerializerInterceptor)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @Can(UserPolicy, 'list')
  @SerializeOptions({ schema: paginatedUsersResponseSchema })
  @ApiOperation({ summary: 'List users (admin only)' })
  @ApiOkResponse({ standardSchema: paginatedUsersResponseSchema })
  findAll(@Query({ schema: listUsersQuerySchema }) query: ListUsersQuery) {
    return this.usersService.findAll(query);
  }

  @Get(':id')
  @Can.Anyone()
  @SerializeOptions({ schema: userResponseSchema })
  @ApiOperation({ summary: 'Get user by ID (admin or self)' })
  @ApiOkResponse({ standardSchema: userResponseSchema })
  findOne(@CurrentUser() actor: User, @Param('id', { schema: userIdParamSchema }) id: string) {
    return this.usersService.findOne(actor, id);
  }

  @Post()
  @Can(UserPolicy, 'create')
  @SerializeOptions({ schema: userResponseSchema })
  @ApiOperation({ summary: 'Create a user (admin only)' })
  @ApiCreatedResponse({ standardSchema: userResponseSchema })
  create(@Body({ schema: createUserSchema }) dto: CreateUserDto) {
    return this.usersService.create(dto);
  }

  @Patch(':id')
  @Can.Anyone()
  @SerializeOptions({ schema: userResponseSchema })
  @ApiOperation({ summary: 'Update a user (admin or self)' })
  @ApiOkResponse({ standardSchema: userResponseSchema })
  update(
    @CurrentUser() actor: User,
    @Param('id', { schema: userIdParamSchema }) id: string,
    @Body({ schema: updateUserSchema }) dto: UpdateUserDto,
  ) {
    return this.usersService.update(actor, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Can.Anyone()
  @ApiOperation({ summary: 'Delete a user (admin only, cannot delete self)' })
  @ApiNoContentResponse({ description: 'User deleted' })
  remove(@CurrentUser() actor: User, @Param('id', { schema: userIdParamSchema }) id: string) {
    return this.usersService.remove(actor, id);
  }
}
