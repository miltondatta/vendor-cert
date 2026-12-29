# Phase 0 Completion Report — Critical Corrections and Governance

Date: 2026-12-29. Scope: Phase 0 only. No Phase 1 work was started.

## A. Executive summary

- Eleven of the twelve tasks are complete. Task 0.7 is partial: its code is complete and in force, but the database's copy of the role grants has not been refreshed (decision 1 in section H).
- PMP version 2 is archived through the application's own workflow. Its history and audit trail are intact.
- 493 backend unit tests and 29 admin screen checks pass, as do typecheck, lint and both builds.
- **Integration tests were not run.** They need a separate, approved test database. Real row locks, row-level security and database grants are therefore not proven by a test. The PMP archive exercised one of these paths live.
- Two older frontend validators fail, exactly as they did at the starting commit.
- **Publication stays blocked.** There is no publication endpoint yet, and one person holds every platform role that matters. Three are needed.
- No migration, schema change, AI provider call, infrastructure change or commit was made.

## B. Task-by-task status

Unless another file is named, the tests are in `backend/test/unit/blueprint-workflow.spec.ts`. "Discovery service" is `backend/src/modules/ai/blueprint-discovery.service.ts`.

| Task | Status |
|---|---|
| 0.1 Shared result contract | Completed |
| 0.2 Regeneration | Completed (refused in live use by the manual-only policy, 0.12) |
| 0.3 Worker failures and retries | Completed |
| 0.4 Independent verification | Completed |
| 0.5 Exam and question self-approval | Completed (one gap, section H) |
| 0.6 Request and version consistency | Completed |
| 0.7 Permissions | **Partially Completed**: database copy not refreshed |
| 0.8 Decision and audit together | Completed |
| 0.9 Admin screens | Completed |
| 0.10 Analysis isolation | Completed |
| 0.11 PMP version 2 archive | Completed |
| 0.12 Manual-only source policy | Completed |

**0.1 Shared result contract.** The worker, service, API and screen read results through one contract that accepts both the older stored form and the new one. A malformed result is stated as such, with the readable parts still shown; it cannot be submitted or approved. Unknown properties are kept.
*Files:* `blueprint-result.contract.ts`, discovery service and processor, `result.tsx`. *Evidence:* `blueprint-result-contract.spec.ts` (23 tests, including the historical backup records); `validate:blueprints`.

**0.2 Regeneration.** Generated, failed and rejected requests can be regenerated, now also on the platform route. A new version is added and earlier ones are kept.
*Files:* discovery service, `platform-blueprint-discovery.controller.ts`. *Evidence:* tests under "starting and regenerating".

**0.3 Worker failures and retries.** Failures reach the queue, so its existing three attempts apply. The request fails, and quota is returned, only after the last attempt. A job delivered twice makes one version and one usage record. Usage names the provider really used, or `none`.
*Files:* `ai-job-attempt.ts`, both blueprint processors, `ai-usage.service.ts`. *Evidence:* tests under "worker".

**0.4 Independent verification.** On the platform route, approve, reject and archive need `certification.template.verify`. Whoever requested it, ran the generation or supplied a source cannot approve or reject it, on the platform or Academy route, whatever their role. Refusals return 403 and are audited.
*Files:* `separation-of-duties.ts`, discovery service, platform controller. *Evidence:* tests under "verification"; `blueprint-discovery-permissions.spec.ts` (5, through the real permission guard).

**0.5 Exam and question self-approval.** The reviewer may not be the author of the item, of the version, or of any unreviewed version it was copied from. Refusals are audited.
*Files:* `examinations.service.ts`, `questions.service.ts`. *Evidence:* `separation-of-duties.spec.ts` (17 tests in all).

**0.6 Request and version consistency.** Each change locks the request, checks its state again and updates request, version and pointer together. Of several simultaneous starts, one wins. An older version cannot replace a newer approved one. Uploads are refused while processing, under review, approved or archived.
*Files:* `blueprint-request-lock.ts`, discovery service. *Evidence:* tests under "request and version state".

