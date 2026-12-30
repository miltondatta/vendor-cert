# Phase 2 schema differences

Written before the migration, per Task 2.2. Follows `CERTIFICATION_TEMPLATE_TARGET_DATABASE_DESIGN.md`
§3.3–§3.7 exactly for column groups; this note records the handful of places an implementation choice
was needed that the design doc leaves open, and the reuse of existing enums/tables (Task 2.2: "Reuse
existing Certification Authority, Certification, CertificationExam and source-document models. Do not
duplicate existing concepts.").

## New tables

- **`certification_templates`** — `kind` (`official`/`academy_custom`/`academy_adapted`), `academy_id`,
  `certification_id`, `certification_exam_id`, `authority_id`, `title`, `status` (`active`/`archived`),
  `dismissed_official_version_id`. For `kind = 'official'` (the only kind Phase 2 ever writes),
  `certification_id`/`authority_id` are copied from the parent `certification_exams` row at creation and
  trigger-guarded against drift — the same "copy ownership onto the child, trigger-checked" shape
  `CertificationExam` already uses against `Certification`. `academy_custom`/`academy_adapted` columns and
  the check constraint tying `kind` to `academy_id` exist now so Phase 3B needs no further destructive
  migration, but nothing this phase ever writes a non-`official` row.
  Partial unique indexes: one official template per exam, and one per `code` (optional short code).
- **`certification_template_versions`** — lineage (`template_id`, `academy_id` copied from the template and
  trigger-guarded, `version_number`, `label`, `supersedes_version_id`, `copied_from_version_id`), status
  (`draft` → `in_review` → `changes_requested`/`rejected`/`verified` → `published` →
  `superseded`/`retired`/`suspended`, exactly the design doc's §6 state diagram — the richer state set than
  the brief's own plain "Draft → Submitted → Verified → Published" list, since the design doc is more
  precise about what a reviewer/publisher can do and the brief's states map onto it one for one:
  Submitted = `in_review`, Returned for revision = `changes_requested`), a `revision_counter` for optimistic
  concurrency, size/time/format/scoring fields per §3.4, and `total_marks`, and two JSON snapshots written only by publishing: `frozen_sources` (source
  titles/links/dates) and `frozen_fields` (state, origin and verification of each declared field). Yes/no
  fields such as `allow_breaks` are nullable: "not known" is not "no". Partial unique index: one published
  version per template. `question_types` reuses the existing `QuestionType` enum rather
  than a new one. `ai_draft_id` is a loose, unenforced reference to `BlueprintDraftVersion.id` (no FK) —
  Phase 2 never populates it (AI extraction stays disabled); an FK would require a Phase-2 dependency on
  the `ai` module's tables for a field nothing writes yet.
- **`template_domains`**, **`template_topics`** (the design doc's name for what the brief calls
  "objectives" — same concept, this note keeps the design doc's name for the table itself), **`template_sections`**
  — structure children of a version, per §3.5.
- **`template_field_records`**, **`template_field_evidence`** — per §3.6/§3.7. Evidence is platform-only,
  no `app_user` grant at all, matching how `authority_source_policies` already works (Phase 1).
- **`template_version_contributors`**, **`template_reviews`** — drive separation of duty and the
  verification/publication history. Append-only: `UPDATE`/`DELETE` are revoked from every role, including
  `app_admin`, the same way `audit_logs` is already locked down. `template_reviews` is a decision ledger in
  its own right (what the "verification queue"/"version history" screens read); each decision is also
  still recorded in `audit_logs` via `AuditService.record()` in the same transaction — the two are not
  duplicates: one is the generic cross-module audit trail, the other is the governance record a database
  trigger can check synchronously before allowing a status change.

## Changes to existing tables

None. `blueprint_source_documents`, `blueprint_draft_versions` and `examination_versions` are explicitly
out of scope for Phase 2 (the first two already extended in Phase 0/1; the latter two changes belong to
Phase 3A/3B per §4 of the design doc).

## Reuse, not duplication

- Source-document classification reuses `BlueprintSourceType` (`official`/`customer_provided`/
  `platform_reference`/`unverified`) — already matches the four categories Task 2.6 asks for.
- Standalone (non-discovery) source documents reuse `BlueprintSourceDocument` itself — Phase 1 already
  made `discovery_request_id` optional for exactly this. Phase 2 adds the creation path, not a new table.
- `CertificationExam`/`CertificationAuthority`/`Certification` are read, never duplicated.

## Row-level security

- `certification_templates`: `app_user` gets `SELECT` only (never a write grant — there is no Academy
  write path for an official template), filtered to active official templates that have a
  released version, so that not even the title of unpublished work is visible.
- `certification_template_versions`, `template_domains`, `template_topics`, `template_sections`:
  `app_user` `SELECT` only, filtered to `status IN ('published','superseded','retired','suspended')`
  (`template_domains`/`template_topics`/`template_sections` via an `EXISTS` to their parent version, the
  same parent-derived shape `question_versions_tenant_isolation` already uses). A draft or in-review
  version is invisible to an Academy connection at the database level, independent of any API bug.
- `template_field_records`, `template_field_evidence`, `template_version_contributors`, `template_reviews`:
  no `app_user` grant at all — platform-only, matching `authority_source_policies`.

## Triggers

- Ownership consistency: `certification_templates` against its exam/certification/authority; version
  `academy_id` against its template's `academy_id`. Same shape as Phase 1's
  `check_certification_exam_ownership_consistency`.
- Published-version immutability: once a version's status is `published`/`superseded`/`retired`/
  `suspended`, only `status`, `effective_to`, `last_verified_on` and `next_review_on` may still change
  (§6: "only status, end date, verification dates and next review date can change"); every other column
  is guarded, and so are the four structure child tables (block insert/update/delete once the parent
  version is released) — the same pattern `examination_sections_immutability_chk` already uses against
  `examination_versions`.
- Child rows (domains, topics, sections, field records, evidence) check both the old and the new parent, so
  a row cannot be moved out of a locked version. While in review, only the reviewer's decision columns on
  fields and evidence can change.
- `template_reviews`: a contributor may not verify, return, reject, publish or reinstate; anyone who took
  part in verifying (including an earlier round, or a single field) may not publish or reinstate; whoever
  suspended a version may not reinstate it. The trigger sets the time of the decision itself.
- Status order: an official version starts as a draft and only follows the lifecycle's transitions. Every
  transition that is a decision needs the matching `template_reviews` row to be the latest one, so the
  service inserts the decision before it changes the status. This binds the administrator connection too.
- `template_reviews` and `template_version_contributors` refuse every update and delete.

## Migration naming

Named after `20270102090000` per `CERTIFICATION_TEMPLATE_CURRENT_STATE_RECONCILIATION.md` N14 / this
brief's own "any new migration must sort after `20270102090000`" instruction.
