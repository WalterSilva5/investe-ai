import { Component, computed, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { DrawerModule } from 'primeng/drawer';
import { SelectModule } from 'primeng/select';
import { DialogModule } from 'primeng/dialog';
import { ToastModule } from 'primeng/toast';
import { BadgeModule } from 'primeng/badge';
import { MessageService } from 'primeng/api';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { InsightsService } from '../../core/insights.service';
import { ChatWidgetComponent } from '../../shared/chat-widget.component';
import { NotificationsBellComponent } from '../../shared/notifications-bell.component';

interface NavItem {
  path: string;
  label: string;
  icon: string;
  /** Marca só a rota exata (evita o pai ficar ativo junto com uma rota filha). */
  exact?: boolean;
}

interface NavHub {
  id: string;
  label: string;
  icon: string;
  /** Hub de link único (sem filhos). */
  path?: string;
  exact?: boolean;
  items?: NavItem[];
}

@Component({
  selector: 'app-shell',
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    CommonModule,
    FormsModule,
    ButtonModule,
    DrawerModule,
    SelectModule,
    DialogModule,
    ToastModule,
    BadgeModule,
    ChatWidgetComponent,
    NotificationsBellComponent,
  ],
  providers: [MessageService],
  template: `
    <p-toast />
    <header class="topbar">
      <p-button icon="pi pi-bars" [text]="true" (onClick)="drawer.set(true)" ariaLabel="Abrir menu" />
      <div class="logo">wsi<span>-invest-ai</span></div>
      <div class="grow"></div>
      <app-notifications-bell />
      <p-button
        [icon]="dark() ? 'pi pi-sun' : 'pi pi-moon'"
        [text]="true"
        (onClick)="toggleDark()"
        ariaLabel="Alternar tema"
      />
    </header>

    <div class="layout">
      <aside class="sidebar desktop">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <div class="logo">wsi<span>-invest-ai</span></div>
          <app-notifications-bell />
        </div>
        <ng-container *ngTemplateOutlet="workspaceBlock" />
        <ng-container *ngTemplateOutlet="navBlock" />
        <div class="spacer"></div>
        <ng-container *ngTemplateOutlet="userBlock" />
      </aside>

      <main class="content">
        @if (showVerifyBanner()) {
          <div class="alert error" style="margin-bottom:12px">
            Seu e-mail ainda não foi confirmado. O app continua funcionando, mas confirme para
            garantir o acesso.
            <button type="button" class="link" (click)="resendVerification()" style="margin-left:8px">
              {{ resent() ? 'Link reenviado!' : 'Reenviar link' }}
            </button>
          </div>
        }
        <router-outlet />
      </main>
    </div>

    <app-chat-widget />

    <p-drawer
      [visible]="drawer()"
      (visibleChange)="drawer.set($event)"
      position="left"
      styleClass="mobile-drawer"
    >
      <aside class="sidebar" style="height:100%">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <div class="logo">wsi<span>-invest-ai</span></div>
          <app-notifications-bell />
        </div>
        <ng-container *ngTemplateOutlet="workspaceBlock" />
        <ng-container *ngTemplateOutlet="navBlock" />
        <div class="spacer"></div>
        <ng-container *ngTemplateOutlet="userBlock" />
      </aside>
    </p-drawer>

    <ng-template #workspaceBlock>
      <div class="workspace">
        <p-select
          [options]="workspaceOptions()"
          [(ngModel)]="selectedWorkspace"
          (onChange)="onWorkspaceSelect($event.value)"
          optionLabel="label"
          optionValue="value"
          placeholder="Workspace"
          appendTo="body"
          styleClass="w-full"
        />
        <button class="workspace-add" (click)="openDialog()" title="Novo workspace">+ workspace</button>
      </div>
    </ng-template>

    <ng-template #navBlock>
      @for (hub of navHubs(); track hub.id) {
        @if (hub.path) {
          <a
            [routerLink]="hub.path"
            routerLinkActive="active"
            [routerLinkActiveOptions]="{ exact: !!hub.exact }"
            (click)="drawer.set(false)"
          >
            <i class="pi {{ hub.icon }}"></i> {{ hub.label }}
          </a>
        } @else {
          <button
            type="button"
            class="nav-hub-head"
            [class.open]="isOpen(hub.id)"
            [class.active-child]="isHubActive(hub)"
            (click)="toggleHub(hub.id)"
            [attr.aria-expanded]="isOpen(hub.id)"
          >
            <i class="pi {{ hub.icon }}"></i>
            <span class="nav-hub-label">{{ hub.label }}</span>
            @if (hubBadge(hub) > 0) {
              <p-badge [value]="hubBadge(hub)" severity="info" />
            }
            <i class="pi pi-chevron-down nav-hub-caret"></i>
          </button>
          @if (isOpen(hub.id)) {
            <div class="nav-sub">
              @for (item of hub.items ?? []; track item.path) {
                <a
                  [routerLink]="item.path"
                  routerLinkActive="active"
                  [routerLinkActiveOptions]="{ exact: !!item.exact }"
                  (click)="drawer.set(false)"
                >
                  <i class="pi {{ item.icon }}"></i> {{ item.label }}
                  @if (item.path === '/app/insights' && insights.unread() > 0) {
                    <p-badge [value]="insights.unread()" severity="info" />
                  }
                  @if (item.path === '/app/admin') {
                    <i class="pi pi-lock" style="font-size:11px;opacity:.6"></i>
                  }
                </a>
              }
            </div>
          }
        }
      }
      <p-button
        [icon]="dark() ? 'pi pi-sun' : 'pi pi-moon'"
        [label]="dark() ? 'Claro' : 'Escuro'"
        [text]="true"
        size="small"
        (onClick)="toggleDark()"
      />
    </ng-template>

    <ng-template #userBlock>
      @if (auth.openMode()) {
        <div class="who">Modo local — sem login</div>
      } @else {
        <div class="who">{{ auth.user()?.email }}</div>
        <a href="javascript:void(0)" (click)="logout()">Sair</a>
      }
    </ng-template>

    <p-dialog
      header="Novo workspace"
      [visible]="dialog()"
      (visibleChange)="dialog.set($event)"
      [modal]="true"
      [style]="{ width: 'min(420px, 92vw)' }"
    >
      <div class="field">
        <label for="ws-name">Nome</label>
        <input id="ws-name" class="input" [(ngModel)]="companyName" placeholder="Ex.: Reserva, Empresa X" />
      </div>
      <div class="field">
        <label for="ws-kind">Tipo</label>
        <p-select
          inputId="ws-kind"
          [options]="[
            { label: 'Pessoal', value: 'PERSONAL' },
            { label: 'Empresa', value: 'COMPANY' },
          ]"
          [(ngModel)]="companyKind"
          appendTo="body"
          styleClass="w-full"
        />
      </div>
      @if (companyKind === 'COMPANY') {
        <div class="field">
          <label for="ws-cnpj">CNPJ (opcional)</label>
          <input id="ws-cnpj" class="input" [(ngModel)]="companyCnpj" placeholder="00.000.000/0001-00" />
        </div>
      }
      @if (companyError()) {
        <div class="alert error">{{ companyError() }}</div>
      }
      <ng-template #footer>
        <p-button label="Cancelar" severity="secondary" [text]="true" (onClick)="dialog.set(false)" />
        <p-button
          label="Criar"
          [loading]="creating()"
          [disabled]="!companyName.trim()"
          (onClick)="createCompany()"
        />
      </ng-template>
    </p-dialog>
  `,
})
export class ShellComponent {
  readonly auth = inject(AuthService);
  readonly insights = inject(InsightsService);
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly toast = inject(MessageService);

