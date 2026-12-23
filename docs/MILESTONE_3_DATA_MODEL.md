# Academy initiative · Milestone 3: Certification Authority and Standard Examination Template Data Model

Status: complete (2026-12-23), awaiting user review, uncommitted. Data layer only; no new screens.

## 1. Approach

The Blueprint initiative already stored certification providers, blueprints, versions and source evidence. Those records
**are now the authority and template model**. They were extended in place, so there is one catalogue, one version
workflow and one examination engine. Stored field names were kept, so saved data and existing screens keep working.

## 2. Interfaces and types

Types are in `src/types/certifications.ts`; the former names remain as aliases.

| Canonical name | Former name | Added in this milestone |
|---|---|---|
| `CertificationAuthority` | `CertificationProvider` | `code`, `officialDomains`, `logo`, `createdAt`, `updatedAt` |
| `Certification` | same | `officialExamGuideUrl`, `createdAt`, `updatedAt` |
| `StandardExamTemplate` | `CertificationBlueprint` | `templateCode`, `description`, created/updated dates and people, `archivedAt` |
| `StandardExamTemplateVersion` | `BlueprintVersion` | `sections`, `changeSummary`, `sourceReferences`, `publishedBy` |

### Names in the specification and where they are stored

| Specification | Stored as |
|---|---|
| Authority `website` | `officialWebsite` |
| Certification `authorityId` | `providerId` |
| Certification `officialWebsite` | `officialWebsite` |
| Template `name` | `title` |
| Template `currentPublishedVersionId` | `publishedVersionId` |
| Template `authorityId` | through its certification; not stored twice |
| Template `status` | calculated: `templateStatusOf()` |
| Version `templateId`, `versionLabel` | `blueprintId`, `label` |
| Version `effectiveFrom`, `effectiveTo`, `publicationDate` | `identity.*`, each with its own evidence |
| Version `examinationStructure` | `parameters`, `domains`, `sections` |
| Version `examinationRules` | `rules` |
| Version `verificationStatus`, `publishedAt`, `publishedBy` | `verification` |
| Source `sourceTitle`, `sourceOrganization`, `sourceUrl`, `documentType`, `accessedAt` | `title`, `organization`, `url`, `sourceType`, `extractedAt` |
| Source `templateVersionId` | the version's citations; one source can support several versions |

### Statuses

Template status is calculated from the versions, so it can't disagree with them.

| Template status | When |
|---|---|
| `archived` | the template was archived |
| `published` | it has a published version |
| `approved` | its most advanced version is Verified |
| `under_review` | its most advanced version is in Needs Review |
| `draft` | otherwise |

### Structure and rules

Every official value is a `BlueprintField`: a state, a value, evidence ids, origin and verification. This milestone adds:
- **Structure:** sections with their own duration and domains, official question allocation per domain, and ranges for
  authorities that publish "20–25%" or "up to 90 questions".
- **Rules:** review and marking, section progression, negative marking, randomization, question format restrictions,
  format-specific rules and other conditions. Navigation, breaks, scoring and passing score already existed.

| Disclosure status (`disclosureOf`) | Stored state |
|---|---|
| `officially_disclosed` | `known` |
| `not_disclosed` | `not-disclosed` |
| `not_applicable` | `not-applicable` |
| `requires_verification` | `needs-verification`, `unknown`, or not recorded at all |

`fieldVerificationOf()` returns `verified`, `unverified`, `conflicting_sources`, `not_disclosed` or `requires_review`.

## 3. Relationships

```
CertificationAuthority 1 ─ * Certification 1 ─ 0..1 StandardExamTemplate 1 ─ * StandardExamTemplateVersion
                                  │                                                 │ cites
                                  └──────────── * SourceEvidence ◄──────────────────┘ (frozen copy when published)
                                                                                    │ snapshot
Academy (orgId) 1 ─ * Academy Mock Examination ─ certification metadata ◄───────────┘
        └─ * Question ─ attached to examinations only, never to templates
```

`examinationReferenceOf(exam)` returns `academyId`, `authorityId`, `certificationId`, `templateId`,
`templateVersionId`, `templateSnapshot` and `examinationType: 'standard'`. For any other examination it returns
`examinationType: 'custom'`. `academyId` is the examination's owner (`Exam.orgId`), so ownership has one value.
Only `authorityId` is new in the stored examination; for older drafts it is found through the certification.

## 4. JSON structures

In `src/data/seed/certifications/`; no collection was added.

| File | Records |
|---|---|
| `providers.json` | 9 authorities (ISACA, ISC2 and EC-Council are new) |
| `certifications.json` | 25 certifications (19 new) |
| `blueprints.json` | 6 templates, 8 versions (4 new drafts) |
| `blueprint-sources.json` | 57 source statements, unchanged |

