import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';

interface BankStatement {
  id: string;
  name: string;
  institution?: string | null;
  source: string;
  periodStart?: string | null;
  periodEnd?: string | null;
  importedAt: string;
  _count?: { transactions: number };
}

interface BankTransaction {
  id: string;
  date: string;
  description: string;
  amount: number;
  type: string;
  category?: string | null;
  reconciledAt?: string | null;
  portfolioTransactionId?: string | null;
}

interface Reconciliation {
  matched: BankTransaction[];
  unmatched: BankTransaction[];
}

interface SuggestionCandidate {
  transactionId: string;
  symbol: string;
  assetName: string;
  type: string;
  quantity: number;
  price: number;
  date: string;
  score: number;
  reasons: string[];
}

interface Suggestion {
  bankTransaction: BankTransaction;
  status: 'suggested' | 'unmatched';
  candidates: SuggestionCandidate[];
}

interface DivergenceReport {
  period: { since: string; days: number };
  bankUnmatched: BankTransaction[];
  portfolioOrphans: Array<{
    id: string;
    date: string;
    symbol: string;
    type: string;
    quantity: number;
    price: number;
    cashValue: number;
  }>;
  totals: {
    bankUnmatchedCount: number;
    bankUnmatchedNet: number;
    portfolioOrphansCount: number;
    portfolioOrphansNet: number;
    diff: number;
  };
}

interface MonthBucket {
  month: string;
  income: number;
  expense: number;
  net: number;
  count: number;
}

interface CategoryBucket {
  category: string;
  income: number;
  expense: number;
  count: number;
}

interface Summary {
  income: number;
  expense: number;
  net: number;
  count: number;
  byMonth: MonthBucket[];
  byCategory: CategoryBucket[];
}

