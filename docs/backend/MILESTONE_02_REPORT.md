# Milestone 02 Report — Backend Foundation and Development Environment

Status: **complete and approved** by the user (2026-12-25), uncommitted. This milestone built the
NestJS project structure, bootstrap, infrastructure connectivity, logging, testing foundation and
CI described in the brief — no business-domain logic, no domain database tables, no frontend
change.

## 1. Implementation summary

A new, additive `backend/` service (sibling to the existing frontend, per
`BACKEND_ARCHITECTURE.md` §1/§13) was created and verified end-to-end against the project's real
shared development infrastructure:

- **Framework:** NestJS 10 + TypeScript (strict mode: `strict`, `noUncheckedIndexedAccess`,
  `noUnusedLocals`/`Parameters`, etc. — see `backend/tsconfig.json`).
- **API bootstrap** (`src/main.ts`): global prefix `/api/v1`, Helmet security headers,
  configurable CORS, a global `ValidationPipe` (whitelist + transform), a global exception filter
  producing a single standard error shape, a global response interceptor producing a single
  standard success shape, Swagger at `/api/v1/docs`, graceful shutdown hooks (`enableShutdownHooks`).
- **Worker bootstrap** (`src/worker.ts`): a separate process/entrypoint that only consumes BullMQ
  jobs — deliberately kept out of the API process so a processing spike can't starve HTTP request
  handling (`BACKEND_ARCHITECTURE.md` §12).
- **12 domain module placeholders** (`src/modules/*`): identity, platform-governance, academies,
  questions, examinations, candidates, commerce, finance, subscriptions, corporate,
  notifications, audit — each an empty `@Module({})` class with a comment pointing at
  `BACKEND_MILESTONE_PLAN.md` for the milestone that implements it. No controllers, services or
  domain Prisma models exist in any of them yet, by design.
- **Request correlation id:** implemented via `pino-http`'s own `genReqId` (reads an incoming
  `X-Request-Id` header or generates one, sets the response header, and is the single source
  every log line, the success envelope and the error envelope all read — no separate
  middleware duplicating that id, so there is no risk of two different ids disagreeing).
- **Standard response conventions:** every response is
  `{ success, data | error, meta: { requestId, timestamp } }` (`src/common/dto/api-response.dto.ts`,
  `src/common/interceptors/response.interceptor.ts`, `src/common/filters/all-exceptions.filter.ts`).
  Verified live (see §4) including the 404 case.
- **Environment validation** (`src/common/config/env.validation.ts`): a `class-validator` schema
  that fails application bootstrap immediately with a specific, readable error if `DATABASE_URL`,
  `REDIS_HOST` or `REDIS_PORT` are missing/malformed, rather than failing later and opaquely at
  first use. (This caught a real bug during this milestone's own build — see §7, item 1.)
- **Logging** (`src/common/logger/logger.module.ts`): `nestjs-pino`, JSON lines in production,
  pretty-printed outside it, with redaction of `authorization`, `cookie`, `password`, `secret`,
  `clientSecret`, `accessToken`/`refreshToken` fields wherever they appear.
- **Prisma** (`prisma/schema.prisma`, `src/prisma/*`): connected to PostgreSQL via `PrismaService`
  (Nest lifecycle-managed connect/disconnect); schema holds exactly one throwaway table,
  `_backend_foundation_check`, to prove the toolchain — explicitly documented as dropped in M03.
- **Redis / BullMQ** (`src/queue/*`): `QueueModule` (producer, API process) and
  `QueueWorkerModule` (consumer, worker process only) are separate Nest modules on purpose, so the
  "no Worker in the API process" rule above is structural, not just a convention. A diagnostics-
  only `demo` queue with `POST /api/v1/_internal/demo-queue/jobs` (enqueue) and
  `GET /api/v1/_internal/demo-queue/health` (depth/pause state) exists purely to prove the whole
  path; it is explicitly not a business endpoint and has no entry in `API_SPECIFICATION.md`.
- **Health** (`src/common/health/*`): `@nestjs/terminus`-based indicators for PostgreSQL (a Prisma
  `SELECT 1`) and Redis (a throwaway `ioredis` connection + `PING`), wired into `/api/v1/ready`;
  `/api/v1/health` deliberately checks nothing (liveness vs. readiness distinction).
- **Docker** (`Dockerfile`, `docker-compose.yml`, `.dockerignore`): one multi-stage Dockerfile with
  `api` and `worker` build targets sharing a built `dist/`; `docker-compose.yml` runs only those
  two containers — no Postgres/Redis container — and documents the `host.docker.internal`
  networking requirement for reaching the host's own PostgreSQL from inside a container (Redis/S3/
  SMTP already point at the LAN address `192.168.1.143` and need no translation).
