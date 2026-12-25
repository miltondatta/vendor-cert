import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { CertificationsService } from './certifications.service';
import { CertificationQueryDto } from './dto/certification-query.dto';
import { CreateCertificationDto } from './dto/create-certification.dto';
import { UpdateCertificationDto } from './dto/update-certification.dto';

/** Milestone 06 §8/§13 — Platform Admin's own management surface for the platform-owned catalog (drafts included). Every route needs `certification.manage` (platform scope). */
@ApiTags('platform-admin-certifications')
@Controller('platform-admin/certifications')
@RequirePermission('certification.manage')
export class PlatformAdminCertificationsController {
  constructor(private readonly certifications: CertificationsService) {}

  @Get()
  @ApiOperation({ summary: 'List/search platform-owned certifications, any status.' })
  list(@Query() query: CertificationQueryDto) {
    return this.certifications.list(query, { forPublic: false });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Certification detail, any status.' })
  getById(@Param('id') id: string) {
    return this.certifications.getById(id, { forPublic: false });
  }

  @Get(':id/history')
  @ApiOperation({ summary: 'Audit history for this certification.' })
  history(@Param('id') id: string) {
    return this.certifications.history(id);
  }

  @Post()
  @SensitiveWrite()
  @ApiOperation({ summary: 'Create a platform-owned certification (starts as draft).' })
  create(@Body() dto: CreateCertificationDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.certifications.create(actor.id, dto);
  }

  @Patch(':id')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Update a platform-owned certification.' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateCertificationDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.certifications.update(actor.id, id, dto);
  }

  @Post(':id/activate')
  @SensitiveWrite()
  @ApiOperation({ summary: 'draft/inactive → active.' })
  activate(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.certifications.setStatus(actor.id, id, 'activate');
  }

  @Post(':id/deactivate')
  @SensitiveWrite()
  @ApiOperation({ summary: 'active → inactive.' })
  deactivate(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.certifications.setStatus(actor.id, id, 'deactivate');
  }

  @Post(':id/archive')
  @SensitiveWrite()
  @ApiOperation({
    summary: 'draft/active/inactive → archived (terminal; never physically deleted).',
  })
  archive(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.certifications.setStatus(actor.id, id, 'archive');
  }
}
