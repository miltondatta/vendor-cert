import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { AcademyCertificationsService } from './academy-certifications.service';
import { AcademyCertificationQueryDto } from './dto/academy-certification-query.dto';
import { CreateAcademyCertificationDto } from './dto/create-academy-certification.dto';
import { UpdateAcademyCertificationDto } from './dto/update-academy-certification.dto';

/**
 * Milestone 06 §9/§13. `certification.view` gates reads, `certification.create`
 * gates every write (create/update/activate/deactivate/archive) — see
 * `permissions.catalogue.ts`'s header note on why `.create` is this
 * domain's one broad write permission, matching RBAC_DESIGN.md §2's own
 * scoping of exactly these two strings to "Academy/platform
 * certifications".
 */
@ApiTags('academy-certifications')
@Controller('academies/:academyId/certifications')
export class AcademyCertificationsController {
  constructor(private readonly certifications: AcademyCertificationsService) {}

  @Get()
  @RequirePermission('certification.view')
  @ApiOperation({ summary: "List this Academy's own certifications." })
  list(
    @Param('academyId') academyId: string,
    @Query() query: AcademyCertificationQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.certifications.list(actor.id, academyId, query);
  }

  @Get(':certificationId')
  @RequirePermission('certification.view')
  @ApiOperation({ summary: 'Academy-owned certification detail.' })
  getById(
    @Param('academyId') academyId: string,
    @Param('certificationId') certificationId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.certifications.getById(actor.id, academyId, certificationId);
  }

  @Get(':certificationId/history')
  @RequirePermission('certification.view')
  @ApiOperation({ summary: 'Audit history for this Academy-owned certification.' })
  history(
    @Param('academyId') academyId: string,
    @Param('certificationId') certificationId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.certifications.history(actor.id, academyId, certificationId);
  }

  @Post()
  @RequirePermission('certification.create')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Create an Academy-owned certification (not an official credential).' })
  create(
    @Param('academyId') academyId: string,
    @Body() dto: CreateAcademyCertificationDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.certifications.create(actor.id, academyId, dto);
  }

  @Patch(':certificationId')
  @RequirePermission('certification.create')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Update an Academy-owned certification.' })
  update(
    @Param('academyId') academyId: string,
    @Param('certificationId') certificationId: string,
    @Body() dto: UpdateAcademyCertificationDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.certifications.update(actor.id, academyId, certificationId, dto);
  }

  @Post(':certificationId/activate')
  @RequirePermission('certification.create')
  @SensitiveWrite()
  @ApiOperation({ summary: 'draft/inactive → active.' })
  activate(
    @Param('academyId') academyId: string,
    @Param('certificationId') certificationId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.certifications.setStatus(actor.id, academyId, certificationId, 'activate');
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
    return this.certifications.setStatus(actor.id, academyId, certificationId, 'deactivate');
  }

  @Post(':certificationId/archive')
  @RequirePermission('certification.create')
  @SensitiveWrite()
  @ApiOperation({ summary: 'draft/active/inactive → archived (terminal).' })
  archive(
    @Param('academyId') academyId: string,
    @Param('certificationId') certificationId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.certifications.setStatus(actor.id, academyId, certificationId, 'archive');
  }
}
