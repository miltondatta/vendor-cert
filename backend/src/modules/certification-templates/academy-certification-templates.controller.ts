import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { CatalogueQueryDto } from './dto/catalogue-query.dto';
import { TemplateCatalogueService } from './template-catalogue.service';
import { TemplateUpdatesService } from './template-updates.service';

/**
 * Task 2.12 — `CERTIFICATION_TEMPLATE_API_AND_MODULE_DESIGN.md` §4:
 * `/academies/:academyId/exam-templates`, read-only, gated by
 * `examination.view` (security doc §2.3: Academy templates use
 * `examination.view`/`exam.manage`, not a new permission). Creating an
 * examination from a version belongs to the examinations module. No
 * endpoint here changes a template; copying one into the Academy is under
 * `my-templates`.
 */
@ApiTags('academy-certification-templates')
@Controller('academies/:academyId/exam-templates')
@RequirePermission('examination.view')
export class AcademyCertificationTemplatesController {
  constructor(
    private readonly catalogue: TemplateCatalogueService,
    private readonly updates: TemplateUpdatesService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Browse published official certification templates.' })
  list(@Query() query: CatalogueQueryDto) {
    return this.catalogue.listPublished(query);
  }

  @Get('filters')
  @ApiOperation({ summary: 'Authorities, certifications, categories and domains to filter by.' })
  filters() {
    return this.catalogue.filters();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detail of one published official certification template.' })
  getById(@Param('id') id: string) {
    return this.catalogue.getPublished(id);
  }

  @Get(':id/impact')
  @ApiOperation({
    summary:
      'The Academy’s examinations and templates that use it, and what its newest version changes.',
  })
  impact(
    @Param('academyId') academyId: string,
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.updates.impact(actor.id, academyId, id);
  }
}
