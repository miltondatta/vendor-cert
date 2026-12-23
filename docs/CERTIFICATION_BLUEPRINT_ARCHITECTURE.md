# Certification Blueprint Architecture

Blueprint initiative · Milestone 1 (2026-12-22). Frontend-only prototype.

## 1. Purpose and scope

The certification blueprint catalogue holds the **official structure** of recognized certification exams: identity,
parameters, domains and rules. Academies will later pick a published blueprint when they configure an examination
(not part of this milestone).

A blueprint **never contains exam questions**, answer options, answer keys or explanations. Questions and question banks
remain Academy-owned. Question Management, question creation, question banks, review, approval and versioning are
unchanged by this initiative; the examination wizard is not integrated yet.

## 2. Entities

All types are in `src/types/certifications.ts`.

| # | Entity | Type | Stored in |
|---|---|---|---|
| 1 | Certification | `Certification` | `certifications.json` |
| 2 | Certification Provider | `CertificationProvider` | `providers.json` |
| 3 | Certification Blueprint | `CertificationBlueprint` (version family of one certification) | `blueprints.json` |
| 4 | Blueprint Version | `BlueprintVersion` (nested in its blueprint) | `blueprints.json` |
| 5 | Blueprint Domain | `BlueprintDomain` (nested in its version) | `blueprints.json` |
| 6 | Source Evidence | `SourceEvidence` | `blueprint-sources.json` |
| 7 | Blueprint Verification | `BlueprintVerification` (on each version) | `blueprints.json` |
| 8 | Blueprint Change History | `BlueprintChange[]` (on each version) | `blueprints.json` |
| – | Discovery job | `BlueprintDiscoveryJob` | `blueprint-discovery-jobs.json` |

Relationships: Provider 1—n Certification 1—0..1 Blueprint 1—n Version 1—n Domain. Every field cites Source Evidence
by id. Discovery jobs reference a certification, the version they produced and the version they compared against.

### 2.1 Certification

`id`, `providerId`, `name`, `code` (+ `codeVerification`), `category` (Project Management, Networking, Cloud Computing,
Cybersecurity, IT Service Management, Data & AI, Other), `level`, `description`, `officialWebsite`, `status`
(Active, Announced, Retiring, Retired, Inactive), `blueprintId`, `tags`.

### 2.2 Blueprint version content

| Group | Fields |
|---|---|
| Identity | exam code, exam name, issuing organization, effective from, effective to, source document revision |
| Parameters | duration (min), total / scored / unscored questions, delivery modes, break policy, languages, number of sections |
| Domains | id, code, name, description, official weight %, topics (code + title), recommended mock question count |
| Rules | question formats, approach mix, navigation rules, scoring method, passing score, section restrictions, break restrictions |

## 3. Field model: values, states and evidence

Every value is a `BlueprintField<T>`:

```ts
{ state, value, evidenceIds, origin, verification, verifiedBy?, verifiedAt?, note?, conflict? }
```

- **state** — `known` · `unknown` · `not-disclosed` · `not-applicable` · `needs-verification`.
  Only `known` holds an official value. `needs-verification` may hold a *proposed* value (shown as "Proposed: …").
  All numeric fields are nullable.
- **evidenceIds** — Source Evidence supporting the value. A `known` value without non-rejected evidence is invalid.
- **origin** — `ai-extraction`, `admin-entry` or `derived`. Derived values (recommended mock question counts) are
  platform calculations, never shown as official figures, and are recalculated rather than verified.
- **verification** — `unverified`, `source-matched` (AI matched the statement; still needs a human), `human-verified`,
  `rejected`, `conflict`.
- **conflict** — when official sources disagree, both candidates are kept with their evidence. Nothing chooses silently.

Source Evidence records: source title, official URL (https), source organization, source type, page or section
reference, extracted statement (short), extraction date, document revision, verification status, who retrieved it and
who reviewed it.

