import { Injectable } from '@nestjs/common';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';

/**
 * Brief §5: every number here comes from a real aggregate query against
 * the live tables — no placeholder/seed data, no unbounded queries (the
 * list sections are capped, not a full table scan). Runs through
 * `AdminPrismaService` because this is inherently a cross-tenant,
 * platform-wide read — the same already-established pattern as
 * `RoleAssignmentService.assignPlatformRole` (Milestone 03 §11.5).
 */
@Injectable()
export class DashboardService {
  constructor(private readonly admin: AdminPrismaService) {}

  async overview() {
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [
      totalUsers,
      deletedUsers,
      activeUsers,
      inactiveUsers,
      suspendedUsers,
      pendingUsers,
      recentUsers,
      totalAcademies,
      pendingAcademies,
      activeAcademies,
      suspendedAcademies,
      rejectedAcademies,
      terminatedAcademies,
      pendingApplications,
      recentActivity,
    ] = await Promise.all([
      this.admin.user.count({ where: { deletedAt: null } }),
      this.admin.user.count({ where: { deletedAt: { not: null } } }),
      this.admin.user.count({ where: { deletedAt: null, status: 'active' } }),
      this.admin.user.count({ where: { deletedAt: null, status: 'inactive' } }),
      this.admin.user.count({ where: { deletedAt: null, status: 'suspended' } }),
      this.admin.user.count({ where: { deletedAt: null, status: 'pending' } }),
      this.admin.user.count({ where: { deletedAt: null, createdAt: { gte: sevenDaysAgo } } }),
      this.admin.academy.count(),
      this.admin.academy.count({ where: { status: 'pending' } }),
      this.admin.academy.count({ where: { status: 'active' } }),
      this.admin.academy.count({ where: { status: 'suspended' } }),
      this.admin.academy.count({ where: { status: 'rejected' } }),
      this.admin.academy.count({ where: { status: 'terminated' } }),
      this.admin.organizationApplication.count({
        where: { status: { in: ['pending_review', 'under_review', 'resubmitted'] } },
      }),
      this.admin.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 10 }),
    ]);

    return {
      users: {
        total: totalUsers,
        active: activeUsers,
        inactive: inactiveUsers,
        suspended: suspendedUsers,
        pending: pendingUsers,
        deleted: deletedUsers,
        recentlyRegistered: recentUsers,
      },
      academies: {
        total: totalAcademies,
        pending: pendingAcademies,
        active: activeAcademies,
        suspended: suspendedAcademies,
        rejected: rejectedAcademies,
        terminated: terminatedAcademies,
      },
      /** Academy and Corporate, waiting for a reviewer. */
      pendingApplications,
      recentActivity,
    };
  }

  async recentUserRegistrations(take = 20) {
    return this.admin.user.findMany({
      orderBy: { createdAt: 'desc' },
      take: Math.min(take, 100),
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        status: true,
        createdAt: true,
      },
    });
  }

  async recentAcademyStatusChanges(take = 20) {
    return this.admin.auditLog.findMany({
      where: { action: { startsWith: 'academy.' } },
      orderBy: { createdAt: 'desc' },
      take: Math.min(take, 100),
    });
  }
}
