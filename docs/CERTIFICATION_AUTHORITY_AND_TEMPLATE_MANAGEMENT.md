# Certification Authority and Template Management

A guide to the Platform Admin "Certification Management" section (`src/features/admin/blueprints/`) as it is today: four real, backend-wired pages, no demo data, no mock state. See [`CERTIFICATION_REFERENCE_DATA_DATABASE_DESIGN.md`](./CERTIFICATION_REFERENCE_DATA_DATABASE_DESIGN.md) for the schema behind these screens and [`CERTIFICATION_REFERENCE_DATA_RESTORE_REPORT.md`](./CERTIFICATION_REFERENCE_DATA_RESTORE_REPORT.md) for how the current data got there.

## Where it lives

Sidebar group **Certification Management**, four sections, each its own route under `AdminWorkspace.tsx`'s `ext` route family:

| Sidebar item | Section id | File |
|---|---|---|
| Certification Authorities | `bp-authorities` | `authorities.tsx` |
| Certifications | `bp-catalog` | `catalogue.tsx` |
| Examination Templates | `bp-templates` | `templates.tsx` |
| Research Workspace | `bp-discovery` | `discovery.tsx` |

`BlueprintModule.tsx` is the thin router between them; `kit.tsx` holds the shared navigation helper (`useBpNav`) and status-badge vocabulary. There is no provider or shared context any more — each page fetches its own data directly, the same pattern as `src/features/admin/core/users.tsx` and `orgs.tsx`.

## Certification Authorities

**List** (`GET /certification-authorities`): search by name/code, filter by status. **Detail**: the authority's own certifications, full field set (type, country, contact info, official website), **Edit**, and **Activate/Deactivate**.

Deactivating an authority does not touch its certifications or their templates — it only blocks new examination work against them until reactivated.

## Certifications

**List** (`GET /platform-admin/certifications`): search, filter by authority and status. **Detail**: authority link, category/level/credential-type/validity fields, official links, audit history, and a direct link into its examination template (if one exists) or a **Research** shortcut if not. Actions: **Edit**, **Activate/Deactivate**, **Archive** (terminal — an archived certification cannot be reactivated through the UI or the API).

## Examination Templates

This is the AI Blueprint Discovery request/version history for a certification — not a live exam. KPI tiles at the top (Total / Draft / Research result / Under review / Approved / Archived) double as quick filters.

**Detail page** shows, for the selected request:
- Every version, newest first, with its own status and weighting-completeness, and the action(s) valid for its current state:
  - `generated` → **Submit for review**
  - `under_review` → **Reject** or **Approve**
  - `approved` → **Archive**
- The selected version's domains: each with its weight (with a provenance badge — Human-verified / AI-matched, not reviewed / Platform-derived / Unverified / Not researched, matching exactly how certain the underlying data is), description, and topic list.
- Source documents uploaded so far, with an **Upload source** control (multipart upload to the real endpoint), and a **Start research** action once at least one source is present and the request is still in `draft`.

Approve/Reject/Archive are real, permanent workflow transitions on the live database — there is no "undo" for an approval short of archiving it. Type a review note before confirming one; it is written to the permanent audit log.

## Research Workspace

The entry point for starting new research: certifications that already have a request waiting on source documents, certifications that have none yet, and a **Research a certification** flow that creates the request (`POST /platform-admin/ai/blueprint-discovery`) and hands off straight to its detail page to begin uploading sources.

## API surface this relies on

All pre-existing, none added by this work except one:

| Method & path | Used by |
|---|---|
| `GET/POST /certification-authorities`, `GET /:id`, `GET /:id/certifications`, `PATCH /:id`, `POST /:id/{activate,deactivate}` | Authorities pages |
| `GET/POST /platform-admin/certifications`, `GET /:id`, `GET /:id/history`, `PATCH /:id`, `POST /:id/{activate,deactivate,archive}` | Certifications pages |
| `GET /certification-categories` | Certification create/edit dialog's category picker |
| `GET/POST /platform-admin/ai/blueprint-discovery`, `GET /:requestId`, `POST /:requestId/sources` (multipart), `POST /:requestId/start`, `POST /:requestId/versions/:versionId/submit-for-review`, `POST /:requestId/versions/:versionId/review` | Templates and Research Workspace pages |
| `POST /platform-admin/ai/blueprint-discovery/:requestId/versions/:versionId/archive` | **Added in this work** — `PlatformBlueprintDiscoveryController` had every other lifecycle route but was missing the archive one that its Academy-scoped counterpart (`BlueprintDiscoveryController`) already had; both call the same underlying `BlueprintDiscoveryService.archiveVersion`, so this closes a real, narrow gap rather than adding new logic. |

## What is deliberately out of scope here

The Vendor/Academy workspace's own certification and exam-creation flow (`src/features/vendor/examinations/`) still runs on the original demo `Certification`/`CertificationBlueprint` types and `src/data/seed/certifications/*` arrays — untouched by this work. It depends on a real Academy existing to be meaningfully exercised against the real backend, which this environment does not yet have; rewriting it was out of scope per the task's own instruction not to modify unrelated application modules. When a real Academy exists, the same real-backend pattern used here (direct `apiGet`/`apiPost`/`apiPatch` calls, `useRealAuth()` for the access token, no shared demo context) is the template to follow there too.
