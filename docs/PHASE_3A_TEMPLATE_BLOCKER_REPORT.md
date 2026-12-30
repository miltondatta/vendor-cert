# Phase 3A blocker report: official templates in examinations

Date: 2026-12-30

## What is blocked

Brief section 5 (Task 2) and every point that depends on it: choosing an official template, showing its exact version, storing the source template and version ids, and keeping a snapshot of it.

## Why

- The Phase 2 migration `20270103090000` is not applied to `vendor_cert`. The table `certification_template_versions` does not exist there, so an examination cannot refer to a template version.
- The brief forbids building against the missing tables, creating duplicates of them, or running the migration without approval.

## What the application does meanwhile

- The creation form says that templates cannot be linked yet. It offers no control that would not work.
- The settings are described as the Academy's own, not as official requirements.
- The "Official Templates" page stays in the menu. Until the migration is applied, it shows its error state on `vendor_cert`.
- No column, table or setting was prepared for the link.

## What is needed

1. Done on 2026-12-30: the lock migration `20270104090000` was applied to `vendor_cert_test` and tested.
2. Back up `vendor_cert`, then apply the Phase 2 migration and the lock migration there with `prisma migrate deploy`.
3. Have the official templates published by the people who may do so. There are not enough of them yet, and the `Template Publisher` role is not in the database or confirmed in Keycloak.

## Work that follows

| Part | Work |
|---|---|
| Schema | New nullable columns on `examination_versions` for the template version id and the snapshot, with a foreign key to the exact version. A separate migration, reviewed on its own |
| Backend | List only published versions; copy known values and leave unknown ones empty; store ids and snapshot when the draft is created; include them in the content lock |
| Frontend | Template choice in the creation form, unknown values shown as unknown, source shown on the overview |
| Tests | Exact version kept after a newer one is published; snapshot unchanged; unpublished versions refused |
