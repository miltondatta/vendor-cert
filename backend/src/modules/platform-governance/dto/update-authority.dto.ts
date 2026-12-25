import { PartialType } from '@nestjs/swagger';
import { CreateAuthorityDto } from './create-authority.dto';

/** Every field optional; `code` may still be changed (no stability guarantee is promised in the brief), but the partial unique index on `certifications.code` is unaffected since that constrains certifications, not authorities. */
export class UpdateAuthorityDto extends PartialType(CreateAuthorityDto) {}