@Component({
  selector: 'app-banking',
  imports: [FormsModule, DatePipe],
  template: `
    <h1 class="page-title">Extratos bancários</h1>
    <p class="page-sub">
      Importe seus extratos (OFX/CSV/PDF) para acompanhar entradas, saídas, saldo e categorias.
    </p>

    <div class="cards" style="margin-bottom:20px">
      <div class="card">
        <h3>Entradas</h3>
        <div class="value" style="color:var(--success)">R$ {{ fmt(summary()?.income) }}</div>
      </div>
      <div class="card">
        <h3>Saídas</h3>
        <div class="value" style="color:var(--danger)">R$ {{ fmt(summary()?.expense) }}</div>
      </div>
      <div class="card">
        <h3>Saldo</h3>
        <div class="value">R$ {{ fmt(summary()?.net) }}</div>
      </div>
    </div>

    <section class="section">
      <h2>Saídas por categoria</h2>
      @if (!summary()?.byCategory?.length) {
        <div class="muted">Sem dados ainda.</div>
      } @else {
        <div class="cat-list">
          @for (cat of expenseCategories(); track cat.category) {
            <div class="cat-row">
              <span class="cat-label">{{ cat.category }}</span>
              <div class="cat-bar">
                <div class="cat-bar-fill" [style.width.%]="barWidth(cat.expense)"></div>
              </div>
              <span class="muted small">R$ {{ fmt(cat.expense) }}</span>
            </div>
          }
        </div>
      }
    </section>

    <section class="section">
      <div class="insights-head">
        <div>
          <h2>Conciliação com a carteira</h2>
          <p class="muted small">
            Casa lançamentos do extrato com transações da carteira por valor, data e descrição.
            O automático só vincula escore alto; o resto vira sugestão para você confirmar.
          </p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn secondary" [disabled]="loadingSug()" (click)="loadSuggestions()">
            {{ loadingSug() ? 'Atualizando…' : 'Ver sugestões' }}
          </button>
          <button class="btn" [disabled]="reconciling()" (click)="runReconcile()">
            {{ reconciling() ? 'Conciliando…' : 'Conciliar com a carteira' }}
          </button>
        </div>
      </div>

      @if (reconciliation()) {
        <div class="row">
          <div>
            <div class="name">{{ reconciliation()!.matched.length }} conciliada(s)</div>
            <div class="meta">{{ reconciliation()!.unmatched.length }} pendente(s)</div>
          </div>
          <button class="btn secondary" (click)="loadDivergences()">
            {{ divergences() ? 'Atualizar divergências' : 'Ver divergências' }}
          </button>
        </div>
      }

      @if (suggestions().length) {
        <h3 style="font-size:14px;margin:14px 0 8px">Sugestões para confirmar</h3>
        <div class="list">
          @for (sug of suggestions(); track sug.bankTransaction.id) {
            <div class="row" style="align-items:flex-start">
              <div style="flex:1">
                <div class="name">
                  {{ sug.bankTransaction.description }}
                  <span class="badge {{ sug.status === 'suggested' ? 'ok' : 'off' }}">{{ sug.status === 'suggested' ? 'sugerido' : 'sem match' }}</span>
                </div>
                <div class="meta">
                  {{ sug.bankTransaction.date | date: 'dd/MM/yyyy' }} ·
                  {{ sug.bankTransaction.amount >= 0 ? '+' : '' }}R$ {{ fmt(sug.bankTransaction.amount) }}
                </div>
                @if (sug.candidates.length) {
                  <div style="margin-top:8px;display:flex;flex-direction:column;gap:6px">
                    @for (cand of sug.candidates; track cand.transactionId) {
                      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
                        <span class="muted small">
                          {{ cand.symbol }} · {{ cand.type }} · {{ cand.quantity }} × R$ {{ fmt(cand.price) }} ·
                          {{ cand.date | date: 'dd/MM/yyyy' }} · escore {{ cand.score.toFixed(2) }}
                          ({{ cand.reasons.join(', ') }})
                        </span>
                        <button class="btn secondary" style="padding:6px 10px;min-height:36px" (click)="confirmMatch(sug.bankTransaction.id, cand.transactionId)">
                          Confirmar
                        </button>
                      </div>
                    }
                  </div>
                } @else {
                  <div class="muted small">Nenhum candidato na carteira para este lançamento.</div>
                }
              </div>
            </div>
          }
        </div>
      }

      @if (divergences(); as div) {
        <h3 style="font-size:14px;margin:14px 0 8px">
          Divergências ({{ div.period.days }} dias) — extrato {{ div.totals.bankUnmatchedCount }} ×
          carteira {{ div.totals.portfolioOrphansCount }} · diferença R$ {{ fmt(div.totals.diff) }}
        </h3>
        <div class="grid-2">
          <div class="list">
            @for (b of div.bankUnmatched.slice(0, 8); track b.id) {
              <div class="row">
                <div>
                  <div class="name">{{ b.description }}</div>
                  <div class="meta">{{ b.date | date: 'dd/MM/yyyy' }}</div>
                </div>
                <span class="hint {{ b.amount >= 0 ? 'up' : 'down' }}">
                  {{ b.amount >= 0 ? '+' : '' }}R$ {{ fmt(b.amount) }}
                </span>
              </div>
            }
            @empty {
              <div class="muted small">Extrato sem pendências no período.</div>
            }
          </div>
          <div class="list">
            @for (o of div.portfolioOrphans.slice(0, 8); track o.id) {
              <div class="row">
                <div>
                  <div class="name">{{ o.symbol }} — {{ o.type }}</div>
                  <div class="meta">{{ o.date | date: 'dd/MM/yyyy' }} · {{ o.quantity }} × R$ {{ fmt(o.price) }}</div>
                </div>
                <span class="hint {{ o.cashValue >= 0 ? 'up' : 'down' }}">
                  {{ o.cashValue >= 0 ? '+' : '' }}R$ {{ fmt(o.cashValue) }}
                </span>
              </div>
            }
            @empty {
              <div class="muted small">Carteira sem órfãos no período.</div>
            }
          </div>
        </div>
      }
    </section>

    <section class="section">
      <h2>Importar extrato</h2>
      <div class="grid-2">
        <div class="field">
          <label>Nome da conta</label>
          <input class="input" [(ngModel)]="name" placeholder="Ex.: Conta PF — Nubank" />
        </div>
        <div class="field">
          <label>Instituição</label>
          <input class="input" [(ngModel)]="institution" placeholder="Ex.: Nubank" />
        </div>
      </div>

      <div class="field">
        <label>Enviar arquivo (OFX, CSV, PDF ou extrato CEI/B3 em CSV)</label>
        <input class="input" type="file" accept=".ofx,.csv,.pdf" (change)="onFileSelected($event)" />
        <p class="muted small" style="margin:6px 0 0">
          Corretoras (passo seguro): exporte o arquivo no site da corretora/CEI e envie aqui.
          Não pedimos nem guardamos senha de corretora — só o arquivo.
        </p>
        <button class="btn" style="margin-top:8px" [disabled]="uploading() || !file || !name.trim()" (click)="uploadFile()">
          {{ uploading() ? 'Enviando…' : 'Enviar arquivo' }}
        </button>
      </div>

      <div class="field" style="margin-top:16px">
        <label>…ou cole o conteúdo (OFX/CSV/CEI/B3)</label>
        <select class="input" [(ngModel)]="format" style="margin-bottom:8px">
          <option value="OFX">OFX (.ofx)</option>
          <option value="CSV">CSV</option>
          <option value="CEI">CEI (CSV da corretora)</option>
          <option value="B3">B3 (movimentação em CSV)</option>
        </select>
        <textarea class="input" rows="5" [(ngModel)]="content" placeholder="Cole o conteúdo do arquivo…"></textarea>
        <button class="btn" style="margin-top:8px" [disabled]="importing() || !name.trim() || !content.trim()" (click)="importStatement()">
          {{ importing() ? 'Importando…' : 'Importar conteúdo' }}
        </button>
      </div>

      @if (error()) {
        <div class="alert error">{{ error() }}</div>
      }
      @if (okMsg()) {
        <div class="alert ok">{{ okMsg() }}</div>
      }
    </section>

    <section class="section">
      <h2>Extratos importados</h2>
      @if (!statements().length) {
        <div class="muted">Nenhum extrato ainda.</div>
      }
      <div class="list">
        @for (statement of statements(); track statement.id) {
          <div class="row" style="cursor:pointer" (click)="select(statement.id)">
            <div>
              <div class="name">
                {{ statement.name }}
                <span class="badge off">{{ statement.source }}</span>
              </div>
              <div class="meta">
                {{ statement._count?.transactions || 0 }} transações
                @if (statement.institution) { · {{ statement.institution }} }
              </div>
            </div>
            <button class="btn secondary" (click)="remove(statement.id, $event)">Excluir</button>
          </div>
        }
      </div>
    </section>

    @if (selected()) {
      <section class="section">
        <h2>Transações — {{ selected()?.name }}</h2>
        <div class="list">
          @for (transaction of transactions(); track transaction.id) {
            <div class="row">
              <div style="flex:1">
                <div class="name">
                  {{ transaction.description }}
                  @if (transaction.reconciledAt) {
                    <span class="badge ok">conciliado</span>
                  }
                </div>
                <div class="meta">{{ transaction.date | date: 'dd/MM/yyyy' }}</div>
              </div>
              <div class="hint {{ transaction.amount >= 0 ? 'up' : 'down' }}">
                {{ transaction.amount >= 0 ? '+' : '' }}R$ {{ fmt(transaction.amount) }}
              </div>
              <select class="input" style="max-width:150px" [value]="transaction.category || 'Outros'" (change)="changeCategory(transaction.id, $event)">
                @for (category of categories(); track category) {
                  <option [value]="category">{{ category }}</option>
                }
              </select>
            </div>
          }
        </div>
      </section>
    }
  `,
})
export class BankingComponent {
  private readonly api = inject(ApiService);

