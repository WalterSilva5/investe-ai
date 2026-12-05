import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';

@Component({
  selector: 'app-verify-email',
  imports: [RouterLink],
  template: `
    <div class="auth-page">
      <div class="auth-card">
        <div class="brand">wsi-invest-ai</div>
        <h1>Confirmar e-mail</h1>
        @if (state() === 'working') {
          <p class="muted">Confirmando…</p>
        } @else if (state() === 'ok') {
          <div class="alert ok">E-mail confirmado com sucesso.</div>
          <p style="margin-top:12px"><a routerLink="/app/overview">Ir para o app →</a></p>
        } @else {
          <div class="alert error">{{ message() || 'Link inválido ou expirado.' }}</div>
          <p class="small muted" style="margin-top:12px">
            Peça um novo link em <a routerLink="/app/security">Segurança</a> ou
            <a routerLink="/login">volte ao login</a>.
          </p>
        }
      </div>
    </div>
  `,
})
export class VerifyEmailComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);

  readonly state = signal<'working' | 'ok' | 'error'>('working');
  readonly message = signal<string | null>(null);

  constructor() {
    const token = this.route.snapshot.queryParamMap.get('token') || '';
    if (!token) {
      this.state.set('error');
      return;
    }
    this.api.post<{ ok: boolean }>('/auth/verify-email', { token }).subscribe({
      next: () => {
        this.state.set('ok');
        const current = this.auth.user();
        if (current) this.auth.user.set({ ...current, emailVerified: true });
      },
      error: (err) => {
        this.state.set('error');
        this.message.set(err?.error?.message || 'Link inválido ou expirado.');
      },
    });
  }
}
