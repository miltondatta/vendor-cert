import { Global, Module } from '@nestjs/common';
import { AdminPrismaService } from './admin-prisma.service';
import { PrismaService } from './prisma.service';
import { TenantContextService } from './tenant-context.service';
import { TenantPrismaService } from './tenant-prisma.service';

@Global()
@Module({
  providers: [PrismaService, TenantPrismaService, AdminPrismaService, TenantContextService],
  exports: [PrismaService, TenantPrismaService, AdminPrismaService, TenantContextService],
})
export class PrismaModule {}
