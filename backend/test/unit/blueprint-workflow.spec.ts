import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { UnrecoverableError } from 'bullmq';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AiUsageService } from '../../src/modules/ai/ai-usage.service';
import { BlueprintAnalysisProcessor } from '../../src/modules/ai/blueprint-analysis.processor';
import { BlueprintAnalysisService } from '../../src/modules/ai/blueprint-analysis.service';
import { BlueprintDiscoveryProcessor } from '../../src/modules/ai/blueprint-discovery.processor';
import { BlueprintDiscoveryService } from '../../src/modules/ai/blueprint-discovery.service';
import { CertificationSourcePolicyService } from '../../src/modules/ai/certification-source-policy.service';
import { SimulatedAiProvider } from '../../src/modules/ai/provider/simulated-ai-provider.service';
import { AuditService } from '../../src/modules/audit/audit.service';
import { AuthoritySourcePoliciesService } from '../../src/modules/platform-governance/authority-source-policies.service';
import { blueprintDatabase, MemoryPrisma, type Row } from '../support/memory-prisma';

/** The manual-only/AI-disabled default `AuthoritySourcePoliciesService.effectivePolicy*` returns when no row exists. */
const MANUAL_DEFAULT = {
  collectionMode: 'manual_only' as const,
  aiExtractionMode: 'not_allowed' as const,
  aiQuestionGenMode: 'not_allowed' as const,
  monitoringAllowed: false,
  hasExplicitPolicy: false,
};

const DOMAINS = [{ code: '1', name: 'One', weightPct: 100, inferred: true, objectives: [] }];
const REASON = 'Approved by mistake.';

let db: MemoryPrisma;
let queue: { add: ReturnType<typeof vi.fn> };
let entitlements: {
  consumeQuota: ReturnType<typeof vi.fn>;
  releaseQuota: ReturnType<typeof vi.fn>;
};
let provider: SimulatedAiProvider;
let storage: {
  buildKey: () => string;
  put: ReturnType<typeof vi.fn>;
  get: ReturnType<typeof vi.fn>;
};
let registry: { resolve: ReturnType<typeof vi.fn> };
let service: BlueprintDiscoveryService;
let analysis: BlueprintAnalysisService;
let worker: BlueprintDiscoveryProcessor;
let analysisWorker: BlueprintAnalysisProcessor;

const table = (name: string) => db.tables[name]!;
const actions = () => table('auditLog').map((a) => a.action.replace('blueprint_discovery.', ''));
const request = () => table('blueprintDiscoveryRequest')[0]!;
const version = (n: number) => table('blueprintDraftVersion').find((v) => v.versionNumber === n)!;

function build(processing: 'automated' | 'manual' = 'automated') {
  const audit = new AuditService(db as never);
  const usage = new AiUsageService(db as never, entitlements as never);
  const tenant = {
    withTenantContext: (_c: unknown, fn: (tx: MemoryPrisma) => Promise<unknown>) =>
      db.$transaction(fn),
  };
  const policy =
    processing === 'manual'
      ? new CertificationSourcePolicyService({
          effectivePolicyForCode: async () => MANUAL_DEFAULT,
        } as never)
      : ({ policyFor: () => ({ processing, reason: '' }) } as never);
  const extraction = { extractText: async (_n: string, b: Buffer) => b.toString() };
  service = new BlueprintDiscoveryService(
    db as never,
    tenant as never,
    audit,
    usage,
    storage as never,
    queue as never,
    policy,
  );
  analysis = new BlueprintAnalysisService(
    db as never,
    tenant as never,
    audit,
    usage,
    queue as never,
    policy,
  );
  worker = new BlueprintDiscoveryProcessor(
    db as never,
    usage,
    registry as never,
    extraction as never,
    storage as never,
    audit,
    policy,
  );
  analysisWorker = new BlueprintAnalysisProcessor(
    db as never,
    usage,
    registry as never,
    audit,
    policy,
  );
}

beforeEach(() => {
  db = blueprintDatabase();
  queue = { add: vi.fn(async () => undefined) };
  entitlements = { consumeQuota: vi.fn(), releaseQuota: vi.fn() };
  provider = new SimulatedAiProvider();
  storage = {
    buildKey: () => 'key',
    put: vi.fn(),
    get: vi.fn(async () => Buffer.from('1. One (60%)\n2. Two (40%)')),
  };
  registry = { resolve: vi.fn(() => ({ provider, model: 'simulated-v1' })) };
  build();
});

