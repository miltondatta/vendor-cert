/* AI Blueprint Discovery — adapter boundary (Blueprint Milestone 1).

   The browser never calls an LLM and never holds an API key. It talks to a research service through this interface:

     SimulatedBlueprintResearchAdapter   used now: replays prepared research results from the JSON seed
                                         (src/data/seed/certifications/blueprint-discovery-jobs.json). For a certification
                                         without prepared results it extracts NOTHING and marks every field
                                         "Needs verification" — it never invents values.
     RemoteBlueprintResearchAdapter      future: calls the secure server-side AI Blueprint Discovery service
                                         (see docs/AI_BLUEPRINT_DISCOVERY_DESIGN.md). Not available in this prototype.

   Every result is a draft. Nothing a research run returns is selectable by Academies until a Platform Admin verifies
   and publishes it. */
import type {
  BlueprintDiscoveryJob, BlueprintField, BlueprintVersion, CertificationBlueprint, DiscoveryStep, SourceEvidence,
} from '@/types/certifications';
import { completeDraft } from './model';
import { nextId } from './workflow';

export type ResearchRequest = {
  providerId: string;
  certificationId: string | null;
  certificationName: string;
  certificationCode: string;
  officialWebsite: string;
  instructions: string;
  requestedBy: string;
};

export type ResearchResult = {
  job: BlueprintDiscoveryJob;
  /** Draft produced by the run (status "AI Research Completed"); absent when the run failed. */
  version?: BlueprintVersion;
  /** New evidence produced by the run. */
  evidence: SourceEvidence[];
};

export interface BlueprintResearchAdapter {
  readonly id: string;
  readonly label: string;
  readonly mode: 'simulated' | 'remote';
  /** Runs a research job. `onProgress` receives the job after every step. */
  run(jobId: string, req: ResearchRequest, onProgress: (job: BlueprintDiscoveryJob) => void, signal?: AbortSignal): Promise<ResearchResult>;
}

export const DISCOVERY_STEPS: [DiscoveryStep['key'], string][] = [
  ['identify-sources', 'Identify official provider documentation'], ['retrieve-guides', 'Retrieve exam guides and content outlines'],
  ['extract-parameters', 'Extract examination parameters'], ['domains-weights', 'Identify domains and weights'], ['question-formats', 'Identify question formats'],
  ['timing-breaks', 'Identify timing and break arrangements'], ['navigation', 'Identify navigation restrictions'], ['scoring', 'Identify scoring information'],
  ['version-changes', 'Identify changes between blueprint versions'], ['structured-draft', 'Produce structured JSON blueprint draft'],
];

const nvField = <T,>(note: string): BlueprintField<T> => ({ state: 'needs-verification', value: null, evidenceIds: [], origin: 'ai-extraction', verification: 'unverified', note });

/** A draft in which nothing is known: every field "Needs verification", no domains. */
export function emptyDraft(blueprintId: string, id: string, label: string, at: string, note: string): BlueprintVersion {
  const f = <T,>() => nvField<T>(note);
  return completeDraft({
    id, blueprintId, label, versionNumber: '0.1', status: 'AI Research Completed', supersedesVersionId: null, discoveryJobId: null, createdAt: at, updatedAt: at,
    identity: { examCode: f(), examName: f(), issuingOrganization: f(), effectiveFrom: f(), effectiveTo: f(), documentRevision: f() },
    parameters: { durationMinutes: f(), totalQuestions: f(), scoredQuestions: f(), unscoredQuestions: f(), deliveryModes: f(), breakPolicy: f(), languages: f(), sectionCount: f() },
    domains: [], domainsEvidenceIds: [],
    rules: { questionFormats: f(), approachMix: f(), navigationRules: f(), scoringMethod: f(), passingScore: f(), sectionRestrictions: f(), breakRestrictions: f() },
    verification: { reviewer: null, verifiedAt: null, publishedAt: null, rejectedReason: null, decisions: [] },
    history: [],
  });
}

const wait = (ms: number, signal?: AbortSignal) => new Promise<void>((res, rej) => {
  const t = setTimeout(res, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); rej(new DOMException('Research cancelled', 'AbortError')); });
});

/** Replays prepared research results (JSON) with a short delay per step. */
export class SimulatedBlueprintResearchAdapter implements BlueprintResearchAdapter {
  readonly id = 'simulated';
  readonly label = 'Simulated research (prepared JSON results)';
  readonly mode = 'simulated' as const;

