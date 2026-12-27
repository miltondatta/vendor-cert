# Certification Reference Data — Recovery Audit

Date: 2026-12-28
Author: platform admin recovery task (Milton Datta + Claude)

## 1. Backup sources found

| # | Path | Format | Created | Contains | Verdict |
|---|---|---|---|---|---|
| 1 | `demo-data-backup-2026-12-27.sql` | PostgreSQL `INSERT ... ON CONFLICT DO NOTHING` dump, 716 lines | 2026-12-27 (commit `c3a3261`) | A dump of real rows that existed in the live `vendor_cert` database before cleanup: QA/debug test accounts (`dbgactor…`, `dbgacad…`, `dbgcorp…`), browser-test accounts, one QA academy/corporate pair, `webhook_events`, `usage_counters`/`usage_events`, `evaluations`, `question_options`. Its **only** `certifications` row is `'dbgcert'` — no code, no `authority_id`, status `draft` — and its **only** `examinations` row is `'dbgexam'` on the same debug academy. | **Not a source for reference data.** This is QA/debug junk from backend testing, not the AWS/PMI/Cisco catalogue. Contains **zero** `certification_authorities` rows and **zero** real `Certification`/`Examination` rows. Excluded from restoration per the task's own instruction to exclude demo/test accounts, academies and fake exam data. |
| 2 | `demo-seed-backup-2026-12-27/certifications/providers.json` | JSON array, 10 records | 2026-12-27 (commit `c3a3261`) | A pre-removal copy of the frontend's own `src/data/seed/certifications/providers.json` (the browser-localStorage demo dataset) — **this is the Certification Authority catalogue.** | **Primary source for Certification Authorities.** 9 real authorities + 1 explicitly-flagged fictional one (`PRV-SAMPLE`, `"illustrative": true`, `"name": "Example Certification Board (fictional)"`). |
| 3 | `demo-seed-backup-2026-12-27/certifications/certifications.json` | JSON array, 27 records | 2026-12-27 | Pre-removal copy of `src/data/seed/certifications/certifications.json` — **the Certification catalogue** (PMP, CCNA, AWS SAA, etc.), each tagged with a `providerId`. | **Primary source for Certifications.** 25 real, 2 (`CERT-SAMPLE-SVC`, `CERT-SAMPLE-OPS`) tied to the fictional `PRV-SAMPLE` authority. |
| 4 | `demo-seed-backup-2026-12-27/certifications/blueprints.json` | JSON array, 7 records (each with nested `versions[]`) | 2026-12-27 | Pre-removal copy of `src/data/seed/certifications/blueprints.json` — detailed, evidence-cited exam-structure research (identity, duration/question-count parameters, domains/topics/weights, scoring/navigation rules) for 7 of the 27 certifications (PMP, CCNA, AWS SAA, Security+, ITIL4 Foundation, AZ-104, and the fictional `CERT-SAMPLE-SVC`). | **Candidate source for "Examination Template" reference content** — see §4 for why this needs a scoping decision, not a direct 1:1 restore. |
| 5 | `demo-seed-backup-2026-12-27/certifications/blueprint-sources.json` | JSON array, 66 records | 2026-12-27 | Source-document metadata (official PDF/page references) backing the evidence IDs cited in `blueprints.json`. | Supporting evidence only — no file bytes, just citations. Same scoping question as #4. |
| 6 | `demo-seed-backup-2026-12-27/certifications/blueprint-discovery-jobs.json` | JSON array, 7 records | 2026-12-27 | Frontend-only "AI discovery job" demo records (one per blueprint). | Demo UI state for the discovery workflow, not real AI job history. Not restorable as a real `BlueprintAnalysisRun` (would require a fabricated AI job that never ran). |
| 7 | `backend/prisma/seed.ts` | TypeScript, idempotent `upsert`-based seed | existing (Milestone 06) | **Already seeds 7 Certification Authorities** (PMI, Cisco, AWS, Microsoft, ISACA, CompTIA, PeopleCert) by `code`, plus the Industry/Category/CertificationLevel taxonomy. This is the project's own designated **permanent** mechanism for authority reference data — not a backup, the live source of truth. | Confirms §2: these 7 authorities were never actually deleted from the database. |
| 8 | Git history / earlier commits | — | — | Searched (`git log --all`) for any earlier commit touching these backup files or the live `src/data/seed/certifications/*.json` with non-empty content. No earlier SQL dump, no `backups/`, `archive/` or similar directory exists anywhere in the repo. | No additional sources found beyond #1–#7. |

No `backup/`, `backups/`, `database/`, `db/` (outside `backend/prisma`) or `archive/` directories exist in the repository.

## 2. Current database state (live Postgres, `vendor_cert`, verified 2026-12-28 via Prisma against `DATABASE_URL`)

| Table | Live row count |
|---|---:|
| `certification_authorities` | **7** (PMI, CISCO, AWS, MICROSOFT, ISACA, COMPTIA, PEOPLECERT — all `status: active`) |
| `certifications` | **0** |
| `examinations` | **0** |
| `examination_versions` | **0** |
| `blueprint_discovery_requests` | **0** |
| `blueprint_draft_versions` | **0** |
| `academies` | **0** |
| `corporate_accounts` | **1** (the real Northbridge Logistics Inc, from earlier work this week) |
| `users` | **2** (the two real signed-in accounts) |
| `industries` / `categories` / `certification_levels` | 1 / 9 / 6 (seeded taxonomy, unaffected) |

