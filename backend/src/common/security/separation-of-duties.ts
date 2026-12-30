import { ConflictException, ForbiddenException } from '@nestjs/common';

/**
 * Who may review or publish work, decided by identity rather than role. No
 * role is exempt, Super Admin included: when too few people are available the
 * step stays blocked.
 */

/** A reviewer must not have prepared any part of what is reviewed. */
export function assertIndependentReviewer(
  actorUserId: string,
  preparedByUserIds: Iterable<string>,
  message = 'An author may not review their own submission.',
): void {
  if (new Set(preparedByUserIds).has(actorUserId)) throw new ForbiddenException(message);
}

/**
 * Official template publication takes three different people: author, verifier
 * and publisher. The caller must hold `certification.template.publish` as
 * well; this only checks who they are.
 */
export function assertMayPublishOfficialTemplate(params: {
  actorUserId: string;
  preparedByUserIds: Iterable<string>;
  verifiedByUserId: string | null;
}): void {
  const { actorUserId, verifiedByUserId } = params;
  const preparedBy = new Set(params.preparedByUserIds);
  if (preparedBy.size === 0) {
    throw new ConflictException('The author of this version is not recorded.');
  }
  if (!verifiedByUserId) {
    throw new ConflictException('This version has not been verified.');
  }
  if (preparedBy.has(verifiedByUserId)) {
    throw new ConflictException('This version was verified by its own author.');
  }
  assertIndependentReviewer(
    actorUserId,
    preparedBy,
    'The author of a version may not publish it. Another publisher must do this.',
  );
  if (actorUserId === verifiedByUserId) {
    throw new ForbiddenException(
      'The verifier of a version may not publish it. Another publisher must do this.',
    );
  }
}

interface VersionLink {
  id: string;
  previousVersionId: string | null;
  authorId: string;
  status: string;
}

const REVIEWED = new Set(['approved', 'published', 'superseded']);

/**
 * The versions whose content nobody else has approved yet: `versionId`, and
 * those it was copied from, back to the last one that passed review. Without
 * the copied ones, an author could have a colleague clone their version and
 * then approve it.
 */
export function unreviewedVersions<T extends VersionLink>(versions: T[], versionId: string): T[] {
  const byId = new Map(versions.map((version) => [version.id, version]));
  const found = new Set<T>();
  let version = byId.get(versionId);
  while (version && !found.has(version)) {
    found.add(version);
    const previous = version.previousVersionId ? byId.get(version.previousVersionId) : undefined;
    version = previous && !REVIEWED.has(previous.status) ? previous : undefined;
  }
  return [...found];
}

/** The authors of those versions. */
export function unreviewedAuthors(versions: VersionLink[], versionId: string): Set<string> {
  return new Set(unreviewedVersions(versions, versionId).map((version) => version.authorId));
}
