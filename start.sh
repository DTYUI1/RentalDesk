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
command -v docker  >/dev/null 2>&1 || error "docker не найден. Установите Docker."
docker info        >/dev/null 2>&1 || error "Docker daemon не запущен."
docker compose version >/dev/null 2>&1 || error "docker compose (плагин) не найден."
ok "Docker готов."

# ── 2. Проверка .env ──────────────────────────────────────────────────────────
[[ -f ".env" ]] || error ".env не найден. Скопируйте .env.example → .env и заполните ключи."

# Проверяем, что ключи не остались заглушками
if grep -qE "^(SECRET_KEY|ENCRYPTION_KEY|SEARCH_HMAC_KEY)=change_me" .env; then
    error "В .env остались значения change_me_*. Сгенерируйте ключи согласно .env.example."
fi
ok ".env найден и ключи заполнены."

# ── 3. TLS-сертификаты ───────────────────────────────────────────────────────
if [[ ! -f "certs/server.crt" || ! -f "certs/server.key" ]]; then
    warn "TLS-сертификаты не найдены. Генерирую self-signed сертификат..."
    mkdir -p certs
    openssl req -x509 -newkey rsa:2048 -nodes \
        -keyout certs/server.key \
        -out certs/server.crt \
        -days 365 \
        -subj "/CN=localhost" \
        -addext "subjectAltName=IP:127.0.0.1,DNS:localhost" \
        >/dev/null 2>&1
    ok "Сертификат сгенерирован: certs/server.crt"
else
    ok "TLS-сертификаты найдены."
fi

# ── 4. Сборка и запуск ───────────────────────────────────────────────────────
info "Сборка образов и запуск контейнеров..."
docker compose up --build -d

# ── 5. Ожидание готовности API ────────────────────────────────────────────────
info "Ожидание готовности API (до 90 секунд)..."
MAX=90; ELAPSED=0
until docker compose exec -T api \
    python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/v1/health', timeout=2)" \
    >/dev/null 2>&1; do
    if [[ $ELAPSED -ge $MAX ]]; then
        error "API не ответил за ${MAX}с. Проверьте: docker compose logs api"
    fi
    sleep 2; ELAPSED=$((ELAPSED + 2))
    echo -n "."
done
echo

ok "API запущен и отвечает."

# ── 6. Итог ──────────────────────────────────────────────────────────────────
echo
echo -e "${GREEN}══════════════════════════════════════════════${NC}"
echo -e "${GREEN}  Rental Desk успешно запущен!${NC}"
echo -e "${GREEN}══════════════════════════════════════════════${NC}"
echo -e "  Приложение:  ${CYAN}https://localhost${NC}"
echo -e "  API Docs:    ${CYAN}https://localhost/api/docs${NC}"
echo -e "  Логин:       ${YELLOW}admin${NC} / пароль: ${YELLOW}admin123${NC}"
echo
echo -e "  Остановить:  ${YELLOW}docker compose down${NC}"
echo -e "  Логи:        ${YELLOW}docker compose logs -f${NC}"
echo -e "${GREEN}══════════════════════════════════════════════${NC}"
