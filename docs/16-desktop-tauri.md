# App nativo (Tauri v2)

O wsi-invest-ai roda também como aplicativo nativo leve: um shell **Tauri** abre uma janela
WebView e um **sidecar NestJS lite** serve a API e o build do Angular na mesma origem. Não há
Electron nem `ng serve` no caminho de produção.

## Arquitetura

```
desktop-tauri (Rust/Tauri)
  └─ abre http://127.0.0.1:9780
       └─ back/dist-lite/main-lite.js (NestJS lite)
            ├─ /api/*        (mesmos controllers do app web)
            └─ /*            (front/dist/front/browser)
                 └─ SQLite ~/.config/wsi-invest-ai/wsi-invest-ai.db
```

- **Porta:** 9780 (a API web usa 3000; o sidecar do Compendium usa 9778).
- **Banco:** `~/.config/wsi-invest-ai/wsi-invest-ai.db`; na primeira execução o shell copia
  `back/prisma/template.db` (schema vazio). Para migrar dados existentes, copie o `dev.db` com
  `sqlite3 dev.db ".backup '<destino>'"`.
- **Log do sidecar:** `~/.config/wsi-invest-ai/tauri-sidecar.log`.
- **Modo local:** o lite não carrega o `AuthModule`; o `AUTH_ENABLED=false` faz o
  `JwtAuthGuard` liberar a requisição e o `TenantGuard` resolver o tenant `local`
  (`LocalModeService`). É o mesmo modo aberto do app web.
- **Crons no sidecar:** rotina diária (8h10), mesa de previsões (`*/1`) e auto-melhoria
  (`*/10`) rodam no processo lite, sem depender da página aberta.

## Módulos carregados

O `AppLiteModule` importa os módulos do produto (carteira, mercado, análise, rotina, ensino,
paper e previsões) e deixa de fora apenas o `AuthModule`. Os imports pesados de `openai`,
`pdf-parse` e `pdfkit` são carregados sob demanda; isso reduziu o RSS do sidecar de ~520 MB
para ~201 MB (medido em 2026-11-29, build debug).

## Build

```bash
./scripts/build-tauri.sh          # Angular + backend lite + template.db + CLI
cd desktop-tauri && npm run dev   # janela em modo dev
# binário:
cd desktop-tauri && npx tauri build --no-bundle
```

O launcher `scripts/wsi-invest-ai-desktop.sh` prefere o binário release e cai para o debug.
O atalho KDE `~/.local/share/applications/wsi-invest-ai.desktop` aponta para ele.

## Diagnóstico rápido

```bash
curl http://127.0.0.1:9780/api/health
curl "http://127.0.0.1:9780/api/prediction/desk?asset=BTC&window=5m"
tail -f ~/.config/wsi-invest-ai/tauri-sidecar.log
```

Se a janela abrir em branco, confira o log do sidecar e se `back/dist-lite/main-lite.js`,
`front/dist/front/browser/index.html` e `back/prisma/template.db` existem. Para recriar o banco
do usuário, apague `~/.config/wsi-invest-ai/wsi-invest-ai.db` e abra o app de novo (o template
é copiado na primeira execução).
