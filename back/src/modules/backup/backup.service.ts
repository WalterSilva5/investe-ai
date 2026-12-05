import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { execFileSync } from 'child_process';
import {
  copyFileSync,
  createReadStream,
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
  unlinkSync,
} from 'fs';
import { ReadStream } from 'fs';
import { basename, dirname, isAbsolute, join, resolve } from 'path';

export const BACKUP_FILE_PATTERN = /^wsi_invest_\d{8}_\d{6}\.db$/;
export const BACKUP_RETENTION_DAYS = 7;

export interface BackupFileInfo {
  file: string;
  sizeBytes: number;
  createdAt: string;
}

/** Nome seguro de backup: só o padrão `wsi_invest_YYYYMMDD_HHMMSS.db`, sem caminho. */
export function isValidBackupFilename(name: string): boolean {
  if (!name || name !== basename(name)) return false;
  return BACKUP_FILE_PATTERN.test(name);
}

export function buildBackupFilename(at: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0');
  const stamp =
    `${at.getFullYear()}${pad(at.getMonth() + 1)}${pad(at.getDate())}` +
    `_${pad(at.getHours())}${pad(at.getMinutes())}${pad(at.getSeconds())}`;
  return `wsi_invest_${stamp}.db`;
}

/** Regra de retenção (igual ao `find -mtime +7` do scripts/backup.sh). */
export function isExpiredBackup(mtimeMs: number, nowMs: number, days = BACKUP_RETENTION_DAYS): boolean {
  return nowMs - mtimeMs > days * 24 * 60 * 60 * 1000;
}

/**
 * Backup/restauração do SQLite, espelhando `scripts/backup.sh` e
 * `scripts/restore.sh` (mesmo diretório, mesmo formato de nome, mesma
 * retenção de 7 dias). Tenta `sqlite3 .backup` (cópia consistente) e cai
 * para cópia simples quando o CLI não existe — igual ao script.
 */
@Injectable()
export class BackupService {
  private readonly logger = new Logger(BackupService.name);

  dbPath(): string {
    const url = process.env.DATABASE_URL || 'file:./dev.db';
    const rest = url.startsWith('file:') ? url.slice('file:'.length) : url;
    if (isAbsolute(rest)) return rest;
    const cleaned = rest.replace(/^\.\//, '');
    const viaPrisma = resolve(process.cwd(), 'prisma', cleaned);
    if (existsSync(viaPrisma)) return viaPrisma;
    return resolve(process.cwd(), cleaned);
  }

  backupDir(): string {
    if (process.env.BACKUP_DIR) return resolve(process.env.BACKUP_DIR);
    const db = this.dbPath();
    if (isAbsolute(db)) {
      const cwd = resolve(process.cwd());
      // Sidecar Tauri: banco absoluto fora do repo (~/.config/...) → backups ao lado do banco.
      if (!db.startsWith(cwd)) return join(dirname(db), 'backups');
    }
    return resolve(dirname(db), '..', '..', 'backups');
  }

  list(): BackupFileInfo[] {
    const dir = this.backupDir();
    if (!existsSync(dir)) return [];
    return readdirSync(dir)
      .filter((file) => BACKUP_FILE_PATTERN.test(file))
      .map((file) => {
        const stat = statSync(join(dir, file));
        return { file, sizeBytes: stat.size, createdAt: stat.mtime.toISOString() };
      })
      .sort((a, b) => (a.file < b.file ? 1 : -1));
  }

  runBackup(): BackupFileInfo {
    const db = this.dbPath();
    if (!existsSync(db)) {
      throw new NotFoundException(`Banco não encontrado: ${db}`);
    }
    const dir = this.backupDir();
    mkdirSync(dir, { recursive: true });
    const file = buildBackupFilename(new Date());
    const dest = join(dir, file);
    try {
      execFileSync('sqlite3', [db, `.backup '${dest}'`], { stdio: 'ignore' });
    } catch {
      // Sem o CLI sqlite3: cópia simples, como no scripts/backup.sh.
      copyFileSync(db, dest);
    }
    this.pruneOld(dir);
    const stat = statSync(dest);
    this.logger.log(`Backup criado: ${dest}`);
    return { file, sizeBytes: stat.size, createdAt: stat.mtime.toISOString() };
  }

  restore(file: string): { restored: string } {
    if (!isValidBackupFilename(file)) {
      throw new BadRequestException('Arquivo de backup inválido.');
    }
    const src = join(this.backupDir(), basename(file));
    if (!existsSync(src)) {
      throw new NotFoundException('Arquivo de backup não encontrado.');
    }
    copyFileSync(src, this.dbPath());
    this.logger.warn(`Banco restaurado a partir de: ${src}`);
    return { restored: file };
  }

  openDownload(file: string): { stream: ReadStream; filename: string; sizeBytes: number } {
    if (!isValidBackupFilename(file)) {
      throw new BadRequestException('Arquivo de backup inválido.');
    }
    const full = join(this.backupDir(), basename(file));
    if (!existsSync(full)) {
      throw new NotFoundException('Arquivo de backup não encontrado.');
    }
    const stat = statSync(full);
    return { stream: createReadStream(full), filename: basename(file), sizeBytes: stat.size };
  }

  private pruneOld(dir: string): void {
    const now = Date.now();
    for (const file of readdirSync(dir)) {
      if (!BACKUP_FILE_PATTERN.test(file)) continue;
      const full = join(dir, file);
      try {
        const stat = statSync(full);
        if (isExpiredBackup(stat.mtimeMs, now)) {
          unlinkSync(full);
          this.logger.log(`Backup antigo removido: ${full}`);
        }
      } catch {
        // Arquivo sumiu no meio da varredura: ignora.
      }
    }
  }
}
