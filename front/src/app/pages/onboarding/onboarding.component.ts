import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { CardModule } from 'primeng/card';
import { ButtonModule } from 'primeng/button';
import { SelectModule } from 'primeng/select';
import { TagModule } from 'primeng/tag';
import { ApiService } from '../../core/api.service';

interface Profile {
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

const ASSET_TYPES = ['STOCK', 'FII', 'ETF', 'FIXED_INCOME', 'CRYPTO', 'CASH'];

const TYPE_LABELS: Record<string, string> = {
  STOCK: 'Ações',
  FII: 'FIIs',
  ETF: 'ETFs',
  FIXED_INCOME: 'Renda fixa',
  CRYPTO: 'Cripto',
  CASH: 'Caixa',
};

@Component({
  selector: 'app-onboarding',
  imports: [FormsModule, CardModule, ButtonModule, SelectModule, TagModule],
  template: `
    <h1 class="page-title">{{ isEdit() ? 'Meu perfil de investidor' : 'Bem-vindo — monte seu perfil' }}</h1>
    <p class="page-sub">
      {{ isEdit()
        ? 'IPS simplificado: o agente e o rebalanceamento usam estes dados.'
        : 'Em 3 passos: perfil, meta e alocação alvo. O agente usa isso em toda resposta.' }}
    </p>

    @if (!isEdit()) {
      <div class="steps">
        @for (s of [1, 2, 3]; track s) {
          <div class="step" [class.active]="step() === s" [class.done]="step() > s">
            <span class="n">{{ s }}</span>
            <span>{{ stepLabel(s) }}</span>
          </div>
        }
      </div>
    }

    <p-card [header]="isEdit() ? 'Perfil (IPS)' : ('Passo ' + step() + ' de 3 — ' + stepLabel(step()))">
      @if (step() === 1 || isEdit()) {
        <div class="grid-2">
          <div class="field">
            <label>Perfil de risco</label>
            <p-select
              [options]="riskOptions"
              [(ngModel)]="form.riskProfile"
              placeholder="Selecione"
              appendTo="body"
              styleClass="w-full"
            />
            <small class="muted">{{ riskHint() }}</small>
          </div>
          <div class="field">
            <label>Horizonte</label>
            <p-select
              [options]="horizonOptions"
              [(ngModel)]="form.horizon"
              placeholder="Selecione"
              appendTo="body"
              styleClass="w-full"
            />
            <small class="muted">Curto até 2 anos · Médio 2–5 · Longo 5+</small>
          </div>
        </div>
      }

      @if (step() === 2 || isEdit()) {
        <div class="grid-2" style="margin-top:12px">
          <div class="field">
            <label>Meta principal (nome)</label>
            <input class="input" [(ngModel)]="form.goalName" placeholder="Ex.: Aposentadoria, Casa própria" />
          </div>
          <div class="field">
            <label>Valor da meta (R$)</label>
            <input class="input" type="number" min="0" [(ngModel)]="form.goalAmount" />
          </div>
          <div class="field">
            <label>Data da meta</label>
            <input class="input" type="date" [(ngModel)]="form.goalDate" />
          </div>
          <div class="field">
            <label>Reserva de emergência alvo (R$)</label>
            <input class="input" type="number" min="0" [(ngModel)]="form.reserveTarget" />
          </div>
        </div>
      }

      @if (step() === 3 || isEdit()) {
        <div style="margin-top:12px">
          <h3 style="font-size:14px">Alocação alvo por tipo (%)</h3>
          <div class="alloc-grid">
            @for (t of assetTypes; track t) {
              <div class="field">
                <label>{{ typeLabel(t) }}</label>
                <input class="input" type="number" min="0" max="100" [(ngModel)]="form.target[t]" />
              </div>
            }
          </div>
          <div class="stat-hint">
            Soma: {{ allocSum() }}%
            @if (allocSum() !== 100) { <p-tag value="não precisa fechar 100 — é proporção" severity="secondary" /> }
          </div>
          <div class="grid-2" style="margin-top:12px">
            <div class="field">
              <label>Banda de rebalanceamento (p.p. — ex.: 5 = rebalanceia se desviar mais de 5 p.p.)</label>
              <input class="input" type="number" min="0" max="50" [(ngModel)]="form.rebalanceBand" />
            </div>
          </div>
        </div>
      }

      @if (message()) {
        <div class="alert" [class.ok]="ok()" [class.error]="!ok()">{{ message() }}</div>
      }

      <div style="display:flex;gap:8px;margin-top:16px;flex-wrap:wrap">
        @if (!isEdit() && step() > 1) {
          <p-button label="Voltar" severity="secondary" [outlined]="true" (onClick)="prev()" />
        }
        @if (!isEdit() && step() < 3) {
          <p-button label="Continuar" (onClick)="next()" [disabled]="!canNext()" />
        }
        @if (isEdit() || step() === 3) {
          <p-button
            [label]="isEdit() ? 'Salvar perfil' : 'Concluir'"
            (onClick)="save()"
            [loading]="saving()"
          />
        }
      </div>
    </p-card>
  `,
  styles: [`
    .steps { display: flex; gap: 8px; margin: 12px 0 16px; }
    .step { display: flex; align-items: center; gap: 8px; padding: 6px 12px; border: 1px solid var(--border); border-radius: 999px; font-size: 13px; color: var(--muted); }
    .step .n { width: 22px; height: 22px; border-radius: 50%; background: var(--border); display: inline-flex; align-items: center; justify-content: center; font-size: 12px; }
    .step.active { border-color: var(--primary); color: var(--text); }
    .step.active .n { background: var(--primary); color: #fff; }
    .step.done .n { background: var(--success); color: #fff; }
    .alloc-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 10px; }
  `],
})
export class OnboardingComponent {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly isEdit = signal(false);
  readonly step = signal(1);
  readonly saving = signal(false);
  readonly message = signal<string | null>(null);
  readonly ok = signal(false);

