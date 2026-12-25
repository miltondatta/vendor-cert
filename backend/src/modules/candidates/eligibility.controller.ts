import { Controller, Get, Param } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CandidateScope } from '../../auth/decorators/candidate-scope.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { EligibilityService } from './eligibility.service';

/** Brief §8/§10/§18 — flat routes (no `:academyId`): see `CandidateScope()`'s doc comment for why. */
@ApiTags('candidate-eligibility')
@Controller('examinations/:examinationId')
@CandidateScope()
@RequirePermission('exam.attempt')
export class EligibilityController {
  constructor(private readonly eligibility: EligibilityService) {}

  @Get('eligibility')
  @ApiOperation({ summary: 'Check whether the caller is eligible to attempt this examination.' })
  check(@Param('examinationId') examinationId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.eligibility.check(actor.id, examinationId);
  }

  @Get('availability')
  @ApiOperation({ summary: "This examination's availability window and attempt policy." })
  availability(
    @Param('examinationId') examinationId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.eligibility.availability(actor.id, examinationId);
  }
}