**0.7 Permissions.** `certification.template.view` was added and roles changed as in section E. Access follows the code, so this is in force wherever the new code runs. The seed reads the same code but was not run.
*Files:* `permissions.catalogue.ts`, `roles.catalogue.ts`, `PLATFORM_ROLE_PERMISSION_MATRIX.md`. *Evidence:* `separation-of-duties.spec.ts`; the document was compared with the code, with 0 mismatches.

**0.8 Decision and audit together.** The decision and its audit entry share one transaction. If the entry cannot be written, the decision is not made.
*Files:* discovery and analysis services. *Evidence:* "a decision whose audit entry cannot be written is not made"; "a failing step undoes the whole archive".

**0.9 Admin screens.** The source type must be chosen and has no default. Retry and regenerate, the version count, the authority name, an approval checklist, the current state and only the available actions are shown. Refusals show the backend's explanation.
*Files:* `templates.tsx`, `workflow.ts`, `result.tsx`, `kit.tsx`, `discovery.tsx`, `access.ts`. *Evidence:* `validate:blueprints` (29 checks), and the pages opened in headless Chrome with mocked responses. They were not tried signed in against the running backend.

**0.10 Analysis isolation.** Analysis uses only the caller's own organization's requests and runs. Another organization's are not found, even for the same certification.
*Files:* `blueprint-analysis.service.ts` and its processor. *Evidence:* tests under "blueprint analysis stays inside the organization".

**0.11 PMP version 2 archive.** Done after the tests for 0.4, 0.6 and 0.8 passed. Details in section D.
*Files:* `backend/scripts/archive-blueprint-version.ts`. *Evidence:* dry run, then before and after comparison of every table.

**0.12 Manual-only source policy.** All nine authorities, and the default, are manual only. It is enforced before a job is queued and again in the worker.
*Files:* `certification-source-policy.service.ts`, `CERTIFICATION_SOURCE_PROCESSING_POLICY.md`. *Evidence:* tests under "manual-only sources".

## C. Changed files

**Backend, new**

| File | Purpose |
|---|---|
| `backend/src/modules/ai/blueprint-result.contract.ts` | Shared result contract |
| `backend/src/modules/ai/certification-source-policy.service.ts` | Source policy per authority |
| `backend/src/modules/ai/ai-job-attempt.ts` | Last-attempt check; "no provider call" marker |
| `backend/src/modules/ai/blueprint-request-lock.ts` | Locks a request during a change |
| `backend/src/common/security/separation-of-duties.ts` | Independent review and three-person rules |
| `backend/scripts/archive-blueprint-version.ts` | Archives a version through the service; dry run unless `--apply` |
| `backend/vitest.unit.config.ts` | Runs unit tests without Redis or a database |
| `backend/test/support/memory-prisma.ts` | In-memory database stand-in for unit tests |
| `backend/test/unit/blueprint-result-contract.spec.ts` | Contract tests |
| `backend/test/unit/blueprint-workflow.spec.ts` | Workflow, worker, policy and isolation tests |
| `backend/test/unit/blueprint-discovery-permissions.spec.ts` | Route permission tests |
| `backend/test/unit/separation-of-duties.spec.ts` | Role, self-approval and three-person tests |

**Backend, modified**

| File | Change |
|---|---|
| `backend/package.json` | `test:unit` script |
| `backend/src/auth/permissions.service.ts` | Also returns the person's platform permissions, for the screen |
| `backend/src/common/security/permissions.catalogue.ts` | New view permission |
| `backend/src/common/security/roles.catalogue.ts` | Role changes in section E |
| `backend/src/modules/ai/ai-actor-context.ts` | Audit can say an action came from a script |
| `backend/src/modules/ai/ai-usage.service.ts` | Works inside a transaction; retry state |
| `backend/src/modules/ai/ai.module.ts` | Registers the policy |
| `backend/src/modules/ai/blueprint-analysis.processor.ts` | Failures, retries, policy, true provider |
| `backend/src/modules/ai/blueprint-analysis.service.ts` | Isolation; decision and audit together |
| `backend/src/modules/ai/blueprint-discovery.processor.ts` | Failures, retries, single result, contract |
| `backend/src/modules/ai/blueprint-discovery.service.ts` | States, locking, independence, audit, regeneration |
| `backend/src/modules/ai/dto/blueprint-discovery.dto.ts` | Archive note description |
| `backend/src/modules/ai/platform-blueprint-discovery.controller.ts` | Permission per route; regenerate route |
| `backend/src/modules/examinations/examinations.service.ts` | Version-author checks |
| `backend/src/modules/questions/questions.service.ts` | Version-author checks |
| `backend/src/queue/queue-worker.module.ts` | Registers the policy for the worker |
| `backend/test/integration/ai-blueprint-discovery.spec.ts` | Brought up to date; **not run** |

