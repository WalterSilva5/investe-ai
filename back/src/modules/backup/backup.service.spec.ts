import { buildBackupFilename, isExpiredBackup, isValidBackupFilename } from './backup.service';

describe('backup helpers', () => {
  it('isValidBackupFilename aceita só o padrão wsi_invest_*.db, sem caminho', () => {
    expect(isValidBackupFilename('wsi_invest_20250101_020000.db')).toBe(true);
    expect(isValidBackupFilename('../wsi_invest_20250101_020000.db')).toBe(false);
    expect(isValidBackupFilename('/tmp/wsi_invest_20250101_020000.db')).toBe(false);
    expect(isValidBackupFilename('dev.db')).toBe(false);
    expect(isValidBackupFilename('wsi_invest_20250101_020000.db; rm -rf')).toBe(false);
    expect(isValidBackupFilename('')).toBe(false);
  });

  it('buildBackupFilename gera o mesmo formato do scripts/backup.sh', () => {
    const at = new Date(2025, 0, 2, 3, 4, 5);
    expect(buildBackupFilename(at)).toBe('wsi_invest_20250102_030405.db');
  });

  it('isExpiredBackup espelha o find -mtime +7 (só mais velho que 7 dias)', () => {
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    expect(isExpiredBackup(now - 8 * day, now)).toBe(true);
    expect(isExpiredBackup(now - 6 * day, now)).toBe(false);
    expect(isExpiredBackup(now - 7 * day, now)).toBe(false);
  });
});
