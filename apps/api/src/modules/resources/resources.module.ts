import { Module } from '@nestjs/common';
import { AdminResourcesController, ResourcesController } from './resources.controller';
import { ResourcesService } from './resources.service';

/**
 * Learning resources ("My Courses", S16): admins add links, students read the live ones for their category.
 * Contract: docs/06-API.md "Learning resources"; decision: docs/DECISIONS.md 2026-12-16.
 */
@Module({
  controllers: [ResourcesController, AdminResourcesController],
  providers: [ResourcesService],
})
export class ResourcesModule {}
