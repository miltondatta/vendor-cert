# Certification Reference Data — Restore Report

Companion to [`CERTIFICATION_REFERENCE_DATA_RECOVERY_AUDIT.md`](./CERTIFICATION_REFERENCE_DATA_RECOVERY_AUDIT.md) (what was found and the recovery plan) and [`CERTIFICATION_REFERENCE_DATA_DATABASE_DESIGN.md`](./CERTIFICATION_REFERENCE_DATA_DATABASE_DESIGN.md) (the schema the restored rows live in). This document records what the restoration actually did, the counts it produced, and the verification performed against the live database.

## 1. What ran, and how

Two scripts, run in this order, against the real PostgreSQL database at `localhost:5432` (the `.env`-configured `DATABASE_URL`, not a local mock):

1. **`npm run db:seed`** (`backend/prisma/seed.ts`) — the project's existing, idempotent (`upsert`-by-`code`) reference-data seed. Appended two entries to its `CERTIFICATION_AUTHORITIES` array — `ISC2` and `EC-COUNCIL` — so that every authority referenced by a recoverable certification exists. Re-running this script at any time is safe; it only touches rows by code and never deletes.
2. **`npm run db:restore-certification-reference-data`** (`backend/scripts/restore-certification-reference-data.ts`, new) — a one-off, non-recurring restoration script. Supports `--dry-run` (prints what it would do, then rolls back) and is idempotent on re-run (every insert is guarded by a `findFirst` existence check keyed on stable identifiers, never a blind re-insert).

Neither script touches a user, academy, corporate account, candidate, payment, or any other non-reference-data table. Neither drops, truncates, or overwrites existing rows — every write is an `upsert` or a guarded `create`.

## 2. Source of the restored data

`demo-seed-backup-2026-12-27/certifications/{providers,certifications,blueprints}.json` — the pre-cleanup copy of the frontend's own browser-localStorage demo dataset (`src/data/seed/certifications/`), preserved by the same commit (`c3a3261`) that cleared the live arrays. See the audit document §1 for the full provenance chain and why the SQL dump in the repo root is a different, unrelated (QA/debug) backup.

## 3. Counts: before → after

| Entity | Before this work | Inserted | After | Source |
|---|---:|---:|---:|---|
| Certification Authorities | 7 (already permanently seeded) | 2 (`ISC2`, `EC-COUNCIL`) | **9** | `prisma/seed.ts` |
| Certifications (platform-owned) | 0 | 25 | **25** | `certifications.json` |
| Blueprint Discovery Requests (platform-level, "Examination Templates") | 0 | 6 | **6** | `blueprints.json` |
| Blueprint Draft Versions | 0 | 8 | **8** | `blueprints.json` (version lineage per blueprint) |
| Examinations (live, Academy-owned offered exams) | 0 | 0 | **0** | Not restorable — see §5 |

Excluded by design, not by omission: the fictional `PRV-SAMPLE` authority, its `CERT-SAMPLE-*` certifications, and the `BP-SAMPLE-SVC` blueprint (all self-flagged `"illustrative": true` in the backup) were read and deliberately skipped at every stage.

## 4. The 25 restored certifications

All `ownerType: 'platform'`, `status: 'active'`, each linked to its real authority and (where the category mapping applied, see audit §3) a real taxonomy category:

| Authority | Certification | Code | Category | Level |
|---|---|---|---|---|
| AWS | AWS Certified Cloud Practitioner | — | Cloud Computing | Foundational |
| AWS | AWS Certified Solutions Architect – Associate | SAA-C03 | Cloud Computing | Associate |
| AWS | AWS Certified Solutions Architect – Professional | — | Cloud Computing | Professional |
| Cisco | CCNP Enterprise | — | Networking | Professional |
| Cisco | CCNP Security | — | Cybersecurity | Professional |
| Cisco | Cisco Certified Network Associate (CCNA) | 200-301 | Networking | Associate |
| CompTIA | CompTIA A+ | — | IT and Technology | Core |
| CompTIA | CompTIA Network+ | — | Networking | Core |
| CompTIA | CompTIA Security+ | SY0-701 | Cybersecurity | Core |
| EC-Council | Certified Ethical Hacker (CEH) | CEH | Cybersecurity | — |
| ISC2 | Certified Cloud Security Professional (CCSP) | CCSP | Cybersecurity | — |
| ISC2 | Certified Information Systems Security Professional (CISSP) | CISSP | Cybersecurity | — |
| ISACA | Certified Information Security Manager (CISM) | CISM | Cybersecurity | — |
| ISACA | Certified Information Systems Auditor (CISA) | CISA | IT and Technology | — |
| ISACA | Certified in Risk and Information Systems Control (CRISC) | CRISC | IT and Technology | — |
| Microsoft | Microsoft Certified: Azure Administrator Associate | AZ-104 | Cloud Computing | Associate |
| Microsoft | Microsoft Certified: Azure Fundamentals | AZ-900 | Cloud Computing | Fundamentals |
| Microsoft | Microsoft Certified: Azure Security Engineer Associate | AZ-500 | Cybersecurity | Associate |
| Microsoft | Microsoft Certified: Azure Solutions Architect Expert | AZ-305 | Cloud Computing | Expert |
| PeopleCert | ITIL 4 Foundation | — | Quality and Process Improvement | Foundation |
| PeopleCert | PRINCE2 Foundation | — | Project Management | Foundation |
| PeopleCert | PRINCE2 Practitioner | — | Project Management | Practitioner |
| PMI | Certified Associate in Project Management (CAPM) | CAPM | Project Management | Associate |
| PMI | PMI Agile Certified Practitioner (PMI-ACP) | PMI-ACP | Project Management | Practitioner |
| PMI | Project Management Professional (PMP) | PMP | Project Management | Professional |

