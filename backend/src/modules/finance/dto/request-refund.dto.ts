import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsNumber, IsOptional, IsString, Min } from 'class-validator';

export class RequestRefundDto {
  @ApiProperty()
  @IsString()
  paymentTransactionId!: string;

  @ApiPropertyOptional({
    description: 'Refund one specific order line instead of the whole payment.',
  })
  @IsOptional()
  @IsString()
  orderLineId?: string;

  @ApiPropertyOptional({
    description: 'Omit for a full refund of the payment (or of orderLineId, if given).',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  amount?: number;

  @ApiProperty()
  @IsString()
  reason!: string;
}
