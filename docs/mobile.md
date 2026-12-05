# Mobile — estado atual e como gerar o app (Capacitor, depois)

O front é um Angular SPA com layout responsivo validado nas telas tocadas
por este escopo (`/app/banking` e `/app/portfolio`).

## O que já existe (PWA, sem dependência nova)

- `front/public/manifest.webmanifest` — nome, `start_url` `/app/overview`,
  `display: standalone`, `theme_color`, ícones 192/512 (+ maskable).
- Ícones: `front/public/icon-192.png`, `icon-512.png`
  (gerados localmente via PIL; trocar por arte final quando houver).
- `front/src/index.html` — `manifest`, `theme-color`, `viewport-fit=cover`,
  `apple-touch-icon` e meta tags iOS (`mobile-web-app-capable`).
- CSS global (`front/src/styles.scss`):
  - `<=860px`: layout 1 coluna, topbar + drawer, tabelas PrimeNG com
    rolagem horizontal, chat empilhado.
  - `<=768px`: alvos de toque >= 40px, FAB respeitando `safe-area-inset`,
    painéis quase full-width.
  - `<=480px` (ex.: 360px): cards 1 coluna, botões de ação em largura total
    (incluindo conciliação banking e importação CEI/B3), dialogs limitados
    a `100vw - 16px`.

### Como testar a 360px

1. `cd front && npm start -- --host 0.0.0.0`
2. DevTools → Device Toolbar → 360×740 (ou aparelho real na LAN).
3. Passar por `/app/banking` (importar CEI/B3, sugestões, divergências) e
   `/app/portfolio` (Importar CEI/B3, tabela de posições, proventos):
   sem rolagem horizontal, botões alcançáveis, tabelas com scroll interno.

## Gerar o app nativo depois (Capacitor — NÃO adicionado ainda)

Decisão: Capacitor fica para depois para não inflar o repo (evita
`android/`, `ios/` + ~15 MB de scaffolding agora). Quando fizer sentido:

```bash
cd front
npm install @capacitor/core @capacitor/cli @capacitor/android @capacitor/ios
npx cap init "WSI Invest" com.wsi.invest --web-dir=dist/front/browser
npm run build
npx cap add android   # e/ou: npx cap add ios (precisa de macOS + Xcode)
npx cap sync
npx cap open android
```

Notas:

- Conferir `webDir` real após o build (`dist/front/browser` no Angular 17+;
  ajustar no `capacitor.config.ts` se diferir).
- O backend é local (`http://localhost:3000` / IP da LAN): no app, apontar
  `API_BASE_URL` para o host alcançável pelo celular e liberar firewall;
  fora da LAN, usar túnel com TLS (ver `docs/09-ambiente-local.md`).
- Push nativo e biometria ficam para uma fase posterior; hoje o PWA já
  cobre instalação na tela inicial (Android/Chrome e iOS/Safari).
