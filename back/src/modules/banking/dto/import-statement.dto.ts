import { IsIn, IsOptional, IsString, MinLength } from 'class-validator';

export class ImportStatementDto {
  @IsString()
  @MinLength(1)
  name: string;

  @IsOptional()
  @IsString()
  institution?: string;

  @IsIn(['OFX', 'CSV', 'PDF', 'CEI', 'B3'])
  format: string;

  @IsString()
  @MinLength(1)
  content: string;
}