- **Testing** (`vitest.config.ts`, `vitest.e2e.config.ts`, `test/*`): Vitest (via `unplugin-swc` for
  decorator metadata) + Supertest, split into `unit/` (no external dependencies), `integration/`
  (real PostgreSQL, real Redis, real BullMQ, plus a Testcontainers-based Postgres spec), and `e2e/`
  (a full Nest application boot exercised over HTTP).
- **CI** (`.github/workflows/backend-ci.yml`): scoped to `backend/**` changes only (cannot run for
  or interfere with the frontend, which has no CI workflow of its own to preserve); installs via
  the committed lockfile, then format check → lint → typecheck → Prisma generate/migrate against
  ephemeral service containers → unit+integration tests → e2e tests → production build.
- **Documentation:** `backend/README.md` (architecture, prerequisites, both execution modes,
  database/Redis/worker/testing/docs instructions), this report, `MILESTONE_02_PROGRESS.md`, and
  the `docs/backend/README.md` index entry below.

## 2. Infrastructure connected, and how it was verified

The repository-root `.env` was inspected first (never modified, never printed in full here —
host/port only, per the brief). It specifies PostgreSQL at `localhost:5432`, and Redis/S3/
Keycloak/SMTP at `192.168.1.143` on four different non-default ports. All of it was used as-is;
nothing was replaced with an invented value, and no duplicate PostgreSQL/Redis/etc. instance was
started (Docker Desktop's engine was not even reachable in this session — see §7).

**Important timing note, stated plainly rather than glossed over:** at the start of this session,
direct TCP checks to both `localhost:5432` and `192.168.1.143:6379` failed (connection
refused/timed out), and the local Docker daemon was unreachable too. Partway through the
milestone, both became reachable — most likely something the user or the environment started
outside this session, not anything this work did. Every connectivity claim below was made only
**after** re-confirming reachability at that point, not assumed from the brief's description:

- **PostgreSQL:** `npx prisma migrate deploy` applied the baseline migration to the real
  `vendor_cert` database at `localhost:5432` (output: *"All migrations have been successfully
  applied."*). The running API's `/api/v1/ready` endpoint subsequently reported
  `"postgres": { "status": "up" }`, and `test/integration/postgres.spec.ts` (`SELECT 1`, a count
  query against the real table) passed.
- **Redis:** a direct `ioredis` `PING` returned `PONG`; `/api/v1/ready` reported
  `"redis": { "status": "up" }`; `test/integration/redis.spec.ts` (ping, set/get) passed.
- **BullMQ / queue:** `POST /api/v1/_internal/demo-queue/jobs` enqueued a job against the real
  Redis instance (`waiting: 1`); a separately started worker process (`src/worker.ts`, run with
  `ts-node`, **not** the API process) picked it up and completed it within seconds, visible both
  in the worker's own structured log line and in a follow-up call to
  `GET /api/v1/_internal/demo-queue/health` (`completed: 1, waiting: 0`).
  `test/integration/queue.spec.ts` (an independent Queue/Worker pair, not reusing the NestJS DI
  wiring) also passed.
- **Swagger:** `GET /api/v1/docs` returned `200`.

## 3. Important files created

See `backend/README.md` §"Project structure" for the full tree. The files most relevant to this
milestone's acceptance criteria:

| Area | Files |
|---|---|
| Bootstrap | `src/main.ts`, `src/worker.ts`, `src/app.module.ts` |
| Config/validation | `src/common/config/configuration.ts`, `src/common/config/env.validation.ts` |
| Response conventions | `src/common/dto/api-response.dto.ts`, `src/common/interceptors/response.interceptor.ts`, `src/common/filters/all-exceptions.filter.ts` |
| Health | `src/common/health/health.controller.ts`, `.../prisma-health.indicator.ts`, `.../redis-health.indicator.ts` |
| Logging | `src/common/logger/logger.module.ts` |
| Database | `prisma/schema.prisma`, `prisma/migrations/20261225000000_init/migration.sql`, `src/prisma/prisma.service.ts` |
| Queue | `src/queue/queue.module.ts`, `.../queue-worker.module.ts`, `.../demo.processor.ts`, `.../queue.controller.ts` |
| Domain placeholders | `src/modules/*/*.module.ts` (12) |
| Docker | `Dockerfile`, `docker-compose.yml`, `.dockerignore` |
| Tests | `test/unit/*`, `test/integration/*`, `test/e2e/*`, `vitest.config.ts`, `vitest.e2e.config.ts` |
| CI | `.github/workflows/backend-ci.yml` |
| Docs | `backend/README.md`, this file, `MILESTONE_02_PROGRESS.md` |

## 4. Test and build results

All commands below were run from `backend/` against the real, live infrastructure described in §2
(not mocks, not a CI-only ephemeral database):

| Command | Result |
|---|---|
| `npm run typecheck` | Clean, 0 errors |
| `npm run lint` | Clean, 0 errors / 0 warnings |
| `npm run format:check` | Clean |
| `npm run build` | Succeeds (`nest build`) |
| `npm run test` (unit + integration) | **15 passed, 1 skipped** — the skip is `test/integration/testcontainers-postgres.spec.ts`, which self-skips (`describe.skipIf`) because no Docker daemon was reachable in this session; it is not a failure and runs for real in CI, where Docker is always available |
| `npm run test:e2e` | **6 passed** — app boot, `/health`, `/ready` (both dependencies up), 404 error envelope, `X-Request-Id` propagation, graceful shutdown |

Manual verification beyond the automated suite: started the API (`npm run start:dev`) and the
worker (`npm run worker:dev`) as two separate processes against the real infrastructure, and
exercised `/api/v1/health`, `/api/v1/ready`, `/api/v1/docs`, the demo-queue enqueue/consume/health
cycle, and the standard 404 error envelope with `curl` — all matched the automated test
assertions. All manually started processes were stopped at the end of this session.

## 5. Unresolved issues

1. **Docker daemon unreachable in this session** — `docker compose config` validated the compose
   file, but `docker compose build`/`up` were not actually run. Needs a real run before the
   Docker execution mode is considered proven, not just configured.
2. **43 `npm audit` findings in the dev-dependency tree** (none in a runtime code path this
   milestone exercises with untrusted input) — all require a major-version bump
   (`@nestjs/cli`/`@nestjs/swagger`/`@nestjs/platform-express`/`bullmq`/`testcontainers`) to fix,
   which was deliberately not forced in a foundation milestone. See
   `MILESTONE_02_PROGRESS.md` §"Known issues" for the full breakdown and the recommendation to
   fold this into M15's already-scoped dependency audit.
3. Everything else the brief's acceptance criteria (§15) asks for was verified live, per §4 above.

## 6. Scope compliance confirmation

- No authentication, RBAC, academy/corporate/certification/question/examination/candidate
  management, subscription/payment/commission logic, AI provider integration, or domain database
  migration was implemented — confirmed by inspecting `prisma/schema.prisma` (one non-domain
  table) and every `src/modules/*/*.module.ts` (empty `@Module({})`).
- No frontend file was changed — confirmed via `git status`: the only untracked paths are
  `backend/`, `docs/backend/` (new files only), and `.github/workflows/backend-ci.yml`.
- Nothing was committed, merged or pushed.
- The `.env` file was read but never modified, deleted or printed in full; `.env.example` (root,
  pre-existing) and `backend/.env.example` (new) contain variable names and placeholders only.

## 7. A note on an issue found and fixed during this milestone's own build

Worth recording because it's the kind of thing a later milestone could otherwise reintroduce:
`PORT`, declared in `EnvironmentVariables` as `PORT = 3001;` (inferred type, no explicit
annotation), compiled to a `design:type: Object` decorator-metadata entry — because TypeScript's
`emitDecoratorMetadata` only reflects an *explicit* type annotation, not an inferred one.
`class-transformer`'s `enableImplicitConversion` silently left such a field as the raw string from
`process.env`, so `@IsInt()`/`@Min()`/`@Max()` then failed against the string `"3001"` as if it
were `NaN`. Fixed by annotating every defaulted field explicitly (`PORT: number = 3001`, etc.) —
a general rule worth keeping for any future addition to this class: **a property with a default
value in `EnvironmentVariables` must also have an explicit type annotation**, or implicit
conversion silently stops working for it.

## 8. Final acceptance checklist

| Requirement (brief §15) | Status |
|---|---|
| Backend project initialized per approved architecture | Done |
| Existing `.env` inspected and used as-is | Done |
| PostgreSQL connectivity verified against the existing database | Done — live, §2/§4 |
| Redis connectivity verified against the existing infrastructure | Done — live, §2/§4 |
| No unnecessary duplicate infrastructure provisioned | Confirmed — no Postgres/Redis container exists anywhere in this change |
| API starts successfully | Done — verified live |
| Worker starts successfully | Done — verified live, consumed and completed a real job |
| Health and readiness endpoints work | Done — verified live |
| Swagger documentation accessible | Done — verified live (`200` at `/api/v1/docs`) |
| Docker execution configured, networking documented | Configured and syntax-validated; build/up not run (§5 item 1) |
| Unit and integration tests pass, or failures documented | 15 passed / 1 self-skipped (documented, §4) |
| Production build succeeds | Done |
| Documentation complete | Done (this report, progress file, `backend/README.md`, index update) |
| Frontend files unchanged | Confirmed |
| No business functionality or domain migrations implemented | Confirmed |

## Recommendation

**Milestone 02 is ready for review.** Nothing in its scope depends on resolving the two items in
§5; both are explicitly deferred (Docker daemon access is an environment property of this
session, not a defect in the configuration, and the dependency audit is already M15's job, not
this milestone's). Per standing instruction, Milestone 03 does not start until the user reviews
this report and replies with approval.
