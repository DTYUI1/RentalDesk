# Аренда оборудования — Backend

Backend-часть веб-приложения для учёта выдачи оборудования в аренду.
Соответствует архитектурному документу `agents/data/architecture.md` и роли
`agents/back-end.md`.

## Функциональность

- Cookie-сессии сотрудников (PostgreSQL + Redis, TTL 8 ч)
- Работа с клиентами по номеру паспорта (Fernet-шифрование + HMAC-поиск)
- Справочник оборудования со статусами `в наличии / сдана / на ремонте / списана`
- Создание заказа и смена статуса техники в **одной транзакции** с `SELECT FOR UPDATE`
- Расчёт стоимости на сервере: `rental_duration × price_per_{unit}`
- Генерация HTML-договора через Jinja2 (`autoescape=True`)
- Поиск заказа по номеру (штрих-код, `order_number BIGSERIAL UNIQUE`)
- Логирование действий сотрудников в `action_log`
- Rate limit на `/api/v1/auth/login` (5 попыток / 15 мин / IP)

## Быстрый старт (Docker)

```bash
cp .env.example .env
# Сгенерировать ключи шифрования:
python3 -c "from cryptography.fernet import Fernet; print('ENCRYPTION_KEY=' + Fernet.generate_key().decode())" >> .env
python3 -c "import secrets; print('SECRET_KEY=' + secrets.token_hex(32))" >> .env
python3 -c "import secrets; print('SEARCH_HMAC_KEY=' + secrets.token_hex(32))" >> .env

# Самоподписанный сертификат для dev (HTTPS через nginx)
mkdir -p certs
openssl req -x509 -nodes -newkey rsa:2048 \
  -keyout certs/server.key -out certs/server.crt \
  -days 365 -subj "/CN=rental.local"

docker compose up --build -d
```

API доступен на `https://localhost/api/v1`.
Swagger: `https://localhost/api/docs` (в dev-режиме).

При первом запуске автоматически создаётся:
- сотрудник `admin` / `admin123` (пароль можно переопределить через `DEMO_EMPLOYEE_PASSWORD`)
- 4 единицы демо-оборудования

## Структура

```
backend/
├── main.py                       # FastAPI app, lifespan
├── api/v1/                       # роутеры
├── core/                         # config, db, redis, security, sessions
├── models/                       # SQLAlchemy 2.x модели
├── schemas/                      # Pydantic v2 схемы
├── services/                     # бизнес-логика
└── templates/contract.html       # Jinja2 шаблон договора
```

## Основные эндпоинты

| Метод | Путь | Назначение |
|---|---|---|
| POST | `/api/v1/auth/login` | Вход сотрудника (cookie) |
| POST | `/api/v1/auth/logout` | Выход |
| GET | `/api/v1/auth/me` | Текущий сотрудник |
| GET | `/api/v1/clients?passport=` | Поиск клиента по паспорту |
| POST | `/api/v1/clients` | Регистрация клиента |
| GET | `/api/v1/equipment?status=available` | Доступная техника |
| POST | `/api/v1/equipment` | Добавить оборудование |
| PATCH | `/api/v1/equipment/{id}/status` | Изменить статус |
| POST | `/api/v1/orders` | Создать заказ |
| GET | `/api/v1/orders/{n}` | Карточка заказа |
| POST | `/api/v1/orders/{n}/return` | Возврат |
| GET | `/api/v1/orders/{n}/contract` | HTML-договор для печати |
| GET | `/api/v1/orders/search?q=` | Поиск заказа по номеру (штрих-код) |
| GET | `/api/v1/health` | Health check (PG + Redis) |

## Безопасность

- **HTTPS** через nginx (TLS 1.2+)
- **Fernet** (AES-128-CBC + HMAC-SHA256) для ФИО / паспорта / телефона / адреса клиентов
- **HMAC-SHA256** поисковый хеш паспорта (`SEARCH_HMAC_KEY`) — отдельный ключ
- **argon2** для паролей сотрудников
- **HttpOnly; Secure; SameSite=lax** cookie
- Security headers в nginx (HSTS, CSP, X-Frame-Options, nosniff)
- `employee_id` берётся **только из сессии**, не из тела запроса
- Rate limit на логин через Redis

## Docker Compose

- Наружу публикуются только `80` и `443`; `postgres` и `redis` доступны только внутри docker-сети.
- `api`, `postgres`, `redis` и `nginx` имеют `restart: unless-stopped`.
- `nginx` ждёт готовности `api`, а `api` ждёт здоровые `postgres` и `redis`.

## Переменные окружения

См. `.env.example`. Критически важны три ключа:
- `SECRET_KEY` — служебные токены
- `ENCRYPTION_KEY` — Fernet-ключ для ПД клиентов (потеря = потеря данных!)
- `SEARCH_HMAC_KEY` — HMAC для поиска по паспорту