**Frontend and root**

| File | Change |
|---|---|
| `src/features/admin/blueprints/result.tsx` (new) | Result view |
| `src/features/admin/blueprints/workflow.ts` (new) | Which actions are offered, and wording |
| `src/features/admin/blueprints/templates.tsx` | List and detail pages (0.9) |
| `src/features/admin/blueprints/kit.tsx` | Shows only tabs the person can open |
| `src/features/admin/blueprints/discovery.tsx` | Clearer errors; says processing is manual |
| `src/services/auth/AuthProvider.tsx` | Type for platform permissions |
| `src/services/auth/access.ts` | Template Reviewer opens the template pages only |
| `scripts/validate-blueprint-ui.mjs` (new) | Screen checks |
| `package.json` | `validate:blueprints` script |

**Documents:** `CERTIFICATION_SOURCE_PROCESSING_POLICY.md` (new), `PHASE_0_COMPLETION_REPORT.md` (new), `PLATFORM_ROLE_PERMISSION_MATRIX.md` (four rows changed, one added).

## D. Database and migration impact

- **Migration or schema change:** none. `20270101090000` is untouched and is still the latest of 38 applied.
- **Seed:** not run.
- **Data corrected:** the PMP approval only.

| PMP | Before | After |
|---|---|---|
| Request `cmy66d1d80002lk0lv21gempt` | approved | archived |
| Current version | version 2 | none |
| Version 2 `cmy66d1ee0006lk0lv2tl8odd` | approved | archived, with your reason |
| Version 1 `cmy66d1dv0004lk0lpvkx223f` | archived | unchanged |

- Beforehand: the request belonged to no Academy, and there were no examinations, enrollments, question generation requests or analysis runs in the database.
- The content of both versions is identical before and after. The original approval date and its audit entry remain.
- One audit entry was added: `cmy8m32u700048u6u7wkrfoq8`, 2026-12-29 11:17:14.
- Every table was compared before and after. Only the audit log (one more row), the discovery requests and the draft versions differ. In the last two, one row each was updated today.
- **Whose name is on it:** the archive was run by script on your Phase 0 instruction. The audit entry names the only Super Admin account, which is also the account that made the wrong approval, and records the script's name. Archiving does not need an independent person; approving does.
- The request is now archived, which is final. A new PMP template needs a new request.

## E. Permission and governance changes

| Permission `certification.template.` | Super Admin | Platform Admin | Template Reviewer |
|---|---|---|---|
| `view` (new) | Yes (added) | Yes (added) | Yes (added) |
| `create` | Yes | Yes (added) | No |
| `verify` | Yes | No | Yes |
| `publish` | Yes | No | No (**removed**) |

- A Platform Admin can draft, but can no longer review or archive.
- **Three-person rule:** `assertMayPublishOfficialTemplate` refuses unless author, verifier and publisher are known and all different. No role is exempt. It is tested, but nothing calls it yet because publication does not exist. Phase 2 must call it.
- **Staffing:** at the last check, one person held a platform role (Super Admin) out of three users. That person can draft but not verify their own work. At least two more people are needed.
- **No role publishes without also drafting and verifying.** Only Super Admin has `publish`. A separate publisher role needs a code and Keycloak change (Phase 2).

## F. Test results