/** A request by `author`, with one source and the given versions. */
function given(status: string, versions: string[] = [], over: Row = {}) {
  table('blueprintDiscoveryRequest').push({
    id: 'req',
    certificationId: 'cert',
    academyId: null,
    requestedByUserId: 'author',
    status,
    currentVersionId: null,
    ...over,
  });
  table('blueprintSourceDocument').push({
    id: 'src',
    discoveryRequestId: 'req',
    uploadedByUserId: 'author',
    fileName: 'a.txt',
    storageKey: 'key',
  });
  versions.forEach((s, i) =>
    table('blueprintDraftVersion').push({
      id: `v${i + 1}`,
      discoveryRequestId: 'req',
      versionNumber: i + 1,
      status: s,
      domains: DOMAINS,
      flags: [],
      weightingComplete: true,
      weightingTotal: 100,
      reviewNote: null,
      generationJobId: null,
    }),
  );
}
const as = (actorUserId: string, academyId?: string) => ({ actorUserId, academyId });
const job = (attemptsMade = 0, n = 0) =>
  ({ data: queue.add.mock.calls[n]![1], attemptsMade, opts: { attempts: 3 } }) as never;

describe('starting and regenerating', () => {
  it.each(['generated', 'failed', 'rejected'])(
    'a %s request can be regenerated',
    async (status) => {
      given(status, ['generated']);
      const result = await service.requestRegeneration(as('author'), 'req');
      expect(result.status).toBe('processing');
      expect(queue.add).toHaveBeenCalledTimes(1);
      await worker.process(job());
      expect(request().status).toBe('generated');
      expect(table('blueprintDraftVersion').map((v) => v.versionNumber)).toEqual([1, 2]);
      expect(version(1)).toMatchObject({ status: 'generated', domains: DOMAINS });
    },
  );

  it.each(['draft', 'under_review', 'approved', 'archived', 'processing'])(
    'a %s request cannot, and the refusal is audited',
    async (status) => {
      given(status, ['approved']);
      await expect(service.requestRegeneration(as('author'), 'req')).rejects.toThrow(
        /cannot regenerate|already running/i,
      );
      expect(queue.add).not.toHaveBeenCalled();
      expect(actions()).toEqual(['regenerate.refused']);
    },
  );

  it('of several at once only one starts; the others get their quota back', async () => {
    given('generated', ['generated'], { certificationId: 'cert-a', academyId: 'academy-a' });
    const results = await Promise.allSettled(
      [1, 2, 3].map(() => service.requestRegeneration(as('author', 'academy-a'), 'req')),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected').map((r) => r.reason)).toEqual([
      expect.any(ConflictException),
      expect.any(ConflictException),
    ]);
    expect(table('aiGenerationJob')).toHaveLength(1);
    expect(table('aiGenerationJob')[0]!.academyId).toBe('academy-a');
    expect(entitlements.consumeQuota.mock.calls.length - 1).toBe(
      entitlements.releaseQuota.mock.calls.length,
    );
  });

  it('another Academy cannot start it', async () => {
    given('generated', [], { certificationId: 'cert-a', academyId: 'academy-a' });
    await expect(service.requestRegeneration(as('eve', 'academy-b'), 'req')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('a queue that cannot be reached leaves the request as it was', async () => {
    given('failed');
    queue.add.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    await expect(service.start(as('author'), 'req')).rejects.toThrow(ServiceUnavailableException);
    expect(request().status).toBe('failed');
    expect(table('aiGenerationJob')[0]!.status).toBe('failed');
    expect(actions()).toEqual(['start', 'start.undone']);
  });
});

describe('worker', () => {
  const start = async () => {
    given('draft');
    await service.start(as('author'), 'req');
  };

  it('a failing attempt reaches the queue; a later one succeeds with one version', async () => {
    await start();
    const failing = vi
      .spyOn(provider, 'discoverBlueprint')
      .mockRejectedValueOnce(new Error('boom'));
    await expect(worker.process(job(0))).rejects.toThrow('boom');
    expect(request().status).toBe('processing');
    expect(table('aiGenerationJob')[0]).toMatchObject({ status: 'pending', errorMessage: 'boom' });
    await worker.process(job(1));
    await worker.process(job(1));
    expect(failing).toHaveBeenCalledTimes(2);
    expect(table('blueprintDraftVersion')).toHaveLength(1);
    expect(table('aiUsageRecord').map((u) => [u.provider, u.status])).toEqual([
      ['simulated', 'failed'],
      ['simulated', 'succeeded'],
    ]);
  });

  it('the same job delivered twice at once makes one version and one usage record', async () => {
    await start();
    await Promise.all([worker.process(job()), worker.process(job())]);
    expect(table('blueprintDraftVersion')).toHaveLength(1);
    expect(table('aiUsageRecord')).toHaveLength(1);
  });

  it('a write that fails half way leaves nothing behind, and the retry completes', async () => {
    await start();
    db.broken.add('auditLog');
    await expect(worker.process(job(0))).rejects.toThrow();
    expect(table('blueprintDraftVersion')).toHaveLength(0);
    db.broken.clear();
    await worker.process(job(1));
    expect(table('blueprintDraftVersion')).toHaveLength(1);
  });

  it('only the last attempt fails the request and returns the quota, once', async () => {
    given('draft', [], { certificationId: 'cert-a', academyId: 'academy-a' });
    await service.start(as('author', 'academy-a'), 'req');
    storage.get.mockRejectedValue(new Error('storage down'));
    for (const attempt of [0, 1, 2]) {
      await expect(worker.process(job(attempt))).rejects.toThrow('storage down');
      expect(request().status).toBe(attempt < 2 ? 'processing' : 'failed');
    }
    expect(entitlements.releaseQuota).toHaveBeenCalledTimes(1);
    expect(table('aiGenerationJob')[0]).toMatchObject({ status: 'failed', attemptCount: 3 });
    // No provider was reached, so none is named.
    expect(table('aiUsageRecord').map((u) => u.provider)).toEqual(['none']);
    await expect(worker.process(job(2))).rejects.toThrow(UnrecoverableError);
    expect(actions().filter((a) => a === 'fail')).toHaveLength(1);
  });

  it('a malformed provider result is a failure, never a version', async () => {
    await start();
    vi.spyOn(provider, 'discoverBlueprint').mockResolvedValue({
      output: { domains: 'nonsense' },
      metadata: { provider: 'simulated', model: 'm' },
    } as never);
    await expect(worker.process(job(2))).rejects.toThrow(/unusable result/);
    expect(table('blueprintDraftVersion')).toHaveLength(0);
    expect(request().status).toBe('failed');
  });

  it('a result is stored in the shared contract', async () => {
    await start();
    await worker.process(job());
    const { versions } = await service.getByIdOrThrow(as('author'), 'req');
    expect(versions[0]!.result).toMatchObject({ contractVersion: 1, state: 'valid' });
    expect(versions[0]!.domains).toEqual(versions[0]!.result.domains);
  });
});

describe('manual-only sources', () => {
  /**
   * Phase 1 reconciliation: there is no longer a fixed, hand-maintained
   * list of authorities to check — `authority_source_policies` has no
   * rows for any of them, and a missing row is manual for *any* code,
   * known or not, through the real `AuthoritySourcePoliciesService`
   * (not a stand-in), so this proves the actual reconciled path end to
   * end: `CertificationSourcePolicyService` -> `AuthoritySourcePoliciesService`
   * -> the database.
   */
  it('a missing policy is manual for any authority, including ones never seen before', async () => {
    const policyDb = new MemoryPrisma({
      certificationAuthority: {},
      authoritySourcePolicy: {},
      auditLog: {},
    });
    policyDb.tables.certificationAuthority!.push({
      id: 'pmi',
      code: 'PMI',
      status: 'active',
      deletedAt: null,
    });
    const policies = new AuthoritySourcePoliciesService(
      policyDb as never,
      new AuditService(policyDb as never),
    );
    const policy = new CertificationSourcePolicyService(policies);
    for (const code of ['PMI', 'AWS', 'CISCO', 'NEW', 'constructor', null]) {
      await expect(policy.policyFor(code)).resolves.toMatchObject({ processing: 'manual' });
    }
  });

  it('a documented, audited policy permits automated extraction', async () => {
    const policyDb = new MemoryPrisma({
      certificationAuthority: {},
      authoritySourcePolicy: {},
      auditLog: {},
    });
    policyDb.tables.certificationAuthority!.push({
      id: 'pmi',
      code: 'PMI',
      status: 'active',
      deletedAt: null,
    });
    const policies = new AuthoritySourcePoliciesService(
      policyDb as never,
      new AuditService(policyDb as never),
    );
    await policies.upsert('platform-admin', 'pmi', { aiExtractionMode: 'with_permission' });
    const policy = new CertificationSourcePolicyService(policies);
    await expect(policy.policyFor('PMI')).resolves.toMatchObject({ processing: 'automated' });
    expect(policyDb.tables.auditLog).toHaveLength(1);
  });

  it('discovery is refused before a job, quota or provider is touched', async () => {
    build('manual');
    given('draft');
    await expect(service.start(as('author'), 'req')).rejects.toThrow(/not permitted/);
    expect(request().status).toBe('draft');
    expect(queue.add).not.toHaveBeenCalled();
    expect(table('aiGenerationJob')).toHaveLength(0);
  });

  it('a job already queued never reaches a provider', async () => {
    given('draft');
    await service.start(as('author'), 'req');
    build('manual');
    await expect(worker.process(job(0))).rejects.toThrow(UnrecoverableError);
    expect(registry.resolve).not.toHaveBeenCalled();
    expect(request().status).toBe('failed');
    expect(table('aiUsageRecord')[0]).toMatchObject({ provider: 'none', status: 'failed' });
  });
});

describe('verification', () => {
  it.each(['approve', 'reject'] as const)(
    'the requester may not %s; it is audited',
    async (decision) => {
      given('under_review', ['under_review']);
      await expect(service.reviewDecision(as('author'), 'req', 'v1', { decision })).rejects.toThrow(
        ForbiddenException,
      );
      expect(version(1).status).toBe('under_review');
      expect(table('auditLog')).toMatchObject([
        {
          action: `blueprint_discovery.${decision}.refused`,
          actorUserId: 'author',
          targetId: 'v1',
        },
      ]);
    },
  );

  it('nor may whoever ran the generation or supplied a source', async () => {
    given('under_review', ['under_review']);
    table('aiGenerationJob').push({ id: 'j', requestedByUserId: 'runner' });
    version(1).generationJobId = 'j';
    table('blueprintSourceDocument')[0]!.uploadedByUserId = 'uploader';
    for (const actor of ['author', 'runner', 'uploader']) {
      await expect(
        service.reviewDecision(as(actor), 'req', 'v1', { decision: 'approve' }),
      ).rejects.toThrow(ForbiddenException);
    }
  });

  it('the same rule holds on the Academy route', async () => {
    given('under_review', ['under_review'], { certificationId: 'cert-a', academyId: 'academy-a' });
    await expect(
      service.reviewDecision(as('author', 'academy-a'), 'req', 'v1', { decision: 'approve' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('an independent verifier completes it: decision, pointer and audit together', async () => {
    given('under_review', ['archived', 'under_review']);
    await service.reviewDecision(as('verifier'), 'req', 'v2', { decision: 'approve', note: 'ok' });
    expect(version(2)).toMatchObject({ status: 'approved', reviewedByUserId: 'verifier' });
    expect(request()).toMatchObject({ status: 'approved', currentVersionId: 'v2' });
    expect(actions()).toEqual(['approve']);
  });

  it('a decision whose audit entry cannot be written is not made', async () => {
    given('under_review', ['under_review']);
    db.broken.add('auditLog');
    await expect(
      service.reviewDecision(as('verifier'), 'req', 'v1', { decision: 'approve' }),
    ).rejects.toThrow(/auditLog/);
    expect(version(1).status).toBe('under_review');
    expect(request()).toMatchObject({ status: 'under_review', currentVersionId: null });
  });

  it('a result that cannot be read cannot be approved', async () => {
    given('under_review', ['under_review']);
    version(1).domains = [{ weight: 4 }];
    await expect(
      service.reviewDecision(as('verifier'), 'req', 'v1', { decision: 'approve' }),
    ).rejects.toThrow(/not valid/);
  });
});

describe('request and version state', () => {
  it('archiving the current version clears the pointer and archives the request, with the reason', async () => {
    given('approved', ['archived', 'approved'], { currentVersionId: 'v2' });
    await service.archiveVersion(as('author'), 'req', 'v2', { note: REASON });
    expect(request()).toMatchObject({ status: 'archived', currentVersionId: null });
    expect(version(2)).toMatchObject({ status: 'archived', reviewNote: REASON, domains: DOMAINS });
    expect(table('blueprintDraftVersion')).toHaveLength(2);
    expect(table('auditLog')[0]!.metadata).toMatchObject({
      note: REASON,
      requestStatus: { from: 'approved', to: 'archived' },
      currentVersionId: { from: 'v2', to: null },
    });
  });

  it('archiving needs a reason and an approved version', async () => {
    given('approved', ['approved'], { currentVersionId: 'v1' });
    await expect(service.archiveVersion(as('a'), 'req', 'v1', { note: ' ' })).rejects.toThrow(
      /reason/,
    );
    version(1).status = 'generated';
    await expect(service.archiveVersion(as('a'), 'req', 'v1', { note: 'x' })).rejects.toThrow(
      /only an approved/i,
    );
  });

  it('a failing step undoes the whole archive', async () => {
    given('approved', ['approved'], { currentVersionId: 'v1' });
    db.broken.add('blueprintDiscoveryRequest');
    await expect(service.archiveVersion(as('a'), 'req', 'v1', { note: REASON })).rejects.toThrow();
    expect(version(1).status).toBe('approved');
    expect(actions()).toEqual([]);
  });

  it.each([
    ['approved', null],
    ['generated', 'v2'],
  ])('an older version cannot replace a newer %s one', async (status, currentVersionId) => {
    given('under_review', ['under_review', status], { currentVersionId });
    await expect(
      service.reviewDecision(as('verifier'), 'req', 'v1', { decision: 'approve' }),
    ).rejects.toThrow(ConflictException);
    expect(version(1).status).toBe('under_review');
  });

  it('approving a newer version archives the one it replaces', async () => {
    given('under_review', ['approved', 'under_review'], { currentVersionId: 'v1' });
    await service.reviewDecision(as('verifier'), 'req', 'v2', { decision: 'approve' });
    expect([version(1).status, version(2).status]).toEqual(['archived', 'approved']);
    expect(request().currentVersionId).toBe('v2');
    expect(actions()).toEqual(['archive_version', 'approve']);
  });

  it('rejecting the current version clears the pointer; the request follows what is left', async () => {
    given('under_review', ['under_review', 'under_review'], { currentVersionId: 'v2' });
    await service.reviewDecision(as('verifier'), 'req', 'v2', { decision: 'reject' });
    expect(request()).toMatchObject({ status: 'under_review', currentVersionId: null });
    await service.reviewDecision(as('verifier'), 'req', 'v1', { decision: 'reject' });
    expect(request().status).toBe('rejected');
  });

  it('nothing is decided while discovery runs', async () => {
    given('processing', ['under_review']);
    await expect(
      service.reviewDecision(as('verifier'), 'req', 'v1', { decision: 'approve' }),
    ).rejects.toThrow(ConflictException);
  });

  const file = { buffer: Buffer.from('x'), originalname: 'a.txt', size: 1, mimetype: 'text/plain' };
  it.each(['processing', 'under_review', 'approved', 'archived'])(
    'no source is stored while the request is %s',
    async (status) => {
      given(status);
      await expect(
        service.uploadSource(as('author'), 'req', file, { sourceType: 'official' }),
      ).rejects.toThrow(ConflictException);
      expect(storage.put).not.toHaveBeenCalled();
      expect(actions()).toEqual(['upload_source.refused']);
    },
  );

  it.each(['official', 'customer_provided', 'platform_reference', 'unverified'] as const)(
    'a source keeps the type its uploader chose: %s',
    async (sourceType) => {
      given('draft');
      const source = await service.uploadSource(as('author'), 'req', file, { sourceType });
      expect(source.sourceType).toBe(sourceType);
    },
  );

  it('the list says how many versions there are and names the authority', async () => {
    given('generated', ['archived', 'generated']);
    expect((await service.list(as('x')))[0]).toMatchObject({
      versionCount: 2,
      certification: { authority: { name: 'Project Management Institute' } },
    });
  });
});

describe('blueprint analysis stays inside the organization', () => {
  function requests() {
    for (const [org, at] of [
      ['a', 1],
      ['b', 2],
    ] as const) {
      table('blueprintDiscoveryRequest').push({
        id: `req-${org}`,
        certificationId: `cert-${org}`,
        academyId: `academy-${org}`,
        requestedByUserId: `user-${org}`,
        status: 'approved',
        currentVersionId: `ver-${org}`,
        createdAt: at,
      });
      table('blueprintDraftVersion').push({
        id: `ver-${org}`,
        discoveryRequestId: `req-${org}`,
        versionNumber: 1,
        status: 'approved',
        domains: DOMAINS,
      });
    }
  }
  beforeEach(requests);

  it('uses the caller’s own current version', async () => {
    const run = await analysis.create(as('user-a', 'academy-a'), { certificationId: 'cert-a' });
    expect(run.blueprintVersionId).toBe('ver-a');
    await analysisWorker.process(job());
    await analysisWorker.process(job());
    expect(table('blueprintAnalysisRun')[0]!.status).toBe('completed');
    expect(table('aiUsageRecord')).toHaveLength(1);
  });

  it('never picks another organization’s request, even for the same certification', async () => {
    table('blueprintDiscoveryRequest')[1]!.certificationId = 'cert-a';
    const run = await analysis.create(as('user-a', 'academy-a'), { certificationId: 'cert-a' });
    expect(run.blueprintVersionId).toBe('ver-a');
  });

  it.each([
    ['another Academy’s certification', { certificationId: 'cert-b' }],
    ['a platform certification', { certificationId: 'cert' }],
    ['another Academy’s version', { certificationId: 'cert-a', blueprintVersionId: 'ver-b' }],
  ])('refuses %s, and audits it', async (_name, dto) => {
    await expect(analysis.create(as('user-a', 'academy-a'), dto)).rejects.toThrow(
      /does not belong|not found/,
    );
    expect(table('blueprintAnalysisRun')).toHaveLength(0);
    expect(table('auditLog')).toMatchObject([
      { action: 'blueprint_analysis.create.refused', academyId: 'academy-a' },
    ]);
  });

  it('a platform caller reaches platform certifications, not an Academy’s', async () => {
    await expect(analysis.create(as('admin'), { certificationId: 'cert-a' })).rejects.toThrow(
      ForbiddenException,
    );
    await expect(analysis.create(as('admin'), { certificationId: 'cert' })).resolves.toBeTruthy();
  });

  it('a run cannot be read, listed or decided on from another organization, even by who asked for it', async () => {
    const run = await analysis.create(as('user-a', 'academy-a'), { certificationId: 'cert-a' });
    const elsewhere = as('user-a', 'academy-b');
    await expect(analysis.getByIdOrThrow(elsewhere, run.id)).rejects.toThrow(NotFoundException);
    expect(await analysis.list(elsewhere)).toEqual([]);
    expect(await analysis.list(as('admin'))).toEqual([]);
    await expect(
      analysis.decideFinding(elsewhere, run.id, { findingId: 'f', decision: 'accepted' }),
    ).rejects.toThrow(NotFoundException);
  });

  it('a finding decision and its audit entry are saved together', async () => {
    const ctx = as('user-a', 'academy-a');
    const run = await analysis.create(ctx, { certificationId: 'cert-a' });
    table('blueprintAnalysisRun')[0]!.findings = [{ id: 'f' }];
    db.broken.add('auditLog');
    const decide = () =>
      analysis.decideFinding(ctx, run.id, { findingId: 'f', decision: 'accepted' });
    await expect(decide()).rejects.toThrow();
    expect(table('blueprintAnalysisRun')[0]!.findingDecisions).toBeUndefined();
    db.broken.clear();
    expect((await decide()).findingDecisions).toMatchObject({ f: { decision: 'accepted' } });
  });

  it('a failing analysis reaches the queue and is retried', async () => {
    await analysis.create(as('user-a', 'academy-a'), { certificationId: 'cert-a' });
    vi.spyOn(provider, 'analyzeBlueprint').mockRejectedValueOnce(new Error('boom'));
    await expect(analysisWorker.process(job(0))).rejects.toThrow('boom');
    expect(table('blueprintAnalysisRun')[0]!.status).toBe('pending');
    await analysisWorker.process(job(1));
    expect(table('blueprintAnalysisRun')[0]!.status).toBe('completed');
  });
});
