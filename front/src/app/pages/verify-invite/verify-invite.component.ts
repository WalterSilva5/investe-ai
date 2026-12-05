import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';

export const PENDING_INVITE_KEY = 'wsi.pendingInvite';

@Component({
  selector: 'app-verify-invite',
  imports: [RouterLink],
  template: `
    <div class="auth-page">
      <div class="auth-card">
        <div class="brand">wsi-invest-ai</div>
        <h1>Convite do beta fechado</h1>
        @if (state() === 'working') {
          <p class="muted">Validando convite…</p>
        } @else if (state() === 'need-login') {
          <p class="small muted">
            Este convite é para <strong>{{ emailHint() }}</strong>. Entre ou crie a conta com esse
            e-mail para aceitar.
          </p>
          <p style="margin-top:12px"><a routerLink="/login">Ir para o login →</a></p>
        } @else if (state() === 'ok') {
          <div class="alert ok">Convite aceito — workspace disponível no seletor acima.</div>
          <p style="margin-top:12px"><a routerLink="/app/overview">Ir para o app →</a></p>
        } @else {
          <div class="alert error">{{ message() || 'Convite inválido ou expirado.' }}</div>
          <p class="small muted" style="margin-top:12px">
            Peça um novo convite ao administrador do workspace.
          </p>
        }
      </div>
    </div>
  `,
})
export class VerifyInviteComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly auth = inject(AuthService);

  readonly state = signal<'working' | 'need-login' | 'ok' | 'error'>('working');
  readonly message = signal<string | null>(null);
  readonly emailHint = signal<string>('');

  constructor() {
    const token = this.route.snapshot.queryParamMap.get('token') || '';
    if (!token) {
      this.state.set('error');
      return;
    }
    try {
      localStorage.setItem(PENDING_INVITE_KEY, token);
    } catch {
      /* ignora */
    }
    if (!this.auth.user()) {
      this.state.set('need-login');
      return;
    }
    this.accept(token);
  }

  private accept(token: string) {
    this.auth.acceptInvite(token).subscribe({
      next: (res) => {
        try {
          localStorage.removeItem(PENDING_INVITE_KEY);
        } catch {
          /* ignora */
        }
        this.auth.refreshMemberships();
        this.auth.selectTenant(res.tenantId);
        this.state.set('ok');
      },
      error: (err) => {
        this.state.set('error');
        this.message.set(err?.error?.message || 'Convite inválido ou expirado.');
      },
    });
  }
}