  readonly assetTypes = ASSET_TYPES;
  readonly riskOptions = [
    { label: 'Conservador — priorizo não perder', value: 'CONSERVADOR' },
    { label: 'Moderado — aceito oscilar um pouco', value: 'MODERADO' },
    { label: 'Arrojado — aceito oscilar bastante', value: 'ARROJADO' },
  ];
  readonly horizonOptions = [
    { label: 'Curto — até 2 anos', value: 'CURTO' },
    { label: 'Médio — 2 a 5 anos', value: 'MEDIO' },
    { label: 'Longo — 5 anos ou mais', value: 'LONGO' },
  ];

  form = {
    riskProfile: '',
    horizon: '',
    goalName: '',
    goalAmount: null as number | null,
    goalDate: '',
    reserveTarget: null as number | null,
    rebalanceBand: 5 as number | null,
    target: { STOCK: 30, FII: 10, ETF: 20, FIXED_INCOME: 35, CRYPTO: 5, CASH: 0 } as Record<string, number>,
  };

  constructor() {
    this.isEdit.set(this.route.snapshot.data['mode'] === 'edit');
    this.api.get<Profile>('/onboarding').subscribe({
      next: (p) => this.fill(p),
      error: () => undefined,
    });
  }

  stepLabel(s: number): string {
    return s === 1 ? 'Seu perfil' : s === 2 ? 'Sua meta' : 'Sua alocação';
  }

  riskHint(): string {
    if (this.form.riskProfile === 'CONSERVADOR') return 'Foco em renda fixa e reserva; pouca oscilação.';
    if (this.form.riskProfile === 'MODERADO') return 'Mistura de renda fixa e variável, com bandas.';
    if (this.form.riskProfile === 'ARROJADO') return 'Mais variável e cripto; tolera drawdown.';
    return 'Define o tom das sugestões do agente.';
  }

  typeLabel(t: string): string {
    return TYPE_LABELS[t] || t;
  }

  allocSum(): number {
    return Math.round(Object.values(this.form.target).reduce((a, b) => a + (Number(b) || 0), 0) * 100) / 100;
  }

  canNext(): boolean {
    if (this.step() === 1) return !!this.form.riskProfile && !!this.form.horizon;
    return true;
  }

  next() {
    if (this.canNext()) this.step.update((s) => Math.min(3, s + 1));
  }

  prev() {
    this.step.update((s) => Math.max(1, s - 1));
  }

  save() {
    this.saving.set(true);
    this.message.set(null);
    const body = {
      riskProfile: this.form.riskProfile || undefined,
      horizon: this.form.horizon || undefined,
      targetAllocation: this.form.target,
      rebalanceBand: this.form.rebalanceBand ?? undefined,
      goalName: this.form.goalName || undefined,
      goalAmount: this.form.goalAmount ?? undefined,
      goalDate: this.form.goalDate || undefined,
      reserveTarget: this.form.reserveTarget ?? undefined,
    };
    const url = this.isEdit() ? '/profile' : '/onboarding';
    this.api.put<Profile>(url, body).subscribe({
      next: () => {
        if (this.isEdit()) {
          this.saving.set(false);
          this.ok.set(true);
          this.message.set('Perfil salvo. O agente e o rebalanceamento já usam estes dados.');
          return;
        }
        this.api.post<Profile>('/onboarding/complete', {}).subscribe({
          next: () => {
            this.saving.set(false);
            this.router.navigate(['/app/portfolio']);
          },
          error: (err) => this.fail(err),
        });
      },
      error: (err) => this.fail(err),
    });
  }

  private fill(p: Profile) {
    if (p.riskProfile) this.form.riskProfile = p.riskProfile;
    if (p.horizon) this.form.horizon = p.horizon;
    if (p.goalName) this.form.goalName = p.goalName;
    if (p.goalAmount != null) this.form.goalAmount = p.goalAmount;
    if (p.goalDate) this.form.goalDate = p.goalDate;
    if (p.reserveTarget != null) this.form.reserveTarget = p.reserveTarget;
    if (p.rebalanceBand != null) this.form.rebalanceBand = p.rebalanceBand;
    if (p.targetAllocation && Object.keys(p.targetAllocation).length) {
      for (const t of ASSET_TYPES) {
        if (p.targetAllocation[t] != null) this.form.target[t] = p.targetAllocation[t];
      }
    }
    if (p.onboarded && !this.isEdit()) {
      this.router.navigate(['/app/profile']);
    }
  }

  private fail(err: unknown) {
    this.saving.set(false);
    this.ok.set(false);
    this.message.set((err as { error?: { message?: string } })?.error?.message || 'Falha ao salvar.');
  }
}
