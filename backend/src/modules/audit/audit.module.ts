import { Global, Module } from '@nestjs/common';
import { AuditService } from './audit.service';

/**
 * Audit module (Milestone 03 — replaces the Milestone 02 structural
 * placeholder). Global so any module can record a security-sensitive
 * event without an explicit import.
 */
@Global()
@Module({
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