**Nothing in the catalogue is approved or published.**
- PMP and CCNA keep the values researched earlier. Those are matched to sources but not verified by a person.
- AWS Solutions Architect Associate, AZ-104, Security+ and ITIL 4 Foundation have empty drafts: every official value is
  "requires verification" and there are no domains.
- The other 19 certifications have no template. Exam codes that were not confirmed are blank or marked unverified.

## 5. Versioning

- A Published or Superseded version is locked. The workflow refuses edits, and the admin module and the template
  repository compare every save with the stored version (`immutability.ts`).
- Only two things may still change: status from Published to Superseded, and added change history.
- Publishing copies the cited evidence into the version. Later edits to evidence records don't reach it.
- A change starts with `createVersion()`: a new draft with all human verification reset.
- An examination keeps the version and snapshot it was created with.
- Archiving stops new use of a template; existing examinations continue.

## 6. Source evidence

`isOfficialSource()` accepts only https pages on the authority's own domains. A known value whose sources are all from
elsewhere makes the version ineligible. Optional fields were added for page number, section, publication date and notes.

## 7. Validation rules

| Function | Checks |
|---|---|
| `structureIssues()` | weights, ranges, allocations, scored + unscored = total, section durations and domains |
| `templateVersionIssues()` | the above, plus disclosure states, verification, official sources, at least one domain |
| `validateTemplateSelection()` | authority, certification, template and version exist, belong together, are active, published, not archived and not expired |
| `catalogueIssues()` | broken links and duplicate ids or codes across the catalogue |

Undisclosed numbers are skipped; no count or weight is ever required of an authority that doesn't publish it.
`structureIssues()` also applies when a version is verified, published or used to create an examination.

## 8. Persistence

- JSON seed plus the existing browser store. New repositories in `src/services/examTemplates/repositories.ts` cover
  authorities, certifications, templates and sources, and refuse writes that break a link or a locked version.
- Collections move from schema 3 to 4, once. Saved catalogues gain the new records and fields; saved values win, nothing
  is removed, and verified, published or superseded versions are left as saved.
- Academy, question, examination and candidate data is not touched, and no reset is suggested.

## 9. Files

**Created:** `src/services/examTemplates/{index,status,repositories,validation,examReference}.ts`,
`src/services/blueprints/immutability.ts`, `src/data/migrations/examTemplates.ts`,
`src/data/validation/validateTemplates.ts`, this document.

**Modified**
- Types: `src/types/certifications.ts`, `src/types/vendorExaminations.ts`
- Services: `src/services/blueprints/{index,model,researchAdapter,validation,workflow}.ts`,
  `src/services/examCreation/{catalogue,createExamFromBlueprint}.ts`, `src/services/{dataInitialization,demoStore}.ts`,
  `src/data/repositories/types.ts`
- Data: `src/data/seed/certifications/{providers,certifications,blueprints}.json`, `src/data/seed/index.ts`
- Admin module, logic only: `src/features/admin/blueprints/{BlueprintModule,discovery}.tsx`
- Tests: `src/data/validation/validateWorkflows.ts`
- Docs: `README.md`, `docs/DATA_ARCHITECTURE.md`, `docs/CERTIFICATION_BLUEPRINT_ARCHITECTURE.md`,
  `docs/DEVELOPMENT_PROGRESS.md`

## 10. Testing results

| Check | Before | After |
|---|---|---|
| Type-check | 0 errors | 0 errors |
| Production build | OK | OK (existing chunk-size warning) |
| `npm run validate:data` | 40/40 | 40/40 |
| `npm run validate:workflows` | 33/33 | 45/45 (12 new) |
| Lint | no lint script in this project | — |

The 12 new tests cover all twelve areas in the milestone specification.

**Browser**
- 105 screens compared between the Milestone 2 and Milestone 3 builds: 101 identical, 4 different as expected
  (new catalogue records, and the new rules in the version review). No console errors.
- Upgrade: a published CCNA version, a Standard exam and a Custom exam were made in the Milestone 2 build and opened in
  the new one. The published version and all 14 examinations were identical, and no other saved data changed.
- After the upgrade, a new Standard exam stored its authority, a new template version could be created, and a rule in a
  draft could be corrected.

## 11. Known limitations

- Existing screens list the new certifications and rules automatically, so the PMP and CCNA drafts now have 7 more
  values to review. No screen was added.
- Admin screens still read authorities as loaded at start-up and call them "providers". Milestone 4 should use
  `authorityRepository`.
- Sections, ranges, allocations and format-specific rules have no editor yet.
- `validateTemplateSelection()` is ready but not connected to a screen, as specified. Today's selection still requires a
  published version of a template that isn't archived.
- Versions published before this milestone have no frozen source copy, so they still read the live evidence records.
- Effective dates written as text, such as "July 2026", can't be checked for expiry.
- Locking is enforced by the application. Someone editing browser storage by hand could bypass it, as with all data in
  this frontend-only prototype.
- Official websites of the 19 new certifications point to the authority's home page, not to the certification page.
