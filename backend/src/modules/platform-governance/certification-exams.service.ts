import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import type { CertificationExam, CertificationExamStatus } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import { AuditService } from '../audit/audit.service';
import {
  NOTICE_TRANSACTION,
  TemplateNotifier,
} from '../certification-templates/template-notifier.service';
import type { CertificationExamQueryDto } from './dto/certification-exam-query.dto';
import type { CreateCertificationExamDto } from './dto/create-certification-exam.dto';
import type { UpdateCertificationExamDto } from './dto/update-certification-exam.dto';

type LifecycleAction = 'activate' | 'start-retiring' | 'retire';

/**
 * Phase 1 Task 1.2 — `certification_exams` separates a certification from
 * its exams and their codes (`CERTIFICATION_TEMPLATE_TARGET_DATABASE_
 * DESIGN.md` §3.1). Reads use `TenantPrismaService` (RLS mirrors
 * `certifications_tenant_isolation`'s own "global platform row OR my own
 * tenant's row" shape); writes go through `AdminPrismaService`, gated
 * upstream by `certification.manage`. `ownerType`/`academyId`/`authorityId`
 * are always copied from the parent certification at creation — never from
 * the request body — and the migration's trigger guards the database
 * against drift.
 */
@Injectable()
export class CertificationExamsService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly tenantPrisma: TenantPrismaService,
    private readonly audit: AuditService,
    /** Not in the worker process, which changes no status. */
    @Optional() private readonly notifier?: TemplateNotifier,
  ) {}

  async list(certificationId: string, query: CertificationExamQueryDto) {
    await this.getCertificationOrThrow(certificationId);
    const where: Record<string, unknown> = { certificationId };
    if (query.status) where.status = query.status;

    const { skip, take } = paginationArgs(query);
    const [data, total] = await Promise.all([
      this.tenantPrisma.certificationExam.findMany({
        where,
        skip,
        take,
        orderBy: { name: 'asc' },
      }),
      this.tenantPrisma.certificationExam.count({ where }),
    ]);
    return paginate(data, total, query);
  }

  async getById(certificationId: string, examId: string): Promise<CertificationExam> {
    const exam = await this.tenantPrisma.certificationExam.findFirst({
      where: { id: examId, certificationId },
    });
    if (!exam) throw new NotFoundException('Certification exam not found.');
    return exam;
  }

  async create(
    actorUserId: string,
    certificationId: string,
    dto: CreateCertificationExamDto,
  ): Promise<CertificationExam> {
    const certification = await this.getCertificationOrThrow(certificationId);
    if (certification.status !== 'active') {
      throw new BadRequestException(
        'A new exam can only be created for an active certification.',
      );
    }
    if (certification.authorityId) {
      const authority = await this.admin.certificationAuthority.findFirst({
        where: { id: certification.authorityId, deletedAt: null },
      });
      if (!authority || authority.status !== 'active') {
        throw new BadRequestException(
          'A new exam can only be created when the issuing authority is active.',
        );
      }
    }
    if (dto.code) await this.assertCodeAvailable(certification.authorityId, dto.code);

    const exam = await this.admin.certificationExam.create({
      data: {
        status: 'planned',
        ...dto,
        certificationId,
        ownerType: certification.ownerType,
        academyId: certification.academyId,
        authorityId: certification.authorityId,
        createdByUserId: actorUserId,
      },
    });
    await this.audit.record({
      actorUserId,
      action: 'certification_exam.create',
      targetType: 'certification_exam',
      targetId: exam.id,
      metadata: { certificationId, name: exam.name, code: exam.code },
    });
    return exam;
  }

  async update(
    actorUserId: string,
    certificationId: string,
    examId: string,
    dto: UpdateCertificationExamDto,
  ): Promise<CertificationExam> {
    const exam = await this.getRowOrThrow(certificationId, examId);
    if (dto.code) await this.assertCodeAvailable(exam.authorityId, dto.code, examId);

    const updated = await this.admin.certificationExam.update({
      where: { id: examId },
      data: { ...dto },
    });
    await this.audit.record({
      actorUserId,
      action: 'certification_exam.update',
      targetType: 'certification_exam',
      targetId: examId,
      metadata: { fields: Object.keys(dto) },
    });
    return updated;
  }

  async setStatus(
    actorUserId: string,
    certificationId: string,
    examId: string,
    action: LifecycleAction,
  ): Promise<CertificationExam> {
    const exam = await this.getRowOrThrow(certificationId, examId);
    const transitions: Record<
      LifecycleAction,
      { from: CertificationExamStatus[]; to: CertificationExamStatus }
    > = {
      activate: { from: ['planned'], to: 'active' },
      'start-retiring': { from: ['active'], to: 'retiring' },
      retire: { from: ['planned', 'active', 'retiring'], to: 'retired' },
    };
    const transition = transitions[action];
    if (!transition.from.includes(exam.status)) {
      throw new BadRequestException(
        `Cannot ${action} an exam whose current status is "${exam.status}".`,
      );
    }

    const [updated, notices] = await this.admin.$transaction(async (tx) => {
      // Only from the state read above: two requests at once are one change, reported once.
      const { count } = await tx.certificationExam.updateMany({
        where: { id: examId, status: exam.status },
        data: { status: transition.to },
      });
      if (count !== 1) throw new ConflictException('The status has changed. Reload and try again.');
      const updated = await tx.certificationExam.findUniqueOrThrow({ where: { id: examId } });
      const notices =
        transition.to === 'retired' &&
        (await this.notifier?.catalogueClosed(tx, { certificationExamId: examId }));
      return [updated, notices || []] as const;
    }, NOTICE_TRANSACTION);
    await this.notifier?.deliver(notices);
    await this.audit.record({
      actorUserId,
      action: `certification_exam.${action}`,
      targetType: 'certification_exam',
      targetId: examId,
      metadata: { previousStatus: exam.status, newStatus: transition.to },
    });
    return updated;
  }

  private async getCertificationOrThrow(certificationId: string) {
    const certification = await this.admin.certification.findUnique({
      where: { id: certificationId },
    });
    if (!certification) throw new NotFoundException('Certification not found.');
    return certification;
  }

  private async getRowOrThrow(certificationId: string, examId: string): Promise<CertificationExam> {
    const exam = await this.admin.certificationExam.findFirst({
      where: { id: examId, certificationId },
    });
    if (!exam) throw new NotFoundException('Certification exam not found.');
    return exam;
  }

  private async assertCodeAvailable(
    authorityId: string | null,
    code: string,
    excludeId?: string,
  ): Promise<void> {
    if (!authorityId) return;
    const existing = await this.admin.certificationExam.findFirst({
      where: { authorityId, code },
    });
    if (existing && existing.id !== excludeId) {
      throw new ConflictException(
        `Exam code "${code}" is already in use by this authority.`,
      );
    }
  }
}
