# Milestone 14 Progress — AI Blueprint Discovery and AI Integration

Status: **complete, pending user review and explicit approval**. Not committed (per the brief's
execution rules — no automatic commit/merge/push; commit on explicit request only).

## Completed

- [x] Verified active branch is `backend`. The user's next message after Milestone 13's own
      completion was not a literal "Approve M13" but the full Milestone 14 brief pasted directly —
      treated as a stronger implicit approval than silence, per this project's own established
      precedent (Milestone 11) — see `MILESTONE_14_REPORT.md` §0.
- [x] Mandatory preliminary checks: `.env` infra reused exactly as-is (PostgreSQL `localhost:5432`,
      Redis `192.168.1.143:6379`, S3 at `192.168.1.143:8333`); confirmed no M02 placeholder of any
      kind existed for this milestone's subject matter — `MILESTONE_14_REPORT.md` §0.
- [x] Schema: 8 new enums, 12 new models (`AiPromptTemplate`/`Version`, `AiGenerationJob`,
      `AiUsageRecord`, `BlueprintDiscoveryRequest`/`SourceDocument`/`DraftVersion`,
      `BlueprintAnalysisRun`, `QuestionGenerationRequest`, `AiGeneratedContent`, `AiQualityReview`,
      `AiEvaluationSuggestion`) added, additive only — `MILESTONE_14_REPORT.md` §2.
- [x] One additive migration (`20261225220000_ai_blueprint_discovery_and_integration`) applied via
      `migrate deploy`; 27 migrations total, confirmed up to date. Real, forced RLS on all 10
      tenant-relevant tables and 6 hand-written consistency/immutability triggers, all functionally
      verified live (not just applied without error) — `MILESTONE_14_REPORT.md` §2.
- [x] A provider-agnostic `AiProvider` abstraction with exactly one, deterministic, offline
      `SimulatedAiProvider` implementation — no live LLM call anywhere in this deployment, matching
      Milestone 01 Decision 5 and the brief's own instruction — `MILESTONE_14_REPORT.md` §1.1.
- [x] `ObjectStorageService` (the first real use of `.env`'s S3 config, configured since M02 but
      never used until now) and `DocumentExtractionService` (`.txt`/`.pdf`/`.docx`), both verified
      against real files and the live S3 endpoint — `MILESTONE_14_REPORT.md` §1.6.
- [x] Blueprint Discovery and Blueprint Analysis: human review/approval is the only path to
      "current"/accepted, enforced at the service layer, a DB trigger, and integration tests —
      `MILESTONE_14_REPORT.md` §1.2.
- [x] AI Question Generation integrates directly with the existing `QuestionsService.create` —
      never a parallel schema. A real bug (an invalid `case_study` payload shape) was caught and
      fixed before it touched live data; a second gap (`rationale` leaking into `QuestionVersion
      .content`) was fixed in the processor before it was ever run — `MILESTONE_14_REPORT.md` §1.3.
- [x] AI-Assisted Quality Review: findings only, never auto-approve/publish —
      `MILESTONE_14_REPORT.md` §1.4.
- [x] AI-Assisted Subjective Evaluation: accept/modify/reject route entirely through the existing,
      unmodified `ManualEvaluationService.submitMarks` — the one real write path for final marks,
      proven end to end against real `CriterionMark` rows — `MILESTONE_14_REPORT.md` §1.5.
- [x] AI usage/cost governance integrates with the existing Milestone 11 `EntitlementsService` —
      4 new academy-scope feature keys, atomic consume/release, never invented token/cost data —
      `MILESTONE_14_REPORT.md` §1.7.
- [x] RBAC: `ai.use`, `ai.review` (academy scope), `ai.prompt_template.manage`, `ai.usage.view`
      (platform scope) added and re-seeded live (81 permissions total) — `MILESTONE_14_REPORT.md` §1.8.
- [x] `AiModule` built from scratch and wired into `app.module.ts` (no prior placeholder existed);
      5 new BullMQ queues wired into `queue.module.ts`/`queue-worker.module.ts`/`worker.ts`, every
      processor registered worker-side only, mirroring `EvaluationModule`'s own API/worker split.
- [x] Full test suite: `test/unit/simulated-ai-provider.spec.ts` (15 tests, provider-independent,
      no database) and 4 new integration suites (`ai-blueprint-discovery`, `ai-question-generation`,
      `ai-quality-review`, `ai-evaluation-suggestion` — 16 tests) against real Postgres/Redis/S3.
      All pre-existing suites still pass unmodified — `MILESTONE_14_REPORT.md` §6.
- [x] Full verification: `tsc`/`eslint`/`prettier`/`build` all clean; `npm run test` 265/266 (1
      intentionally skipped); `npm run test:e2e` 119/119; live boot of both the compiled API and
      worker processes confirmed every new route/queue mapped — `MILESTONE_14_REPORT.md` §6.
- [x] `docs/backend/MILESTONE_14_REPORT.md` written in full.

## Remaining

Nothing outstanding for Milestone 14's own scope. Two small, explicitly-documented gaps are
recorded as deferred-by-design in `MILESTONE_14_REPORT.md` §7 (no platform-admin Blueprint
Analysis controller yet; `AiPromptTemplate` CRUD exists but no feature service calls
`resolveCurrentVersion()` yet, since the simulated provider doesn't consume a prompt template) —
neither blocks approval.

## Changed/created files

- `backend/prisma/schema.prisma`, `backend/prisma/migrations/20261225220000_ai_blueprint_discovery_and_integration/` — additive schema + migration.
- `backend/src/modules/ai/**` — new module (services, controllers, processors, DTOs, provider abstraction).
- `backend/src/app.module.ts`, `backend/src/queue/queue.module.ts`, `backend/src/queue/queue-worker.module.ts`, `backend/src/worker.ts` — wiring.
- `backend/src/modules/evaluation/evaluation.module.ts` — additive `exports` change (`ManualEvaluationService`).
- `backend/src/common/config/configuration.ts`, `backend/src/common/config/env.validation.ts` — `AiConfig` + 7 new env vars.
- `backend/src/common/security/permissions.catalogue.ts`, `roles.catalogue.ts` — 4 new `ai.*` permissions.
- `backend/src/modules/subscriptions/feature-keys.catalogue.ts` — 4 new `AI_*` feature keys.
- `backend/package.json` — `@aws-sdk/client-s3`, `mammoth`, `pdf-parse` added.
- `.env.example`, `backend/.env.example` — sanitized AI provider section documented.
- `backend/test/unit/simulated-ai-provider.spec.ts`, `backend/test/integration/ai-*.spec.ts` (4 files) — new tests.
- `docs/backend/MILESTONE_14_REPORT.md`, `docs/backend/MILESTONE_14_PROGRESS.md` (this file).

## Git / tree status

Branch: `backend` (confirmed, no switch made). Not committed (no commit requested yet).

## EXACT RESUME INSTRUCTIONS

Milestone 14 is complete. If this session is interrupted before the user has reviewed/approved it,
resume by reading `docs/backend/MILESTONE_14_REPORT.md` in full, confirming via
`git status --short` that the tree still matches the "Changed/created files" list above, and then
giving the user the final summary and waiting for explicit approval — do not begin Milestone 15,
and do not re-run already-completed work.
