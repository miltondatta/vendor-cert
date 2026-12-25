# Vendor Certification Platform API — Backend

NestJS backend foundation for the Vendor Certification Platform (Milestone 02). This is a
**foundation** milestone: project structure, bootstrap, infrastructure connectivity, logging,
testing and CI — no business domain logic. See `../docs/backend/BACKEND_MILESTONE_PLAN.md` for
what each later milestone (M03 onward) adds, and `../docs/backend/MILESTONE_02_REPORT.md` for
what this milestone verified and how.

## Architecture

Modular monolith (`../docs/backend/BACKEND_ARCHITECTURE.md`): one NestJS service, one deployable
API process plus a separate worker process for BullMQ job consumption, organized into module
folders that mirror the audited frontend's feature areas. The 12 domain modules under
`src/modules/*` are structural placeholders in this milestone — no controllers, services or
Prisma models yet.

## Prerequisites

- Node.js 22+
- A reachable PostgreSQL 16 instance (see "Infrastructure" below)
- A reachable Redis instance
- The repository-root `.env` file, already configured for this project's shared dev
  infrastructure (never commit it — see `.env.example` for the variable list)

## Environment configuration

The app loads environment variables from `backend/.env` first (if present), then falls back to
the repository-root `../.env`. In practice you usually don't need a `backend/.env` at all — the
root `.env` already has everything — unless you want to override something locally (e.g. a
different `PORT`) or you're setting `DOCKER_DATABASE_URL` for Docker execution (see below).

Validation (`src/common/config/env.validation.ts`) fails startup immediately, with a clear error,
if a required variable (`DATABASE_URL`, `REDIS_HOST`, `REDIS_PORT`) is missing or malformed —
on purpose, so a misconfiguration is caught at boot instead of at first use deep in a request.

## Infrastructure connection details (host/port only — see `.env` for credentials)

| Component | Host | Port |
|---|---|---|
| PostgreSQL | `localhost` | `5432` |
| Redis | `192.168.1.143` | `6379` |
| S3-compatible storage | `192.168.1.143` | `8333` |
| Keycloak | `192.168.1.143` | `8080` |
| SMTP (dev mail catcher) | `192.168.1.143` | `1025` |

This milestone connects to PostgreSQL (via Prisma) and Redis (via `ioredis`/BullMQ) only.
Keycloak, S3 and SMTP are documented here because they're already configured in `.env`, but no
code in this milestone uses them yet (identity/auth is M03; file storage and notifications are
later milestones).

## Direct local execution

```bash
cd backend
npm install
npm run prisma:generate
npm run prisma:migrate:deploy   # applies the one baseline migration (see "Database" below)
npm run start:dev               # API, watch mode — http://localhost:3001
```

In a second terminal, run the worker:

```bash
npm run worker:dev
```

## Docker execution

Two containers are built from the same image (`Dockerfile` has `api` and `worker` targets) —
**no PostgreSQL or Redis container is started**; both already run outside Docker (see the table
above), and `docker-compose.yml` connects out to them.

**Networking note:** `localhost` means something different inside a container than on the host.
`REDIS_HOST`/`S3_ENDPOINT`/`SMTP_HOST` already point at the LAN address `192.168.1.143`, so they
work unchanged from inside a container. `DATABASE_URL`, however, points at `localhost:5432` (the
host's own PostgreSQL) — from inside a container that would mean the container itself, not the
host. Before running Docker, add one line to `backend/.env` (untracked):

```
DOCKER_DATABASE_URL=postgresql://<user>:<password>@host.docker.internal:5432/<db>?schema=public
```

(same value as the root `.env`'s `DATABASE_URL`, with `localhost` replaced by
`host.docker.internal`). Then:

```bash
docker compose build
docker compose up
```

`extra_hosts: host.docker.internal:host-gateway` in `docker-compose.yml` makes
`host.docker.internal` resolve on native Linux Docker Engine, where — unlike Docker Desktop on
Windows/macOS — it isn't provided automatically.

## Database (Prisma)

This milestone's schema (`prisma/schema.prisma`) has exactly one table,
`_backend_foundation_check`, which exists only to prove the migration/generation toolchain works
end to end. It is **not** a domain table and is dropped in Milestone 03's first migration, which
introduces the real identity/RBAC schema.

```bash
npm run prisma:generate         # regenerate the Prisma Client after a schema change
npm run prisma:migrate:dev      # create + apply a migration in development
npm run prisma:migrate:deploy   # apply pending migrations (CI/production — never `db push`)
npm run prisma:migrate:diff     # render a migration's SQL without touching any database
npm run prisma:studio           # browse the database
```

## Redis / BullMQ

`QueueModule` (API process) registers the shared Redis connection and one demonstration queue
(`demo`). `QueueWorkerModule` (worker process only — see `src/worker.ts`) is the one place a
BullMQ `Worker` (job consumer) is registered; the API process never also consumes jobs, so a
processing spike can't starve request handling.

Diagnostics-only routes (not a business API — see `src/queue/queue.controller.ts`):

- `POST /api/v1/_internal/demo-queue/jobs` — enqueue a demonstration job
- `GET /api/v1/_internal/demo-queue/health` — queue depth / pause state

## Health and readiness

- `GET /api/v1/health` — liveness only (process is up; never checks dependencies, so a dependency
  outage doesn't make an orchestrator kill a healthy process)
- `GET /api/v1/ready` — readiness (verifies PostgreSQL and Redis connectivity via `@nestjs/terminus`)

## API documentation

Swagger UI: `http://localhost:3001/api/v1/docs` (OpenAPI 3, generated from decorators —
`../docs/backend/API_SPECIFICATION.md` is the human-curated version of the full planned surface;
only the foundation endpoints above are actually implemented yet).

## Testing

```bash
npm run test       # unit + integration (Vitest) — requires live PostgreSQL + Redis
npm run test:e2e   # full-stack Supertest e2e — requires live PostgreSQL + Redis
npm run lint
npm run typecheck
npm run format:check
npm run build
```

`test/integration/*.spec.ts` and `test/e2e/*.e2e-spec.ts` connect to the **real** infrastructure
described above (via `test/setup.ts`, which loads the same `.env` precedence as the app) — nothing
is mocked. `test/integration/testcontainers-postgres.spec.ts` additionally demonstrates spinning up
a disposable PostgreSQL container via Testcontainers; it skips itself (not a failure) when no
Docker daemon is reachable, which is expected in some local/sandboxed environments but not in CI
(`.github/workflows/backend-ci.yml`), where Docker is always available.

## Project structure

```
src/
  main.ts                 API entrypoint
  worker.ts                Worker entrypoint (BullMQ consumer)
  app.module.ts
  common/
    config/                Configuration + env validation
    filters/                Global exception filter (standard error envelope)
    interceptors/           Global response envelope
    health/                 Liveness/readiness + Terminus indicators
    logger/                 Pino structured logging
  prisma/                   PrismaService (Nest lifecycle wrapper)
  queue/                    BullMQ producer (API) / consumer (worker) modules
  modules/                  12 domain module placeholders (identity, platform-governance,
                            academies, questions, examinations, candidates, commerce, finance,
                            subscriptions, corporate, notifications, audit)
test/
  unit/                     Pure logic, no external dependencies
  integration/              Real PostgreSQL/Redis/BullMQ/Testcontainers
  e2e/                      Full Nest app + Supertest
prisma/
  schema.prisma             Baseline-only schema (see "Database" above)
  migrations/
```
