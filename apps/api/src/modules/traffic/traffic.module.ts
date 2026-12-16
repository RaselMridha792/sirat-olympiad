import { Module } from '@nestjs/common';
import { TrafficController } from './traffic.controller';
import { TrafficService } from './traffic.service';

/**
 * Traffic sources / UTM (M11): the admin report. The campaign itself is captured by the web's proxy (the `sirat_utm`
 * cookie), stored at registration start and copied to the account at settlement (payments' module).
 * Contract: docs/06-API.md "Traffic sources"; decision: docs/DECISIONS.md 2026-12-16.
 */
@Module({
  controllers: [TrafficController],
  providers: [TrafficService],
})
export class TrafficModule {}
