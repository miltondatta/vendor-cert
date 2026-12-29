import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { type DownloadedDocument, MAX_DOCUMENT_BYTES } from './application-documents.service';
import {
  CreateApplicationDto,
  SubmitApplicationDto,
  UpdateApplicationDto,
  UploadDocumentDto,
} from './dto/organization-applications.dto';
import { MyApplicationsService } from './my-applications.service';

/**
 * Applying for an Academy or a Corporate. Any signed-in person may apply,
 * so there is no permission to check; the service ties every request to the
 * caller's own applications.
 */
@ApiTags('organization-applications')
@Controller('me/organization-applications')
export class MyApplicationsController {
  constructor(private readonly applications: MyApplicationsService) {}

  @Get()
  @ApiOperation({ summary: 'My applications, newest first.' })
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.applications.list(user.id);
  }

  @Post()
  @SensitiveWrite()
  @ApiOperation({ summary: 'Start an application. Creates a draft and nothing else.' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateApplicationDto) {
    return this.applications.create(user.id, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Details, documents, earlier submissions and history.' })
  get(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.applications.get(user.id, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Change a draft, or an application sent back for information.' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateApplicationDto,
  ) {
    return this.applications.update(user.id, id, dto);
  }

  @Post(':id/submit')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Submit, or resubmit after a request for information.' })
  submit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: SubmitApplicationDto,
  ) {
    return this.applications.submit(user.id, id, dto);
  }

  @Post(':id/withdraw')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Withdraw a draft, or an application whose review has not started.' })
  withdraw(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.applications.withdraw(user.id, id);
  }

  @Post(':id/documents')
  @SensitiveWrite()
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_DOCUMENT_BYTES, files: 1, fields: 5 } }),
  )
  @ApiOperation({ summary: 'Add or replace a document. PDF, PNG or JPEG, up to 10 MB.' })
  addDocument(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UploadDocumentDto,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    if (!file) throw new BadRequestException('No file uploaded (expected multipart field "file").');
    return this.applications.addDocument(user.id, id, file, dto);
  }

  @Delete(':id/documents/:documentId')
  @ApiOperation({ summary: 'Leave a document out of the next submission.' })
  removeDocument(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('documentId') documentId: string,
  ) {
    return this.applications.removeDocument(user.id, id, documentId);
  }

  @Get(':id/documents/:documentId/content')
  @ApiOperation({ summary: 'Download my own document.' })
  async download(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('documentId') documentId: string,
    @Res() response: Response,
  ): Promise<void> {
    sendDocument(response, await this.applications.readDocument(user.id, id, documentId));
  }
}

/** Always a download, never shown inline or cached, so an uploaded file cannot run in our origin. */
export function sendDocument(response: Response, file: DownloadedDocument): void {
  response.set({
    'Content-Type': file.contentType,
    'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
  });
  response.send(file.body);
}
