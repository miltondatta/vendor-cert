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
import { QuestionImportService } from './question-import.service';
import { QUESTION_IMPORT_MAX_FILE_BYTES } from './question-import.constants';

/** Milestone 07 §13/§16, nested under `/academies/:academyId/...` for the same tenant-resolution reason as every other Academy-owned route this milestone. */
@ApiTags('academy-question-imports')
@Controller('academies/:academyId/question-imports')
@RequirePermission('qb.manage')
export class QuestionImportController {
  constructor(private readonly imports: QuestionImportService) {}

  @Post()
  @SensitiveWrite()
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary:
      'Upload a CSV into a bank; parses, validates and returns a summary (awaiting_confirmation).',
  })
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: QUESTION_IMPORT_MAX_FILE_BYTES } }),
  )
  upload(
    @Param('academyId') academyId: string,
    @Query('bankId') bankId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    if (!file) throw new BadRequestException('No file uploaded (expected multipart field "file").');
    if (!bankId) throw new BadRequestException('Query parameter "bankId" is required.');
    return this.imports.upload(actor.id, academyId, bankId, file);
  }

  @Get()
  @ApiOperation({ summary: 'Import job history for this Academy.' })
  list(
    @Param('academyId') academyId: string,
    @Query() query: PaginationQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.imports.listJobs(actor.id, academyId, query);
  }

  @Get(':importId')
  @ApiOperation({ summary: 'Import job status/summary.' })
  getById(
    @Param('academyId') academyId: string,
    @Param('importId') importId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.imports.getJobOrThrow(academyId, importId, actor.id);
  }

  @Get(':importId/errors')
  @ApiOperation({ summary: 'Invalid/duplicate/failed rows with their reasons.' })
  errors(
    @Param('academyId') academyId: string,
    @Param('importId') importId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.imports.getErrors(actor.id, academyId, importId);
  }

  @Post(':importId/confirm')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Enqueue the valid rows for background processing.' })
  confirm(
    @Param('academyId') academyId: string,
    @Param('importId') importId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.imports.confirm(actor.id, academyId, importId);
  }

  @Post(':importId/retry')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Re-enqueue rows that previously failed.' })
  retry(
    @Param('academyId') academyId: string,
    @Param('importId') importId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.imports.retry(actor.id, academyId, importId);
  }
}
