import { IsString, Matches } from 'class-validator';

export class RestoreBackupDto {
  @IsString()
  @Matches(/^wsi_invest_\d{8}_\d{6}\.db$/, {
    message: 'Arquivo de backup inválido.',
  })
  file: string;
}