> **Extended by Academy initiative · Milestone 3.** Providers are Certification Authorities and blueprints are Standard
> Examination Templates; published versions are locked and keep a copy of their sources. See
> [MILESTONE_3_DATA_MODEL.md](MILESTONE_3_DATA_MODEL.md). The admin screens are described in
> [MILESTONE_4_ADMIN_TEMPLATE_MANAGEMENT.md](MILESTONE_4_ADMIN_TEMPLATE_MANAGEMENT.md).

## 4. Storage and runtime

```
src/data/seed/certifications/
  providers.json  certifications.json  blueprints.json  blueprint-sources.json  blueprint-discovery-jobs.json
src/types/certifications.ts             entity types
src/data/domain/certifications.ts       typed seed access (dataset())
src/services/blueprints/
  model.ts            field enumeration, provenance, display
  validation.ts       rules (no questions, evidence, weights, verify/publish blockers, Academy selection)
  workflow.ts         verify / correct / reject / resolve conflict / attach evidence / transitions / publish / new version / compare
  researchAdapter.ts  AI research adapter interface, simulated and remote adapters
src/features/admin/blueprints/          Platform Admin screens
```

- The five JSON files are registered in the seed manifest (`src/data/seed/index.ts`) as record collections, loaded by
  the existing demo-data initialization (`docs/DATA_ARCHITECTURE.md`).
- **The JSON files are never written at runtime.** Review work (verifications, corrections, new versions, research runs)
  is kept in the browser's saved demo state (`useKeep` keys `bp:certifications`, `bp:blueprints`, `bp:evidence`,
  `bp:jobs`). *Reset demo data* restores the seed.
- `BlueprintProvider` wraps the Platform Admin shell so review state survives navigation.

## 5. Screens and routes (Platform Admin → Certification Blueprints)

| Route | Screen |
|---|---|
| `/admin/certifications` | Catalogue: KPIs, filters, certification list, current blueprint status, Academy-selectable flag |
| `/admin/certifications/cert/:id` | Certification details: versions, catalogue record, research jobs |
| `/admin/certifications/version/:id?tab=` | Blueprint review: workflow, identity & parameters, domains, rules, evidence review, version comparison, change history |
| `/admin/certifications/discovery` | Blueprint Discovery: research jobs |
| `/admin/certifications/discovery/new` | New research request |
| `/admin/certifications/discovery/job/:id` | Research job: status, sources, extracted parameters, domain analysis, version comparison, evidence, approve/reject |

The admin *Jump to* menu has a "Blueprints · Catalogue & discovery" group.

## 6. Initial catalogue (researched 2026-12-22 from official sources)

| Certification | Versions | Status | Sources |
|---|---|---|---|
| PMP (PMI) | 2026 (July 2026 update, ECO rev. 11 Aug 2026); 2021 (January 2021, superseded) | 2026: Needs Review | PMI PMP Examination Content Outlines (2026 July, 2026 rev. 11 Aug, 2021) |
| CCNA 200-301 (Cisco) | v1.1 (last test 2 Feb 2027); v2.0 (first test 3 Feb 2027) | v1.1: Needs Review · v2.0: AI Research Completed | Cisco exam topics PDFs v1.1 and v2.0; Cisco CCNA exams page |
| AWS Solutions Architect – Associate, Azure Fundamentals, CompTIA Security+, ITIL 4 Foundation | — | Catalogue record only; research queued | none yet |

No seed blueprint is Published: no person has verified the fields yet. Values the sources do not state are recorded as
Unknown / Needs verification (e.g. CCNA question count and passing score; PMP passing score and languages).
Two real source conflicts are recorded: PMP break placement (July vs August 2026 outline editions) and CCNA v1.1
languages (version section vs general FAQ).

## 7. Validation

`npm run validate:data` runs the blueprint checks with the rest of the suite: no question content, evidence for every
known value, existing evidence ids, valid numbers, weights totalling 100 %, https evidence URLs with references and
statements, references to catalogue records, and only Published versions Academy-selectable.
