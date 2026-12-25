import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class LogoutDto {
  @ApiProperty({
    description: "The caller's Keycloak refresh token, so Keycloak can end the underlying session.",
  })
  @IsString()
  @IsNotEmpty()
  refreshToken!: string;
}
