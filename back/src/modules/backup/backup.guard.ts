import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LocalModeService } from '../../common/local-mode.service';

/**
 * Backup em modo local (Tauri, AUTH_ENABLED=false) é liberado sem ADMIN_EMAILS:
 * o uso é pessoal e o sidecar nem carrega o back/.env. Em deploy com auth
 * (AUTH_ENABLED=true), exige e-mail em ADMIN_EMAILS — igual ao AdminGuard.
 */
@Injectable()
export class BackupGuard implements CanActivate {
  constructor(
    private readonly localMode: LocalModeService,
    private readonly config: ConfigService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    if (this.localMode.isEnabled()) return true;
    const request = context.switchToHttp().getRequest();
    const email = String(request.user?.email || '').toLowerCase();
    const allowed = (this.config.get<string>('ADMIN_EMAILS') || '')
      .split(',')
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);
    if (!email || !allowed.includes(email)) {
      throw new ForbiddenException('Acesso restrito.');
    }
    return true;
  }
}
