import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';

interface Provider {
  id: string;
  name: string;
  kind: string;
  configured: boolean;
  model: string;
  baseUrl: string;
  docs?: string;
}

interface Invite {
  id: string;
  email: string;
  role: string;
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  expiresAt: string;
}

@Component({
  selector: 'app-settings',
  imports: [FormsModule],
  template: `
    <h1 class="page-title">Provedores de IA</h1>
    <p class="page-sub">
      A chave é armazenada criptografada. OpenCode é o provedor padrão inicial.
    </p>

    <div class="grid-2">
      <section class="card">
        <h3>Disponíveis</h3>
        <div class="list" style="margin-top:10px">
          @for (provider of providers(); track provider.id) {
            <button
              class="row"
              style="width:100%;text-align:left;cursor:pointer;background:#fff"
              (click)="select(provider)"
            >
              <div>
                <div class="name">{{ provider.name }}</div>
                <div class="meta">{{ provider.model || 'sem modelo' }}</div>
              </div>
              <span class="badge" [class.ok]="provider.configured" [class.off]="!provider.configured">
                {{ provider.configured ? 'configurado' : 'pendente' }}
              </span>
            </button>
          }
        </div>
      </section>

      <section class="card">
        <h3>Configurar {{ selected()?.name || 'provedor' }}</h3>

        <div class="field">
          <label for="apiKey">API key</label>
          <input id="apiKey" class="input" type="password" [(ngModel)]="apiKey" placeholder="cole a chave" />
        </div>

        <div class="field">
          <label for="model">Modelo</label>
          @if (models().length) {
            <select id="model" class="input" [(ngModel)]="model">
              @for (m of models(); track m) {
                <option [value]="m">{{ m }}</option>
              }
            </select>
            <p class="small muted" style="margin-top:6px">
              {{ models().length }} modelo(s) retornado(s) pelo provedor.
            </p>
          } @else {
            <input id="model" class="input" [(ngModel)]="model" [placeholder]="selected()?.model || 'modelo'" />
            <p class="small muted" style="margin-top:6px">
              Clique em "Testar conexão" para listar os modelos disponíveis.
            </p>
          }
        </div>

        <div class="field">
          <label for="baseUrl">Base URL</label>
          <input id="baseUrl" class="input" [(ngModel)]="baseUrl" [placeholder]="selected()?.baseUrl || ''" />
        </div>

        @if (message()) {
          <div class="alert" [class.ok]="ok()" [class.error]="!ok()">{{ message() }}</div>
        }

        <div style="display:flex;gap:10px;margin-top:18px">
          <button class="btn" [disabled]="(!apiKey && !selected()?.configured) || saving()" (click)="save()">
            {{ saving() ? 'Salvando…' : 'Salvar' }}
          </button>
          <button class="btn secondary" [disabled]="testing()" (click)="test()">
            {{ testing() ? 'Testando…' : 'Testar conexão' }}
          </button>
        </div>

        <p class="small muted" style="margin-top:14px">
          A chave nunca é devolvida pela API — para trocá-la, salve uma nova. Salvar sem preencher a
          chave atualiza apenas o modelo/base URL.
        </p>
      </section>
    </div>

    <section class="card" style="margin-top:20px">
      <h3>Membros do workspace (beta fechado)</h3>
      <p class="small muted">Convites por e-mail com papel. Apenas OWNER/ADMIN convidam.</p>

      @if (canManageInvites()) {
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
          <input
            class="input"
            style="max-width:260px"
            type="email"
            [(ngModel)]="inviteEmail"
            placeholder="convidado@exemplo.com"
          />
          <select class="input" style="max-width:160px" [(ngModel)]="inviteRole">
            <option value="VIEWER">VIEWER</option>
            <option value="MEMBER">MEMBER</option>
            <option value="ADMIN">ADMIN</option>
          </select>
          <button class="btn" [disabled]="inviting() || !inviteEmail.trim()" (click)="sendInvite()">
            {{ inviting() ? 'Enviando…' : 'Convidar' }}
          </button>
        </div>
      } @else {
        <p class="small muted" style="margin-top:8px">
          Seu papel neste workspace ({{ myRole() || '—' }}) não permite convidar.
        </p>
      }

      @if (inviteMessage()) {
        <div class="alert" [class.ok]="inviteOk()" [class.error]="!inviteOk()" style="margin-top:10px">
          {{ inviteMessage() }}
        </div>
      }

      <div class="list" style="margin-top:12px">
        @for (invite of invites(); track invite.id) {
          <div class="row">
            <div>
              <div class="name">{{ invite.email }}</div>
              <div class="meta">{{ invite.role }} · {{ invite.status }} · expira {{ invite.expiresAt.slice(0, 10) }}</div>
            </div>
            @if (invite.status === 'pending' && canManageInvites()) {
              <button class="btn secondary" (click)="revokeInvite(invite.id)">Revogar</button>
            }
          </div>
        } @empty {
          <p class="muted small">{{ invitesError() || 'Nenhum convite ainda.' }}</p>
        }
      </div>
    </section>
  `,
})
export class SettingsComponent {
  private readonly api = inject(ApiService);
  readonly auth = inject(AuthService);

