import { IsNumber, IsObject, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class ContributionDto {
  @IsNumber()
  @Min(0.01)
  amount: number;

  /** Opcional: quando ausente, usa a alocação alvo do perfil do investidor. */
  @IsOptional()
  @IsObject()
  target?: Record<string, number>;

  /** Texto livre: restrições e preferências do usuário ("nada de cripto hoje", "priorize FIIs", "só ITUB4"). */
  @IsOptional()
  @IsString()
  @MaxLength(600)
  context?: string;
}

export class RunwayDto {
  @IsNumber()
  @Min(0)
  monthlyExpense: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  monthlyIncome?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  rateAnnual?: number;
}

export class ProjectDto {
  @IsNumber()
  @Min(0)
  principal: number;

  @IsNumber()
  @Min(0)
  monthlyContribution: number;

  @IsNumber()
  @Min(0)
  rateAnnual: number;

  @IsNumber()
  @Min(1)
  months: number;
}

export class RebalanceDto {
  @IsOptional()
  @IsObject()
  target?: Record<string, number>;
}
