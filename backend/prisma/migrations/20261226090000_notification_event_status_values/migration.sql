-- Milestone 15 Part A — additive enum extension, isolated in its own
-- migration/transaction (PostgreSQL cannot use a newly added enum value in
-- the same transaction it was added in), the same precedent
-- `20261225112703_enrollment_source_purchase` established for Milestone 12.
ALTER TYPE "notification_event_status" ADD VALUE 'processing';
ALTER TYPE "notification_event_status" ADD VALUE 'delivered';
ALTER TYPE "notification_event_status" ADD VALUE 'cancelled';
