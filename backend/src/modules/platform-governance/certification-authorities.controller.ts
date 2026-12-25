import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { CertificationAuthoritiesService } from './certification-authorities.service';
import { AuthorityQueryDto } from './dto/authority-query.dto';
import { CreateAuthorityDto } from './dto/create-authority.dto';
import { UpdateAuthorityDto } from './dto/update-authority.dto';

/**
 * Milestone 06 §5/§13. Read routes carry no `@RequirePermission` at all —
 * only AuthGuard's authentication applies (the same "no decorator → no-op
 * pass-through" shape as `MeController`/`PermissionGuard`'s own doc
 * comment) — any authenticated user may browse the public authority
 * catalog. Write routes require the platform-scope `authority.manage`
 * permission, already seeded in Milestone 03's catalogue.
 */
@ApiTags('certification-authorities')
@Controller('certification-authorities')
export class CertificationAuthoritiesController {
  constructor(private readonly authorities: CertificationAuthoritiesService) {}

  @Get()
  @ApiOperation({ summary: 'List/search certification authorities (public catalog).' })
  list(@Query() query: AuthorityQueryDto) {
    return this.authorities.list(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Certification authority detail.' })
  getById(@Param('id') id: string) {
    return this.authorities.getById(id);
  }

  @Get(':id/certifications')
  @ApiOperation({ summary: 'Platform-owned certifications issued by this authority.' })
  certificationsFor(@Param('id') id: string) {
    return this.authorities.certificationsFor(id);
  }

  @Post()
  @RequirePermission('authority.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Create a certification authority.' })
  create(@Body() dto: CreateAuthorityDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.authorities.create(actor.id, dto);
  }

  @Patch(':id')
  @RequirePermission('authority.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Update a certification authority.' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateAuthorityDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.authorities.update(actor.id, id, dto);
  }

  @Post(':id/activate')
  @RequirePermission('authority.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Activate a certification authority.' })
  activate(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.authorities.setStatus(actor.id, id, 'activate');
  }

  @Post(':id/deactivate')
  @RequirePermission('authority.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Deactivate a certification authority.' })
  deactivate(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.authorities.setStatus(actor.id, id, 'deactivate');
  }
}
