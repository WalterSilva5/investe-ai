import { Body, Controller, Get, Post, Query, Res, StreamableFile, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { AdminGuard } from '../admin/admin.guard';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { BackupService } from './backup.service';
import { RestoreBackupDto } from './dto/restore-backup.dto';

@ApiTags('backup')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, AdminGuard)
@Controller('backup')
export class BackupController {
  constructor(private readonly backup: BackupService) {}

  @Get('list')
  list() {
    return this.backup.list();
  }

  @Post('run')
  run() {
    return this.backup.runBackup();
  }

  @Post('restore')
  restore(@Body() dto: RestoreBackupDto) {
    return this.backup.restore(dto.file);
  }

  @Get('download')
  download(@Query('file') file: string, @Res({ passthrough: true }) res: Response) {
    const { stream, filename, sizeBytes } = this.backup.openDownload(file);
    res.set({
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': String(sizeBytes),
    });
    return new StreamableFile(stream);
  }
}
