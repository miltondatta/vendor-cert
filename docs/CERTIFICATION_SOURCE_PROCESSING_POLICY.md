# Certification Source Processing Policy

Effective 2026-12-29 (Phase 0, Task 0.12). Reconciled 2026-12-29 (Phase 1, Task 1.3): enforcement now reads
`authority_source_policies` (`backend/src/modules/platform-governance/authority-source-policies.service.ts`)
through `backend/src/modules/ai/certification-source-policy.service.ts`, not a hardcoded list.

**All certification sources are processed by hand by default.** No AI provider may read, extract from or
research a certification authority's material unless that authority has an explicit, audited policy row
saying otherwise — and today, none has one.

| Authority | Code | Processing | Permission on record |
|---|---|---|---|
| Project Management Institute | `PMI` | Manual only | None |
| Cisco | `CISCO` | Manual only | None |
| Amazon Web Services | `AWS` | Manual only | None |
| Microsoft | `MICROSOFT` | Manual only | None |
| ISACA | `ISACA` | Manual only | None |
| CompTIA | `COMPTIA` | Manual only | None |
| PeopleCert | `PEOPLECERT` | Manual only | None |
| ISC2 | `ISC2` | Manual only | None |
| EC-Council | `EC-COUNCIL` | Manual only | None |
| Any other authority, or an Academy certification without one | – | Manual only | None |

This table is a record of the current state, not the mechanism: it is no longer what decides the
behaviour (see "Changing an entry" below). All nine rows above, and every other authority, currently have
no `authority_source_policies` row at all, so all fall through to the same manual-only/AI-disabled default.

## What it does

- Starting, retrying or regenerating research, and blueprint analysis, are refused with a 409 and the reason. No job, quota or provider call is used.
- A job that was already queued is checked again by the worker and never reaches a provider.
- The template screen shows the reason next to the unavailable button.
- Uploading a source is still allowed. Its type (official, customer provided, platform reference, other or not verified) must be chosen; nothing is marked official by default. Uploading does not give permission to process it.
- A row with no explicit `aiExtractionMode` is never read as permission — only `allowed` or `with_permission` lets automated extraction proceed; `not_allowed` and "no row at all" behave identically.

## Changing an entry

1. Record the authority's written permission: what it covers, who gave it, the date and any end date.
2. Enter it as that authority's source policy through `PUT /platform-admin/certification-authorities/:authorityId/source-policy` (`authority.manage`), or the "Source policy" panel on its admin detail page. This requires no code change or deployment — the change is a database row, and it is audited (`authority_source_policy.create`/`.update`, with the previous values).
3. Update this table to match, as a record of what was granted — it is documentation now, not configuration.

There is deliberately no bulk "trust this authority" switch and no way to set a policy without identifying
which authority it is for; a missing authority id is treated as "no authority," which is still manual-only.

This records how the platform behaves. It is not legal advice about any authority's terms.
