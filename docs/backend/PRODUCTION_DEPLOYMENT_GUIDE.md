# Production Deployment Guide

Written against the actual, working `Dockerfile`/`package.json`/
`.env.example` as they stand after Milestone 15 Part D's fixes. Every
command below is the exact one this project's own CI (`.github/workflows/
backend-ci.yml`) and this session's own live verification runs actually
used — nothing here is aspirational.

## 1. Two runtime processes, one image

`Dockerfile` builds a single image with two targets:

- **`api`** (default): `CMD ["node", "dist/main.js"]`, exposes `3001`, has a
  `HEALTHCHECK` against `GET /api/v1/health`.
- **`worker`**: `CMD ["node", "dist/worker.js"]`, no exposed port — it only
  consumes BullMQ jobs from Redis.

Both run from the same compiled `dist/`; nothing in the build differs
between them beyond the entrypoint. Run at least one of each in production;
the worker can scale independently of the API (more workers if queues back
up, without adding API capacity).

**Fixed in Milestone 15 Part D:** before this milestone, `tsconfig.build.json`
still compiled `prisma/**/*.ts` and `scripts/**/*.ts` alongside `src/**/*.ts`
(both run only via `ts-node` directly, never from `dist/`), which pushed
`tsc`'s inferred `rootDir` up to the project root and produced
`dist/src/main.js`/`dist/src/worker.js` instead of the flat paths the
`Dockerfile`/`package.json` scripts expect. `tsconfig.build.json` now
excludes both directories; `rm -rf dist && npm run build` produces
`dist/main.js`/`dist/worker.js` directly, and both were smoke-booted
against a real database/Redis to confirm.

## 2. One-time setup, in order, against a fresh database

```bash
npm ci
npx prisma generate
npx prisma migrate deploy          # applies every migration in prisma/migrations/, in order
npm run db:bootstrap-roles -- --write-env   # creates app_user/app_admin Postgres roles, writes APP_DATABASE_URL/APP_ADMIN_DATABASE_URL
npm run db:seed                    # seeds the permissions/roles catalogue (currently 86 permissions)
npm run db:bootstrap-super-admin   # creates the first platform Super Admin — interactive, run once
```

`migrate deploy`, never `migrate dev` or `db push`, in any environment past
a developer's own machine — `migrate dev` can prompt to reset the database
and is never safe to run unattended against real data.

## 3. Required environment (`.env.example` is the authoritative list)

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Schema-owner connection, migrations/seeding only |
| `APP_DATABASE_URL` / `APP_ADMIN_DATABASE_URL` | The two RLS-aware runtime roles (Milestone 03) |
| `KEYCLOAK_URL`/`_REALM`/`_CLIENT_ID`/`_CLIENT_SECRET` | JWT issuer for `AuthGuard` |
| `REDIS_HOST`/`_PORT`/`_PASSWORD` | BullMQ (both processes) + the shared rate-limiter store |
| `S3_ENDPOINT`/`_ACCESS_KEY`/`_SECRET_KEY`/`_BUCKET`/`_REGION`/`_FORCE_PATH_STYLE` | Object storage, pre-signed URLs only |
| `SMTP_HOST`/`_PORT`/`_USER`/`_PASSWORD`/`_FROM` | Real outbound email (Milestone 15 Part A) |
| `AI_PROVIDER` and the per-task `AI_MODEL_*` vars | Left unset in every environment so far — defaults to the deterministic `SimulatedAiProvider`, no live LLM call, no credential of any kind. Setting a real provider needs a matching adapter and already-approved credentials; not done in this repository. |
| `CORS_ORIGIN`, `LOG_LEVEL`, `PORT`, `API_PREFIX`, `NODE_ENV` | Standard process config |

Never commit real secrets to `.env` or `.env.example` — the repository's own
rule, honored throughout all 15 milestones.

## 4. Health, readiness, metrics (Milestone 15 Part D added metrics)

- `GET /api/v1/health` — liveness. Never checks a dependency; an
  orchestrator should restart the process only if this fails.
- `GET /api/v1/ready` — readiness. Checks real PostgreSQL + Redis
  connectivity; an orchestrator should hold back traffic (not restart) if
  this fails during a dependency outage.
- `GET /api/v1/metrics` — Prometheus exposition format (`prom-client`
  default process/event-loop metrics). Public like the two above — **in a
  deployment with a network perimeter, restrict this path at the reverse
  proxy/firewall to the monitoring network**; this repository has no
  topology of its own to encode that restriction into.

## 5. CI/CD (`.github/workflows/backend-ci.yml`, reviewed in Milestone 15 Part D)

Runs on every push/PR touching `backend/**`, scoped so it never blocks
frontend-only changes: format check → lint → typecheck → `prisma generate`
→ `prisma migrate deploy` (against an ephemeral `postgres:16-alpine` service
container) → bootstrap roles → seed → unit+integration tests → e2e tests →
production build. Already solid; the one concrete finding from this
milestone's review is that it has no `npm audit` step — see
`FINAL_TESTING_AND_QUALITY_REPORT.md` for why that's a reasonable gap to
leave as informational-only for now (every flagged vulnerability is in
dev/build tooling, not a runtime dependency) and a suggestion to add it as
a non-blocking step if the team wants continuous visibility.

## 6. Monitoring and alerting — what exists vs. what's deferred

- **Exists**: structured logging (`pino`), health/readiness endpoints, the
  new `/metrics` endpoint, audit logging for state-changing actions.
- **Deliberately not added**: a real Sentry/error-tracking integration or a
  real OpenTelemetry exporter — both would require inventing credentials/
  endpoints this repository's `.env` has no real value for. Documented here
  as a deferred, approval-needed decision, not an oversight.

## 7. Backup and disaster recovery

See the dedicated `BACKUP_AND_DISASTER_RECOVERY.md` for the proposed (not
yet agreed) RPO/RTO targets and backup strategy — proposed for the user's
explicit approval, never invented as settled policy, per this project's own
standing rule for anything that commits to an operational guarantee.
