import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import type { RequestWithUser } from '../../auth/request-with-user';
import { SuperAdminGuard } from '../../auth/super-admin.guard';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { ApplicationReviewService } from './application-review.service';
import {
  ExplainedDecisionDto,
  InternalNoteDto,
  ListApplicationsQueryDto,
  RegisterForApplicantDto,
  ReviewDocumentDto,
  ReviewVersionDto,
} from './dto/organization-applications.dto';
import { MyApplicationsService } from './my-applications.service';
import { sendDocument } from './my-applications.controller';

/**
 * Super Admins decide. Platform Admins hold `academy.approve` too and may
 * read the queue, without documents' contents and internal notes; every
 * route with SuperAdminGuard refuses them.
 */
@ApiTags('organization-application-review')
@Controller('platform-admin/organization-applications')
@RequirePermission('academy.approve')
export class ApplicationReviewController {
  constructor(
    private readonly review: ApplicationReviewService,
    private readonly applications: MyApplicationsService,
    private readonly superAdmin: SuperAdminGuard,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Submitted applications: search, filter, sort, page.' })
  list(@Query() query: ListApplicationsQueryDto) {
    return this.review.list(query);
  }

  @Get('summary')
  @ApiOperation({ summary: 'Number of applications in each status.' })
  summary() {
    return this.review.summary();
  }

  @Post()
  @RequirePermission('academy.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Submit an application for someone with a VCS account.' })
  register(@CurrentUser() actor: AuthenticatedUser, @Body() dto: RegisterForApplicantDto) {
    return this.applications.registerFor(actor.id, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Everything needed to review one application.' })
  async get(@Req() request: RequestWithUser, @Param('id') id: string) {
    const isSuperAdmin = await this.superAdmin.holds(request);
    return this.review.get({ id: request.user.id, isSuperAdmin }, id);
  }

  @Get(':id/history')
  @ApiOperation({ summary: 'Timeline; for Super Admins also internal notes and audit entries.' })
  async history(@Req() request: RequestWithUser, @Param('id') id: string) {
    return this.review.history({ isSuperAdmin: await this.superAdmin.holds(request) }, id);
  }

  @Get(':id/activation')
  @ApiOperation({ summary: 'Whether the approved organization is open yet.' })
  activation(@Param('id') id: string) {
    return this.review.activationStatus(id);
  }

  @Post(':id/start-review')
  @UseGuards(SuperAdminGuard)
  @SensitiveWrite()
  @ApiOperation({ summary: 'Submitted or Resubmitted → Under review; the caller is the reviewer.' })
  async startReview(@Req() request: RequestWithUser, @Param('id') id: string) {
    await this.review.startReview(request.user.id, id);
    return this.get(request, id);
  }

  @Post(':id/request-information')
  @UseGuards(SuperAdminGuard)
  @SensitiveWrite()
  @ApiOperation({ summary: 'Under review → Information requested. The applicant sees the reason.' })
  async requestInformation(
    @Req() request: RequestWithUser,
    @Param('id') id: string,
    @Body() dto: ExplainedDecisionDto,
  ) {
    await this.review.requestInformation(request.user.id, id, dto.version, dto.reason);
    return this.get(request, id);
  }

  @Post(':id/approve')
  @UseGuards(SuperAdminGuard)
  @SensitiveWrite()
  @ApiOperation({
    summary: 'Under review → Approved. `activation.status` says whether it is open yet.',
  })
  async approve(
    @Req() request: RequestWithUser,
    @Param('id') id: string,
    @Body() dto: ReviewVersionDto,
  ) {
    await this.review.approve(request.user.id, id, dto.version);
    return this.get(request, id);
  }

  @Post(':id/reject')
  @UseGuards(SuperAdminGuard)
  @SensitiveWrite()
  @ApiOperation({ summary: 'Under review → Rejected. Final; the applicant sees the reason.' })
  async reject(
    @Req() request: RequestWithUser,
    @Param('id') id: string,
    @Body() dto: ExplainedDecisionDto,
  ) {
    await this.review.reject(request.user.id, id, dto.version, dto.reason);
    return this.get(request, id);
  }

  @Post(':id/activation/retry')
  @UseGuards(SuperAdminGuard)
  @SensitiveWrite()
  @ApiOperation({ summary: 'Try again to open an approved organization.' })
  async retryActivation(@Req() request: RequestWithUser, @Param('id') id: string) {
    await this.review.retryActivation(request.user.id, id);
    return this.get(request, id);
  }

  @Post(':id/notes')
  @UseGuards(SuperAdminGuard)
  @SensitiveWrite()
  @ApiOperation({ summary: 'Add an internal note. The applicant never sees it.' })
  async addNote(
    @Req() request: RequestWithUser,
    @Param('id') id: string,
    @Body() dto: InternalNoteDto,
  ) {
    await this.review.addNote(request.user.id, id, dto.text);
    return this.history(request, id);
  }

  @Patch(':id/documents/:documentId')
  @UseGuards(SuperAdminGuard)
  @ApiOperation({ summary: 'Mark a document as verified, or as needing replacement.' })
  async reviewDocument(
    @Req() request: RequestWithUser,
    @Param('id') id: string,
    @Param('documentId') documentId: string,
    @Body() dto: ReviewDocumentDto,
  ) {
    await this.review.reviewDocument(request.user.id, id, documentId, dto);
    return this.get(request, id);
  }

  @Get(':id/documents/:documentId/content')
  @UseGuards(SuperAdminGuard)
  @ApiOperation({ summary: 'Download a submitted document. Recorded in the audit trail.' })
  async download(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Param('documentId') documentId: string,
    @Res() response: Response,
  ): Promise<void> {
    sendDocument(response, await this.review.readDocument(actor.id, id, documentId));
  }
}
