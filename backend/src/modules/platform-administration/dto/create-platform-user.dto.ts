import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
import { PERSON_NAME } from '../../identity/dto/update-profile.dto';

const trim = Transform(({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value,
);
const trimOrOmit = Transform(({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || undefined : value,
);
const nameMessage = 'This name contains characters that are not allowed.';

/** There is no password here on purpose: the person chooses it themselves in Keycloak. */
export class CreatePlatformUserDto {
  @ApiProperty()
  @trim
  @IsString()
  @Length(1, 100)
  @Matches(PERSON_NAME, { message: nameMessage })
  firstName!: string;

  @ApiProperty()
  @trim
  @IsString()
  @Length(1, 100)
  @Matches(PERSON_NAME, { message: nameMessage })
  lastName!: string;

  @ApiProperty()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiPropertyOptional()
  @trimOrOmit
  @IsOptional()
  @Matches(/^\+?[0-9][0-9 ().-]{5,24}$/, { message: 'Enter a valid phone number.' })
  phone?: string;

  @ApiProperty({ description: 'id of a platform role the caller may grant' })
  @IsString()
  @IsNotEmpty()
  roleId!: string;

  @ApiPropertyOptional({ description: 'Seen by administrators only.' })
  @trimOrOmit
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
