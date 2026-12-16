import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { AdminLearningResource, LearningResource, Paginated } from '@sirat/shared';
import type { Request } from 'express';
import type { AuthUser } from '../auth/access-token.service';
import { CurrentUser, Roles } from '../auth/auth.decorators';
import {
  AdminResourceQueryDto,
  CreateResourceDto,
  ResourcePageQueryDto,
  ResourceStateDto,
  UpdateResourceDto,
} from './dto/resource.dto';
import { type Actor, ResourcesService } from './resources.service';

const actorOf = (user: AuthUser, req: Request): Actor => ({ id: user.id, ip: req.ip ?? null });

/** Live learning resources for the student's category or everyone (06-API "Learning resources"). */
@Controller('resources')
@Roles('student', 'ambassador')
export class ResourcesController {
  constructor(private readonly resources: ResourcesService) {}

  @Get()
  list(
    @Query() query: ResourcePageQueryDto,
    @CurrentUser() user: AuthUser,
  ): Promise<Paginated<LearningResource>> {
    return this.resources.listForStudent(user.id, query);
  }
}

/** Add, edit, archive and restore learning resources. Admins only, never managers; every write audited. */
@Controller('admin/resources')
@Roles('admin')
export class AdminResourcesController {
  constructor(private readonly resources: ResourcesService) {}

  @Get()
  list(
    @Query() query: AdminResourceQueryDto,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ): Promise<Paginated<AdminLearningResource>> {
    return this.resources.list(query, actorOf(user, req));
  }

  @Post()
  create(
    @Body() body: CreateResourceDto,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ): Promise<AdminLearningResource> {
    return this.resources.create(body, actorOf(user, req));
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateResourceDto,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ): Promise<AdminLearningResource> {
    return this.resources.update(id, body, actorOf(user, req));
  }

  @Post(':id/archive')
  @HttpCode(200)
  archive(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ResourceStateDto,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ): Promise<AdminLearningResource> {
    return this.resources.archive(id, body.expectedUpdatedAt, actorOf(user, req));
  }

  @Post(':id/restore')
  @HttpCode(200)
  restore(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ResourceStateDto,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ): Promise<AdminLearningResource> {
    return this.resources.restore(id, body.expectedUpdatedAt, actorOf(user, req));
  }
}