  readonly statements = signal<BankStatement[]>([]);
  readonly summary = signal<Summary | null>(null);
  readonly categories = signal<string[]>([]);
  readonly reconciliation = signal<Reconciliation | null>(null);
  readonly suggestions = signal<Suggestion[]>([]);
  readonly divergences = signal<DivergenceReport | null>(null);
  readonly selected = signal<BankStatement | null>(null);
  readonly transactions = signal<BankTransaction[]>([]);
  readonly importing = signal(false);
  readonly uploading = signal(false);
  readonly reconciling = signal(false);
  readonly loadingSug = signal(false);
  readonly error = signal<string | null>(null);
  readonly okMsg = signal<string | null>(null);

  name = '';
  institution = '';
  format = 'OFX';
  content = '';
  file: File | null = null;

  constructor() {
    this.load();
    this.api.get<string[]>('/banking/categories').subscribe({
      next: (items) => this.categories.set(items),
    });
    this.loadReconciliation();
    this.loadSuggestions();
  }

  loadReconciliation() {
    this.api.get<Reconciliation>('/banking/reconciliation').subscribe({
      next: (result) => this.reconciliation.set(result),
    });
  }

  loadSuggestions() {
    this.loadingSug.set(true);
    this.api.get<Suggestion[]>('/banking/reconciliation/suggestions').subscribe({
      next: (items) => {
        this.loadingSug.set(false);
        this.suggestions.set(items);
      },
      error: (err) => {
        this.loadingSug.set(false);
        this.error.set(err?.error?.message || 'Falha ao carregar sugestões.');
      },
    });
  }

