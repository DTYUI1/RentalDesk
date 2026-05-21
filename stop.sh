#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJECT_DIR"

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; CYAN='\033[0;36m'; NC='\033[0m'
info()  { echo -e "${CYAN}[INFO]${NC}  $*"; }
ok()    { echo -e "${GREEN}[OK]${NC}    $*"; }
warn()  { echo -e "${YELLOW}[WARN]${NC}  $*"; }
error() { echo -e "${RED}[ERROR]${NC} $*"; exit 1; }

# ── 1. Проверка зависимостей ──────────────────────────────────────────────────
info "Проверка зависимостей..."
command -v docker  >/dev/null 2>&1 || error "docker не найден."
docker info        >/dev/null 2>&1 || error "Docker daemon не запущен."
docker compose version >/dev/null 2>&1 || error "docker compose (плагин) не найден."
ok "Docker готов."

# ── 2. Разбор аргументов ──────────────────────────────────────────────────────
VOLUMES=false
for arg in "$@"; do
    case "$arg" in
        --volumes|-v) VOLUMES=true ;;
        --help|-h)
            echo -e "Использование: $0 [--volumes|-v]"
            echo -e "  --volumes, -v   Также удалить тома (${RED}данные БД будут потеряны${NC})"
            exit 0
            ;;
        *) error "Неизвестный аргумент: $arg" ;;
    esac
done

# ── 3. Остановка контейнеров ──────────────────────────────────────────────────
if [[ "$VOLUMES" == true ]]; then
    warn "Остановка контейнеров и удаление томов (данные БД будут удалены)..."
    docker compose down --volumes
else
    info "Остановка контейнеров (данные БД сохраняются)..."
    docker compose down
fi

# ── 4. Итог ───────────────────────────────────────────────────────────────────
echo
echo -e "${GREEN}══════════════════════════════════════════════${NC}"
echo -e "${GREEN}  Rental Desk успешно остановлен!${NC}"
echo -e "${GREEN}══════════════════════════════════════════════${NC}"
if [[ "$VOLUMES" == true ]]; then
    echo -e "  ${YELLOW}Тома удалены — данные БД стёрты.${NC}"
else
    echo -e "  Данные БД сохранены в томе ${CYAN}pgdata${NC}."
fi
echo -e "  Запустить снова:  ${YELLOW}./start.sh${NC}"
echo -e "${GREEN}══════════════════════════════════════════════${NC}"
