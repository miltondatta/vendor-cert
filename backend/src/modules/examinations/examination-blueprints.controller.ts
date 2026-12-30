import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { CloneBlueprintDto } from './dto/clone-blueprint.dto';
import { CreateBlueprintDto } from './dto/create-blueprint.dto';
import { UpdateBlueprintDto } from './dto/update-blueprint.dto';
import { ExaminationBlueprintsService } from './examination-blueprints.service';

/**
 * Milestone 08 §9/§18 — "blueprint" is the user-facing name for an
 * `ExaminationVersion` (`MILESTONE_08_REPORT.md §1`). `update()` only
 * succeeds while the version is still editable (`assertVersionEditable`);
 * `clone()` is the explicit way to branch a new revision from any existing
 * version, including an already-published one.
 */
@ApiTags('examination-blueprints')
@Controller('academies/:academyId/examinations/:examinationId/blueprints')
export class ExaminationBlueprintsController {
  constructor(private readonly blueprints: ExaminationBlueprintsService) {}

  @Get()
  @RequirePermission('examination.view')
  @ApiOperation({ summary: "List this examination's blueprint versions." })
  list(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.blueprints.list(actor.id, academyId, examinationId);
  }

  @Get(':blueprintId')
  @RequirePermission('examination.view')
  @ApiOperation({
    summary: 'One blueprint version, with its sections/allocations/pools/evaluation rule.',
  })
  getById(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @Param('blueprintId') blueprintId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.blueprints.getById(actor.id, academyId, examinationId, blueprintId);
  }

  @Post()
  @RequirePermission('exam.manage')
  @SensitiveWrite()
  @ApiOperation({
    summary:
      "Create this examination's first blueprint (only once — see clone for later revisions).",
  })
  create(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @Body() dto: CreateBlueprintDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.blueprints.create(actor.id, academyId, examinationId, dto);
  }

  @Patch(':blueprintId')
  @RequirePermission('exam.manage')
  @SensitiveWrite()
  @ApiOperation({
    summary: 'Edit this blueprint version in place — rejected once published/superseded/archived.',
  })
  update(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @Param('blueprintId') blueprintId: string,
    @Body() dto: UpdateBlueprintDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.blueprints.update(actor.id, academyId, examinationId, blueprintId, dto);
  }

  @Post(':blueprintId/clone')
  @RequirePermission('exam.manage')
  @SensitiveWrite()
  @ApiOperation({
    summary:
      'Deep-copy any existing version (sections/allocations/pools/evaluation rule) into a new draft version.',
  })
  clone(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @Param('blueprintId') blueprintId: string,
    @Body() dto: CloneBlueprintDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.blueprints.clone(
      actor.id,
      academyId,
      examinationId,
      blueprintId,
      dto?.revisionReason,
    );
  }

  @Get(':blueprintId/validation')
  @RequirePermission('examination.view')
  @ApiOperation({ summary: 'Whether this version is complete enough to be reviewed.' })
  validation(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @Param('blueprintId') blueprintId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.blueprints.validate(actor.id, academyId, examinationId, blueprintId);
  }

  @Post(':blueprintId/validate')
  @RequirePermission('examination.view')
  @ApiOperation({ summary: 'Structural validation — never mutates anything (brief §12).' })
  validate(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @Param('blueprintId') blueprintId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.blueprints.validate(actor.id, academyId, examinationId, blueprintId);
  }
}
