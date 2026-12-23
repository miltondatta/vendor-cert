/* What a Standard Certification mock examination refers to. The Academy is the examination's owner (`Exam.orgId`), and
   the rest is in its certification metadata; this only reads them together, so nothing is stored twice. */
import { CERTIFICATIONS0 } from '@/data/domain/certifications';
import { certificationOf } from '@/data/domain/vendorExaminations';
import { readKeep } from '@/services/workflows/keepRepository';
import { BP_STORE } from '@/services/examCreation/catalogue';
import type { Certification } from '@/types/certifications';
import type { Config, Exam, OfficialBlueprintSnapshot } from '@/types/vendorExaminations';

export type StandardExamReference = {
  examinationType: 'standard';
  academyId: string;
  certificationId: string;
  /** Null only when the draft predates Milestone 3 and its certification no longer exists. */
  authorityId: string | null;
  templateId: string;
  templateVersionId: string;
  templateSnapshot: OfficialBlueprintSnapshot;
};
export type ExaminationReference = StandardExamReference | { examinationType: 'custom'; academyId: string };

/** `cfg` selects an examination version; the newest one is used when it is omitted. */
export function examinationReferenceOf(e: Pick<Exam, 'orgId' | 'versions'>, cfg: Config = e.versions[e.versions.length - 1].cfg): ExaminationReference {
  const m = certificationOf(cfg);
  if (m.creationMode !== 'standard' || !m.certificationId || !m.blueprintId || !m.blueprintVersion || !m.officialBlueprintSnapshot) return { examinationType: 'custom', academyId: e.orgId };
  const authorityId = m.authorityId ?? readKeep<Certification[]>(BP_STORE.certifications, () => CERTIFICATIONS0).find((c) => c.id === m.certificationId)?.providerId ?? null;
  return { examinationType: 'standard', academyId: e.orgId, certificationId: m.certificationId, authorityId, templateId: m.blueprintId, templateVersionId: m.blueprintVersion, templateSnapshot: m.officialBlueprintSnapshot };
}
