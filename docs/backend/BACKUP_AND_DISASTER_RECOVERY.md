# Backup and Disaster Recovery — Proposed Policy (Milestone 15 Part D)

**Status: PROPOSED, PENDING APPROVAL.** Nothing in this document has been
implemented or agreed as a commitment — per this project's own standing
rule (established repeatedly across this milestone: RPO/RTO, framework
version choices, and anything else that commits to an operational
guarantee is proposed for the user's explicit approval, never invented as
settled policy). No backup infrastructure was provisioned as part of this
milestone; this is a policy document only.

## 1. What needs protecting

- **PostgreSQL** — the system of record for every tenant's data. Losing it
  is unrecoverable without a backup; this is the dominant concern.
- **Redis** — BullMQ job state and the rate-limiter's counters. Losing it
  loses in-flight jobs (a webhook delivery not yet attempted, a bulk-import
  row not yet processed) and resets rate limits; it is not a system of
  record for anything that can't be recreated or re-triggered.
- **Object storage (S3-compatible)** — uploaded files (academy verification
  documents, question media, branding assets). A system of record; losing
  it loses user-uploaded content that cannot be regenerated.
- **Application code/config** — already protected by git + the deployment
  pipeline; not a backup concern in the traditional sense.

## 2. Proposed targets

| | Proposed RPO | Proposed RTO | Rationale |
|---|---|---|---|
| PostgreSQL | 24 hours (daily full backup) or as low as a few minutes with WAL archiving/continuous backup enabled | 4 hours | A once-daily backup is the minimum defensible baseline for a system handling payments/certifications; WAL archiving is a cheap upgrade from "daily" to "near-continuous" if the hosting Postgres (RDS, Cloud SQL, self-managed with `pgbackrest`/`wal-g`) supports it, which is worth doing in any real production deployment, not just here |
| Redis | None required — treat as a cache/queue, not a system of record. A restart that loses Redis state is a availability/retry event, not a data-loss event, **provided** every queue consumer is already built to be safely re-triggerable (true today: every processor in this codebase is idempotent-by-design via its own `pending`/`processing`/`delivered` status columns, not by relying on the queue alone) | Minutes (just restart) | Consistent with BullMQ's own operating model |
| Object storage | Provider-native replication/versioning (S3 cross-region replication or equivalent) rather than a separate backup job | Provider-dependent, typically minutes | Most S3-compatible providers already offer this as a configuration flag, not a custom pipeline |

**These numbers are starting proposals, not research into this specific
deployment's actual risk tolerance or budget** — the right RPO/RTO depends
on facts only the user has (contractual SLAs with academies/corporates, the
actual hosting provider's own backup capabilities, acceptable cost). This
document proposes a defensible, conservative baseline so the question has a
concrete starting point, not a blank page.

## 3. Backup mechanism (proposed, not implemented)

1. **Daily automated `pg_dump`** (or the hosting provider's managed
   snapshot feature, if available — prefer that over a hand-rolled
   `pg_dump` cron job wherever the hosting choice allows it) to a
   separate, versioned storage location from the database itself.
2. **Retention**: a conservative default of 30 daily backups + 12 monthly
   backups, prunable once the user confirms actual compliance/contractual
   retention requirements (this system handles certification records,
   which may have a legal retention period the user's own compliance team
   should confirm — not something this document can decide).
3. **Restore runbook** (to write once a hosting decision is made): restore
   the chosen backup to a fresh instance, run `npx prisma migrate deploy`
   to confirm the schema version matches `prisma/migrations/`, run the
   existing smoke-test suite (`npm run test:e2e` against the restored
   instance with real credentials) before cutting traffic over — the exact
   same verification discipline this entire milestone's own work was held
   to.
4. **Periodic restore drills** — a backup that has never been restored is
   not a verified backup. Recommend at minimum a quarterly test restore to
   a scratch environment.

## 4. What this milestone did NOT do

No backup job, cron schedule, cloud provider configuration, or restore
script was created. This is a documentation-only deliverable per the
brief's own instruction to "propose RPO/RTO for approval, never invent
agreed values" — implementing a real backup pipeline requires a hosting
decision (which provider, which region, which compliance regime) that is
the user's to make, not this session's to assume.
