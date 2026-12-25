# Backend Documentation Index

Backend Milestone 01 — Existing Codebase Audit and Backend Architecture, **refined and finalized** with six binding owner decisions (Corporate as a required first-class domain, Academy identity consolidation, five-role platform RBAC, deferred subscription/billing policy, AI Discovery scaffolding only, and the `academyId`/`academy_id` naming convention). A read-only, documentation-only milestone: no application source was changed, no backend was implemented.

Backend Milestone 02 — Backend Foundation and Development Environment, **complete and approved**. The first milestone that actually writes code: a new `backend/` NestJS service (modular monolith, per `BACKEND_ARCHITECTURE.md`), connected to and verified live against the project's real shared PostgreSQL/Redis infrastructure, with logging, health/readiness, Swagger, Docker, a Vitest/Supertest test suite and a scoped CI workflow — still no business-domain logic or database tables. Start with `MILESTONE_02_REPORT.md` for what was built and verified, or `MILESTONE_01_REPORT.md` for the architecture it builds on.

| Document | Purpose |
|---|---|
| [MILESTONE_02_REPORT.md](MILESTONE_02_REPORT.md) | Milestone 02 (Backend Foundation): what was implemented, how live PostgreSQL/Redis/BullMQ connectivity was verified, test/build results, known issues, and the acceptance checklist. Read this first for the current state of the code. |
| [MILESTONE_02_PROGRESS.md](MILESTONE_02_PROGRESS.md) | Milestone 02's task-by-task completion log, the verification run's exact results, and the resume point (Milestone 03, pending approval). |
| [MILESTONE_01_REPORT.md](MILESTONE_01_REPORT.md) | Executive summary of Milestone 01: findings, decisions incorporated, architectural/DB changes made, open questions, acceptance checklist, and the readiness verdict for Milestone 02. |
| [MILESTONE_01_ARCHITECTURE_DECISIONS.md](MILESTONE_01_ARCHITECTURE_DECISIONS.md) | The six owner decisions that drove this refinement pass, verbatim, with implications and the deferred items each one explicitly postpones. |
| [BACKEND_CODEBASE_AUDIT.md](BACKEND_CODEBASE_AUDIT.md) | What actually exists today: stack, every frontend module and its real implementation status, what's mock vs. real logic, and the original audit findings (preserved as evidence; see the decisions doc for what has since been resolved). |
| [BACKEND_ARCHITECTURE.md](BACKEND_ARCHITECTURE.md) | The proposed backend stack (modular monolith, NestJS, PostgreSQL/Prisma, Redis, S3, BullMQ), the AI provider abstraction boundary, and alternatives considered. |
| [DATABASE_DESIGN.md](DATABASE_DESIGN.md) | Every proposed table: purpose, keys, columns, tenant ownership, soft-delete and audit requirements, grouped by business domain — including the unified certification model, shared subscription engine, Corporate tables, and the multi-tenant connection-pooling enforcement section. |
| [DATABASE_ERD.md](DATABASE_ERD.md) | The same schema as three Mermaid entity-relationship diagrams (Identity/Governance/Academy/Certification/Questions; Examinations/Attempts; Commercial/Reporting/Corporate — Corporate drawn as required, not pending). |
| [API_SPECIFICATION.md](API_SPECIFICATION.md) | The 21-section REST API design (`/api/v1`), now including the required Corporate endpoint group and the active-context resolution pattern. Design only — nothing here is implemented. |
| [BUSINESS_LOGIC.md](BUSINESS_LOGIC.md) | Every mandatory business rule from the brief, translated into enforceable logic, including corporate-as-candidate identity, legacy-id migration, and webhook idempotency. |
| [RBAC_DESIGN.md](RBAC_DESIGN.md) | Role hierarchy (five platform roles, academy, candidate, nine corporate roles), the full permission catalogue, multi-tenant-context resolution, and the multi-layer tenant-isolation enforcement pattern. |
| [WORKFLOW_DESIGN.md](WORKFLOW_DESIGN.md) | Mermaid flowcharts for ten end-to-end business workflows (A–J), including the required Corporate bulk-purchase/assignment flow and the AI Discovery job lifecycle with retry. |
| [FRONTEND_BACKEND_MAPPING.md](FRONTEND_BACKEND_MAPPING.md) | The matrix: every frontend screen → the backend service, API, database entities and existing mock data it needs, with an integration priority — Corporate reclassified from pending to required. |
| [SECURITY_REQUIREMENTS.md](SECURITY_REQUIREMENTS.md) | Security and non-functional requirements across 23 areas, the connection-pool tenant-leakage mitigation, webhook idempotency, and the required tenant-isolation test matrix (equal rigor for Academy and Corporate). |
| [BACKEND_MILESTONE_PLAN.md](BACKEND_MILESTONE_PLAN.md) | The 15-milestone implementation roadmap (M01, this milestone, through M15), with Corporate (M14) now required rather than conditional and its RBAC/identity foundation seeded in M03. |

## Relationship to the `backend/` code

Starting with Milestone 02, this folder documents a real, running service: `../../backend/`. See
`../../backend/README.md` for how to run it; see `MILESTONE_02_REPORT.md` above for what it does
and does not do yet.

## Relationship to existing `docs/`

This folder is additive. It does not replace or contradict the frontend-era documents in `docs/` (`DATA_ARCHITECTURE.md`, `BUSINESS_WORKFLOWS.md`, `CERTIFICATION_BLUEPRINT_ARCHITECTURE.md`, `MILESTONE_8_FINAL_INTEGRATION_REPORT.md`, and the rest of the 15-milestone frontend program) — those remain the authoritative record of what the frontend prototype does and were the primary source material for everything in this folder. Where this folder's documents cite a frontend behavior, they cite the specific document and section rather than restating it.
