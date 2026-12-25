import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { BulkImportService } from './bulk-import.service';
import { BULK_IMPORT_MAX_FILE_BYTES } from './bulk-import.constants';

@ApiTags('platform-admin-bulk-import')
@Controller('platform-admin/users/bulk-imports')
@RequirePermission('user.bulk_import')
export class BulkImportController {
  constructor(private readonly bulkImport: BulkImportService) {}

  @Post()
  @SensitiveWrite()
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Upload a CSV; parses, validates and returns a summary (awaiting_confirmation).',
  })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: BULK_IMPORT_MAX_FILE_BYTES } }))
  upload(
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    if (!file) {
      throw new BadRequestException('No file uploaded (expected multipart field "file").');
    }
    return this.bulkImport.upload(actor.id, file);
  }

  @Get()
  @ApiOperation({ summary: 'Import job history.' })
  list(@Query() query: PaginationQueryDto) {
    return this.bulkImport.listJobs(query);
  }

  @Get(':importId')
  @ApiOperation({ summary: 'Import job status/summary.' })
  getById(@Param('importId') importId: string) {
    return this.bulkImport.getJobOrThrow(importId);
  }

  @Get(':importId/errors')
  @ApiOperation({ summary: 'Invalid/failed rows with their reasons (downloadable error report).' })
  errors(@Param('importId') importId: string) {
    return this.bulkImport.getErrors(importId);
  }

  @Post(':importId/confirm')
  @SensitiveWrite()
  @ApiOperation({
    summary: 'Confirm the validated import — enqueues background processing of valid rows.',
  })
  confirm(@Param('importId') importId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.bulkImport.confirm(actor.id, importId);
  }

  @Post(':importId/retry')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Re-enqueue rows that previously failed.' })
  retry(@Param('importId') importId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.bulkImport.retry(actor.id, importId);
  }
}
