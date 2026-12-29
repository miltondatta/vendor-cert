import { Module } from '@nestjs/common';
import { ObjectStorageService } from './object-storage.service';

/** Phase 2 Task 2.1/2.6 — see object-storage.service.ts's own comment for why this exists now. */
@Module({
  providers: [ObjectStorageService],
  exports: [ObjectStorageService],
})
export class StorageModule {}
