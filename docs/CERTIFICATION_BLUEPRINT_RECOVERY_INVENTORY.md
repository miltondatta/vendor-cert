# Certification Exam Blueprint Recovery Inventory

Date: 2026-12-31. This is the step 1 deliverable, written before any integration code.

## 1. Result

- **Two certifications have real recovered exam structure: PMP and CCNA (200-301).** Each has two versions, so there are four blueprint versions.
- **Four more have a blueprint record that is only an empty shell**: AWS SAA-C03, AZ-104, Security+ and ITIL 4 Foundation. Every field reads "Not recorded yet" and there are no domains.
- **19 more certifications have a catalogue record only** (name, authority, sometimes a code).
- **Eight target certifications were not found anywhere.**
- **Nothing recovered has been verified by a person.** The values were recorded by a simulated AI research step in the prototype. They cite official documents, but no copy of those documents was kept.

## 2. What was searched

| Location | Finding |
|---|---|
| `demo-seed-backup-2026-12-27/certifications/` | **The only source of blueprint content.** `blueprints.json`, `blueprint-sources.json`, `certifications.json`, `providers.json`, `blueprint-discovery-jobs.json` |
| `demo-data-backup-2026-12-27.sql` | Per the earlier audit, debugging and test rows only: no authorities and no catalogue certifications |
| Git history, all branches (72 commits) | Blueprint data first appears in `303312f`, then `acc17b6`, `3ab8474` and `1e78e75`. All PMP and CCNA values, domains, weights and topics in these are identical to the backup. `c3a3261` emptied the live copy. No stashes |
| `src/types/certifications.ts` | The prototype's data types only |
| `src/services/blueprints/`, `examTemplates/`, `examCreation/` | Logic only, no blueprint data |
| `src/features/vendor/examinations/` | Screens only |
| `magicpath/pages/m9/em/data.ts` | Generic sample exams of invented Academies (for example "Cloud Security Associate"). Not certification blueprints |
| `demo-seed-backup-2026-12-27/examination/`, `vendor/`, `marketplace/` | Generic sample exams, products and questions |
| ZIP or other archives in the project | None exist |
| `E:\prototype`, `E:\claude_projects`, `E:\CCA-F` | Checked by top-level folder name only. They appear to be unrelated projects. The rest of drive `E:` was not searched |

## 3. Recovered blueprint versions

| | PMP 2026 | PMP 2021 | CCNA v2.0 | CCNA v1.1 |
|---|---|---|---|---|
| Backup id | `BPV-PMP-2026` | `BPV-PMP-2021` | `BPV-CCNA-20` | `BPV-CCNA-11` |
| Status in the prototype | Needs Review | Superseded | AI Research Completed | Needs Review |
| In effect (as recorded) | From July 2026 | From January 2021 | From 2027-02-03 | Until 2027-02-02 |
| Document revision | revised 11 August 2026 | January 2021 (©2023 print) | ©2026 | ©2024 |
| Questions | 180 | 180 | Unknown | Unknown |
| Scored / unscored | 170 / 10 | 175 / 5 | Unknown | Unknown |
| Duration | 240 min | 230 min | 120 min | 120 min |
| Passing score | Needs verification | Needs verification | Unknown | Unknown |
| Scoring method | Recorded | Recorded | Recorded | Recorded |
| Question types | 8 formats | Needs verification | 3 formats | Needs verification |
| Sections | 3, needs verification | 3 | Unknown | Unknown |
| Breaks | **Sources conflict** | Recorded | Unknown | Unknown |
| Languages | Needs verification | Needs verification | English, Japanese | **Sources conflict** |
| Domains (weights) | 3 (33 / 41 / 26) | 3 (42 / 50 / 8) | 5 (25 / 25 / 20 / 20 / 10) | 6 (20 / 20 / 25 / 10 / 15 / 10) |
| Topics | 26 | 35 | 29 | 53 |
| Negative marking, randomisation limits, review rules | Needs verification | Not recorded | Needs verification | Needs verification |

