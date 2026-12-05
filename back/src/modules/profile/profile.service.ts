import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { UpdateProfileDto } from './dto/profile.dto';

export interface ProfileView {
  riskProfile: string | null;
  horizon: string | null;
  targetAllocation: Record<string, number>;
  bands: Record<string, number>;
  rebalanceBand: number | null;
  goalName: string | null;
  goalAmount: number | null;
  goalDate: string | null;
  reserveTarget: number | null;
  onboarded: boolean;
  onboardedAt: string | null;
}

/**
 * Perfil do investidor (IPS simplificado) por tenant.
 * Reaproveita a tabela InvestmentPolicy — sem tabela nova, sem migração destrutiva.
 */
@Injectable()
export class ProfileService {
  constructor(private readonly prisma: PrismaService) {}

  async get(tenantId: string): Promise<ProfileView> {
    const policy = await this.prisma.investmentPolicy.findUnique({
      where: { tenantId },
    });
    return this.toView(policy);
  }

  async upsert(tenantId: string, dto: UpdateProfileDto): Promise<ProfileView> {
    const data = {
      ...(dto.riskProfile !== undefined ? { riskProfile: dto.riskProfile } : {}),
      ...(dto.horizon !== undefined ? { horizon: dto.horizon } : {}),
      ...(dto.targetAllocation !== undefined ? { targetAllocation: this.sanitizeMap(dto.targetAllocation) } : {}),
      ...(dto.bands !== undefined ? { bands: this.sanitizeMap(dto.bands) } : {}),
      ...(dto.rebalanceBand !== undefined ? { rebalanceBand: dto.rebalanceBand } : {}),
      ...(dto.goalName !== undefined ? { goalName: dto.goalName?.slice(0, 120) || null } : {}),
      ...(dto.goalAmount !== undefined ? { goalAmount: dto.goalAmount } : {}),
      ...(dto.goalDate !== undefined ? { goalDate: dto.goalDate ? new Date(dto.goalDate) : null } : {}),
      ...(dto.reserveTarget !== undefined ? { reserveTarget: dto.reserveTarget } : {}),
    };
    const policy = await this.prisma.investmentPolicy.upsert({
      where: { tenantId },
      create: { tenantId, ...data },
      update: data,
    });
    return this.toView(policy);
  }

  /** Marca o onboarding como concluído (wizard de 3 passos). */
  async complete(tenantId: string): Promise<ProfileView> {
    const policy = await this.prisma.investmentPolicy.upsert({
      where: { tenantId },
      create: { tenantId, onboarded: true, onboardedAt: new Date() },
      update: { onboarded: true, onboardedAt: new Date() },
    });
    return this.toView(policy);
  }

  async reset(tenantId: string): Promise<{ ok: true }> {
    await this.prisma.investmentPolicy.deleteMany({ where: { tenantId } });
    return { ok: true };
  }

  /** Contexto compacto injetado no system prompt do agente. */
  async aiContext(tenantId: string): Promise<Record<string, unknown>> {
    const view = await this.get(tenantId);
    if (!view.riskProfile && !view.horizon && !Object.keys(view.targetAllocation).length) {
      return { hasProfile: false, message: 'Perfil do investidor não cadastrado — sugira completar o onboarding em /app/onboarding.' };
    }
    return {
      hasProfile: true,
      perfilDeRisco: view.riskProfile,
      horizonte: view.horizon,
      alocacaoAlvo: view.targetAllocation,
      bandas: view.bands,
      bandaRebalanceamento: view.rebalanceBand,
      meta: view.goalName
        ? { nome: view.goalName, valor: view.goalAmount, data: view.goalDate }
        : null,
      reservaAlvo: view.reserveTarget,
      onboarded: view.onboarded,
    };
  }

  private sanitizeMap(input: Record<string, number>): Record<string, number> {
    const out: Record<string, number> = {};
    for (const [key, value] of Object.entries(input || {})) {
      const num = Number(value);
      if (key && Number.isFinite(num) && num >= 0 && num <= 100) {
        out[String(key).toUpperCase().slice(0, 20)] = Math.round(num * 100) / 100;
      }
    }
    return out;
  }

  private toView(policy: {
    riskProfile: string | null;
    horizon: string | null;
    targetAllocation: unknown;
    bands: unknown;
    rebalanceBand: { toString(): string } | number | null;
    goalName: string | null;
    goalAmount: { toString(): string } | number | null;
    goalDate: Date | null;
    reserveTarget: { toString(): string } | number | null;
    onboarded: boolean;
    onboardedAt: Date | null;
  } | null): ProfileView {
    return {
      riskProfile: policy?.riskProfile ?? null,
      horizon: policy?.horizon ?? null,
      targetAllocation: (policy?.targetAllocation as Record<string, number>) || {},
      bands: (policy?.bands as Record<string, number>) || {},
      rebalanceBand: policy?.rebalanceBand != null ? Number(policy.rebalanceBand) : null,
      goalName: policy?.goalName ?? null,
      goalAmount: policy?.goalAmount != null ? Number(policy.goalAmount) : null,
      goalDate: policy?.goalDate ? policy.goalDate.toISOString().slice(0, 10) : null,
      reserveTarget: policy?.reserveTarget != null ? Number(policy.reserveTarget) : null,
      onboarded: policy?.onboarded ?? false,
      onboardedAt: policy?.onboardedAt ? policy.onboardedAt.toISOString() : null,
    };
  }
}
