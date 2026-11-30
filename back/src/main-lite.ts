import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { json, urlencoded } from 'express';
import helmet from 'helmet';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { AppLiteModule } from './app-lite.module';

// O desktop roda em modo pessoal/local: sem AuthModule, o TenantGuard resolve
// o usuário/tenant `local` pelo LocalModeService. O /health informa
// authEnabled=false para a UI entrar direto.
process.env.WSI_DESKTOP = 'lite';
// No desktop o torneio de agentes é o motor principal; a mesa antiga fica
// como inspetor manual (Rodar ciclo) e não opera sozinha na leitura.
process.env.PREDICTION_TOURNAMENT = 'true';
process.env.PREDICTION_AUTO = 'false';
// A evolução é manual (botão "Evoluir agora") ou parte de uma sessão de busca.
// O cron horário não deve mudar a coorte fora de uma busca.
process.env.AGENT_EVOLUTION_AUTO = 'false';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppLiteModule);

  // Cabeçalhos de segurança. CSP fica desligada para não quebrar o Swagger local.
  app.use(helmet({ contentSecurityPolicy: false }));

  // Payload maior para importação de CSV.
  app.use(json({ limit: '5mb' }));
  app.use(urlencoded({ extended: true, limit: '5mb' }));

  const http = app.getHttpAdapter().getInstance();
  http.disable('x-powered-by');
  http.set('trust proxy', 1);

  const corsOrigins = (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  app.enableCors({
    origin: corsOrigins.length ? corsOrigins : true,
    credentials: true,
  });

  const prefix = process.env.API_PREFIX || 'api';
  app.setGlobalPrefix(prefix);
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  const config = new DocumentBuilder()
    .setTitle('wsi-invest-ai')
    .setDescription('Assistente de investimentos — API do desktop (modo local)')
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup(`${prefix}/docs`, app, SwaggerModule.createDocument(app, config));

  // Porta padrão do sidecar do desktop; separada da API web (3000) e do
  // sidecar do Compendium (9778).
  const port = Number(process.env.PORT || 9780);

  // No Tauri o próprio NestJS serve o build do Angular na mesma origem
  // (API + UI na mesma porta). Em dev o `ng serve` usa a API em :3000.
  const uiDir = process.env.UI_DIR
    ? resolve(process.env.UI_DIR)
    : join(__dirname, '..', '..', 'front', 'dist', 'front', 'browser');
  if (existsSync(join(uiDir, 'index.html'))) {
    app.useStaticAssets(uiDir, { index: 'index.html' });
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
      res.sendFile(join(uiDir, 'index.html'));
    });
    console.log(`UI em http://localhost:${port}/ (${uiDir})`);
  }

  await app.listen(port, '0.0.0.0');
  // eslint-disable-next-line no-console
  console.log(`API em http://localhost:${port}/${prefix} (docs: /${prefix}/docs)`);
}

bootstrap();
