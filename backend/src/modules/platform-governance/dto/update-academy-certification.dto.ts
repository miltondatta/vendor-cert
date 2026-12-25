import { PartialType } from '@nestjs/swagger';
import { CreateAcademyCertificationDto } from './create-academy-certification.dto';

export class UpdateAcademyCertificationDto extends PartialType(CreateAcademyCertificationDto) {}