  readonly drawer = signal(false);
  readonly dialog = signal(false);
  readonly creating = signal(false);
  readonly resent = signal(false);
  readonly showVerifyBanner = computed(
    () => !this.auth.openMode() && !!this.auth.user() && this.auth.user()?.emailVerified === false,
  );
  readonly companyError = signal<string | null>(null);
  readonly dark = signal(localStorage.getItem('wsi.theme') !== 'light');

  companyName = '';
  companyKind: 'PERSONAL' | 'COMPANY' = 'PERSONAL';
  companyCnpj = '';
  selectedWorkspace = '';

  /** Menu enxuto: 2 atalhos + 5 hubs expansíveis (27 telas preservadas). */
  readonly navHubs = signal<NavHub[]>([
    { id: 'home', label: 'Visão geral', icon: 'pi-home', path: '/app/overview', exact: true },
    { id: 'chat', label: 'Chat', icon: 'pi-comments', path: '/app/chat', exact: true },
    {
      id: 'investir',
      label: 'Investir',
      icon: 'pi-compass',
      items: [
        { path: '/app/opportunities', label: 'Radar de oportunidades', icon: 'pi-compass' },
        { path: '/app/insights', label: 'Insights de IA', icon: 'pi-sparkles' },
        { path: '/app/tracking', label: 'Tracking de ações', icon: 'pi-chart-bar' },
        { path: '/app/discovery', label: 'Descobertas', icon: 'pi-search' },
        { path: '/app/analysis', label: 'Análise', icon: 'pi-chart-line' },
        { path: '/app/analista', label: 'Analista de dicas', icon: 'pi-eye' },
      ],
    },
    {
      id: 'treinar',
      label: 'Treinar',
      icon: 'pi-sliders-h',
      items: [
        { path: '/app/prediction', label: 'Mesa de previsões', icon: 'pi-bolt', exact: true },
        { path: '/app/prediction/agents', label: 'Laboratório de estratégias', icon: 'pi-sliders-h' },
        { path: '/app/paper', label: 'Paper trading', icon: 'pi-money-bill' },
        { path: '/app/whatif', label: 'Simulador', icon: 'pi-replay' },
      ],
    },
    {
      id: 'dinheiro',
      label: 'Dinheiro',
      icon: 'pi-wallet',
      items: [
        { path: '/app/portfolio', label: 'Carteira', icon: 'pi-wallet' },
        { path: '/app/finance', label: 'Finanças', icon: 'pi-wallet' },
        { path: '/app/profile', label: 'Meu perfil', icon: 'pi-user' },
        { path: '/app/banking', label: 'Extratos', icon: 'pi-receipt' },
        { path: '/app/fixed-income', label: 'Renda fixa', icon: 'pi-percentage' },
      ],
    },
    {
      id: 'aprender',
      label: 'Aprender',
      icon: 'pi-book',
      items: [
        { path: '/app/teach', label: 'Trilhas de estudo', icon: 'pi-book' },
        { path: '/app/daily', label: 'Rotina diária', icon: 'pi-sun' },
        { path: '/app/notes', label: 'Diário', icon: 'pi-file-edit' },
        { path: '/app/learning', label: 'Autonomia do agente', icon: 'pi-graduation-cap' },
      ],
    },
    {
      id: 'sistema',
      label: 'Ajustes',
      icon: 'pi-cog',
      items: [
        { path: '/app/alerts', label: 'Alertas', icon: 'pi-bell' },
        { path: '/app/business', label: 'Oportunidades de negócio', icon: 'pi-briefcase' },
        { path: '/app/memories', label: 'Memórias', icon: 'pi-database' },
        { path: '/app/prompts', label: 'Prompts do agente', icon: 'pi-comment' },
        { path: '/app/settings', label: 'Provedores de IA', icon: 'pi-sliders-h' },
        { path: '/app/security', label: 'Segurança', icon: 'pi-shield' },
        { path: '/app/admin', label: 'Admin', icon: 'pi-cog' },
      ],
    },
  ]);

