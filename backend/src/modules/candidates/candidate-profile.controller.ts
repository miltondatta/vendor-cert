import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CandidateScope } from '../../auth/decorators/candidate-scope.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { CandidateProfileService } from './candidate-profile.service';
import { UpdateCandidateProfileDto } from './dto/update-candidate-profile.dto';

/** Brief §6/§18. */
@ApiTags('candidate-profile')
@Controller('candidates/me')
@CandidateScope()
@RequirePermission('candidate.profile.manage')
export class CandidateProfileController {
  constructor(private readonly profile: CandidateProfileService) {}

  @Get()
  @ApiOperation({
    summary: "Retrieve (initializing if needed) the caller's own Candidate profile.",
  })
  getMine(@CurrentUser() actor: AuthenticatedUser) {
    return this.profile.getOrInit(actor.id);
  }

  @Patch()
  @ApiOperation({ summary: "Update the caller's own Candidate profile." })
  update(@Body() dto: UpdateCandidateProfileDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.profile.update(actor.id, dto);
  }

  @Get('academies')
  @ApiOperation({ summary: "List the caller's associated Academies." })
  myAcademies(@CurrentUser() actor: AuthenticatedUser) {
    return this.profile.myAcademies(actor.id);
  }
}
