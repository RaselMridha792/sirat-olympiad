import { Controller, Get, Query } from '@nestjs/common';
import type { TrafficSourcesReport } from '@sirat/shared';
import { IsOptional, Matches } from 'class-validator';
import type { AuthUser } from '../auth/access-token.service';
import { CurrentUser, Roles } from '../auth/auth.decorators';
import { TrafficService } from './traffic.service';

/** Dhaka dates; the service checks that they exist and the range (400 `bad_range`, `range_too_long`). */
export class TrafficSourcesQueryDto {
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  from?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  to?: string;
}

/** Traffic sources (06-API "Traffic sources", M11): admins and managers, like the admin home's counts. */
@Controller('admin/traffic-sources')
@Roles('admin', 'manager')
export class TrafficController {
  constructor(private readonly traffic: TrafficService) {}

  @Get()
  report(
    @Query() query: TrafficSourcesQueryDto,
    @CurrentUser() user: AuthUser,
  ): Promise<TrafficSourcesReport> {
    return this.traffic.report(user.id, query);
  }
}
