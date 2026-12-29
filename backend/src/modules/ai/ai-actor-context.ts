/** Mirrors `questions/question-banks.service.ts#ActorContext` exactly — an absent `academyId` means a platform-level (no-tenant) actor, routed through `AdminPrismaService` rather than `TenantContextService`. */
export interface AiActorContext {
  actorUserId: string;
  academyId?: string;
  /** Set when an operator runs the operation outside the API; recorded in the audit entry. */
  via?: string;
}
