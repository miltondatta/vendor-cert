/* Blueprint initiative · Milestone 2 · Read-only view of the certification blueprint catalogue for Academies.
   Platform Admin owns the catalogue (Milestone 1). Its review state lives in the shared demo store under the admin
   workspace keys; Academies only read it. Only Published versions can be selected for an examination. */
import { BLUEPRINTS0, CERTIFICATIONS0, EVIDENCE0, PROVIDERS } from '@/data/domain/certifications';
import { publishedVersionOf } from '@/services/blueprints/validation';
import { readKeep } from '@/services/workflows/keepRepository';
import type { BlueprintStatus, BlueprintVersion, Certification, CertificationBlueprint, CertificationProvider, SourceEvidence } from '@/types/certifications';

/** Store keys written by Platform Admin → Certification Blueprints (useKeep in the `adm` namespace). */
export const BP_STORE = { providers: 'adm:bp:providers', certifications: 'adm:bp:certifications', blueprints: 'adm:bp:blueprints', evidence: 'adm:bp:evidence' } as const;

export type CatalogueEntry = {
  certification: Certification;
  provider: CertificationProvider | undefined;
  blueprint: CertificationBlueprint | null;
  /** Versions that are not superseded or rejected, newest first. */
  activeVersions: BlueprintVersion[];
  /** The version Academies can select, or null. */
  published: BlueprintVersion | null;
  /** Summary status for the catalogue: "Published" when a version is published, otherwise the most advanced review status. */
  blueprintStatus: BlueprintStatus | 'No blueprint';
  /** Why the certification cannot be selected (null when it can). */
  reason: string | null;
};

const ORDER: BlueprintStatus[] = ['Draft', 'AI Research Completed', 'Needs Review', 'Verified', 'Published'];

export function readBlueprintStore() {
  return {
    providers: readKeep<CertificationProvider[]>(BP_STORE.providers, () => PROVIDERS),
    certifications: readKeep<Certification[]>(BP_STORE.certifications, () => CERTIFICATIONS0),
    blueprints: readKeep<CertificationBlueprint[]>(BP_STORE.blueprints, () => BLUEPRINTS0),
    evidence: readKeep<SourceEvidence[]>(BP_STORE.evidence, () => EVIDENCE0),
  };
}

export { publishedVersionOf };

export function readBlueprintCatalogue(): { entries: CatalogueEntry[]; evidence: SourceEvidence[]; blueprints: CertificationBlueprint[] } {
  const { providers, certifications, blueprints, evidence } = readBlueprintStore();
  // Fictional sample records exist for Platform Admin demonstrations only.
  const samples = new Set(providers.filter((p) => p.illustrative).map((p) => p.id));
  const entries = certifications.filter((c) => c.status !== 'Retired' && !samples.has(c.providerId)).map((certification): CatalogueEntry => {
    const blueprint = blueprints.find((b) => b.id === certification.blueprintId || b.certificationId === certification.id) ?? null;
    const activeVersions = (blueprint?.versions ?? []).filter((v) => v.status !== 'Superseded' && v.status !== 'Rejected').reverse();
    const provider = providers.find((p) => p.id === certification.providerId);
    const inactive = certification.status === 'Inactive' || provider?.status === 'Inactive' || provider?.status === 'Retired';
    const published = inactive ? null : publishedVersionOf(blueprint);
    const best = activeVersions.reduce<BlueprintStatus | null>((a, v) => (a === null || ORDER.indexOf(v.status) > ORDER.indexOf(a) ? v.status : a), null);
    const blueprintStatus = published ? 'Published' : best ?? 'No blueprint';
    const reason = published ? null
      : inactive ? 'Platform Admin has made this certification or its authority inactive.'
      : blueprint?.archivedAt ? 'The examination template is archived.'
      : !blueprint ? 'No blueprint has been researched for this certification yet.'
      : `No version is published yet (${blueprintStatus}). Platform Admin must verify and publish a version before Academies can use it.`;
    return { certification, provider, blueprint, activeVersions, published, blueprintStatus, reason };
  });
  return { entries, evidence, blueprints };
}

/** Looks up a published version for exam creation. Returns null for any version that is not currently published. */
export function findSelectableVersion(versionId: string | undefined) {
  if (!versionId) return null;
  const { entries, evidence } = readBlueprintCatalogue();
  const entry = entries.find((e) => e.published?.id === versionId);
  return entry && entry.published && entry.blueprint ? { entry, version: entry.published, blueprint: entry.blueprint, evidence } : null;
}
