# Blueprint Verification Policy

Blueprint initiative · Milestone 1 (2026-12-22).

## 1. Rule

Only blueprint versions that a Platform Admin has **verified** and **published** can be selected by Academies.
AI output is a proposal. No value reaches Academies without human verification against an official source.

## 2. Workflow

```
Draft → AI Research Completed → Needs Review → Verified → Published
                    │                  │            │           │
                    └──── Rejected ◀───┴────────────┘     (newer publish) → Superseded
```

| From | To | Who / how | Condition |
|---|---|---|---|
| Draft | AI Research Completed | Discovery service | Research run finished |
| Draft | Needs Review | Admin: *Submit for review* | — |
| AI Research Completed | Needs Review | Admin: *Approve for review* (blueprint or research job) | Approval accepts the draft for checking; it verifies nothing |
| AI Research Completed / Needs Review / Verified | Rejected | Admin: *Reject* | Reason (≥ 10 characters) |
| Needs Review | Draft | Admin: *Return to draft* | — |
| Needs Review | Verified | Admin: *Mark verified* | All blockers cleared (§4) |
| Verified | Needs Review | Admin: *Reopen review* | Reason |
| Verified | Published | Admin: *Publish to Academies* | No validation errors |
| Published | Superseded | Automatic | Another version of the same blueprint is published |
| Rejected | Draft | Admin: *Return to draft* | — |

Every transition is recorded in the version's change history and verification decisions with actor, time and note.

## 3. Field-level actions

| Action | Effect |
|---|---|
| **Verify** | Marks the field human-verified. Not allowed for conflicts, for "Needs verification" fields, or for a known value without evidence. |
| **Correct value or state** | Records a final state (known / unknown / not disclosed / not applicable) or keeps it open (needs verification). A known value requires evidence. Counts as a human decision. |
| **Attach evidence** | Links an existing statement, or adds an official source statement (title, https URL, organization, page/section, statement). |
| **Resolve conflict** | Chooses one candidate with a reason (≥ 10 characters). Both candidates' evidence stay attached. |
| **Reject value** | Marks the value rejected with a reason; the version cannot be verified until it is corrected. |

Platform-derived values (recommended mock question counts) are recalculated from the official weights and total; they
are labelled "Platform-derived" and are not verified.

## 4. Verification blockers

A version can be marked **Verified** only when:

1. its status is *Needs Review*;
2. every reviewable field is human-verified;
3. no field is still *Needs verification*;
4. no source conflict is open;
5. every cited source statement has been reviewed (confirmed or rejected) in *Evidence review*;
6. there are no validation errors: no question content, every known value has non-rejected evidence, numbers are
   numbers, domain weights total 100 % when all are known.

The review screen lists the open blockers; *Mark verified* stays disabled until they are cleared.

## 5. Source review

- Open the official URL, find the page/section and compare the extracted statement.
- *Confirm* (or *Confirm all* for one document) when it matches; *Reject* when it does not. A rejected statement no
  longer supports any field, so fields relying only on it fail validation.
- Prefer the most recent official revision. When editions disagree, resolve the conflict explicitly and say why.

## 6. Indicators

| Indicator | Meaning |
|---|---|
| AI-generated | Proposed by AI Blueprint Discovery |
| Official source | Supported by at least one non-rejected official source statement (×n = number of statements) |
| Human-verified | Verified by a Platform Admin (name and date shown) |
| Unverified | Not yet verified by a Platform Admin |
| Sources conflict | Official sources disagree |
| Platform-derived | Calculated by the platform, not an official figure |

Distinct states are shown as dashed labels: Unknown, Not disclosed, Not applicable, Needs verification
(with any proposed value).

## 7. Versions

- A published version is never edited. *New version* copies values and evidence into a Draft and resets every human
  verification.
- *Version comparison* shows field-by-field differences between any two versions of a blueprint.
- Superseded and rejected versions remain for history and comparison; they are never Academy-selectable.

## 8. What is never accepted

- Values without official source evidence (including "well known" facts or model memory).
- Third-party sources presented as official.
- Exam questions, answer options, answer keys or explanations in a blueprint.
- Passing scores, question counts, durations, breaks, weights or rules that the provider does not state.