  confirmMatch(bankTransactionId: string, portfolioTransactionId: string) {
    this.api
      .post('/banking/reconciliation/confirm', { bankTransactionId, portfolioTransactionId })
      .subscribe({
        next: () => {
          this.okMsg.set('Vínculo confirmado.');
          this.loadSuggestions();
          this.loadReconciliation();
        },
        error: (err) => this.error.set(err?.error?.message || 'Falha ao confirmar.'),
      });
  }

  loadDivergences() {
    this.api.get<DivergenceReport>('/banking/divergences').subscribe({
      next: (report) => this.divergences.set(report),
      error: (err) => this.error.set(err?.error?.message || 'Falha ao carregar divergências.'),
    });
  }

  runReconcile() {
    this.reconciling.set(true);
    this.error.set(null);
    this.okMsg.set(null);
    this.api.post<{ matched: number; unmatched: number; total: number }>('/banking/reconcile', {}).subscribe({
      next: (res) => {
        this.reconciling.set(false);
        this.okMsg.set(`Conciliação: ${res.matched} casada(s), ${res.unmatched} pendente(s).`);
        this.load();
        this.loadReconciliation();
        this.loadSuggestions();
      },
      error: (err) => {
        this.reconciling.set(false);
        this.error.set(err?.error?.message || 'Falha ao conciliar.');
      },
    });
  }

  load() {
    this.api.get<BankStatement[]>('/banking/statements').subscribe({
      next: (items) => this.statements.set(items),
    });
    this.api.get<Summary>('/banking/summary').subscribe({
      next: (summary) => this.summary.set(summary),
    });
  }

  expenseCategories(): CategoryBucket[] {
    return (this.summary()?.byCategory || []).filter((c) => c.expense < 0);
  }

  barWidth(expense: number): number {
    const max = Math.max(1, ...(this.summary()?.byCategory || []).map((c) => Math.abs(c.expense)));
    return Math.round((Math.abs(expense) / max) * 100);
  }

  onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    this.file = input.files?.[0] || null;
  }

  uploadFile() {
    if (!this.file || !this.name.trim()) return;
    this.uploading.set(true);
    this.error.set(null);
    this.okMsg.set(null);

    const formData = new FormData();
    formData.append('file', this.file);
    formData.append('name', this.name.trim());
    formData.append('format', this.format);
    if (this.institution.trim()) formData.append('institution', this.institution.trim());

    this.api.postFormData<{ imported: number }>('/banking/statements/upload', formData).subscribe({
      next: (res) => {
        this.uploading.set(false);
        this.okMsg.set(`${res.imported} transação(ões) importada(s).`);
        this.file = null;
        this.name = '';
        this.institution = '';
        this.load();
      },
      error: (err) => {
        this.uploading.set(false);
        this.error.set(err?.error?.message || 'Falha ao enviar o arquivo.');
      },
    });
  }

  importStatement() {
    this.importing.set(true);
    this.error.set(null);
    this.okMsg.set(null);
    this.api
      .post<{ imported: number }>('/banking/statements', {
        name: this.name,
        institution: this.institution || undefined,
        format: this.format,
        content: this.content,
      })
      .subscribe({
        next: (res) => {
          this.importing.set(false);
          this.okMsg.set(`${res.imported} transação(ões) importada(s).`);
          this.content = '';
          this.name = '';
          this.institution = '';
          this.load();
        },
        error: (err) => {
          this.importing.set(false);
          this.error.set(err?.error?.message || 'Falha ao importar.');
        },
      });
  }

  select(id: string) {
    const statement = this.statements().find((s) => s.id === id);
    this.selected.set(statement || null);
    this.api
      .get<{ transactions: BankTransaction[] }>(`/banking/statements/${id}`)
      .subscribe({
        next: (res) => this.transactions.set(res.transactions),
      });
  }

  changeCategory(id: string, event: Event) {
    const category = (event.target as HTMLSelectElement).value;
    this.api.patch(`/banking/transactions/${id}`, { category }).subscribe({
      next: () => this.load(),
    });
  }

  remove(id: string, event: Event) {
    event.stopPropagation();
    this.api.delete(`/banking/statements/${id}`).subscribe({
      next: () => {
        if (this.selected()?.id === id) {
          this.selected.set(null);
          this.transactions.set([]);
        }
        this.load();
      },
    });
  }

  fmt(value: number | undefined | null): string {
    if (value == null || !Number.isFinite(value)) return '0,00';
    return Math.abs(value).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
}