  constructor(private prepared: { jobs: BlueprintDiscoveryJob[]; blueprints: CertificationBlueprint[]; evidence: SourceEvidence[] }, private stepMs = 450) {}

  async run(jobId: string, req: ResearchRequest, onProgress: (job: BlueprintDiscoveryJob) => void, signal?: AbortSignal): Promise<ResearchResult> {
    const at = () => new Date().toISOString().slice(0, 16);
    const template = this.prepared.jobs.find((j) => j.certificationId && j.certificationId === req.certificationId && (j.findings || j.resultVersionId));
    const source = template?.findings ?? (template && this.prepared.blueprints.flatMap((b) => b.versions).find((v) => v.id === template.resultVersionId));
    let job: BlueprintDiscoveryJob = {
      id: jobId, ...req, status: 'Researching', requestedAt: at(), completedAt: null,
      steps: DISCOVERY_STEPS.map(([key, label]) => ({ key, label, status: 'pending', summary: '' })),
      sources: [], evidenceIds: [], resultVersionId: null, comparedWithVersionId: template?.comparedWithVersionId ?? null, conflicts: [], versionChanges: [],
    };
    onProgress(job);
    for (let i = 0; i < DISCOVERY_STEPS.length; i++) {
      job = { ...job, steps: job.steps.map((s, k) => (k === i ? { ...s, status: 'running' } : s)) };
      onProgress(job);
      await wait(this.stepMs, signal);
      const done: DiscoveryStep = template
        ? { ...template.steps[i] }
        : { ...job.steps[i], status: i === 0 || i === 9 ? 'warning' : 'skipped', summary: i === 0 ? 'Prototype mode: no prepared official sources for this certification. No live retrieval is performed in the browser.' : i === 9 ? 'Empty draft produced: every field is “Needs verification”. Nothing was extracted or assumed.' : 'Skipped — no official source retrieved.' };
      job = { ...job, steps: job.steps.map((s, k) => (k === i ? done : s)), sources: template && i >= 1 ? template.sources : job.sources };
      onProgress(job);
    }
    const versionId = nextId('BPV-RUN');
    const label = `Research draft · ${req.certificationName} · ${at().slice(0, 10)}`;
    const version: BlueprintVersion = source
      ? { ...structuredClone(source), id: versionId, label, status: 'AI Research Completed', discoveryJobId: jobId, createdAt: at(), updatedAt: at(), verification: { reviewer: null, verifiedAt: null, publishedAt: null, rejectedReason: null, decisions: [] }, domains: source.domains.map((d) => ({ ...structuredClone(d), id: `${d.id}-${versionId}` })), ...(source.sections && { sections: source.sections.map((s) => ({ ...structuredClone(s), domainIds: s.domainIds.map((d) => `${d}-${versionId}`) })) }), sourceReferences: undefined, history: [] }
      : { ...emptyDraft(req.certificationId ? `BP-${req.certificationId.replace(/^CERT-/, '')}` : 'BP-NEW', versionId, label, at(), 'No official source has been retrieved for this certification. Research must be run by the secure discovery service or entered by an admin with evidence.'), discoveryJobId: jobId };
    version.history = [{ id: nextId('CH-ADM'), at: at(), actor: 'AI Blueprint Discovery (simulated)', kind: 'ai-research', note: source ? `Replayed prepared research ${template!.id}.` : 'No sources retrieved; empty draft.' }];
    job = { ...job, status: 'AI Research Completed', completedAt: at(), resultVersionId: versionId, findings: version, evidenceIds: template?.evidenceIds ?? [], conflicts: template?.conflicts ?? [], versionChanges: template?.versionChanges ?? [] };
    onProgress(job);
    return { job, version, evidence: [] };
  }
}

/** Future secure service. Contract only: the browser sends the request with the user's session; the server holds
    all model credentials, performs retrieval and extraction, and returns a draft with evidence. */
export class RemoteBlueprintResearchAdapter implements BlueprintResearchAdapter {
  readonly id = 'remote';
  readonly label = 'AI Blueprint Discovery service';
  readonly mode = 'remote' as const;
  constructor(readonly endpoint = '/api/blueprint-discovery') {}
  async run(): Promise<ResearchResult> {
    throw new Error('The AI Blueprint Discovery service is not available in this frontend-only prototype. Use simulated research.');
  }
}
