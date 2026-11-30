# wsi-invest-ai Desktop (Tauri v2)

Shell **Tauri** fino sobre a UI Angular + sidecar **NestJS lite**. O Tauri não reimplementa
produto: ele abre a janela, espera o sidecar ficar saudável e carrega
`http://127.0.0.1:9780` (API + UI na mesma origem). Mesmo padrão do Compendium, com porta,
banco e diretório de usuário próprios.

## Rodar em dev

```bash
# na raiz do repositório
./scripts/build-tauri.sh          # Angular + NestJS lite + template.db + CLI
cd desktop-tauri && npm run dev
```

O primeiro build Rust baixa crates e compila (alguns minutos). O banco fica em
`~/.config/wsi-invest-ai/wsi-invest-ai.db`; o log do sidecar em
`~/.config/wsi-invest-ai/tauri-sidecar.log`.

## Sidecar lite

O shell usa **apenas o backend lite** (`back/dist-lite`, gerado por `npm run build:lite` no
`back/`), que carrega os módulos do wsi-invest-ai sem o `AuthModule`: no desktop o uso é
pessoal e local (`AUTH_ENABLED=false`), e o `TenantGuard` resolve o tenant `local`.

A mesa de previsões roda no mesmo processo, com o cron de estratégia (`*/1`) e o de
auto-melhoria (`*/10`) — o app não precisa da página aberta para operar em paper.

## Atalho KDE

`scripts/install-kde-shortcut.sh` do Compendium foi o modelo; para o wsi-invest-ai crie um
`.desktop` apontando para `scripts/wsi-invest-ai-desktop.sh` com `Name=wsi-invest-ai`.
