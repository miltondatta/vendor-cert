import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AllowCrossTenant } from '../../auth/decorators/allow-cross-tenant.decorator';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CandidateScope } from '../../auth/decorators/candidate-scope.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import type { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { CandidateAcademiesService } from './candidate-academies.service';
import { InviteCandidateDto } from './dto/invite-candidate.dto';

/** Brief §7/§18 — staff-facing roster plus the two self-service actions (join/leave) that share the same path prefix. */
@ApiTags('academy-candidates')
@Controller('academies/:academyId/candidates')
export class CandidateAcademiesController {
  constructor(private readonly service: CandidateAcademiesService) {}

  @Get()
  @RequirePermission('candidate.manage')
  @ApiOperation({ summary: "List this academy's associated candidates." })
  list(
    @Param('academyId') academyId: string,
    @Query() query: PaginationQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.service.list(actor.id, academyId, query);
  }

  @Get(':candidateId')
  @RequirePermission('candidate.manage')
  @ApiOperation({ summary: 'View one associated candidate.' })
  getById(
    @Param('academyId') academyId: string,
    @Param('candidateId') candidateId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.service.getById(actor.id, academyId, candidateId);
  }

  @Get(':candidateId/history')
  @RequirePermission('candidate.manage')
  @ApiOperation({ summary: "This candidate's membership history in this academy." })
  history(
    @Param('academyId') academyId: string,
    @Param('candidateId') candidateId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.service.history(actor.id, academyId, candidateId);
  }

  @Post('invitations')
  @RequirePermission('candidate.manage')
  @ApiOperation({ summary: 'Invite a candidate to this academy.' })
  invite(
    @Param('academyId') academyId: string,
    @Body() dto: InviteCandidateDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.service.invite(actor.id, academyId, dto);
  }

  @Post(':candidateId/approve')
  @RequirePermission('candidate.manage')
  @ApiOperation({ summary: 'Reactivate a deactivated candidate membership.' })
  approve(
    @Param('academyId') academyId: string,
    @Param('candidateId') candidateId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.service.approve(actor.id, academyId, candidateId);
  }

  @Post(':candidateId/deactivate')
  @RequirePermission('candidate.manage')
  @ApiOperation({ summary: "Deactivate a candidate's membership in this academy." })
  deactivate(
    @Param('academyId') academyId: string,
    @Param('candidateId') candidateId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.service.deactivate(actor.id, academyId, candidateId);
  }

  @Post('join')
  @AllowCrossTenant()
  @CandidateScope()
  @RequirePermission('candidate.profile.manage')
  @ApiOperation({ summary: 'Self-join this academy as a candidate (brief §7).' })
  join(@Param('academyId') academyId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.service.selfJoin(actor.id, academyId);
  }

  @Post('leave')
  @AllowCrossTenant()
  @CandidateScope()
  @RequirePermission('candidate.profile.manage')
  @ApiOperation({ summary: 'Self-leave this academy as a candidate (brief §7).' })
  leave(@Param('academyId') academyId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.service.selfLeave(actor.id, academyId);
  }
}
