#!/usr/bin/env bash
# Prepara o wsi-invest-ai para o shell Tauri:
# UI Angular → API NestJS LITE (dist-lite) → template do SQLite → CLI Tauri.
# Uso: ./scripts/build-tauri.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

echo "==> front (Angular)"
(cd "$ROOT/front" && npm install --no-fund --no-audit --silent && npm run build --silent)

echo "==> back (NestJS lite → dist-lite)"
(cd "$ROOT/back" && npm install --no-fund --no-audit --silent && npx prisma generate >/dev/null && npm run build:lite --silent)

LITE_ENTRY=""
for candidate in main-lite.js main.js; do
  if [ -f "$ROOT/back/dist-lite/$candidate" ]; then
    LITE_ENTRY="$ROOT/back/dist-lite/$candidate"
    break
  fi
done
if [ -z "$LITE_ENTRY" ]; then
  echo "ERRO: 'npm run build:lite' não produziu back/dist-lite/main-lite.js (nem main.js)." >&2
  echo "      Verifique o script build:lite em back/package.json." >&2
  exit 1
fi
echo "    sidecar lite: ${LITE_ENTRY#"$ROOT"/}"

echo "==> template do SQLite (schema vazio para o userData)"
rm -f "$ROOT/back/prisma/template.db"
(cd "$ROOT/back" && DATABASE_URL=file:./template.db npx prisma db push --skip-generate >/dev/null)

echo "==> CLI Tauri"
(cd "$ROOT/desktop-tauri" && npm install --no-fund --no-audit --silent)

echo
echo "✅ Pronto. Rode:"
echo "   cd \"$ROOT/desktop-tauri\" && npm run dev"
echo "   (o shell sobe a API lite sozinha; o banco fica em ~/.config/wsi-invest-ai/wsi-invest-ai.db)"
