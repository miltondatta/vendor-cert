import { PartialType } from '@nestjs/swagger';
import { CreateCertificationExamDto } from './create-certification-exam.dto';

export class UpdateCertificationExamDto extends PartialType(CreateCertificationExamDto) {}
