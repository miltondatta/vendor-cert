import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { TaxonomyService } from './taxonomy.service';

/** Milestone 06 §7/§13 — no `@RequirePermission`, same "authenticated, no specific permission" catalog-browse pattern as `CertificationAuthoritiesController`. */
@ApiTags('certification-taxonomy')
@Controller()
export class TaxonomyController {
  constructor(private readonly taxonomy: TaxonomyService) {}

  @Get('certification-categories')
  @ApiOperation({ summary: 'List certification categories (platform-managed taxonomy).' })
  listCategories() {
    return this.taxonomy.listCategories();
  }

  @Get('certification-levels')
  @ApiOperation({
    summary:
      'Curated, illustrative certification levels for filtering — a certification\'s own "level" field is free text and need not match this list.',
  })
  listLevels() {
    return this.taxonomy.listLevels();
  }
}
