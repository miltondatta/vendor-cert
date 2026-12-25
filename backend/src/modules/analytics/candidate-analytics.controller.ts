import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { CandidateAnalyticsService } from './candidate-analytics.service';

@ApiTags('candidate-analytics')
@Controller('me/analytics')
export class CandidateAnalyticsController {
  constructor(private readonly analytics: CandidateAnalyticsService) {}

  @Get('overview')
  @ApiOperation({
    summary:
      "The authenticated candidate's own attempt/result analytics — self-service, no permission beyond authentication.",
  })
  overview(@CurrentUser() actor: AuthenticatedUser) {
    return this.analytics.overview(actor.id);
  }
}
