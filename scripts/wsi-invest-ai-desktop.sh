#!/usr/bin/env bash
# Lançador do wsi-invest-ai Desktop (Tauri) para atalhos do KDE.
# Resolve o binário release/debug, valida as dependências do sidecar e abre o app.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOG_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/wsi-invest-ai"
LOG="$LOG_DIR/launcher.log"
mkdir -p "$LOG_DIR" 2>/dev/null || true

notify() {
  if command -v notify-send >/dev/null 2>&1; then
    notify-send -a wsi-invest-ai "wsi-invest-ai" "$1" >/dev/null 2>&1 || true
  fi
  printf 'wsi-invest-ai: %s\n' "$1" >&2
}

BIN_RELEASE="$ROOT/desktop-tauri/src-tauri/target/release/wsi-invest-ai"
BIN_DEBUG="$ROOT/desktop-tauri/src-tauri/target/debug/wsi-invest-ai"
if [ -x "$BIN_RELEASE" ]; then
  BIN="$BIN_RELEASE"
elif [ -x "$BIN_DEBUG" ]; then
  BIN="$BIN_DEBUG"
else
  notify "App não compilado. Rode: $ROOT/scripts/build-tauri.sh e depois: cd $ROOT/desktop-tauri && npx tauri build --no-bundle"
  exit 1
fi

for need in "$ROOT/front/dist/front/browser/index.html" "$ROOT/back/prisma/template.db"; do
  if [ ! -e "$need" ]; then
    notify "Dependência ausente: $need. Rode: $ROOT/scripts/build-tauri.sh"
    exit 1
  fi
done

LITE_ENTRY=""
for candidate in "$ROOT/back/dist-lite/main-lite.js" "$ROOT/back/dist-lite/main.js"; do
  if [ -f "$candidate" ]; then
    LITE_ENTRY="$candidate"
    break
  fi
done
if [ -z "$LITE_ENTRY" ]; then
  notify "Backend lite ausente (back/dist-lite). Rode: $ROOT/scripts/build-tauri.sh"
  exit 1
fi

# Em GPUs/drivers problemáticos no Wayland, descomente para evitar janela em branco:
# export WEBKIT_DISABLE_COMPOSITING_MODE=1

{
  printf '\n[%s] iniciando: %s\n' "$(date '+%Y-%m-%dT%H:%M:%S%z')" "$BIN"
} >>"$LOG" 2>/dev/null || true

"$BIN" "$@" >>"$LOG" 2>&1
code=$?
if [ "$code" -ne 0 ]; then
  notify "O app encerrou com código $code. Veja o log: $LOG"
fi
exit "$code"
