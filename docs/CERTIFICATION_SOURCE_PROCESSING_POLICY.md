# Certification Source Processing Policy

Effective 2026-12-29 (Phase 0, Task 0.12). Enforced by `backend/src/modules/ai/certification-source-policy.service.ts`.

**All certification sources are processed by hand.** No AI provider may read, extract from or research a certification authority's material, because no permission to do so is on record for any authority.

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

## What it does

- Starting, retrying or regenerating research, and blueprint analysis, are refused with a 409 and the reason. No job, quota or provider call is used.
- A job that was already queued is checked again by the worker and never reaches a provider.
- The template screen shows the reason next to the unavailable button.
- Uploading a source is still allowed. Its type (official, customer provided, platform reference, other or not verified) must be chosen; nothing is marked official by default. Uploading does not give permission to process it.

## Changing an entry

1. Record the authority's written permission: what it covers, who gave it, the date and any end date. Add it to the table above.
2. Change that authority's entry in `AUTHORITY_SOURCE_POLICIES`, with the reason, in the same reviewed change. There is no setting or screen that does this.
3. Update the test "every certification authority is listed, and all are manual".

This records how the platform behaves. It is not legal advice about any authority's terms.
