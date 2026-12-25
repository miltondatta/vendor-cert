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
import { EmployeeImportService } from './employee-import.service';
import { EMPLOYEE_IMPORT_MAX_FILE_BYTES } from './employee-import.constants';

/** Brief §7, mirroring `QuestionImportController`'s exact shape. */
@ApiTags('corporate-employee-imports')
@Controller('corporate/:corporateId/employee-imports')
@RequirePermission('corp.emp.manage')
export class EmployeeImportController {
  constructor(private readonly imports: EmployeeImportService) {}

  @Post()
  @SensitiveWrite()
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary:
      'Upload a CSV of employees; parses, validates and returns a summary (awaiting_confirmation).',
  })
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: EMPLOYEE_IMPORT_MAX_FILE_BYTES } }),
  )
  upload(
    @Param('corporateId') corporateId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    if (!file) throw new BadRequestException('No file uploaded (expected multipart field "file").');
    return this.imports.upload(actor.id, corporateId, file);
  }

  @Get()
  @ApiOperation({ summary: 'Import job history for this corporate account.' })
  list(
    @Param('corporateId') corporateId: string,
    @Query() query: PaginationQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.imports.listJobs(actor.id, corporateId, query);
  }

  @Get(':importId')
  @ApiOperation({ summary: 'Import job status/summary.' })
  getById(
    @Param('corporateId') corporateId: string,
    @Param('importId') importId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.imports.getJobOrThrow(actor.id, corporateId, importId);
  }

  @Get(':importId/errors')
  @ApiOperation({ summary: 'Invalid/failed rows with their reasons.' })
  errors(
    @Param('corporateId') corporateId: string,
    @Param('importId') importId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.imports.getErrors(actor.id, corporateId, importId);
  }

  @Post(':importId/confirm')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Enqueue the valid rows for background processing.' })
  confirm(
    @Param('corporateId') corporateId: string,
    @Param('importId') importId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.imports.confirm(actor.id, corporateId, importId);
  }

  @Post(':importId/retry')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Re-enqueue rows that previously failed.' })
  retry(
    @Param('corporateId') corporateId: string,
    @Param('importId') importId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.imports.retry(actor.id, corporateId, importId);
  }
}
