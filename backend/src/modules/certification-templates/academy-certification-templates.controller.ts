import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { TemplateCatalogueService } from './template-catalogue.service';

/**
 * Task 2.12 — `CERTIFICATION_TEMPLATE_API_AND_MODULE_DESIGN.md` §4:
 * `/academies/:academyId/exam-templates`, read-only, gated by
 * `examination.view` (security doc §2.3: Academy templates use
 * `examination.view`/`exam.manage`, not a new permission). No
 * customization or adaptation endpoint exists here — that is Phase 3B,
 * explicitly out of scope for this phase.
 */
@ApiTags('academy-certification-templates')
@Controller('academies/:academyId/exam-templates')
@RequirePermission('examination.view')
export class AcademyCertificationTemplatesController {
  constructor(private readonly catalogue: TemplateCatalogueService) {}

  @Get()
  @ApiOperation({ summary: 'Browse published official certification templates.' })
  list(@Query() query: PaginationQueryDto) {
    return this.catalogue.listPublished(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detail of one published official certification template.' })
  getById(@Param('id') id: string) {
    return this.catalogue.getPublished(id);
  }
}
