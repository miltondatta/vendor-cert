import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { CertificationExamsService } from './certification-exams.service';
import { CertificationExamQueryDto } from './dto/certification-exam-query.dto';
import { CreateCertificationExamDto } from './dto/create-certification-exam.dto';
import { UpdateCertificationExamDto } from './dto/update-certification-exam.dto';

/**
 * Phase 1 Task 1.2/1.5 — `CERTIFICATION_TEMPLATE_API_AND_MODULE_DESIGN.md`
 * §3.1 asks reads to accept `certification.manage` OR
 * `certification.template.view`; `RequirePermission` takes one permission
 * (same limit `platform-blueprint-discovery.controller.ts` already works
 * within), so reads use `certification.template.view` alone — per
 * `PLATFORM_ROLE_PERMISSION_MATRIX.md` that permission's holders (Super
 * Admin, Platform Admin, Template Reviewer) are exactly the union the
 * design doc asks for, since both Super Admin and Platform Admin already
 * hold `certification.manage` too. Writes need `certification.manage`.
 */
@ApiTags('platform-admin-certification-exams')
@Controller('platform-admin/certifications/:certificationId/exams')
export class CertificationExamsController {
  constructor(private readonly exams: CertificationExamsService) {}

  @Get()
  @RequirePermission('certification.template.view')
  @ApiOperation({ summary: 'List exams for a certification.' })
  list(@Param('certificationId') certificationId: string, @Query() query: CertificationExamQueryDto) {
    return this.exams.list(certificationId, query);
  }

  @Get(':examId')
  @RequirePermission('certification.template.view')
  @ApiOperation({ summary: 'Exam detail.' })
  getById(@Param('certificationId') certificationId: string, @Param('examId') examId: string) {
    return this.exams.getById(certificationId, examId);
  }

  @Post()
  @RequirePermission('certification.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Create an exam for this certification (starts as planned).' })
  create(
    @Param('certificationId') certificationId: string,
    @Body() dto: CreateCertificationExamDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.exams.create(actor.id, certificationId, dto);
  }

  @Patch(':examId')
  @RequirePermission('certification.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Update an exam.' })
  update(
    @Param('certificationId') certificationId: string,
    @Param('examId') examId: string,
    @Body() dto: UpdateCertificationExamDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.exams.update(actor.id, certificationId, examId, dto);
  }

  @Post(':examId/activate')
  @RequirePermission('certification.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'planned -> active.' })
  activate(
    @Param('certificationId') certificationId: string,
    @Param('examId') examId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.exams.setStatus(actor.id, certificationId, examId, 'activate');
  }

  @Post(':examId/start-retiring')
  @RequirePermission('certification.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'active -> retiring.' })
  startRetiring(
    @Param('certificationId') certificationId: string,
    @Param('examId') examId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.exams.setStatus(actor.id, certificationId, examId, 'start-retiring');
  }

  @Post(':examId/retire')
  @RequirePermission('certification.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'planned/active/retiring -> retired (terminal).' })
  retire(
    @Param('certificationId') certificationId: string,
    @Param('examId') examId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.exams.setStatus(actor.id, certificationId, examId, 'retire');
  }
}
