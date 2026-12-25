import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { CreateSectionDto } from './dto/create-section.dto';
import { UpdateSectionDto } from './dto/update-section.dto';
import { ExaminationSectionsService } from './examination-sections.service';

/** Milestone 08 §10/§18. Nested under the owning blueprint, not the brief's flat `/blueprints/:blueprintId/sections`. */
@ApiTags('examination-sections')
@Controller('academies/:academyId/examinations/:examinationId/blueprints/:blueprintId/sections')
export class ExaminationSectionsController {
  constructor(private readonly sections: ExaminationSectionsService) {}

  @Get()
  @RequirePermission('examination.view')
  @ApiOperation({ summary: "List this blueprint's sections." })
  list(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @Param('blueprintId') blueprintId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.sections.list(actor.id, academyId, examinationId, blueprintId);
  }

  @Post()
  @RequirePermission('exam.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Add a section to this blueprint.' })
  create(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @Param('blueprintId') blueprintId: string,
    @Body() dto: CreateSectionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.sections.create(actor.id, academyId, examinationId, blueprintId, dto);
  }

  @Patch(':sectionId')
  @RequirePermission('exam.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Edit a section.' })
  update(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @Param('blueprintId') blueprintId: string,
    @Param('sectionId') sectionId: string,
    @Body() dto: UpdateSectionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.sections.update(actor.id, academyId, examinationId, blueprintId, sectionId, dto);
  }

  @Delete(':sectionId')
  @RequirePermission('exam.manage')
  @SensitiveWrite()
  @ApiOperation({
    summary: 'Remove a section — only while it has no question allocations or pools.',
  })
  remove(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @Param('blueprintId') blueprintId: string,
    @Param('sectionId') sectionId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.sections.remove(actor.id, academyId, examinationId, blueprintId, sectionId);
  }
}
