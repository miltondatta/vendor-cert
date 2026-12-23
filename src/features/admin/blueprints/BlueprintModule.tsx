/* Certification Blueprints — Platform Admin module host (Blueprint Milestone 1).
   Holds the review state (seeded from src/data/seed/certifications/*.json, saved in this browser through useKeep;
   the JSON files are never written) and renders the catalogue and discovery screens.
   Scope: examination blueprint catalogue only. Question Management, question banks and the exam wizard are untouched. */
import { useMemo, type ReactNode } from 'react';
import { useKeep } from '@/app/unified/embed';
import { useAdmin } from '@/features/admin/core/kit';
import { ADMIN } from '@/data/domain/admin';
import { BLUEPRINTS0, CERTIFICATIONS0, DISCOVERY_JOBS0, EVIDENCE0 } from '@/data/domain/certifications';
import type { BlueprintDiscoveryJob, Certification, CertificationBlueprint, SourceEvidence } from '@/types/certifications';
import { SimulatedBlueprintResearchAdapter, WorkflowError, immutabilityViolations } from '@/services/blueprints';
import { BpCtx, type BpCtxT } from './kit';
import { CataloguePage, CertificationPage } from './catalogue';
import { VersionPage } from './blueprint';
import { DiscoveryHome, JobPage, NewResearchPage } from './discovery';

const stamp = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

/** Published and superseded versions never change (services/blueprints/immutability.ts). */
const checked = (prev: CertificationBlueprint, next: CertificationBlueprint) => { const [first] = immutabilityViolations(prev, next); if (first) throw new WorkflowError(first); return next; };

export function BlueprintProvider({ children }: { children: ReactNode }) {
  const { toast } = useAdmin();
  const [certs, setCerts] = useKeep<Certification[]>('bp:certifications', CERTIFICATIONS0);
  const [blueprints, setBlueprints] = useKeep<CertificationBlueprint[]>('bp:blueprints', BLUEPRINTS0);
  const [evidence, setEvidence] = useKeep<SourceEvidence[]>('bp:evidence', EVIDENCE0);
  const [jobs, setJobs] = useKeep<BlueprintDiscoveryJob[]>('bp:jobs', DISCOVERY_JOBS0);
  const adapter = useMemo(() => new SimulatedBlueprintResearchAdapter({ jobs: DISCOVERY_JOBS0, blueprints: BLUEPRINTS0, evidence: EVIDENCE0 }), []);
  const fail = (e: unknown) => { toast({ tone: 'error', title: 'Not changed', body: e instanceof Error ? e.message : String(e) }); return false; };
  const ctx: BpCtxT = {
    certs, setCerts, blueprints, setBlueprints, evidence, setEvidence, jobs, setJobs, adapter,
    who: () => ({ actor: ADMIN.name, at: stamp() }),
    applyVersion: (versionId, f, ok) => {
      const bp = blueprints.find((b) => b.versions.some((v) => v.id === versionId));
      const v = bp?.versions.find((x) => x.id === versionId);
      if (!bp || !v) return fail(new WorkflowError('Version not found.'));
      try {
        const next = f(v);
        const w = ctx.who();
        const put = (b: CertificationBlueprint): CertificationBlueprint => ({ ...b, updatedAt: w.at, updatedBy: w.actor, versions: b.versions.map((x) => (x.id === versionId ? next : x)) });
        checked(bp, put(bp));
        setBlueprints((bs) => bs.map((b) => (b.id === bp.id ? put(b) : b)));
        if (ok) toast({ tone: 'success', title: ok });
        return true;
      } catch (e) { return fail(e); }
    },
    applyBlueprint: (blueprintId, f, ok) => {
      const bp = blueprints.find((b) => b.id === blueprintId);
      if (!bp) return fail(new WorkflowError('Blueprint not found.'));
      try {
        const next = checked(bp, f(bp));
        setBlueprints((bs) => bs.map((b) => (b.id === blueprintId ? next : b)));
        if (ok) toast({ tone: 'success', title: ok });
        return true;
      } catch (e) { return fail(e); }
    },
  };
  return <BpCtx.Provider value={ctx}>{children}</BpCtx.Provider>;
}

export function BlueprintModule({ section, view }: { section: string; view: string }) {
  // BlueprintProvider wraps the whole admin shell (AdminWorkspace), so review state survives route changes.
  return (
    <>
      {section === 'bp-catalog' && (view === 'cert' ? <CertificationPage /> : view === 'version' ? <VersionPage /> : <CataloguePage />)}
      {section === 'bp-discovery' && (view === 'job' ? <JobPage /> : view === 'new' ? <NewResearchPage /> : <DiscoveryHome />)}
    </>
  );
}
