import { IsDateString, IsIn, IsNumber, IsObject, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export const RISK_PROFILES = ['CONSERVADOR', 'MODERADO', 'ARROJADO'] as const;
export const HORIZONS = ['CURTO', 'MEDIO', 'LONGO'] as const;

export class UpdateProfileDto {
  /** CONSERVADOR | MODERADO | ARROJADO */
  @IsOptional()
  @IsIn([...RISK_PROFILES])
  riskProfile?: string;

  /** CURTO (até 2a) | MEDIO (2–5a) | LONGO (5a+) */
  @IsOptional()
  @IsIn([...HORIZONS])
  horizon?: string;

  /** Alocação alvo por tipo de ativo, ex.: { STOCK: 30, FII: 10 }. Soma dispensa ser 100. */
  @IsOptional()
  @IsObject()
  targetAllocation?: Record<string, number>;

  /** Bandas de tolerância por tipo (pontos percentuais), ex.: { STOCK: 5 }. */
  @IsOptional()
  @IsObject()
  bands?: Record<string, number>;

  /** Banda única (p.p.) quando não há bandas por tipo. */
  @IsOptional()
  @IsNumber()
  @Min(0)
  rebalanceBand?: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  goalName?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  goalAmount?: number;

  @IsOptional()
  @IsDateString()
  goalDate?: string;

  /** Reserva de emergência alvo (BRL). */
  @IsOptional()
  @IsNumber()
  @Min(0)
  reserveTarget?: number;
}
