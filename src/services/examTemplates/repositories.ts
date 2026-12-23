/* Repositories for the certification catalogue, over the shared browser store the admin and Academy screens already
   use. They add what the plain store cannot promise: links stay valid and published template versions never change. */
import { BLUEPRINTS0, CERTIFICATIONS0, EVIDENCE0, PROVIDERS } from '@/data/domain/certifications';
import { RepositoryError } from '@/data/repositories';
import { immutabilityViolations } from '@/services/blueprints/immutability';
import { findQuestionContent } from '@/services/blueprints/validation';
import { BP_STORE, readBlueprintStore } from '@/services/examCreation/catalogue';
import { KeepRepository } from '@/services/workflows/keepRepository';
import type { Certification, CertificationAuthority, CertificationBlueprint, SourceEvidence } from '@/types/certifications';

const refuse = (message: string): never => { throw new RepositoryError(message, 'invalid'); };
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Checks every write as a whole: `check` receives the saved rows and the rows about to be saved. */
class CheckedRepository<T extends { id: string }> extends KeepRepository<T> {
  constructor(key: string, seed: () => readonly T[], private readonly check: (prev: T[], next: T[]) => void) { super(key, seed, false); }
  protected async writeAll(rows: T[]): Promise<void> {
    this.check(await this.readAll(), rows);
    await super.writeAll(rows);
  }
}
const removed = <T extends { id: string }>(prev: T[], next: T[]) => prev.filter((p) => !next.some((n) => n.id === p.id));

type Check<T, L> = (prev: T[], next: T[], links: L) => void;
/* The same checks guard the repositories and the Platform Admin screens. */
export const checkAuthorities: Check<CertificationAuthority, { certifications: Certification[] }> = (prev, next, { certifications }) => {
  next.forEach((a, i) => { if (!a.code.trim() || next.some((b, j) => j < i && same(a.code, b.code))) refuse(`Authority code “${a.code}” is empty or already used.`); });
  for (const a of removed(prev, next)) if (certifications.some((c) => c.providerId === a.id)) refuse(`${a.name} has certifications and cannot be deleted. Make it inactive instead.`);
};

export const checkCertifications: Check<Certification, { providers: CertificationAuthority[]; blueprints: CertificationBlueprint[] }> = (prev, next, { providers, blueprints }) => {
  for (const c of next) if (!providers.some((a) => a.id === c.providerId)) refuse(`${c.name} refers to an authority that does not exist.`);
  for (const c of removed(prev, next)) if (blueprints.some((t) => t.certificationId === c.id)) refuse(`${c.name} has an examination template and cannot be deleted. Make it inactive instead.`);
};

export const checkTemplates: Check<CertificationBlueprint, { certifications: Certification[] }> = (prev, next, { certifications }) => {
  for (const p of prev) { const [first] = immutabilityViolations(p, next.find((n) => n.id === p.id)); if (first) refuse(first); }
  next.forEach((t, i) => {
    if (!certifications.some((c) => c.id === t.certificationId)) refuse(`${t.title} refers to a certification that does not exist.`);
    if (next.some((o, j) => j < i && (same(o.templateCode, t.templateCode) || o.certificationId === t.certificationId))) refuse(`${t.title}: the template code is used, or the certification already has a template. Add a version instead.`);
    if (t.versions.some((v) => v.blueprintId !== t.id)) refuse(`${t.title} holds a version of another template.`);
    if (findQuestionContent(t).length) refuse('Templates cannot hold questions, options or answers.');
  });
};

export const authorityRepository = new CheckedRepository<CertificationAuthority>(BP_STORE.providers, () => PROVIDERS, (prev, next) => checkAuthorities(prev, next, readBlueprintStore()));
export const certificationRepository = new CheckedRepository<Certification>(BP_STORE.certifications, () => CERTIFICATIONS0, (prev, next) => checkCertifications(prev, next, readBlueprintStore()));
export const templateRepository = new CheckedRepository<CertificationBlueprint>(BP_STORE.blueprints, () => BLUEPRINTS0, (prev, next) => checkTemplates(prev, next, readBlueprintStore()));

/** Evidence records. A published version keeps its own copy, so changes here never reach it. */
export const sourceRepository = new CheckedRepository<SourceEvidence>(BP_STORE.evidence, () => EVIDENCE0, (_prev, next) => {
  const { certifications } = readBlueprintStore();
  for (const e of next) if (!certifications.some((c) => c.id === e.certificationId)) refuse(`${e.title} refers to a certification that does not exist.`);
});