| Command | Result | Status |
|---|---|---|
| `npm --prefix backend run test:unit` | 24 files, 493 tests passed | Passed |
| `npm --prefix backend run typecheck` | exit 0 | Passed |
| `npm --prefix backend run lint` | exit 0 | Passed |
| `npm --prefix backend run build` | exit 0 | Passed |
| `npm run typecheck` | exit 0 | Passed |
| `npm run build` | exit 0, with a warning about large files | Passed |
| `npm run validate:blueprints` | 29 passed, 0 failed | Passed |
| `npm run validate:data` | 36 passed, 9 failed | **Failed**, not caused by Phase 0: the same results at `bb57f6a` |
| `npm run validate:workflows` | stops with "Version not found." | **Failed**, not caused by Phase 0: the same error at `bb57f6a` |
| Backend integration and end-to-end tests | – | **Not Run**: they need a separate, approved test database |
| Frontend lint | – | **Not Run**: the project has no such script |
| Signed-in check against the running application | – | **Not Run** |

- The two failing validators check the older demo data. They were run on an unchanged copy of the starting commit for comparison.
- After the full run, one test support file was reformatted. The 53 tests that use it were run again and passed.

## G. Security and data-isolation validation

| Check | How it was tested |
|---|---|
| Roles without the permission get 403 on each route | Unit test through the real guard |
| Preparer cannot approve, Super Admin included | Unit test |
| Copies cannot be used to get around exam and question review | Unit test |
| Another Academy cannot start a request, or see or decide on its analysis | Unit test with the in-memory stand-in |
| Refusals are audited; a decision cannot exist without its audit entry | Unit test |
| No provider call is possible for any authority | Unit test |
| Database row-level security, grants and real simultaneous access | **Not proven**: integration tests not run |

No secret was printed or written to a file. No infrastructure setting was changed.

## H. Risks and outstanding issues

### Decisions needed

1. **Refresh the database's copy of role grants?** `npm run db:seed` would add one permission and four grants, and delete one row (Template Reviewer's `publish`). It also rewrites the authority, category, level and plan rows; the fields compared match, but it was not a full comparison. Because it deletes a row and touches unrelated records, I did not run it. Access does not depend on it. *Recommendation: approve it, or approve updating only the permission rows.*
2. **Provide a test database?** Needed to run the integration tests. *Recommendation: do this before Phase 1 is accepted.*
3. **Who are the verifier and the publisher?** At least two more people are needed, and a publisher role in Phase 2.
4. **How will template content be entered?** Everything is manual only and there is no screen for typing in domains, so new drafts stay empty for now. *Recommendation: confirm which phase delivers this.*

### Known gaps

- If someone other than its author edits a draft exam or question in place, the edit is not recorded as authorship, so that person could still approve it.
- Question generation, quality review and evaluation suggestions still hide worker failures and record a simulated provider. Question generation also stores a blueprint version id from the caller without checking its organization; nothing reads it. These are outside Phase 0's blueprint scope and were left alone.
- If a worker process dies mid-job, a request can stay in "processing" with no screen to release it.
- If saving an upload's record fails, the uploaded file can be left in storage.
- A running backend or worker keeps the old behaviour until it is restarted with this code.

## I. Git status

- **Branch:** `dev`
- **Starting commit:** `bb57f6adf0e63eab26ac07d17c02f7b7fa3da30e`
- **Final commit:** the same
- **Committed:** no; none was requested
- **Uncommitted:** all files in section C
- **Unrelated changes preserved:** the seven architecture documents, untracked at the start, are unchanged and still untracked

## J. Claude Code continuity record

**Last completed task:** 0.12, and this report. 0.7 is complete except for the database's copy of the role grants.

**Files changed:** see section C. All uncommitted on `dev`.

**Tests completed:** 493 backend unit tests, 29 screen checks, typecheck, lint and builds, all passed. `validate:data` and `validate:workflows` fail as they did at the starting commit.

**Tests not run:** backend integration and end-to-end tests; a signed-in check against the running application.

**Remaining work:** refresh the database's copy of role grants, if approved; run the integration tests once a database is approved.

**Known blockers:** no approved test database; too few people to verify and publish; no way to enter template content by hand.

**Exact next action:** wait for the user's answers to the four decisions in section H and explicit approval before any Phase 1 work.
