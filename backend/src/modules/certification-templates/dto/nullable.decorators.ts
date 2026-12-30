import { applyDecorators } from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/** Optional template values: left out means "unchanged", null means "no value". */
export const OptionalInt = (min = 0, max = 100_000) =>
  applyDecorators(
    ApiPropertyOptional({ type: Number, nullable: true, minimum: min, maximum: max }),
    IsOptional(),
    IsInt(),
    Min(min),
    Max(max),
  );

export const OptionalNumber = (max: number, maxDecimalPlaces = 2) =>
  applyDecorators(
    ApiPropertyOptional({ type: Number, nullable: true, minimum: 0, maximum: max }),
    IsOptional(),
    IsNumber({ maxDecimalPlaces }),
    Min(0),
    Max(max),
  );

export const OptionalText = (max: number) =>
  applyDecorators(
    ApiPropertyOptional({ type: String, nullable: true, maxLength: max }),
    IsOptional(),
    IsString(),
    MaxLength(max),
  );

export const OptionalFlag = () =>
  applyDecorators(
    ApiPropertyOptional({ type: Boolean, nullable: true }),
    IsOptional(),
    IsBoolean(),
  );
