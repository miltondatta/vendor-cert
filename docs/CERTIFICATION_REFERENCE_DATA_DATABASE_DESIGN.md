# Certification Reference Data — Database Design

What follows describes the **existing** real Prisma schema (`backend/prisma/schema.prisma`) that Certification Authorities, Certifications, and Examination Templates live in. No schema or migration changes were made as part of this work — the existing architecture was sufficient, and inventing a parallel set of tables was explicitly out of scope. This document exists so a future reader does not have to reconstruct the entity relationships from the schema file by hand.

## 1. Entity overview

```
CertificationAuthority  (PMI, AWS, Cisco, Microsoft, ISACA, CompTIA, PeopleCert, ISC2, EC-Council)
        │ 1
        │
        │ *
Certification  (ownerType: 'platform' | 'academy')
        │ 1
        │
        │ *                                    * ──────────────┐
BlueprintDiscoveryRequest                                        │
   (academyId: null for a platform-owned certification)          │
        │ 1                                                      │
        │                                                         │
        │ *                                                       │
BlueprintDraftVersion ───(supersedesVersionId, self-referencing lineage)
        │
        │ (currentVersionId, back-reference from the request)
        ▼
  (domains: Json — the researched exam structure)

Certification ── * (separately, only for an Academy-owned certification) ── Examination
                                                                                  │ 1
                                                                                  │ *
                                                                           ExaminationVersion
                                                                                  │ 1
                                                                                  │ *
                                                                           ExaminationSection
```

Two parallel but distinct "template" concepts exist in the real schema, and this work only ever restored data into the first:

- **`BlueprintDiscoveryRequest` / `BlueprintDraftVersion`** — platform-level or Academy-level *research* into a certification's exam structure (domains, topics, weights). Can exist with no exam ever being built from it. This is what the Platform Admin UI calls "Examination Templates."
- **`Examination` / `ExaminationVersion` / `ExaminationSection`** — a real, live, Academy-owned offered exam, with duration, question count, scoring rules, and actual question pools. Requires a real Academy (`academyId`) and a real authoring user (`authorId`). No certification restored by this work has one of these, because no real Academy exists yet in this environment (see §6).

## 2. `CertificationAuthority`

The organization that owns a certification and publishes its exam standards (PMI, AWS, Cisco, …).

| Field | Notes |
|---|---|
| `code` | Unique, uppercase, stable identifier (`PMI`, `AWS`, `ISC2`, …). This is the identifier the restore script matched against — never a display name, which can change. |
| `status` | `CertificationAuthorityStatus`: `active` \| `inactive`. |
| `type` | `CertificationAuthorityType`: `professional_body` \| `technology_vendor` \| `certification_body` \| `standards_org`. |

Seeded permanently and idempotently by `backend/prisma/seed.ts`'s `seedCertificationAuthorities()` (an `upsert` by `code`) — this is why the 7 original authorities were never actually lost during the earlier demo-data cleanup, and why adding `ISC2`/`EC-COUNCIL` was a one-line addition to that same array rather than a new mechanism.

## 3. `Certification`

| Field | Notes |
|---|---|
| `ownerType` | `CertificationOwnerType`: `platform` \| `academy`. A `platform` row must have `authorityId` set and `academyId` null; an `academy` row is the reverse. This work only ever creates `platform` rows. |
| `code` | The authority's own exam code (`PMP`, `AZ-104`, `200-301`, …). **Nullable** — not every backup record had one, and it must stay `null`, never an empty string, when absent (see §4 below for why). |
| `categoryId` | Optional FK into the seeded `Category` taxonomy (see §5). |
| `level` | Free text (`"Professional"`, `"Associate"`, …) — not a FK. A curated, illustrative `CertificationLevel` list exists for filtering (`GET /certification-levels`) but a certification's own level need not match it. |
| `status` | `CertificationStatus`: `draft` \| `active` \| `inactive` \| `archived`. `archived` is terminal — a `platform-admin-certifications.controller.ts` "archive" action cannot be undone through the API. |

## 4. The partial unique index on `code`

There is a hand-added **partial** unique index on `(authorityId, code)` that applies only to rows where `ownerType = 'platform'`. This matters operationally: if the restore script had written an empty string `""` for a missing code instead of `null`, a second certification under the same authority with another missing code would collide on that index (two empty strings are not distinct to a unique index the way two `NULL`s are). The restore script normalizes every blank backup code to `undefined` (→ `null` in Postgres), never `""`, specifically to avoid this.

## 5. Taxonomy: `Industry` / `Category` / `CertificationLevel`

Pre-existing, seeded, platform-managed reference tables (`GET /certification-categories`, `GET /certification-levels`) — not part of this restoration's scope beyond mapping backup category labels onto them. The mapping used (backup label → real seeded category name):

