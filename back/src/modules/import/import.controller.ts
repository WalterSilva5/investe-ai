import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { TenantId } from '../../common/decorators/tenant-id.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { ImportTransactionsDto } from './dto/import-transactions.dto';
import { ImportService } from './import.service';

@ApiTags('import')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, TenantGuard)
@Controller('import')
export class ImportController {
  constructor(private readonly importer: ImportService) {}

  @Get('template')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="modelo-importacao.csv"')
  template() {
    return this.importer.template();
  }

  @Post('transactions')
  import(@TenantId() tenantId: string, @Body() dto: ImportTransactionsDto) {
    return this.importer.import(tenantId, dto);
  }

  /**
   * Upload de extrato de corretora (CEI/B3 em CSV). Passo 1 seguro: apenas
   * arquivo exportado pelo investidor — nenhuma senha de corretora é pedida.
   */
  @Post('brokerage/upload')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file'))
  uploadBrokerage(
    @TenantId() tenantId: string,
    @UploadedFile() file: Express.Multer.File,
    @Body() body: { portfolioId?: string },
  ) {
    if (!file) throw new BadRequestException('Arquivo não enviado.');
    if (!body?.portfolioId) throw new BadRequestException('Informe a carteira (portfolioId).');
    if (file.size > 5 * 1024 * 1024) {
      throw new BadRequestException('Arquivo excede 5 MB.');
    }
    return this.importer.importBrokerage(tenantId, body.portfolioId, file.buffer, file.originalname);
  }
}