**Important finding:** the 7 Certification Authorities were **never deleted**. They are seeded by `backend/prisma/seed.ts` (the project's permanent reference-data mechanism) and remain live, active, correct. The "demonstration data" the user saw was never backing `certification_authorities` — Certifications and Examination Templates were simply never written to the real database at all; they existed only inside the frontend's own browser-localStorage demo dataset (`src/data/seed/certifications/*.json`), which was emptied in commit `c3a3261` alongside the (unrelated) QA/debug row cleanup captured in source #1 above.

## 3. Recovery inventory

| Entity | Backup records | Current DB records | Recoverable records | Action |
|---|---:|---:|---:|---|
| Certification Authorities | 10 (9 real + 1 fictional) | 7 (already real/seeded) | **2 new** (ISC2, EC-Council — real, not yet seeded) + 7 already present | Add the 2 missing real authorities to the permanent `prisma/seed.ts` list (idempotent upsert, same mechanism as the existing 7). Exclude `PRV-SAMPLE` (explicitly fictional). |
| Certifications | 27 (25 real + 2 fictional) | 0 | **25** | Restore via a new idempotent restoration script into the real `certifications` table (`ownerType: platform`), matched to the now-9 real authorities by code. Exclude `CERT-SAMPLE-SVC`, `CERT-SAMPLE-OPS`. |
| Examination Templates (blueprint research content) | 7 blueprints (identity + parameters + domains/topics + rules), 66 supporting source citations | 0 | **6** real (PMP, CCNA, AWS SAA, Security+, ITIL4 Foundation, AZ-104) — `CERT-SAMPLE-SVC`'s blueprint excluded as fictional | See §4 — this needs an explicit scoping decision before restoration, not a direct 1:1 insert. |

## 4. Why Examination Templates need a scoping decision (not a direct restore)

The real schema's closest things to a *reusable, platform-level* "Examination Template" are `BlueprintDiscoveryRequest` → `BlueprintDraftVersion` (AI Blueprint Discovery feature, `academyId` nullable — genuinely platform-level). However:

- `BlueprintDraftVersion.domains` is schemaless `Json`, but its documented shape is specifically `{code, name, description?, weightPct?, confidence?, inferred, sourceEvidenceRefs?, objectives: [...]}` — a **content domain/topic/weighting breakdown**, not administrative exam parameters.
- There is **no field anywhere on `BlueprintDraftVersion`** for duration, total question count, scoring rules, passing score, or navigation rules. Those fields exist only on `ExaminationVersion` (`totalDurationMinutes`, `totalQuestions`, `passingThreshold`, …) — and every `Examination` requires a real `academyId` + `authorId`. There are **zero real Academies** in the database right now, and the task explicitly forbids creating a demo/placeholder Academy to hold this data.
- The real `BlueprintDraftVersion` is only ever created through an actual AI pipeline (`providerName`, `modelName`, `generationJobId`, and `sourceEvidenceRefs` pointing at real uploaded `BlueprintSourceDocument` rows with real S3 keys). No controller/DTO exists for an admin to hand-enter a fully-formed draft version directly. Inserting one with invented `generationJobId`/`providerName` values, or evidence IDs pointing at source documents that were never actually uploaded, would misrepresent a provenance/audit trail that never happened in this system — not simply "restoring data," but fabricating workflow history.

So two different kinds of real content are tangled together in `blueprints.json`:
1. **Content domains/topics/weights** (e.g. PMP's "People / Process / Business Environment" domains with weights and topic lists) — these map cleanly onto `BlueprintDraftVersion.domains` and are real, legitimate reference facts, not invented.
2. **Administrative exam parameters** (duration, question count, scoring, navigation rules) — these have no home in the schema until a real Academy authors a real `Examination` for that certification, and cannot be honestly inserted today.

**Recommended action (for confirmation):** restore (1) into real `BlueprintDiscoveryRequest`/`BlueprintDraftVersion` rows — `academyId: null`, honest provenance (no fabricated `generationJobId`/`providerName`, since no AI job actually ran here; `status` left at `draft`/`needs_review` as appropriate) — while leaving (2) undone and explicitly documented as a known gap in the restore report, available for a real Academy to use once one is approved. This is covered further in the implementation plan.

## 5. Records that cannot be recovered, and why

- `PRV-SAMPLE` / `CERT-SAMPLE-SVC` / `CERT-SAMPLE-OPS` and `CERT-SAMPLE-SVC`'s blueprint — explicitly self-flagged in the backup as `"illustrative": true` / fictional. Excluded per the task's own instruction not to restore prototype-only data.
- Administrative exam parameters (duration/question-count/scoring/navigation rules) for the 6 real blueprinted certifications — no real schema field exists at the platform level; restoring them would require a real Academy, which does not exist and must not be fabricated. Documented as a gap, not restored.
- `blueprint-discovery-jobs.json` (7 records) — frontend-only demo "AI job" state; not a real job history and not restorable as a real `BlueprintAnalysisRun`.
- The other 18 certifications with no blueprint in the backup (e.g. CAPM, PMI-ACP, CCNP ENT/SEC, most of the Microsoft/ISACA/ISC2/EC-Council list) — the catalogue record itself restores cleanly; no exam-structure research exists for them in any source, so none is fabricated.

## 6. Conflicts with existing data

None found. `certifications`, `examinations`, `blueprint_discovery_requests` and `blueprint_draft_versions` are all currently empty, so there is nothing to reconcile against — every restored row will be a fresh insert, not an update to an existing one. The only overlap is the 7 Certification Authorities already seeded, which will be left untouched (upsert-by-`code`, matching rows are no-ops).
