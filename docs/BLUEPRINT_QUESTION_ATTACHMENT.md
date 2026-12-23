# Blueprint Question Attachment (Blueprint initiative · Milestone 3)

How a Standard Certification examination gets its questions. The Academy creates and owns every question.
The platform blueprint supplies only domains and official weights. It never provides, generates or suggests
question content.

## Principles

- **Academy-owned.** Only the exam's organization's own questions can be attached: same `orgId`, not Archived or
  Rejected, and with an approved live version (`liveVersion`). Each item pins that version, as before.
- **Nothing new in Question Management.** Question creation, banks, review, approval and versioning are unchanged.
  Questions are referenced by id and version and never copied or modified.
- **Existing mechanisms reused.** Method A is the existing selection workspace. Method B is the existing
  randomized-pool settings and candidate rules. Eligibility code moved unchanged to
  `src/services/examCreation/questionEligibility.ts` and is re-exported from `kit.tsx`.
- **No silent mapping.** A question belongs to a domain only through a rule the Academy set, or an individual
  mapping. A question with no rule match, or more than one, stays unmapped until the Academy decides.

## Data model (all additions optional, backward compatible)

| Field | Purpose |
|---|---|
| `Item.domainId?` | Blueprint domain the item was attached to |
| `CertificationMeta.domainPlan?` | `overrides` (required count per domain), `methods` (manual/random), `pools` (one `Pool` per domain), `mapping` (domain → rules), `questionDomains` (question → domain, individual) |
| `MockConfigurationOverrides.sectionDomains?` | section id → domain id when each domain is a section |

Custom examinations have no `domainPlan`, and every function returns the original behaviour for them.

## Domain mapping

A rule is either a question subject (`meta.subject`) or a taxonomy item (`TAX_SUBJ` + industry/category/subcategory/
domain id), the same rule vocabulary domain-based evaluation already uses. Rules are mirrored into
`evaluation.domains[].subjects`, so domain scoring reports on the same mapping.

Resolution order, in `questionDomain()`:
1. an individual mapping;
2. exactly one domain's rules match;
3. otherwise none or ambiguous, and the question cannot be attached.

`suggestMappings()` proposes rules by word overlap between the subject and the domain name. Suggestions are shown
with dashed outlines and applied only when the Academy clicks one.

## Distribution

- **Weight-based count:** the mock total split by official weights with the largest-remainder method (`allocate`),
  so the counts always sum to the total. Ties are broken by domain order, which keeps the result deterministic.
- **Required:** the weight-based count, unless the Academy overrides it. Overrides can be reset per domain or all at
  once. If overrides make the sum differ from the mock total, a warning appears.
- **Available:** approved, mapped questions (manual), or pool candidates (random). **Attached:** items, or the pool
  draw. **Remaining:** Required − Attached. **Shortage:** Required − Available, when positive.

## Methods

- **A · Manual.** Choose *Select questions* on a domain. The selection workspace opens with that domain targeted and
  filters to questions mapped to it. `attachQuestion()` refuses:
  - another organization's question;
  - unapproved, archived or rejected questions;
  - duplicates;
  - excluded domains;
  - a randomized domain;
  - a question mapped elsewhere.
  The refusal reason appears in a toast.
- **B · Randomized.** Choose *Configure pool*. The randomized-pool step edits `domainPlan.pools[domain]` with the
  usual banks, eligible types, difficulty split and draw. Candidates are the existing `poolCandidates()` filtered to
  the domain. The preview draws a deterministic sample.

## Validation (existing checklist, "Blueprint domains" step)

- **Blocking:**
  - required count not met;
  - duplicates;
  - foreign, unapproved or archived questions;
  - unmapped or ambiguous attached questions;
  - an item whose stored domain disagrees with its mapping;
  - an item in a section of another domain;
  - manual items in a randomized domain;
  - invalid pools (no bank, draw ≠ required, difficulty split ≠ draw, not enough candidates of a difficulty).
- **Warnings:**
  - shortages (fewer approved questions than required);
  - domain counts not adding up to the mock total;
  - question-type restrictions that no candidate satisfies.

## Preview

The examination preview adds a *blueprint coverage* panel:
- certification, provider and blueprint version;
- duration and required count;
- coverage %;
- per domain: weight, required, attached, source (selected banks or randomized pool banks) and missing;
- all bank sources;
- missing requirements.

## Tests

`npm run validate:workflows` has two M3 checks. The first covers:
- distribution 5/5/4/4/2 for a 20-question CCNA mock;
- rule mapping with no unrelated assignment;
- manual attachment pinned to the approved version;
- refusals (other domain, duplicate, draft, rejected, archived, other org);
- reported duplicates, incompatible and unmapped items, and unmet counts;
- individual mapping;
- a randomized pool per domain;
- an override warning;
- items following their domains into domain-based practice;
- question records left unmodified.

The second check confirms that custom examinations keep the existing behaviour.

## Demo data note

Northwind's seed questions are cloud-security content, so CCNA domains show realistic shortages. The demo uses
Academy mapping (for example *Network security* → 4.0). No questions were authored for the blueprint, as the
milestone rule requires.
