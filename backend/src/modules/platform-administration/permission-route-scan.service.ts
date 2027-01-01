import { Injectable, OnModuleInit } from '@nestjs/common';
import { DiscoveryService, MetadataScanner, Reflector } from '@nestjs/core';
import { REQUIRED_PERMISSION_KEY } from '../../auth/decorators/require-permission.decorator';

/**
 * Milestone 03 §7 — "do not assume that creating a permission automatically
 * makes it enforceable." A permission id is only ever checked where some
 * route carries `@RequirePermission(id)` (`PermissionGuard`); that is a
 * compile-time fact about the running application, not something a row in
 * the `permissions` table can assert about itself. This scans every
 * controller's real route metadata once at boot — the same metadata
 * `PermissionGuard` itself reads via `Reflector` on each request — and
 * counts how many routes name each permission id. Permission Management
 * reads `routeCount(id)` to show "enforced on N route(s)" for the 86
 * catalogue permissions (always > 0, since each exists because some route
 * already needed it) versus a freshly created custom permission (0, until
 * a developer adds a matching `@RequirePermission` somewhere and the app
 * restarts) — a computed fact, never a label this service invents.
 */
@Injectable()
export class PermissionRouteScanService implements OnModuleInit {
  private readonly routeCountByPermission = new Map<string, number>();

  constructor(
    private readonly discovery: DiscoveryService,
    private readonly scanner: MetadataScanner,
    private readonly reflector: Reflector,
  ) {}

  onModuleInit(): void {
    for (const wrapper of this.discovery.getControllers()) {
      const instance = wrapper.instance as object | undefined;
      if (!instance) continue;
      const prototype = Object.getPrototypeOf(instance) as object;
      const classPermission = this.reflector.get<string | undefined>(
        REQUIRED_PERMISSION_KEY,
        instance.constructor,
      );
      for (const methodName of this.scanner.getAllMethodNames(prototype)) {
        const handler = (prototype as Record<string, unknown>)[methodName] as Function;
        const methodPermission = this.reflector.get<string | undefined>(
          REQUIRED_PERMISSION_KEY,
          handler,
        );
        const permission = methodPermission ?? classPermission;
        if (!permission) continue;
        this.routeCountByPermission.set(
          permission,
          (this.routeCountByPermission.get(permission) ?? 0) + 1,
        );
      }
    }
  }

  /** How many routes actually check this permission id, right now. 0 means nothing in the running app enforces it yet. */
  routeCount(permissionId: string): number {
    return this.routeCountByPermission.get(permissionId) ?? 0;
  }
}
