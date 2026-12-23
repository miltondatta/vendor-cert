# Academy initiative · Milestone 2: Vendor-to-Academy Terminology Migration

Status: complete (2026-12-23), awaiting user review, uncommitted. Terminology only; no feature or workflow was changed.

## 1. Terminology mapping

| Before | Now |
|---|---|
| Vendor / Vendors / vendor organization | Academy / Academies |
| Vendor Workspace, Vendor Portal | Academy Workspace, Academy Portal |
| Vendor Owner, Admin, Exam Manager, Question Author, Reviewer, Finance Manager, Analyst | Academy Owner, Admin, … (labels only) |
| Vendor Verification, Payouts, Registration, Application, Profile, Member | Academy … |
| Vendor examination | Academy mock examination |
| Become a vendor | Register your Academy |
| `Vendor` as organization type, audience or commission scope | `Academy` |

**"Vendor" kept on purpose**, where it does not mean a training provider:
- the product name *Vendor Certification Simulator*, and "vendor certification" as a category of certifications;
- technology or networking vendors, and "vendor-neutral";
- the report reason *Misrepresentation of vendor affiliation*, which is about the examination provider.

## 2. Components and identifiers renamed

- Types, functions, components and variables, for example `VendorHost` → `AcademyHost`, `FIN_VENDORS` → `FIN_ACADEMIES`,
  `syncVendorListings` → `syncAcademyListings`.
- Data fields: `vendorId` → `academyId`, `vendor` → `academy`, `vendors` → `academies`, `vendorEarn` → `academyEarn`,
  `marketVendorId` → `marketAcademyId`, `activeVendors` / `pendingVendors` → `activeAcademies` / `pendingAcademies`.
- Workspace id `vendor` → `academy`; exam setting source `vendor` → `academy`.

**Names retained:**

| Retained | Reason |
|---|---|
| Record ids: `ORG-*`, `v-northwind`, `v-owner`, `vendor1`, `VAP-*` | persistent identifiers and ownership links |
| Storage keys `ven:*`, `pub:vendorApp`; dataset keys and seed paths `vendor/…`, `marketplace/vendors` | renaming would orphan saved data |
| Source folders and files such as `src/features/vendor/`, `src/types/vendor*.ts` | internal only; a separate move keeps this diff reviewable |
| `src/data/legacy/`, `magicpath/`, `scripts/migrate-demo-data.mjs` | original reference material, untouched |

## 3. Legacy compatibility and data migration

`src/data/migrations/academyTerminology.ts` is the only place that knows the old names. Both storage layers use it.

- **Read old, write new.** Saved collections and saved screen state move from schema 2 to 3. They are normalized when
  read and saved again with the current names. Nothing is reset.
- **Limited scope.** It renames the listed fields, changes fixed values only in the fields that hold them, and replaces
  sample sentences only on an exact match.
- **User text is protected.** Sample sentences are replaced only in data saved before this milestone, and never in
  questions, banks or examinations.
- **One owner.** A record holding both `vendorId` and `academyId` keeps `academyId` only.
- **Repeatable.** Running it on current data changes nothing.
- **No false reset notice.** Data from the previous sample-data version is recognised as current once normalized.

## 4. Routes

| Old (still opens) | Current |
|---|---|
| `/vendor/*` | `/academy/*` |
| `/admin/vendors/*` | `/admin/academies/*` |
| `/admin/finance/reports/vendors` | `/admin/finance/reports/academies` |
| `/marketplace/vendors/*` | `/marketplace/academies/*` |
| `/auth/vendor-registration`, `/auth/vendor-application[/status]` | `/auth/academy-registration`, `/auth/academy-application[/status]` |
| `/candidate/become-vendor` | `/candidate/register-academy` |

Old query values such as `?vendor=…` and `?intent=vendor` also work. An old link opens the same screen and the address
bar changes to the current address. All other routes are unchanged.

## 5. Testing results

