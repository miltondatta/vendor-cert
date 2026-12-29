import type { Prisma } from '@prisma/client';

/**
 * Reads a discovery request with its versions (newest first) and sources, and
 * holds it until the transaction ends. Every change of a request goes through
 * this, so two of them can never act on the same state. Needs an
 * `AdminPrismaService` transaction, which row-level security does not limit:
 * `academyId` is therefore part of the lookup (null: platform-owned).
 */
export async function lockDiscoveryRequest(
  tx: Prisma.TransactionClient,
  { id, academyId }: { id: string; academyId: string | null },
) {
  await tx.$queryRaw`SELECT id FROM blueprint_discovery_requests WHERE id = ${id} FOR UPDATE`;
  return tx.blueprintDiscoveryRequest.findFirst({
    where: { id, academyId },
    include: { sources: true, versions: { orderBy: { versionNumber: 'desc' } } },
  });
}

export type LockedDiscoveryRequest = NonNullable<Awaited<ReturnType<typeof lockDiscoveryRequest>>>;