  readonly providers = signal<Provider[]>([]);
  readonly selected = signal<Provider | null>(null);
  readonly message = signal<string | null>(null);
  readonly ok = signal(false);
  readonly saving = signal(false);
  readonly testing = signal(false);
  readonly models = signal<string[]>([]);

  readonly invites = signal<Invite[]>([]);
  readonly invitesError = signal<string | null>(null);
  readonly inviteMessage = signal<string | null>(null);
  readonly inviteOk = signal(false);
  readonly inviting = signal(false);
  readonly myRole = computed(
    () =>
      this.auth.memberships().find((m) => m.tenantId === this.auth.tenantId())?.role || null,
  );
  readonly canManageInvites = computed(
    () => this.myRole() === 'OWNER' || this.myRole() === 'ADMIN',
  );

  apiKey = '';
  model = '';
  baseUrl = '';
  inviteEmail = '';
  inviteRole: 'VIEWER' | 'MEMBER' | 'ADMIN' = 'MEMBER';

  constructor() {
    this.load();
    this.loadInvites();
  }

  select(provider: Provider) {
    this.selected.set(provider);
    this.model = provider.model;
    this.baseUrl = provider.baseUrl;
    this.apiKey = '';
    this.models.set([]);
    this.message.set(null);
  }

  save() {
    const provider = this.selected();
    if (!provider) return;
    if (!this.apiKey && !provider.configured) {
      this.ok.set(false);
      this.message.set('Informe a chave para configurar este provedor.');
      return;
    }
    this.saving.set(true);
    this.message.set(null);

    this.api
      .post(`/ai/providers/${provider.id}/credential`, {
        apiKey: this.apiKey || undefined,
        model: this.model || undefined,
        baseUrl: this.baseUrl || undefined,
      })
      .subscribe({
        next: () => {
          const hadKey = Boolean(this.apiKey);
          this.ok.set(true);
          this.message.set(
            hadKey
              ? 'Chave salva com sucesso.'
              : 'Configuração atualizada (chave mantida).',
          );
          this.saving.set(false);
          this.apiKey = '';
          this.load();
        },
        error: (err) => {
          this.ok.set(false);
          this.message.set(err?.error?.message || 'Falha ao salvar.');
          this.saving.set(false);
        },
      });
  }

  test() {
    const provider = this.selected();
    if (!provider) return;
    this.testing.set(true);
    this.message.set(null);

    this.api
      .post<{ ok: boolean; message: string; models?: string[] }>(
        `/ai/providers/${provider.id}/test`,
        {
          apiKey: this.apiKey || undefined,
          model: this.model || undefined,
          baseUrl: this.baseUrl || undefined,
        },
      )
      .subscribe({
        next: (res) => {
          this.ok.set(res.ok);
          this.message.set(res.message);
          if (res.models?.length) {
            this.models.set(res.models);
            if (!this.model) this.model = res.models[0];
          }
          this.testing.set(false);
        },
        error: (err) => {
          this.ok.set(false);
          this.message.set(err?.error?.message || 'Falha no teste de conexão.');
          this.testing.set(false);
        },
      });
  }

  private load() {
    this.api.get<Provider[]>('/ai/providers').subscribe({
      next: (items) => {
        this.providers.set(items);
        if (!this.selected() && items.length) this.select(items[0]);
      },
    });
  }

  private loadInvites() {
    this.api.get<Invite[]>('/invites').subscribe({
      next: (items) => {
        this.invites.set(items);
        this.invitesError.set(null);
      },
      error: (err) => {
        this.invites.set([]);
        this.invitesError.set(
          err?.status === 403
            ? 'Sem permissão para ver convites neste workspace.'
            : err?.error?.message || 'Falha ao carregar convites.',
        );
      },
    });
  }

  sendInvite() {
    const email = this.inviteEmail.trim();
    if (!email) return;
    this.inviting.set(true);
    this.inviteMessage.set(null);
    this.api.post<{ invite: Invite; devToken?: string }>('/invites', { email, role: this.inviteRole }).subscribe({
      next: (res) => {
        this.inviteOk.set(true);
        this.inviteMessage.set(
          res.devToken
            ? `Convite criado. Sem SMTP configurado, compartilhe este link: ${window.location.origin}/verify-invite?token=${res.devToken}`
            : `Convite enviado para ${email}.`,
        );
        this.inviteEmail = '';
        this.inviting.set(false);
        this.loadInvites();
      },
      error: (err) => {
        this.inviteOk.set(false);
        this.inviteMessage.set(err?.error?.message || 'Falha ao convidar.');
        this.inviting.set(false);
      },
    });
  }

  revokeInvite(id: string) {
    this.api.delete(`/invites/${id}`).subscribe({
      next: () => this.loadInvites(),
      error: (err) => {
        this.inviteOk.set(false);
        this.inviteMessage.set(err?.error?.message || 'Falha ao revogar.');
      },
    });
  }
}