No lint script exists in this project.

| Check | Before | After |
|---|---|---|
| Type-check | 0 errors | 0 errors |
| Production build | OK | OK |
| `npm run validate:data` | 38/38 | 40/40 (2 new checks) |
| `npm run validate:workflows` | 31/31 | 33/33 (2 new checks) |

- **Sample data:** all 203 seed files from before the change, passed through the migration, equal the new files, with the
  same ids in the same order.
- **Screens:** 103 addresses opened in the old and new builds side by side (public, admin, Academy, candidate, corporate).
  The text is the same apart from terminology, and there are no console errors.
- **Upgrade in one browser:** an exam, a question bank, an edited question, certification goals, an admin review step and
  a purchase were made in the old build, then opened in the new build. Every record, id and owner was kept, all sales
  kept their Academy and amounts, and no storage key was lost.
- **After the upgrade:** the older exam could be edited and given a question, a new Custom exam was created, a question
  was edited, and the purchased exam started. A persona without a membership is still refused the Academy Workspace.

**Pre-existing failures:** none. The build's chunk-size warning existed before.
**Migration-related failures remaining:** none.

Not exercised in the browser: submitting a new Academy application from start to finish, and publishing a product. The
automated workflow suite covers both. The Arabic, Bengali, French and Spanish labels were not reviewed by a speaker.

## 6. Known issues

- Sentences the app generated and saved earlier, such as old activity-log lines, may still say "vendor". They are history
  and are not rewritten.
- Data saved by this version can't be read by an older build, which would start again from sample data.
- Source folder and file names still say `vendor` (section 2).
- The Standard-exam defects listed in the Milestone 1 audit are unchanged; they are outside this milestone.

## 7. Files modified

New: `src/data/migrations/academyTerminology.ts`, this document.

Documentation: `README.md`, `docs/BUSINESS_WORKFLOWS.md`, `docs/DATA_ARCHITECTURE.md`, `docs/EXAM_CREATION_INTEGRATION.md`,
`docs/BLUEPRINT_QUESTION_ATTACHMENT.md`, `docs/BLUEPRINT_VERIFICATION_POLICY.md`,
`docs/CERTIFICATION_BLUEPRINT_ARCHITECTURE.md`, `docs/AI_BLUEPRINT_DISCOVERY_DESIGN.md`, `docs/DEVELOPMENT_PROGRESS.md`.
Reports of earlier milestones keep their original wording.

Source (168 files):

