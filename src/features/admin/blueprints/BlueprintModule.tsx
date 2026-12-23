/* Certification Management — Platform Admin module host (Blueprint Milestone 1, extended in Academy Milestone 4).
   Holds the review state (seeded from src/data/seed/certifications/*.json, saved in this browser through useKeep;
   the JSON files are never written) and renders the catalogue and discovery screens.
   Scope: examination blueprint catalogue only. Question Management, question banks and the exam wizard are untouched. */
import { useMemo, type ReactNode } from 'react';
import { useKeep } from '@/app/unified/embed';
import { useAdmin } from '@/features/admin/core/kit';
import { ADMIN } from '@/data/domain/admin';
import { BLUEPRINTS0, CERTIFICATIONS0, DISCOVERY_JOBS0, EVIDENCE0, PROVIDERS } from '@/data/domain/certifications';
import type { BlueprintDiscoveryJob, Certification, CertificationAuthority, CertificationBlueprint, SourceEvidence } from '@/types/certifications';
import { SimulatedBlueprintResearchAdapter, WorkflowError } from '@/services/blueprints';
import { checkAuthorities, checkCertifications, checkTemplates } from '@/services/examTemplates';
import { AuthoritiesPage, AuthorityPage } from './authorities';
import { BpCtx, type BpCtxT } from './kit';
import { CataloguePage, CertificationPage } from './catalogue';
import { VersionPage } from './blueprint';
import { TemplatePage, TemplatesPage } from './templates';
import { DiscoveryHome, JobPage, NewResearchPage } from './discovery';

const stamp = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

const put = <T extends { id: string }>(xs: T[], x: T): T[] => (xs.some((o) => o.id === x.id) ? xs.map((o) => (o.id === x.id ? x : o)) : [...xs, x]);

export function BlueprintProvider({ children }: { children: ReactNode }) {
  const { toast } = useAdmin();
  const [authorities, setAuthorities] = useKeep<CertificationAuthority[]>('bp:providers', PROVIDERS);
  const [certs, setCerts] = useKeep<Certification[]>('bp:certifications', CERTIFICATIONS0);
  const [blueprints, setBlueprints] = useKeep<CertificationBlueprint[]>('bp:blueprints', BLUEPRINTS0);
  const [evidence, setEvidence] = useKeep<SourceEvidence[]>('bp:evidence', EVIDENCE0);
  const [jobs, setJobs] = useKeep<BlueprintDiscoveryJob[]>('bp:jobs', DISCOVERY_JOBS0);
  const adapter = useMemo(() => new SimulatedBlueprintResearchAdapter({ jobs: DISCOVERY_JOBS0, blueprints: BLUEPRINTS0, evidence: EVIDENCE0 }), []);
  const fail = (e: unknown) => { toast({ tone: 'error', title: 'Not changed', body: e instanceof Error ? e.message : String(e) }); return false; };
  const ctx: BpCtxT = {
    authorities, certs, blueprints, evidence, setEvidence, jobs, setJobs, adapter,
    who: () => ({ actor: ADMIN.name, at: stamp() }),
    saveAuthority: (a, ok) => {
      const next = put(authorities, a);
      try { checkAuthorities(authorities, next, { certifications: certs }); } catch (e) { return fail(e); }
      setAuthorities(next); toast({ tone: 'success', title: ok }); return true;
    },
    saveCertification: (c, ok) => {
      const next = put(certs, c);
      try { checkCertifications(certs, next, { providers: authorities, blueprints }); } catch (e) { return fail(e); }
      setCerts(next); toast({ tone: 'success', title: ok }); return true;
    },
    // Published and superseded versions never change: checkTemplates refuses it.
    saveTemplate: (t, ok) => {
      const next = put(blueprints, t);
      try { checkTemplates(blueprints, next, { certifications: certs }); } catch (e) { return fail(e); }
      setBlueprints(next);
      setCerts((cs) => (cs.some((c) => c.id === t.certificationId && c.blueprintId !== t.id) ? cs.map((c) => (c.id === t.certificationId ? { ...c, blueprintId: t.id } : c)) : cs));
      if (ok) toast({ tone: 'success', title: ok });
      return true;
    },
    applyVersion: (versionId, f, ok) => {
      const bp = blueprints.find((b) => b.versions.some((v) => v.id === versionId));
      try {
        if (!bp) {
          const job = jobs.find((j) => j.findings?.id === versionId);
          if (!job?.findings) throw new WorkflowError('Version not found.');
          const findings = f(job.findings);
          setJobs((js) => js.map((j) => (j.id === job.id ? { ...j, findings } : j)));
          if (ok) toast({ tone: 'success', title: ok });
          return true;
        }
        if (bp.archivedAt) throw new WorkflowError(`${bp.title} is archived. Restore it first.`);
        const w = ctx.who();
        return ctx.saveTemplate({ ...bp, updatedAt: w.at, updatedBy: w.actor, versions: bp.versions.map((x) => (x.id === versionId ? f(x) : x)) }, ok ?? '');
      } catch (e) { return fail(e); }
    },
    applyBlueprint: (blueprintId, f, ok) => {
      const bp = blueprints.find((b) => b.id === blueprintId);
      try {
        if (!bp) throw new WorkflowError('Template not found.');
        return ctx.saveTemplate(f(bp), ok ?? '');
      } catch (e) { return fail(e); }
    },
  };
  return <BpCtx.Provider value={ctx}>{children}</BpCtx.Provider>;
}

export function BlueprintModule({ section, view }: { section: string; view: string }) {
  // BlueprintProvider wraps the whole admin shell (AdminWorkspace), so review state survives route changes.
  return (
    <>
      {section === 'bp-authorities' && (view === 'authority' ? <AuthorityPage /> : <AuthoritiesPage />)}
      {/* /admin/certifications/version/… is the address used before Milestone 4. */}
      {section === 'bp-catalog' && (view === 'cert' ? <CertificationPage /> : view === 'version' ? <VersionPage /> : <CataloguePage />)}
      {section === 'bp-templates' && (view === 'version' ? <VersionPage /> : view === 'template' ? <TemplatePage /> : <TemplatesPage />)}
      {section === 'bp-discovery' && (view === 'job' ? <JobPage /> : view === 'new' ? <NewResearchPage /> : <DiscoveryHome />)}
    </>
  );
}