A code shown as "—" means the authority's own backup record did not record one (restored as `null`, never as an empty string — see the database design doc §4 on the partial unique index this avoids violating).

## 5. What could not be restored, and why

| Item | Why not |
|---|---|
| `PRV-SAMPLE` authority, `CERT-SAMPLE-*` certifications, `BP-SAMPLE-SVC` blueprint | Self-flagged fictional (`"illustrative": true"`) in the backup. Restoring fictional records as reference data would misrepresent them as real. |
| Administrative exam parameters (duration, total question count, scoring/passing-score, navigation rules) | The real schema has no platform-level home for this data: it lives only on `ExaminationVersion`, which requires a real, Academy-owned `Examination` row (`academyId` + `authorId` both required, non-null). Zero real Academies exist in this environment, and none may be fabricated. Documented as an open gap in §6 of the database design doc, not silently dropped — the domain/topic/weight research itself (the bulk of the backup's value) was fully restored via `BlueprintDraftVersion`. |
| `blueprint-discovery-jobs.json` (7 records) | Frontend-only fake "AI job" demo state (progress percentages, fabricated timestamps) with no corresponding real table — there is no real job-queue history to restore it into, and restoring it as if it were real job history would be a fabrication. |
| Real exam questions | None existed in the backup to begin with — the backup only ever contained blueprint/domain research, never question banks. Nothing was invented. |

## 6. Verification performed

- **Dry run** (`--dry-run`): printed the exact planned inserts (`Certifications: inserted 25, skipped 0`; `Blueprint discovery reqs: inserted 6, skipped 0`; `Blueprint draft versions: inserted 8`) and rolled back — confirmed via a direct count query that the database was unchanged afterward.
- **Live run**: same counts, now persisted. Confirmed via direct Prisma queries against the live database (see §3 table).
- **Idempotency re-run**: running the same command again immediately afterward printed `Certifications: inserted 0, skipped 25`; `Blueprint discovery reqs: inserted 0, skipped 6`; `Blueprint draft versions: inserted 0` — every row correctly recognized as already present and skipped, confirming the script is safe to re-run without creating duplicates.
- **Relationship integrity**: spot-checked that every restored certification's `authorityId` resolves to a real, active authority, and that every restored `BlueprintDiscoveryRequest.certificationId` resolves to a real certification (none are orphaned).
- **Version lineage**: confirmed each blueprint's `supersedesVersionId` chain reconstructs the backup's own chronological order (oldest version created and linked first, each later version's `supersedesVersionId` pointing at the real id of the version before it — not the backup's own id).
- **Rich provenance round-trip**: confirmed a restored domain's `description`/`weight`/`recommendedMockQuestionCount` fields carry their full `{state, value, evidenceIds, origin, verification, note}` shape (not flattened), and that `topics` keeps its own `id`/`code`/`title` array — matching the frontend's pre-existing `BlueprintField<T>` type and the provenance-chip UI built for it.
- **Audit trail**: every restored row has a matching `auditLog` entry (`action: 'certification.restore'` or `'blueprint_discovery.restore'`, `metadata.via: 'scripts/restore-certification-reference-data.ts'`, `metadata.backupId` naming the exact backup record it came from) — 31 such entries recorded, so the provenance of every restored row is traceable from inside the database itself, not only from this document.
- **Frontend end-to-end**: the rewritten Platform Admin pages (Certification Authorities, Certifications, Examination Templates, Research Workspace) were loaded live in a browser against this restored data — all 9 authorities, 25 certifications, and 6 examination-template requests rendered correctly, including the restored domain/topic/weight breakdowns with their provenance badges. See [`CERTIFICATION_AUTHORITY_AND_TEMPLATE_MANAGEMENT.md`](./CERTIFICATION_AUTHORITY_AND_TEMPLATE_MANAGEMENT.md) for what that verification covered.
- **Backend type safety**: `npx tsc --noEmit -p .` (both `backend/` and the frontend root) ran clean after every change in this work.

## 7. One real review action taken during verification

While verifying the rewritten Examination Templates page against the live backend, the Project Management Professional (PMP) template's version 2 (previously `under_review`) was approved through the real `POST /platform-admin/ai/blueprint-discovery/:requestId/versions/:versionId/review` endpoint — the result of a misclick during manual testing, not a deliberate certification-content review. On being asked, the user (Milton Datta) chose to leave it approved rather than revert it. Current state: version 2 is `approved` (`reviewedByUserId` recorded, no review note), version 1 remains `archived`, and the request's `currentVersionId` points at version 2. This is noted here for a complete, honest record of every write this work made to the database — it is the one row-level state change that was not purely mechanical restoration.

## 8. What is still a one-off script, not a recurring mechanism

`backend/scripts/restore-certification-reference-data.ts` is intentionally **not** wired into `db:seed`, a migration, or any startup path. It exists to be run once (already done) and is safe to re-run only because its own idempotency checks make a second run a no-op. It should not be scheduled or automated — if the backup JSON files are ever deleted, this script should be deleted or archived along with them, since it has no purpose once its one-time job is done.