  readonly openHubs = signal<Set<string>>(this.restoreOpenHubs());

  toggleHub(id: string): void {
    const next = new Set(this.openHubs());
    if (next.has(id)) next.delete(id);
    else next.add(id);
    this.openHubs.set(next);
    try {
      localStorage.setItem('wsi.nav.open', JSON.stringify([...next]));
    } catch {
      /* ignora */
    }
  }

  isOpen(id: string): boolean {
    return this.openHubs().has(id);
  }

  isHubActive(hub: NavHub): boolean {
    const url = this.router.url.split('?')[0];
    return (hub.items ?? []).some((item) => url === item.path || url.startsWith(item.path + '/'));
  }

  hubBadge(hub: NavHub): number {
    if (hub.id !== 'investir') return 0;
    return this.insights.unread() ?? 0;
  }

  private restoreOpenHubs(): Set<string> {
    try {
      const raw = localStorage.getItem('wsi.nav.open');
      if (raw) return new Set(JSON.parse(raw) as string[]);
    } catch {
      /* ignora */
    }
    return new Set<string>();
  }

  constructor() {
    this.applyTheme();
    this.insights.refreshUnread();
    const current = this.auth.tenantId();
    if (current) this.selectedWorkspace = current;
    // Abre sozinho o hub da rota atual (ex.: recarregou dentro de Treinar).
    const url = this.router.url.split('?')[0];
    const active = this.navHubs().find((hub) =>
      (hub.items ?? []).some((item) => url === item.path || url.startsWith(item.path + '/')),
    );
    if (active && !this.openHubs().has(active.id)) {
      const next = new Set(this.openHubs());
      next.add(active.id);
      this.openHubs.set(next);
    }
    effect(() => {
      const t = this.auth.tenantId();
      if (t && t !== this.selectedWorkspace) this.selectedWorkspace = t;
    });
  }

