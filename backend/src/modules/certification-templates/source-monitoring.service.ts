import { randomUUID } from 'crypto';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AuthoritySourcePolicy, SourceCheck, SourceCheckResult } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { fetchSourceForMonitoring, type SourceFetchResult } from './source-fetch';
import { TemplateSharedQueries } from './template-shared-queries.service';

type Gate = { ok: true } | { ok: false; result: SourceCheckResult };
export type SourceFetcher = (url: string, computeFingerprint: boolean) => Promise<SourceFetchResult>;

/**
 * Phase 5B §3/§5/§7/§8 — the monitoring engine itself. Every path through
 * `checkOne` ends in exactly one `SourceCheck` row; nothing it does ever
 * writes to a `CertificationTemplate`/`CertificationTemplateVersion` — a
 * `possible_change` result only ever creates review tasks for a human (see
 * `onPossibleChange`). The authorization gate (`authorize`) is checked
 * first and unconditionally: a disabled, expired or incomplete policy never
 * reaches the fetcher at all, so "no eligible source" (true for every
 * authority today — see the completion report) means this never makes a
 * real network request in this environment.
 */
@Injectable()
export class SourceMonitoringService {
  private readonly logger = new Logger(SourceMonitoringService.name);

  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly shared: TemplateSharedQueries,
    private readonly config: ConfigService,
  ) {}

  /** What §3's authorization gate actually checks, in one place, before anything is ever contacted. */
  authorize(policy: AuthoritySourcePolicy | null, now: Date): Gate {
    if (!policy || !policy.monitoringAllowed || policy.collectionMode === 'manual_only') {
      return { ok: false, result: 'monitoring_disabled' };
    }
    if (!policy.monitoringSourceUrl || !policy.monitoringFrequencyHours) {
      return { ok: false, result: 'monitoring_disabled' };
    }
    if (!/^https:\/\//i.test(policy.monitoringSourceUrl)) {
      return { ok: false, result: 'monitoring_disabled' };
    }
    if (policy.policyExpiresOn && policy.policyExpiresOn.getTime() < now.getTime()) {
      return { ok: false, result: 'policy_expired' };
    }
    return { ok: true };
  }

  /**
   * One check of one authority's source — scheduled (deduped per day) or
   * manual (always a fresh row). `fetcher` defaults to the real,
   * SSRF-guarded `fetchSourceForMonitoring`; tests substitute a simulated
   * one (§14 "use simulated sources where no real authorized source is
   * available" — true of every authority today) to exercise the
   * classify/write/dedupe/review-task pipeline deterministically, without
   * weakening or bypassing the real fetcher itself, which has its own
   * separate, unmocked test proving the SSRF guard is actually wired in.
   */
  async checkOne(
    authorityId: string,
    now: Date,
    manual = false,
    actorUserId?: string,
    fetcher: SourceFetcher = fetchSourceForMonitoring,
  ): Promise<SourceCheck | null> {
    const policy = await this.admin.authoritySourcePolicy.findUnique({ where: { authorityId } });
    if (!policy && manual) {
      throw new NotFoundException('No source policy is configured for this authority.');
    }
    const dedupeKey = manual
      ? `source-check:${authorityId}:manual:${now.toISOString()}:${randomUUID()}`
      : `source-check:${authorityId}:${dayKey(now)}`;

    const gate = this.authorize(policy, now);
    if (!gate.ok) {
      const check = await this.write({
        authorityId,
        policyId: policy?.id,
        result: gate.result,
        sourceUrlChecked: policy?.monitoringSourceUrl ?? '',
        methodUsed: policy?.collectionMode ?? 'manual_only',
        dedupeKey,
      });
      if (manual && actorUserId) await this.auditManualCheck(actorUserId, authorityId, gate.result);
      return check;
    }

    const prior = policy!.contentStorageAllowed
      ? await this.admin.sourceCheck.findFirst({
          where: { authorityId, fingerprint: { not: null } },
          orderBy: { checkedAt: 'desc' },
        })
      : null;

    const fetched = await fetcher(policy!.monitoringSourceUrl!, policy!.contentStorageAllowed);
    const result = this.classify(fetched, prior?.fingerprint ?? null, policy!.contentStorageAllowed);

    const check = await this.write({
      authorityId,
      policyId: policy!.id,
      result,
      httpStatus: fetched.httpStatus,
      sourceUrlChecked: policy!.monitoringSourceUrl!,
      methodUsed: policy!.collectionMode,
      fingerprint: policy!.contentStorageAllowed ? (fetched.fingerprint ?? null) : null,
      errorSummary: fetched.errorSummary,
      dedupeKey,
    });
    if (manual && actorUserId) await this.auditManualCheck(actorUserId, authorityId, result);
    return check;
  }

  /** Classifies the raw fetch outcome into §7's result vocabulary. Never claims a change without a stored fingerprint to compare against (§8). */
  private classify(
    fetched: { outcome: string; fingerprint?: string },
    priorFingerprint: string | null,
    contentStorageAllowed: boolean,
  ): SourceCheckResult {
    if (fetched.outcome === 'access_denied') return 'access_denied';
    if (fetched.outcome === 'unavailable') return 'unavailable';
    if (fetched.outcome === 'invalid_response') return 'invalid_response';
    if (!contentStorageAllowed) return 'unchanged'; // nothing kept to compare against — availability only
    if (priorFingerprint && fetched.fingerprint && priorFingerprint !== fetched.fingerprint) return 'possible_change';
    return 'unchanged';
  }

  private async write(data: {
    authorityId: string;
    policyId?: string;
    result: SourceCheckResult;
    httpStatus?: number;
    sourceUrlChecked: string;
    methodUsed: AuthoritySourcePolicy['collectionMode'];
    fingerprint?: string | null;
    errorSummary?: string;
    dedupeKey: string;
  }): Promise<SourceCheck | null> {
    if (!data.policyId) return null; // no policy row at all — nothing to record a check against
    try {
      const check = await this.admin.sourceCheck.create({
        data: {
          authorityId: data.authorityId,
          policyId: data.policyId,
          result: data.result,
          httpStatus: data.httpStatus,
          sourceUrlChecked: data.sourceUrlChecked,
          methodUsed: data.methodUsed,
          fingerprint: data.fingerprint ?? undefined,
          errorSummary: data.errorSummary,
          dedupeKey: data.dedupeKey,
        },
      });
      if (check.result === 'possible_change') await this.onPossibleChange(check);
      return check;
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') return null; // already checked — safe no-op
      throw error;
    }
  }

  /**
   * §9/§10 — one review task per currently active official template under
   * this authority (a policy is authority-wide, so the platform cannot
   * assume which template a difference concerns), and one notification per
   * authorized Template Reviewer. Never touches the template itself.
   */
  private async onPossibleChange(check: SourceCheck): Promise<void> {
    const [authority, templates, recipients] = await Promise.all([
      this.admin.certificationAuthority.findFirst({ where: { id: check.authorityId } }),
      this.admin.certificationTemplate.findMany({
        where: { authorityId: check.authorityId, kind: 'official', status: 'active' },
      }),
      this.shared.holdersOf('certification.template.verify'),
    ]);
    if (!templates.length) return;

    const webUrl = String(this.config.get<string>('app.corsOrigin') ?? '').replace(/\/+$/, '');
    const names = await this.shared.namesOf(recipients);

    for (const template of templates) {
      const task = await this.admin.sourceReviewTask.create({
        data: { sourceCheckId: check.id, templateId: template.id },
      });
      await this.audit.record({
        action: 'source_review_task.created',
        targetType: 'source_review_task',
        targetId: task.id,
        metadata: { authorityId: check.authorityId, templateId: template.id, sourceCheckId: check.id },
      });
      for (const recipientUserId of recipients) {
        await this.notifications.send({
          recipientUserId,
          eventType: 'source_review_task.created',
          channels: ['in_app'],
          payload: {
            recipient: names[recipientUserId] ?? '',
            authority: authority?.name ?? '',
            template: template.title,
            link: `${webUrl}/admin/template-reviews/${template.id}?sourceTask=${task.id}`,
          },
          referenceType: 'source_review_task',
          referenceId: task.id,
          dedupeKey: `source-review-task:${task.id}:${recipientUserId}`,
        });
      }
    }
  }

  private async auditManualCheck(actorUserId: string, authorityId: string, result: SourceCheckResult): Promise<void> {
    await this.audit.record({
      actorUserId,
      action: 'source_check.manual',
      targetType: 'authority_source_policy',
      targetId: authorityId,
      metadata: { authorityId, result },
    });
  }

  /** Worker sweep: every authorized source due for a check, by its own `monitoringFrequencyHours`. */
  async runSweep(now = new Date()): Promise<{ considered: number; checked: number }> {
    const policies = await this.admin.authoritySourcePolicy.findMany({ where: { monitoringAllowed: true } });
    let checked = 0;
    for (const policy of policies) {
      const last = await this.admin.sourceCheck.findFirst({
        where: { authorityId: policy.authorityId },
        orderBy: { checkedAt: 'desc' },
      });
      const dueHours = policy.monitoringFrequencyHours ?? 24;
      if (last && now.getTime() - last.checkedAt.getTime() < dueHours * 3_600_000) continue;
      await this.checkOne(policy.authorityId, now);
      checked += 1;
    }
    this.logger.log({ event: 'source_monitoring.sweep', considered: policies.length, checked });
    return { considered: policies.length, checked };
  }
}

/** A stable per-calendar-day bucket (UTC), so a worker retry of the same day's job collides instead of duplicating. */
function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}
