import {
  IsIn,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { AgentConfig, AgentKind, AgentStatus } from './agent.types';

/** Criação de agente: preset pronto ou configuração livre. */
export class CreateAgentDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @ApiPropertyOptional({ enum: ['quant', 'llm'] })
  @IsOptional()
  @IsIn(['quant', 'llm'])
  kind?: AgentKind;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  presetId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  prompt?: string;

  @ApiPropertyOptional({ type: Object })
  @IsOptional()
  @IsObject()
  config?: Partial<AgentConfig>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(1)
  initialBankroll?: number;
}

/** Edição parcial do agente (sem mexer na banca inicial). */
export class UpdateAgentDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'PAUSED', 'RETIRED'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'PAUSED', 'RETIRED'])
  status?: AgentStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  prompt?: string;

  @ApiPropertyOptional({ type: Object })
  @IsOptional()
  @IsObject()
  config?: Partial<AgentConfig>;
}