| Backup label | Real category |
|---|---|
| Project Management | Project Management |
| Networking | Networking |
| Cloud Computing | Cloud Computing |
| Cybersecurity | Cybersecurity |
| IT Service Management | Quality and Process Improvement |
| IT Governance & Risk | IT and Technology |
| Other | IT and Technology |

## 6. `BlueprintDiscoveryRequest` and `BlueprintDraftVersion` ("Examination Templates")

A request represents "research this certification's exam structure"; each version is one researched (or re-researched) draft of that structure, reviewed and approved like a document, not edited in place.

| Field (`BlueprintDiscoveryRequest`) | Notes |
|---|---|
| `certificationId` | The certification being researched. |
| `academyId` | **Nullable** — `null` for a platform-owned certification's research (this work's case), set for an Academy's own research into one of its own certifications. |
| `status` | `BlueprintStatus` enum, mirrored from its current version's status. |
| `currentVersionId` | Points at the version currently considered authoritative (usually the latest `approved` one). |

| Field (`BlueprintDraftVersion`) | Notes |
|---|---|
| `versionNumber` | Sequential integer per request, starting at 1. |
| `status` | `BlueprintStatus`: `draft` → `processing` → `generated` → `under_review` → `approved` \| `rejected` → (`approved` only) `archived`. `failed` is a terminal error state. |
| `supersedesVersionId` | Self-referencing, `@unique` — points at the version this one replaces. This is how version lineage/history is modeled; the restore script maps the backup's own `supersedesVersionId` field onto this directly, no renaming needed. |
| `domains` | Schemaless `Json`. See §7 for the shape actually stored. |
| `weightingComplete` / `weightingTotal` | Derived booleans/numbers computed from the domains' own weight fields — not independently editable. |
| `flags` | `Json` array of plain-string warnings (e.g., "weight not yet confirmed for domain X"). |

### Immutability and versioning

An **approved** version is never edited in place. The only two things that can happen to it are: (a) a *new* version supersedes it (via `requestRegeneration` → a fresh `draft` version, with the old one still intact and linked via `supersedesVersionId`), or (b) it is archived (`archiveVersion`, a one-way `approved` → `archived` transition, the one allowed transition once approved). This is the existing mechanism; this work does not introduce a second one.

### §7. The `domains` JSON shape

Because `domains` is schemaless, there is no database-level contract on it — only a convention, which this restoration deliberately preserved rather than simplified, because the frontend already has a type system and UI built to match it exactly (`src/types/certifications.ts`'s `BlueprintField<T>`, and `src/features/admin/blueprints/kit.tsx`'s `FieldBadge`/`FieldValue`):

```ts
type RealField<T> = {
  state: 'known' | 'unknown' | 'not-disclosed' | 'not-applicable' | 'needs-verification';
  value: T | null;
  evidenceIds?: string[];
  origin?: string;           // e.g. 'derived', 'extracted'
  verification?: string;     // e.g. 'human-verified', 'source-matched'
  note?: string;
};

type Domain = {
  id: string; code: string; name: string;
  description: RealField<string>;
  weight: RealField<number>;
  topics: { id: string; code: string; title: string }[];
  topicsEvidenceIds: string[];
  recommendedMockQuestionCount: RealField<number>;
};
```

Each domain carries its own provenance per field — not just a value, but *how sure the system is of it and where it came from*. This is what lets the Platform Admin UI show a "Human-verified" vs. "AI-matched, not reviewed" vs. "Needs verification" badge next to each domain's weight, rather than presenting every restored number as equally authoritative.

## 8. The gap: administrative exam parameters

The backup data also included, per blueprint, a richer set of fields — duration, total question count, scoring and passing-score rules, navigation rules — that the real schema has no platform-level home for. They exist only on `ExaminationVersion`, which belongs to a real, Academy-authored `Examination`. Since no real Academy exists in this environment, and fabricating one to hold this data was explicitly rejected (per the task's own instruction against inventing records), **this subset of the backup data was not restored**. It remains recoverable later, from the same backup files, once a real Academy exists and genuinely wants to offer one of these certifications — at that point it becomes a normal `Examination`/`ExaminationVersion` creation, not a special restoration.

## 9. RBAC

No new permissions were introduced. The existing ones already cover this entire surface:

| Permission | Covers |
|---|---|
| `authority.manage` | Create/edit/activate/deactivate a `CertificationAuthority`. |
| `certification.manage` | Create/edit/activate/deactivate/archive a `Certification`; every platform-level Blueprint Discovery route (list/create/get/upload-source/start/submit-for-review/review/archive). |

Both are platform-admin-only; there is no Academy-level access to platform-owned certifications or their research requests.