  workspaceOptions() {
    return this.auth.memberships().map((m) => ({
      label: `${m.tenant.kind === 'COMPANY' ? '🏢' : '🏠'} ${m.tenant.name}`,
      value: m.tenantId,
    }));
  }

  onWorkspaceSelect(id: string) {
    if (id && id !== this.auth.tenantId()) {
      this.auth.selectTenant(id);
      this.drawer.set(false);
      window.location.reload();
    }
  }

  openDialog() {
    this.companyError.set(null);
    this.drawer.set(false);
    this.dialog.set(true);
  }

  createCompany() {
    if (!this.companyName.trim()) return;
    this.creating.set(true);
    this.companyError.set(null);
    this.api
      .post<{ id: string }>('/tenants', {
        name: this.companyName.trim(),
        cnpj: this.companyKind === 'COMPANY' ? this.companyCnpj.trim() || undefined : undefined,
        kind: this.companyKind,
      })
      .subscribe({
        next: (tenant) => {
          this.creating.set(false);
          this.dialog.set(false);
          this.toast.add({ severity: 'success', summary: 'Workspace criado' });
          this.auth.selectTenant(tenant.id);
          window.location.reload();
        },
        error: (err) => {
          this.creating.set(false);
          const msg = err?.error?.message || 'Falha ao criar o workspace.';
          this.companyError.set(msg);
          this.toast.add({ severity: 'error', summary: 'Erro', detail: msg });
        },
      });
  }

  toggleDark() {
    this.dark.update((v) => !v);
    localStorage.setItem('wsi.theme', this.dark() ? 'dark' : 'light');
    this.applyTheme();
  }

  private applyTheme() {
    document.documentElement.classList.toggle('app-dark', this.dark());
  }

  logout() {
    this.auth.logout();
    this.router.navigate(['/login']);
  }

  resendVerification() {
    this.auth.resendVerification().subscribe({
      next: () => {
        this.resent.set(true);
        this.toast.add({ severity: 'success', summary: 'Link de confirmação reenviado' });
      },
      error: (err) =>
        this.toast.add({
          severity: 'error',
          summary: 'Erro',
          detail: err?.error?.message || 'Falha ao reenviar.',
        }),
    });
  }
}
