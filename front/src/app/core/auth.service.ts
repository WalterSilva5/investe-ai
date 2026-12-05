import { Injectable, computed, inject, signal } from '@angular/core';
import { tap } from 'rxjs';
import { ApiService } from './api.service';

export interface AuthUser {
  id: string;
  email: string;
  name?: string;
  emailVerified?: boolean;
  termsAcceptedVersion?: string | null;
}

export interface Membership {
  id: string;
  tenantId: string;
  role: string;
  tenant: { id: string; name: string; slug: string; plan: string; kind?: string; cnpj?: string | null };
}

/** Versão vigente dos Termos de Uso + Política de Privacidade (espelha o back). */
export const TERMS_VERSION = '1.0';

interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly api = inject(ApiService);

  readonly user = signal<AuthUser | null>(this.readUser());
  readonly tenantId = signal<string | null>(localStorage.getItem('wsi.tenantId'));
  readonly memberships = signal<Membership[]>([]);
  /**
   * Ambiente aberto (AUTH_ENABLED=false no back, padrão): entra direto,
   * sem cadastro/login — assume app rodando localmente.
   */
  readonly openMode = signal(false);
  readonly isAuthenticated = computed(
    () => this.openMode() || Boolean(this.user() && this.tenantId()),
  );

  /** Resolvida após descobrir o modo do ambiente (para o guard não correr). */
  readonly ready: Promise<void>;
  private resolveReady!: () => void;

  constructor() {
    this.ready = new Promise<void>((resolve) => {
      this.resolveReady = resolve;
    });
    this.checkOpenMode();
    if (localStorage.getItem('wsi.accessToken')) {
      this.refreshSession();
    }
  }

  /** Consulta /health (público) para saber se o ambiente exige autenticação. */
  checkOpenMode() {
    this.api.get<{ authEnabled?: boolean; localMode?: boolean }>('/health').subscribe({
      next: (res) => {
        const open = res?.authEnabled === false || (res?.authEnabled === undefined && res?.localMode === true);
        if (open) {
          this.openMode.set(true);
          if (!this.user()) {
            const localUser: AuthUser = { id: 'local', email: 'local@wsi.local', name: 'Local' };
            this.user.set(localUser);
          }
          this.refreshMemberships();
        }
        this.resolveReady();
      },
      error: () => this.resolveReady(),
    });
  }

  login(email: string, password: string) {
    return this.api
      .post<AuthResponse>('/auth/login', { email, password })
      .pipe(tap((res) => this.applySession(res)));
  }

  register(email: string, password: string, name?: string) {
    return this.api
      .post<AuthResponse>('/auth/register', {
        email,
        password,
        name,
        acceptTerms: true,
        termsVersion: TERMS_VERSION,
      })
      .pipe(tap((res) => this.applySession(res)));
  }

  verifyEmail(token: string) {
    return this.api.post<{ ok: boolean }>('/auth/verify-email', { token });
  }

  resendVerification() {
    return this.api.post<{ ok: boolean; alreadyVerified?: boolean }>(
      '/auth/resend-verification',
      {},
    );
  }

  acceptInvite(token: string) {
    return this.api.post<{ tenantId: string; role: string }>('/invites/accept', { token });
  }

  logout() {
    localStorage.removeItem('wsi.accessToken');
    localStorage.removeItem('wsi.refreshToken');
    localStorage.removeItem('wsi.tenantId');
    localStorage.removeItem('wsi.user');
    this.user.set(null);
    this.tenantId.set(null);
    this.memberships.set([]);
  }

  selectTenant(tenantId: string) {
    localStorage.setItem('wsi.tenantId', tenantId);
    this.tenantId.set(tenantId);
  }

  refreshMemberships() {
    this.api.get<Membership[]>('/tenants').subscribe({
      next: (memberships) => {
        this.memberships.set(memberships);
        const current = localStorage.getItem('wsi.tenantId');
        if (memberships.length && (!current || !memberships.some((m) => m.tenantId === current))) {
          this.selectTenant(memberships[0].tenantId);
        }
      },
    });
  }

  private applySession(res: AuthResponse) {
    localStorage.setItem('wsi.accessToken', res.accessToken);
    localStorage.setItem('wsi.refreshToken', res.refreshToken);
    localStorage.setItem('wsi.user', JSON.stringify(res.user));
    this.user.set(res.user);
    this.loadMemberships();
  }

  private refreshSession() {
    this.api.get<AuthUser & { memberships: Membership[] }>('/auth/me').subscribe({
      next: (me) => {
        this.user.set({
          id: me.id,
          email: me.email,
          name: me.name,
          emailVerified: me.emailVerified,
          termsAcceptedVersion: me.termsAcceptedVersion,
        });
        this.memberships.set(me.memberships ?? []);
        const tenant = localStorage.getItem('wsi.tenantId');
        if (!tenant && me.memberships?.length) {
          this.selectTenant(me.memberships[0].tenantId);
        }
      },
      error: () => {
        // Em modo aberto o /auth/me não exige sessão; não derruba o acesso.
        if (!this.openMode()) this.logout();
      },
    });
  }

  private loadMemberships() {
    this.api.get<Membership[]>('/tenants').subscribe({
      next: (memberships) => {
        this.memberships.set(memberships);
        if (!localStorage.getItem('wsi.tenantId') && memberships.length) {
          this.selectTenant(memberships[0].tenantId);
        }
      },
    });
  }

  private readUser(): AuthUser | null {
    try {
      const raw = localStorage.getItem('wsi.user');
      return raw ? (JSON.parse(raw) as AuthUser) : null;
    } catch {
      return null;
    }
  }
}