The backup also holds a "recommended mock question count" for each domain. These numbers are **derived by the platform, not official**.

No version has these at all: total marks, partial credit, attempt limits, candidate instructions, time-management guidance, and question counts or timing per section.

## 4. Cited sources

There are 57 citations (31 PMP, 26 CCNA), each with a page reference and a short statement, all recorded on 2026-12-22.

| Source | Publisher | Used for |
|---|---|---|
| PMP Examination Content Outline, revised 11 August 2026 | PMI | PMP 2026 |
| PMP Examination Content Outline, July 2026 | PMI | PMP 2026 |
| PMP Examination Content Outline, January 2021 | PMI | PMP 2021 |
| 200-301 CCNA v2.0 exam topics (PDF) | Cisco | CCNA v2.0 |
| CCNA v1.1 (200-301) exam topics (PDF) | Cisco | CCNA v1.1 |
| CCNA exams and training (web page) | Cisco | Both CCNA versions |

"source-matched" in the backup is the prototype's own label for "the AI step matched this to a source". It is not a verification.

## 5. Every target certification

| Authority | Certification | Found | Classification |
|---|---|---|---|
| PMI | PMP | Blueprint, 2 versions | AI-generated research draft with official citations, unverified |
| PMI | CAPM, PMI-ACP | Catalogue record | No exam structure |
| AWS | SAA-C03 | Empty shell | Incomplete draft, no data |
| AWS | Solutions Architect – Professional | Catalogue record, no code | No exam structure |
| AWS | DVA-C02, SOA-C02 | **Not found** | – |
| Cisco | CCNA | Blueprint, 2 versions | AI-generated research draft with official citations, unverified |
| Cisco | CCNP Enterprise | Catalogue record, no code | No exam structure |
| Cisco | CCIE Enterprise Infrastructure | **Not found** (the word CCIE appears only in Cisco's description) | – |
| Microsoft | AZ-104 | Empty shell | Incomplete draft, no data |
| Microsoft | AZ-305 | Catalogue record | No exam structure |
| Microsoft | AI-102, DP-203 | **Not found** | – |
| ISACA | CISA, CISM, CRISC | Catalogue record | No exam structure |
| ISACA | CGEIT | **Not found** | – |
| CompTIA | Security+ (SY0-701) | Empty shell | Incomplete draft, no data |
| CompTIA | Network+, A+ | Catalogue record, no code | No exam structure |
| CompTIA | CySA+, PenTest+ | **Not found** | – |
| ISC2 | CISSP | Catalogue record | No exam structure |
| EC-Council | CEH | Catalogue record | No exam structure |
| PeopleCert | ITIL 4 Foundation | Empty shell, no code | Incomplete draft, no data |

Also found as catalogue records: AWS Cloud Practitioner, CCNP Security, AZ-900, AZ-500, CCSP, PRINCE2 Foundation and PRINCE2 Practitioner. All codes except those of PMP and CCNA are marked unverified in the backup.

**Fictional, excluded:** the authority `PRV-SAMPLE`, the certifications `SAMPLE-101` and `SAMPLE-201`, and their blueprint. The backup itself labels them illustrative.

## 6. Already in the application

- An earlier script restored the authorities, the 25 certifications, and the domains and weights into the **AI research** tables (`blueprint_discovery_requests`, `blueprint_draft_versions`). It left out duration, question counts, rules and sources.
- The official template tables (`certification_templates` and related), which Academies create exams from, have never received any of this data.
- That script's report says PMP version 2 is marked "approved" there because of a misclick. It is **not** evidence of verification and is not carried over.

## 7. What will be imported

- PMP and CCNA: all four versions, with every field's status and citations, as **unverified drafts**.
- The nine real authorities and 25 real certifications.
- The four empty shells will **not** become blueprints, because there is nothing in them.
