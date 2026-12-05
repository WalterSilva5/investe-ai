import { DatePipe, SlicePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';

interface Overview {
  counts: { users: number; tenants: number; portfolios: number; transactions: number };
  aiUsage: { tokensIn: number; tokensOut: number; cost: number };
  recentAudits: Array<{
    id: string;
    action: string;
    entity?: string;
    createdAt: string;
    tenantId: string;
  }>;
}

interface AdminUser {
  id: string;
  email: string;
  name?: string;
  status: string;
  createdAt: string;
  tokensThisMonth: number;
  memberships: Array<{ role: string; tenant: { id: string; name: string } }>;
}

interface UsageRow {
  tenantId: string;
  tenantName: string;
  tokensIn: number;
  tokensOut: number;
  cost: number;
}

interface BackupFile {
  file: string;
  sizeBytes: number;
  createdAt: string;
}

interface AuditItem {
  id: string;
  action: string;
  entity?: string | null;
  entityId?: string | null;
  userEmail?: string | null;
  createdAt: string;
}

interface AuditResponse {
  items: AuditItem[];
  total: number;
  take: number;
  skip: number;
}

const AUDIT_TAKE = 20;

@Component({
  selector: 'app-admin',
  imports: [SlicePipe, DatePipe, FormsModule],
  styles: [
    `
      .btn.small {
        padding: 4px 10px;
        font-size: 12px;
        min-height: 0;
      }
      .btn.danger {
        background: var(--danger);
        border-color: var(--danger);
        margin-left: 6px;
      }
      .btn.danger:hover {
        filter: brightness(0.92);
      }
    `,
  ],
  template: `
    <h1 class="page-title">Admin</h1>
    <p class="page-sub">Visão geral de usuários, tenants e uso de IA.</p>

    @if (error()) {
      <div class="alert error">{{ error() }}</div>
    }

    @if (overview(); as o) {
      <div class="cards">
        <div class="card">
          <h3>Usuários</h3>
          <div class="value">{{ o.counts.users }}</div>
        </div>
        <div class="card">
          <h3>Tenants</h3>
          <div class="value">{{ o.counts.tenants }}</div>
        </div>
        <div class="card">
          <h3>Carteiras</h3>
          <div class="value">{{ o.counts.portfolios }}</div>
        </div>
        <div class="card">
          <h3>Transações</h3>
          <div class="value">{{ o.counts.transactions }}</div>
        </div>
        <div class="card">
          <h3>Tokens de IA (mês)</h3>
          <div class="value">{{ o.aiUsage.tokensIn + o.aiUsage.tokensOut }}</div>
          <div class="hint">in {{ o.aiUsage.tokensIn }} · out {{ o.aiUsage.tokensOut }}</div>
        </div>
      </div>

      <section class="section">
        <h2>Backup do banco</h2>
        <p class="muted small">
          Automático todo dia às 2h (retenção de 7 dias). Restaurar troca o banco atual —
          reinicie a API em seguida.
        </p>
        @if (backupMsg()) {
          <div class="alert ok">{{ backupMsg() }}</div>
        }
        @if (backupError()) {
          <div class="alert error">{{ backupError() }}</div>
        }
        <div style="display:flex;gap:8px;margin:10px 0">
          <button class="btn" (click)="loadBackups()" [disabled]="backupBusy()">Atualizar</button>
          <button class="btn" (click)="runBackup()" [disabled]="backupBusy()">
            {{ backupBusy() ? 'Aguarde…' : 'Fazer backup agora' }}
          </button>
        </div>
        <div class="card" style="padding:0;overflow:auto">
          <table style="width:100%;border-collapse:collapse;font-size:13px">
            <thead>
              <tr style="text-align:left;background:#f9fafb">
                <th style="padding:10px 12px">Arquivo</th>
                <th style="padding:10px 12px">Criado em</th>
                <th style="padding:10px 12px">Tamanho</th>
                <th style="padding:10px 12px">Ações</th>
              </tr>
            </thead>
            <tbody>
              @for (b of backups(); track b.file) {
                <tr style="border-top:1px solid var(--border)">
                  <td style="padding:9px 12px">{{ b.file }}</td>
                  <td style="padding:9px 12px">{{ b.createdAt | date:'dd/MM/yyyy HH:mm' }}</td>
                  <td style="padding:9px 12px">{{ formatSize(b.sizeBytes) }}</td>
                  <td style="padding:9px 12px;white-space:nowrap">
                    <button class="btn small" (click)="downloadBackup(b.file)">Baixar</button>
                    <button class="btn small danger" (click)="restoreBackup(b.file)">Restaurar</button>
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="4" style="padding:12px" class="muted">Nenhum backup ainda.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>

      <section class="section">
        <h2>Auditoria</h2>
        <p class="muted small">Eventos do workspace atual (mais recentes primeiro).</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0">
          <input
            class="input"
            style="max-width:150px"
            type="date"
            [(ngModel)]="auditFrom"
            aria-label="De"
          />
          <input
            class="input"
            style="max-width:150px"
            type="date"
            [(ngModel)]="auditTo"
            aria-label="Até"
          />
          <input
            class="input"
            style="max-width:220px"
            placeholder="Filtrar por ação (ex.: ai.chat)"
            [(ngModel)]="auditAction"
            (keyup.enter)="loadAudits(true)"
          />
          <button class="btn" (click)="loadAudits(true)">Filtrar</button>
          <button class="btn" (click)="clearAuditFilters()">Limpar</button>
        </div>
        @if (auditError()) {
          <div class="alert error">{{ auditError() }}</div>
        }
        <div class="card" style="padding:0;overflow:auto">
          <table style="width:100%;border-collapse:collapse;font-size:13px">
            <thead>
              <tr style="text-align:left;background:#f9fafb">
                <th style="padding:10px 12px">Data</th>
                <th style="padding:10px 12px">Ação</th>
                <th style="padding:10px 12px">Entidade</th>
                <th style="padding:10px 12px">Usuário</th>
              </tr>
            </thead>
            <tbody>
              @for (event of audits(); track event.id) {
                <tr style="border-top:1px solid var(--border)">
                  <td style="padding:9px 12px">{{ event.createdAt | date:'dd/MM/yyyy HH:mm' }}</td>
                  <td style="padding:9px 12px">{{ event.action }}</td>
                  <td style="padding:9px 12px">{{ event.entity || '—' }}</td>
                  <td style="padding:9px 12px">{{ event.userEmail || '—' }}</td>
                </tr>
              } @empty {
                <tr><td colspan="4" style="padding:12px" class="muted">Sem eventos no filtro.</td></tr>
              }
            </tbody>
          </table>
        </div>
        <div style="display:flex;gap:8px;align-items:center;margin-top:10px">
          <button class="btn small" (click)="prevAuditPage()" [disabled]="auditPage() === 0">
            ← Anterior
          </button>
          <span class="muted small">Página {{ auditPage() + 1 }} de {{ auditPages() }}</span>
          <button
            class="btn small"
            (click)="nextAuditPage()"
            [disabled]="auditPage() + 1 >= auditPages()"
          >
            Próxima →
          </button>
        </div>
      </section>

      <section class="section">
        <h2>Usuários</h2>
        <div class="card" style="padding:0;overflow:auto">
          <table style="width:100%;border-collapse:collapse;font-size:13px">
            <thead>
              <tr style="text-align:left;background:#f9fafb">
                <th style="padding:10px 12px">E-mail</th>
                <th style="padding:10px 12px">Nome</th>
                <th style="padding:10px 12px">Tenant</th>
                <th style="padding:10px 12px">Papel</th>
                <th style="padding:10px 12px">Tokens/mês</th>
                <th style="padding:10px 12px">Criado</th>
              </tr>
            </thead>
            <tbody>
              @for (user of users(); track user.id) {
                <tr style="border-top:1px solid var(--border)">
                  <td style="padding:9px 12px">{{ user.email }}</td>
                  <td style="padding:9px 12px">{{ user.name || '—' }}</td>
                  <td style="padding:9px 12px">{{ user.memberships[0]?.tenant?.name || '—' }}</td>
                  <td style="padding:9px 12px">{{ user.memberships[0]?.role || '—' }}</td>
                  <td style="padding:9px 12px">{{ user.tokensThisMonth }}</td>
                  <td style="padding:9px 12px">{{ user.createdAt | slice:0:10 }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>

      <div class="grid-2" style="margin-top:20px">
        <section class="card">
          <h3>Uso de IA por tenant (mês)</h3>
          <div class="list" style="margin-top:10px">
            @for (row of usage(); track row.tenantId) {
              <div class="row">
                <div>
                  <div class="name">{{ row.tenantName }}</div>
                  <div class="meta">in {{ row.tokensIn }} · out {{ row.tokensOut }}</div>
                </div>
                <strong>{{ row.tokensIn + row.tokensOut }}</strong>
              </div>
            } @empty {
              <p class="muted small">Sem uso no mês.</p>
            }
          </div>
        </section>

        <section class="card">
          <h3>Auditoria recente</h3>
          <div class="list" style="margin-top:10px">
            @for (event of o.recentAudits; track event.id) {
              <div class="row">
                <div>
                  <div class="name">{{ event.action }}</div>
                  <div class="meta">{{ event.entity || '—' }} · {{ event.createdAt | slice:0:16 }}</div>
                </div>
              </div>
            } @empty {
              <p class="muted small">Sem eventos.</p>
            }
          </div>
        </section>
      </div>
    } @else if (!error()) {
      <p class="muted">Carregando…</p>
    }
  `,
})
export class AdminComponent {
  private readonly api = inject(ApiService);

  readonly overview = signal<Overview | null>(null);
  readonly users = signal<AdminUser[]>([]);
  readonly usage = signal<UsageRow[]>([]);
  readonly error = signal<string | null>(null);

  readonly backups = signal<BackupFile[]>([]);
  readonly backupMsg = signal<string | null>(null);
  readonly backupError = signal<string | null>(null);
  readonly backupBusy = signal(false);

  readonly audits = signal<AuditItem[]>([]);
  readonly auditTotal = signal(0);
  readonly auditError = signal<string | null>(null);
  readonly auditPage = signal(0);
  readonly auditPages = computed(() =>
    Math.max(1, Math.ceil(this.auditTotal() / AUDIT_TAKE)),
  );
  auditFrom = '';
  auditTo = '';
  auditAction = '';

  constructor() {
    this.api.get<Overview>('/admin/overview').subscribe({
      next: (overview) => this.overview.set(overview),
      error: (err) => this.fail(err),
    });
    this.api.get<AdminUser[]>('/admin/users').subscribe({
      next: (users) => this.users.set(users),
      error: (err) => this.fail(err),
    });
    this.api.get<UsageRow[]>('/admin/usage').subscribe({
      next: (usage) => this.usage.set(usage),
      error: (err) => this.fail(err),
    });
    this.loadBackups();
    this.loadAudits(true);
  }

  loadBackups(): void {
    this.backupError.set(null);
    this.api.get<BackupFile[]>('/backup/list').subscribe({
      next: (files) => this.backups.set(files),
      error: (err) =>
        this.backupError.set(err?.error?.message || 'Falha ao listar backups.'),
    });
  }

  runBackup(): void {
    this.backupBusy.set(true);
    this.backupError.set(null);
    this.backupMsg.set(null);
    this.api.post<BackupFile>('/backup/run', {}).subscribe({
      next: (file) => {
        this.backupBusy.set(false);
        this.backupMsg.set(`Backup criado: ${file.file}`);
        this.loadBackups();
      },
      error: (err) => {
        this.backupBusy.set(false);
        this.backupError.set(err?.error?.message || 'Falha ao criar backup.');
      },
    });
  }

  downloadBackup(file: string): void {
    this.api.getBlob(`/backup/download?file=${encodeURIComponent(file)}`).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = file;
        link.click();
        URL.revokeObjectURL(url);
      },
      error: (err) =>
        this.backupError.set(err?.error?.message || 'Falha ao baixar backup.'),
    });
  }

  restoreBackup(file: string): void {
    if (!window.confirm(`Restaurar o banco a partir de ${file}? O banco atual será substituído.`)) {
      return;
    }
    this.backupMsg.set(null);
    this.backupError.set(null);
    this.api.post<{ restored: string }>('/backup/restore', { file }).subscribe({
      next: (result) =>
        this.backupMsg.set(
          `Banco restaurado a partir de ${result.restored}. Reinicie a API.`,
        ),
      error: (err) =>
        this.backupError.set(err?.error?.message || 'Falha ao restaurar backup.'),
    });
  }

  loadAudits(resetPage = false): void {
    if (resetPage) this.auditPage.set(0);
    this.auditError.set(null);
    const params = new URLSearchParams({
      take: String(AUDIT_TAKE),
      skip: String(this.auditPage() * AUDIT_TAKE),
    });
    if (this.auditFrom) params.set('from', new Date(`${this.auditFrom}T00:00:00`).toISOString());
    if (this.auditTo) params.set('to', new Date(`${this.auditTo}T23:59:59`).toISOString());
    if (this.auditAction.trim()) params.set('action', this.auditAction.trim());
    this.api.get<AuditResponse>(`/audit?${params.toString()}`).subscribe({
      next: (response) => {
        this.audits.set(response.items);
        this.auditTotal.set(response.total);
      },
      error: (err) =>
        this.auditError.set(err?.error?.message || 'Falha ao carregar auditoria.'),
    });
  }

  clearAuditFilters(): void {
    this.auditFrom = '';
    this.auditTo = '';
    this.auditAction = '';
    this.loadAudits(true);
  }

  prevAuditPage(): void {
    if (this.auditPage() === 0) return;
    this.auditPage.update((page) => page - 1);
    this.loadAudits();
  }

  nextAuditPage(): void {
    if (this.auditPage() + 1 >= this.auditPages()) return;
    this.auditPage.update((page) => page + 1);
    this.loadAudits();
  }

  formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  private fail(err: any) {
    this.error.set(
      err?.status === 403
        ? 'Acesso restrito. Defina ADMIN_EMAILS no .env e reinicie a API.'
        : err?.error?.message || 'Falha ao carregar o admin.',
    );
  }
}