- `src/app/`: `App.tsx`, `journeys.ts`, `router.ts`, `screens.tsx`
- `src/app/reference/`: `p01.tsx`, `p02.tsx`, `p07.tsx`, `p08.tsx`
- `src/app/unified/`: `embed.tsx`
- `src/components/ui/`: `index.tsx`
- `src/data/domain/`: `adminOperations.ts`, `authentication.ts`, `candidate.ts`, `corporate.ts`, `marketplace.ts`, `personas.ts`, `platformFinance.ts`, `vendorCommerce.ts`, `vendorExaminations.ts`, `vendorFinance.ts`, `vendorIdentity.ts`, `vendorQuestions.ts`
- `src/data/seed/`: `index.ts`
- `src/data/seed/candidate/`: `cert-goals.json`, `entitlements.json`, `faq.json`, `orders.json`
- `src/data/seed/certifications/`: `blueprints.json`
- `src/data/seed/marketplace/`: `products.json`
- `src/data/seed/platform/admin/`: `activity.json`, `org-growth.json`, `org-notes.json`, `orgs.json`, `platform.json`, `roles.json`, `user-dist.json`, `users.json`
- `src/data/seed/platform/finance/`: `adjustments.json`, `audit.json`, `payouts.json`, `plans.json`, `products6.json`, `rules.json`, `scope-rank.json`, `txns.json`
- `src/data/seed/platform/identity/`: `invites.json`, `memberships.json`, `personas.json`
- `src/data/seed/platform/operations/`: `apps.json`, `cases.json`, `checklist.json`, `extra-orgs.json`, `extra-users.json`, `mod-history.json`, `reports.json`, `tax.json`
- `src/data/seed/platform/personas/`: `people.json`, `roles.json`, `ws-icon.json`, `ws-label.json`
- `src/data/seed/vendor/commerce/`: `covers.json`, `disclosures.json`, `eligibility.json`, `sf-kinds.json`
- `src/data/seed/vendor/organization/`: `activity.json`, `orgs.json`, `perms.json`, `platform-only.json`
- `src/data/validation/`: `validateDemoData.ts`, `validateRuntime.ts`, `validateWorkflows.ts`
- `src/features/admin/`: `AdminWorkspace.tsx`
- `src/features/admin/blueprints/`: `blueprint.tsx`, `catalogue.tsx`, `discovery.tsx`
- `src/features/admin/core/`: `dashboard.tsx`, `kit.tsx`, `orgs.tsx`, `users.tsx`
- `src/features/admin/finance/`: `commission.tsx`, `finance.tsx`, `kit.tsx`, `payouts.tsx`, `reports.tsx`, `settings.tsx`
- `src/features/admin/operations/`: `moderation.tsx`, `taxonomy.tsx`, `verify.tsx`
- `src/features/authentication/`: `account.tsx`, `entry.tsx`, `kit.tsx`, `vendor.tsx`
- `src/features/candidate/`: `CandidateWorkspace.tsx`
- `src/features/candidate/portal/`: `account.tsx`, `billing.tsx`, `exams.tsx`, `home.tsx`, `kit.tsx`, `learning.tsx`, `results.tsx`
- `src/features/corporate/`: `CorporateWorkspace.tsx`
- `src/features/corporate/portal/`: `assign.tsx`, `commerce.tsx`, `home.tsx`, `insight.tsx`, `people.tsx`
- `src/features/examination/`: `finish.tsx`, `mock.tsx`, `room.tsx`, `start.tsx`
- `src/features/marketplace/`: `PublicWorkspace.tsx`
- `src/features/marketplace/market/`: `components.tsx`, `pages.tsx`
- `src/features/vendor/`: `VendorWorkspace.tsx`
- `src/features/vendor/commerce/`: `kit.tsx`, `listings.tsx`, `pricing.tsx`, `products.tsx`, `storefront.tsx`, `whitelabel.tsx`
- `src/features/vendor/examinations/`: `domains.tsx`, `review.tsx`, `standard.tsx`, `wizard.tsx`
- `src/features/vendor/finance/`: `analytics.tsx`, `earnings.tsx`, `finance.tsx`, `kit.tsx`, `payouts.tsx`, `reports.tsx`
- `src/features/vendor/organization/`: `dashboard.tsx`, `kit.tsx`, `org.tsx`, `roles.tsx`, `team.tsx`
- `src/layouts/`: `AppShell.tsx`, `README.md`
- `src/services/`: `bridge.ts`, `dataInitialization.ts`, `dataRecovery.ts`, `demoStore.ts`, `examAccess.ts`, `examRuntime.ts`
- `src/services/blueprints/`: `researchAdapter.ts`, `validation.ts`
- `src/services/examCreation/`: `catalogue.ts`, `createExamFromBlueprint.ts`, `domainAttachment.ts`
- `src/services/workflows/`: `corporate.ts`, `events.ts`, `examProfiles.ts`, `index.ts`, `reviews.ts`, `transactions.ts`
- `src/types/`: `admin.ts`, `adminOperations.ts`, `authentication.ts`, `candidate.ts`, `certifications.ts`, `corporate.ts`, `marketplace.ts`, `personas.ts`, `platformFinance.ts`, `vendorCommerce.ts`, `vendorExaminations.ts`, `vendorFinance.ts`, `vendorIdentity.ts`, `vendorQuestions.ts`
