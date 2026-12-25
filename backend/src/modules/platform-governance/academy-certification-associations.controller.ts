import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { AcademyCertificationAssociationsService } from './academy-certification-associations.service';
import { OfferingMetadataDto } from './dto/offering-metadata.dto';

/**
 * Milestone 06 §10. A separate resource path from both
 * `/academies/:academyId/certifications` (that Academy's own custom
 * certifications) and `/certifications` (the global catalog) —
 * deliberately not nested under `:certificationId` the way the brief's
 * own §13 illustrative paths suggest, to avoid any literal/dynamic route
 * ordering ambiguity in a NestJS controller; see
 * MILESTONE_06_REPORT.md §1. Reuses `certification.view`/`.create`, the
 * same academy-scope permissions as the Academy-owned-certification
 * domain above (RBAC_DESIGN.md §2 already scopes this whole area to
 * exactly these two strings).
 */
@ApiTags('academy-certification-associations')
@Controller('academies/:academyId/certification-associations')
export class AcademyCertificationAssociationsController {
  constructor(private readonly associations: AcademyCertificationAssociationsService) {}

  @Get()
  @RequirePermission('certification.view')
  @ApiOperation({ summary: "List this Academy's certification associations." })
  list(
    @Param('academyId') academyId: string,
    @Query() query: PaginationQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.associations.list(actor.id, academyId, query);
  }

  @Get(':certificationId')
  @RequirePermission('certification.view')
  @ApiOperation({ summary: 'One association, with its offering metadata.' })
  getById(
    @Param('academyId') academyId: string,
    @Param('certificationId') certificationId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.associations.getById(actor.id, academyId, certificationId);
  }

  @Get(':certificationId/history')
  @RequirePermission('certification.view')
  @ApiOperation({ summary: 'Audit history for this association (survives a later removal).' })
  history(
    @Param('academyId') academyId: string,
    @Param('certificationId') certificationId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.associations.history(actor.id, academyId, certificationId);
  }

  @Post(':certificationId')
  @RequirePermission('certification.create')
  @SensitiveWrite()
  @ApiOperation({
    summary: 'Associate this Academy with an existing platform-owned certification.',
  })
  associate(
    @Param('academyId') academyId: string,
    @Param('certificationId') certificationId: string,
    @Body() dto: OfferingMetadataDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.associations.associate(actor.id, academyId, certificationId, dto);
  }

  @Patch(':certificationId')
  @RequirePermission('certification.create')
  @SensitiveWrite()
  @ApiOperation({ summary: "Update this association's offering metadata." })
  updateMetadata(
    @Param('academyId') academyId: string,
    @Param('certificationId') certificationId: string,
    @Body() dto: OfferingMetadataDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.associations.updateMetadata(actor.id, academyId, certificationId, dto);
  }

  @Post(':certificationId/deactivate')
  @RequirePermission('certification.create')
  @SensitiveWrite()
  @ApiOperation({ summary: 'active → inactive.' })
  deactivate(
    @Param('academyId') academyId: string,
    @Param('certificationId') certificationId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.associations.setStatus(actor.id, academyId, certificationId, 'deactivate');
  }

  @Post(':certificationId/reactivate')
  @RequirePermission('certification.create')
  @SensitiveWrite()
  @ApiOperation({ summary: 'inactive → active.' })
  reactivate(
    @Param('academyId') academyId: string,
    @Param('certificationId') certificationId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.associations.setStatus(actor.id, academyId, certificationId, 'reactivate');
  }

  @Delete(':certificationId')
  @RequirePermission('certification.create')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Remove the association (real delete — distinct from deactivate).' })
  remove(
    @Param('academyId') academyId: string,
    @Param('certificationId') certificationId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.associations.remove(actor.id, academyId, certificationId);
  }
}
