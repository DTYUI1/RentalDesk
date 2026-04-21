# Архитектура проекта «Аренда оборудования»

> Документ подготовлен AI-агентом «Архитектор» на основе ТЗ от 2026-04-20 (`Задача_от_20_апреля.md`)
> и системного промта `agents/system-arch.md`.
> Версия: 1.0 · Дата: 2026-04-20

---

## 0. Executive Summary

Веб-приложение для сотрудников пункта аренды оборудования. Закрывает полный цикл:
регистрация клиента по паспорту → подбор техники → расчёт стоимости → оформление заказа →
печать договора → возврат. Поддерживает поиск по штрих-коду, логирование действий сотрудников
и шифрование персональных данных.

**Ключевые архитектурные решения:**
- Слоистая архитектура: `Handler → Service → Repository → DB`
- **API-first**, фронтенд — no-build (vanilla JS + Bootstrap/Tailwind через CDN)
- **Cookie-сессии** (не JWT), хранение в PostgreSQL + Redis
- **Шифрование ПД на уровне приложения** (Fernet/AES-128-CBC + HMAC) + HTTPS при передаче
- Поиск клиента по паспорту — через детерминированный HMAC-хеш
- Статусы техники и заказа меняются в **одной транзакции**
- Договор — server-side рендер HTML через Jinja2 + `window.print()`

**Максимальный балл проекта: 9**
Архитектура закрывает все три доп. функции (+3 балла): логирование сотрудника, шифрование, штрих-код.

---

## 1. Цели и границы системы

### 1.1 Функциональные цели (из ТЗ)

| № | Функция | Приоритет | Балл |
|---|---|---|---|
| 2.1 | Логирование и идентификация сотрудника | P0 | +1 |
| 2.2 | Работа с клиентами по паспорту (CRUD + поиск) | P0 | база |
| 2.3 | Управление оборудованием и статусами | P0 | база |
| 2.4 | Расчёт стоимости аренды | P0 | база |
| 2.5 | Формирование и печать договора | P0 | база |
| 2.6 | Сохранение заказа на сервере | P0 | база |
| 2.7 | Поиск заказа по штрих-коду | P1 | +1 |
| 3.1 | Шифрование данных при передаче + at-rest | P0 | +1 |

### 1.2 Нефункциональные требования

- **Пользователи:** 1–5 одновременных сотрудников за стойкой (учебный MVP)
- **Данные:** до 10 000 клиентов, до 1 000 единиц техники, ~100 заказов/день
- **Доступность:** рабочие часы (9:00–21:00), single-host развёртывание
- **SLA:** P99 < 500 мс для всех пользовательских операций
- **Безопасность:** защита паспортных и персональных данных (152-ФЗ как ориентир)

### 1.3 За границами MVP

- Интеграция с 1С / внешними ERP
- Мобильное приложение
- Полноценный PDF-экспорт (только HTML + print-диалог браузера)
- Ролевая модель (все сотрудники равны; админ — опционально на уровне БД)
- Онлайн-оплата, приём платежей

---

## 2. Архитектурная диаграмма

```
┌──────────────────────────────────────────────────────────────────┐
│                          BROWSER (Client)                        │
│                                                                  │
│  /public/index.html        — логин                              │
│  /public/app.html          — основной интерфейс                 │
│  /public/contract.html     — шаблон печати (или server HTML)    │
│                                                                  │
│  /public/js/                                                    │
│    auth.js         — логин/логаут                               │
│    clients.js      — поиск/создание клиента                     │
│    equipment.js    — выбор техники                              │
│    orders.js       — оформление заказа, расчёт                  │
│    search.js       — штрих-код/номер заказа                     │
│    api.js          — fetch wrapper, обработка ошибок            │
│                                                                  │
│  Зависимости (CDN): Bootstrap 5 / Tailwind, без bundler         │
└───────────────────────────────┬──────────────────────────────────┘
                                │ HTTPS (TLS 1.2+)
                                │ Cookie: session_id
                                ▼
┌──────────────────────────────────────────────────────────────────┐
│                      NGINX (Reverse Proxy)                       │
│  - TLS termination (Let's Encrypt / self-signed для dev)         │
│  - Static files serving (/public/*)                              │
│  - Proxy /api/* → api:8000                                       │
│  - HSTS, security headers (CSP, X-Frame-Options, X-CT-Options)   │
└───────────────────────────────┬──────────────────────────────────┘
                                │
                                ▼
┌──────────────────────────────────────────────────────────────────┐
│                    API SERVER (FastAPI, port 8000)               │
│                                                                  │
│  api/v1/                                                         │
│  ├── auth.py       POST /login   POST /logout                    │
│  ├── clients.py    GET  /clients?passport=…  POST /clients       │
│  ├── equipment.py  GET  /equipment?status=available              │
│  ├── orders.py     POST /orders  POST /orders/{n}/return         │
│  ├── contracts.py  GET  /orders/{n}/contract  (HTML)             │
│  ├── search.py     GET  /orders/search?q=…                       │
│  └── health.py     GET  /health                                  │
│                                                                  │
│  Middleware: Auth, RateLimit, RequestID, Logging, CORS           │
│  Services: client, equipment, order, contract, log, security     │
└───────┬──────────────────────────────────────┬───────────────────┘
        │                                      │
        ▼                                      ▼
┌───────────────────────┐           ┌──────────────────────────┐
│   PostgreSQL 15       │           │      Redis 7             │
│                       │           │                          │
│  employees            │           │  Sessions cache          │
│  sessions             │           │  Rate limit counters     │
│  clients (encrypted)  │           │  Equipment list cache    │
│  equipment            │           │  (TTL 60s)               │
│  orders               │           │                          │
│  action_log           │           │                          │
└───────────────────────┘           └──────────────────────────┘
```

---

## 3. Стек технологий

### 3.1 Итоговый выбор

| Слой | Технология | Обоснование |
|---|---|---|
| Frontend | Vanilla JS + Bootstrap 5 (CDN) | No-build, минимум сложности для учебного проекта |
| Backend | **Python 3.11 + FastAPI** | Async, Pydantic-валидация, автогенерация OpenAPI |
| ORM | SQLAlchemy 2.0 (async) | Стандарт для Python, миграции через Alembic |
| БД | PostgreSQL 15 | Транзакции, индексы, `BIGSERIAL`, `gen_random_uuid()` |
| Кэш/сессии | Redis 7 | Быстрая инвалидация, rate limit, TTL |
| Reverse proxy | Nginx | TLS termination, статика, прокси |
| Шифрование ПД | `cryptography` (Fernet) | Готовая AES-128-CBC + HMAC, простой API |
| Хеш пароля | `argon2-cffi` | Современный KDF, устойчив к GPU-брутфорсу |
| Шаблоны | Jinja2 | Для HTML-договора |
| Инфра | Docker Compose | Воспроизводимый деплой |

### 3.2 Альтернативы (отклонены)

- **Flask** → отклонён: нет нативной async-валидации, больше boilerplate
- **Node.js/Express** → отклонён: в команде сильнее Python (гипотеза)
- **JWT auth** → отклонён ADR-002: сложная инвалидация
- **SQLite** → отклонён: нет нормальной транзакционности под нагрузкой
- **Build tools (Vite)** → отклонены: избыточно для учебного MVP

---

## 4. Модель данных

### 4.1 ER-диаграмма (текстовая)

```
employees ──< sessions
    │
    └──< action_log >── (polymorphic entity_id)
    │
    └──< orders >── clients
                 >── equipment
```

### 4.2 Таблицы (DDL)

```sql
-- === Сотрудники ===
CREATE TABLE employees (
  id              SERIAL PRIMARY KEY,
  username        TEXT UNIQUE NOT NULL,
  password_hash   TEXT NOT NULL,                  -- argon2
  full_name       TEXT NOT NULL,
  employee_code   TEXT UNIQUE NOT NULL,           -- человекочитаемый № (например "EMP-001")
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- === Сессии сотрудников ===
CREATE TABLE sessions (
  id              TEXT PRIMARY KEY,                -- 64-hex token
  employee_id     INT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  ip_address      INET,
  user_agent      TEXT,
  started_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at      TIMESTAMPTZ NOT NULL,
  revoked_at      TIMESTAMPTZ
);
CREATE INDEX idx_sessions_expires ON sessions(expires_at);
CREATE INDEX idx_sessions_employee ON sessions(employee_id);

-- === Клиенты (ПД зашифрованы) ===
CREATE TABLE clients (
  id                    SERIAL PRIMARY KEY,
  passport_search_hash  TEXT UNIQUE NOT NULL,      -- HMAC-SHA256(passport_no, SEARCH_KEY)
  passport_no_enc       TEXT NOT NULL,             -- Fernet(passport_no)
  full_name_enc         TEXT NOT NULL,             -- Fernet(full_name)
  phone_enc             TEXT,                      -- Fernet(phone)
  address_enc           TEXT,                      -- Fernet(address)
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX idx_clients_passport_hash ON clients(passport_search_hash);

-- === Справочник оборудования ===
CREATE TABLE equipment (
  id              SERIAL PRIMARY KEY,
  name            TEXT NOT NULL,
  inventory_no    TEXT UNIQUE NOT NULL,
  description     TEXT,
  price_per_day   NUMERIC(10,2) NOT NULL CHECK (price_per_day >= 0),
  price_per_hour  NUMERIC(10,2) NOT NULL CHECK (price_per_hour >= 0),
  status          TEXT NOT NULL DEFAULT 'в наличии'
                  CHECK (status IN ('в наличии','сдана','на ремонте','списана')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_equipment_status ON equipment(status);

-- === Заказы ===
CREATE TABLE orders (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number    BIGSERIAL UNIQUE NOT NULL,       -- штрих-код
  employee_id     INT NOT NULL REFERENCES employees(id),
  client_id       INT NOT NULL REFERENCES clients(id),
  equipment_id    INT NOT NULL REFERENCES equipment(id),
  rental_unit     TEXT NOT NULL CHECK (rental_unit IN ('day','hour')),
  rental_duration INT  NOT NULL CHECK (rental_duration > 0),
  price_snapshot  NUMERIC(10,2) NOT NULL,          -- цена на момент оформления
  total_cost      NUMERIC(10,2) NOT NULL,
  status          TEXT NOT NULL DEFAULT 'активен'
                  CHECK (status IN ('активен','завершён','возвращён','отменён')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  returned_at     TIMESTAMPTZ
);
CREATE INDEX idx_orders_client     ON orders(client_id);
CREATE INDEX idx_orders_equipment  ON orders(equipment_id);
CREATE INDEX idx_orders_employee   ON orders(employee_id);
CREATE INDEX idx_orders_status     ON orders(status);
-- order_number уже UNIQUE → дополнительный индекс не нужен

-- === Лог действий ===
CREATE TABLE action_log (
  id              BIGSERIAL PRIMARY KEY,
  employee_id     INT REFERENCES employees(id) ON DELETE SET NULL,
  action          TEXT NOT NULL,                   -- 'create_order','return','client_create',...
  entity_type     TEXT,                            -- 'order','client','equipment'
  entity_id       TEXT,
  details         JSONB,
  ip_address      INET,
  request_id      TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_log_employee ON action_log(employee_id);
CREATE INDEX idx_log_created  ON action_log(created_at DESC);
CREATE INDEX idx_log_action   ON action_log(action);
```

### 4.3 Ключи шифрования

| Ключ | Назначение | Где хранится | Алгоритм |
|---|---|---|---|
| `SECRET_KEY` | HMAC-подпись session_id, CSRF | env | — |
| `ENCRYPTION_KEY` | Fernet-шифрование ПД клиентов | env (Fernet.generate_key) | AES-128-CBC + HMAC-SHA256 |
| `PASSPORT_SEARCH_KEY` | HMAC-хеш паспорта для поиска | env | HMAC-SHA256 |

> Все три ключа **обязаны** быть в резервной копии. Потеря `ENCRYPTION_KEY` = потеря данных клиентов.

---

## 5. Структура проекта

```
BuisnessProject/
├── backend/
│   ├── main.py
│   ├── api/
│   │   └── v1/
│   │       ├── __init__.py
│   │       ├── auth.py
│   │       ├── clients.py
│   │       ├── equipment.py
│   │       ├── orders.py
│   │       ├── contracts.py
│   │       ├── search.py
│   │       └── health.py
│   ├── core/
│   │   ├── config.py              # Pydantic Settings из env
│   │   ├── database.py            # async engine + session
│   │   ├── redis_client.py
│   │   ├── security.py            # encrypt/decrypt/hmac/hash_password
│   │   ├── sessions.py            # create_session/validate/revoke
│   │   ├── permissions.py         # Depends(current_employee)
│   │   └── rate_limit.py          # Redis-based decorator
│   ├── models/
│   │   ├── employee.py
│   │   ├── session.py
│   │   ├── client.py
│   │   ├── equipment.py
│   │   ├── order.py
│   │   └── action_log.py
│   ├── schemas/
│   │   ├── auth.py
│   │   ├── client.py
│   │   ├── equipment.py
│   │   ├── order.py
│   │   └── contract.py
│   ├── services/
│   │   ├── client_service.py
│   │   ├── equipment_service.py
│   │   ├── order_service.py
│   │   ├── contract_service.py
│   │   └── log_service.py
│   ├── templates/
│   │   └── contract.html          # Jinja2 шаблон договора
│   ├── migrations/                # Alembic
│   └── tests/
│       ├── test_auth.py
│       ├── test_orders.py
│       └── test_encryption.py
├── public/                        # Frontend (static)
│   ├── index.html                 # login
│   ├── app.html                   # основной интерфейс (SPA-lite)
│   ├── css/
│   │   └── print.css              # @media print для договора
│   └── js/
│       ├── api.js
│       ├── auth.js
│       ├── clients.js
│       ├── equipment.js
│       ├── orders.js
│       └── search.js
├── docker/
│   ├── Dockerfile.api
│   └── nginx.conf
├── docker-compose.yml
├── .env.example
└── README.md
```

---

## 6. API-контракт (v1)

Все эндпоинты под `/api/v1/`, возвращают JSON (кроме `/contract` — HTML).
Все (кроме `/auth/login` и `/health`) требуют валидный cookie `session_id`.

### 6.1 Аутентификация

```
POST   /api/v1/auth/login
  body:  { username, password }
  → 200: Set-Cookie session_id; { employee_id, employee_code, full_name }
  → 401: { error: "invalid_credentials" }
  → 429: { error: "rate_limited", retry_after: 900 }

POST   /api/v1/auth/logout
  → 204 (cookie cleared, session revoked)

GET    /api/v1/auth/me
  → 200: { employee_id, employee_code, full_name }
```

### 6.2 Клиенты

```
GET    /api/v1/clients?passport={no}
  → 200: { id, passport_no, full_name, phone, address, created_at }
  → 404: { error: "client_not_found" }

POST   /api/v1/clients
  body:  { passport_no, full_name, phone, address }
  → 201: { id, ... }         ← все ПД шифруются перед записью
  → 409: { error: "client_exists", client_id }
```

### 6.3 Оборудование

```
GET    /api/v1/equipment?status=available
  → 200: [{ id, name, inventory_no, price_per_day, price_per_hour, status }]

GET    /api/v1/equipment/{id}
  → 200: { ... }
```

### 6.4 Заказы

```
POST   /api/v1/orders
  body:  { client_id, equipment_id, rental_unit: 'day'|'hour', rental_duration: int }
  → 201: { id, order_number, total_cost, status: 'активен', created_at }
  → 409: { error: "equipment_unavailable" }

POST   /api/v1/orders/{order_number}/return
  → 200: { order_number, status: 'возвращён', returned_at }
  → 409: { error: "order_already_closed" }

GET    /api/v1/orders/{order_number}
  → 200: { order + client + equipment + employee (полная карточка) }

GET    /api/v1/orders/search?q={order_number}
  → 200: { ... }  (тот же формат, что GET /orders/{n})
  → 404: { error: "order_not_found" }
```

### 6.5 Договор (печать)

```
GET    /api/v1/orders/{order_number}/contract
  → 200 text/html: отрендеренный Jinja2-шаблон
  Front: window.open(url, '_blank'); затем window.print() в новой вкладке
```

### 6.6 Служебные

```
GET    /api/v1/health
  → 200: { status: "ok", postgres: "ok", redis: "ok" }
```

---

## 7. Сценарии (sequence flows)

### 7.1 Оформление аренды (основной путь)

```
Сотрудник                Browser              API                    DB/Redis
    │                       │                  │                        │
    │ Ввод паспорта         │                  │                        │
    ├──────────────────────►│                  │                        │
    │                       │ GET /clients?passport=…                   │
    │                       ├─────────────────►│ compute HMAC           │
    │                       │                  ├───► SELECT by hash ───►│
    │                       │                  │◄─── row / null ────────│
    │                       │                  │ decrypt fields         │
    │                       │◄── 200 / 404 ────│                        │
    │                       │                  │                        │
    │ [если 404] Заполняет  │                  │                        │
    │ форму → POST /clients │                  │                        │
    │                       ├─────────────────►│ encrypt + hash         │
    │                       │                  ├───► INSERT ───────────►│
    │                       │                  ├───► action_log ───────►│
    │                       │◄── 201 ──────────│                        │
    │                       │                  │                        │
    │ Выбор техники         │ GET /equipment?status=available           │
    │                       ├─────────────────►│                        │
    │                       │                  ├───► SELECT WHERE ─────►│
    │                       │                  │        status='в нал.' │
    │                       │◄── 200 list ─────│                        │
    │                       │                  │                        │
    │ Указывает срок        │ [frontend preview расчёт] cost=dur×price  │
    │                       │                  │                        │
    │ Подтверждает          │ POST /orders     │                        │
    │                       ├─────────────────►│ validate               │
    │                       │                  │ recompute cost server  │
    │                       │                  ├─BEGIN TRANSACTION─────►│
    │                       │                  │  INSERT orders         │
    │                       │                  │  UPDATE equipment      │
    │                       │                  │    SET status='сдана'  │
    │                       │                  │  INSERT action_log     │
    │                       │                  ├─COMMIT────────────────►│
    │                       │◄── 201 {order_no}│                        │
    │                       │                  │                        │
    │ Печать                │ GET /orders/{no}/contract                 │
    │                       ├─────────────────►│ Jinja2 render          │
    │                       │◄── HTML ─────────│                        │
    │                       │ window.print()   │                        │
```

### 7.2 Возврат

```
POST /api/v1/orders/{n}/return
  ├─ BEGIN TRANSACTION
  │    UPDATE orders SET status='возвращён', returned_at=now()
  │           WHERE order_number=$1 AND status='активен'
  │    -- если 0 строк обновлено → 409 conflict
  │    UPDATE equipment SET status='в наличии'
  │           WHERE id = (SELECT equipment_id FROM orders WHERE ...)
  │    INSERT INTO action_log (employee_id, 'return', ...)
  └─ COMMIT
```

### 7.3 Поиск по штрих-коду

```
Frontend: focus на input, сканер «вбивает» число → Enter
  → GET /api/v1/orders/search?q=123456
  → SELECT o.*, c.*, e.*, emp.*
      FROM orders o
      JOIN clients c   ON c.id = o.client_id
      JOIN equipment e ON e.id = o.equipment_id
      JOIN employees emp ON emp.id = o.employee_id
      WHERE o.order_number = $1
  → decrypt client fields в service-слое
  → return полную карточку
```

---

## 8. Безопасность

### 8.1 Threat Model

| Угроза | Вектор | Митигация |
|---|---|---|
| Утечка БД → паспортные данные | SQL dump, бэкап | **Fernet-шифрование** полей `passport_no, full_name, phone, address`; ключ только в env |
| Перехват трафика | MitM в сети | **HTTPS/TLS 1.2+** через Nginx, HSTS, secure cookies |
| Доступ постороннего к терминалу | Открытая сессия | TTL 8 ч, кнопка «Выйти», авто-логаут по `expires_at` |
| Брутфорс логина | Скрипт против `/auth/login` | Redis rate limit: **5 попыток / 15 мин / IP** |
| XSS | Ввод в форме клиента | `textContent` в JS, `escapeHtml()`, CSP `default-src 'self'` |
| SQL Injection | Параметры запросов | Только ORM (SQLAlchemy), никаких raw SQL с `f""` |
| IDOR | Подмена ID в URL | Проверка сессии на каждом запросе, `current_employee` из сессии |
| Подделка `employee_id` | `employee_id` в body | **Номер сотрудника берётся только из сессии**, не из запроса |
| CSRF | Cross-site POST | `SameSite=Lax`, CSRF-токен для state-changing (опц.) |
| Поиск клиента без расшифровки всей БД | Нужно искать по паспорту | **HMAC-SHA256 поисковый хеш** (детерминированный) |

### 8.2 Правила обращения с ПД

1. **Шифрование происходит в `client_service.py`**, не в handler'е, не в ORM.
2. **Расшифровка — только при выдаче клиенту**, перед сериализацией в JSON.
3. В логах (`action_log`, structured logs) ПД **не записываются** — только `client_id`.
4. Ошибки 500 с трейсбеком — скрыты от пользователя, в логах ПД не попадают.
5. Ключ `ENCRYPTION_KEY` ротируется вручную через миграцию (вне MVP).

### 8.3 HTTP security headers (Nginx)

```nginx
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
add_header X-Content-Type-Options "nosniff" always;
add_header X-Frame-Options "DENY" always;
add_header Referrer-Policy "same-origin" always;
add_header Content-Security-Policy "default-src 'self'; script-src 'self' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; img-src 'self' data:; connect-src 'self'" always;
```

### 8.4 Cookie

```
Set-Cookie: session_id=<64-hex>;
            HttpOnly; Secure; SameSite=Lax;
            Path=/; Max-Age=28800
```

---

## 9. Производительность

### 9.1 SLA по эндпоинтам

| Эндпоинт | P99 target | Стратегия |
|---|---|---|
| `GET /clients?passport=…` | < 200 ms | HMAC-индекс + единичный Fernet-decrypt |
| `POST /orders` | < 500 ms | Одна транзакция, 3 INSERT/UPDATE |
| `GET /orders/{n}/contract` | < 300 ms | Jinja2 render (шаблон кэшируется средой) |
| `GET /equipment?status=available` | < 100 ms | Индекс `equipment(status)` + Redis cache (TTL 60 с) |
| `GET /orders/search?q=…` | < 150 ms | UNIQUE-индекс `orders(order_number)` |

### 9.2 Кэширование

| Ключ Redis | Что | TTL | Инвалидация |
|---|---|---|---|
| `session:{token}` | employee_id | 8 ч | logout, expiration |
| `ratelimit:login:{ip}` | счётчик | 15 мин | sliding window |
| `equipment:available` | JSON-список | 60 с | после `POST /orders` и `/return` |

### 9.3 Async-правила

- Весь I/O (PG, Redis) — **async** через `asyncpg`, `redis.asyncio`
- Никаких `time.sleep`, `requests.get` внутри handler'ов
- Jinja2 render — CPU-bound, но быстрый (<10 ms) → оставляем синхронным

---

## 10. Наблюдаемость

### 10.1 Уровни

1. **Structured logs** (stdout, JSON, `loguru`):
   - Поля: `timestamp, level, request_id, employee_id, method, path, status_code, duration_ms`
   - `INFO` — бизнес-события («заказ 12345 создан»)
   - `WARNING` — аномалии (повторный логин, 404 по несуществующему клиенту)
   - `ERROR` — 5xx, исключения

2. **`action_log` в БД** — аудит для администратора:
   - `create_order`, `return_order`, `client_create`, `client_update`, `login`, `logout`, `login_failed`

3. **Health check** — `GET /api/v1/health` проверяет доступность PG и Redis.

### 10.2 Корреляция

- `X-Request-ID` генерируется на входе в Nginx/middleware
- Прокидывается во все логи и `action_log.request_id`
- Возвращается клиенту в header для поддержки

---

## 11. Инфраструктура

### 11.1 docker-compose.yml (эскиз)

```yaml
version: "3.9"
services:
  nginx:
    image: nginx:1.25-alpine
    ports: ["443:443", "80:80"]
    volumes:
      - ./docker/nginx.conf:/etc/nginx/nginx.conf:ro
      - ./public:/usr/share/nginx/html:ro
      - ./certs:/etc/nginx/certs:ro
    depends_on: [api]

  api:
    build: { context: ., dockerfile: docker/Dockerfile.api }
    env_file: .env
    depends_on:
      postgres: { condition: service_healthy }
      redis:    { condition: service_healthy }

  postgres:
    image: postgres:15-alpine
    environment:
      POSTGRES_USER: rental_user
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
      POSTGRES_DB: rental_db
    volumes: [pgdata:/var/lib/postgresql/data]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U rental_user"]
      interval: 10s
      retries: 5

  redis:
    image: redis:7-alpine
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 10s
      retries: 5

volumes:
  pgdata:
```

### 11.2 Переменные окружения (`.env.example`)

```bash
# --- Database ---
DATABASE_URL=postgresql+asyncpg://rental_user:CHANGE_ME@postgres:5432/rental_db
DATABASE_POOL_SIZE=5

# --- Redis ---
REDIS_URL=redis://redis:6379/0
REDIS_TTL_SESSION=28800
REDIS_TTL_EQUIPMENT=60

# --- Security (все три — в бэкапе!) ---
SECRET_KEY=<64-hex>
ENCRYPTION_KEY=<Fernet.generate_key() base64>
PASSPORT_SEARCH_KEY=<32-byte hex>

# --- App ---
BASE_URL=https://rental.company.local
PORT=8000
ENVIRONMENT=production
LOG_LEVEL=INFO
DEBUG=false

# --- Cookies ---
SESSION_COOKIE_NAME=session_id
SESSION_COOKIE_SECURE=true
SESSION_COOKIE_HTTPONLY=true
SESSION_COOKIE_SAMESITE=Lax

# --- Rate limit ---
LOGIN_RATE_LIMIT_ATTEMPTS=5
LOGIN_RATE_LIMIT_WINDOW=900
```

---

## 12. Architecture Decision Records (ADR)

### ADR-001. Шифрование ПД клиентов на уровне приложения
**Решение:** Fernet (AES-128-CBC + HMAC) в `services/client_service.py`.
**Альтернативы:** pgcrypto (отклонён — ключ попадает в SQL-логи), disk encryption (не защищает от утечки дампа).
**Следствие:** поиск по паспорту только через `passport_search_hash` (HMAC).

### ADR-002. Cookie-сессии вместо JWT
**Решение:** 64-hex токен в `HttpOnly; Secure; SameSite=Lax` cookie, сессия в PG + Redis.
**Обоснование:** мгновенная инвалидация при logout; нет необходимости в stateless-масштабировании.

### ADR-003. Двойной идентификатор заказа: UUID + BIGSERIAL
**Решение:** `id UUID` как PK (для внутренних ссылок), `order_number BIGSERIAL UNIQUE` — для штрих-кода и печати.
**Следствие:** штрих-код — короткое читаемое число; UUID не утечёт в печатную форму.

### ADR-004. Статус оборудования — в одной таблице со справочником
**Решение:** `equipment.status`, меняется транзакционно вместе с заказом.
**Альтернативы:** отдельная таблица `equipment_state_history` (избыточно для MVP).

### ADR-005. HTML-договор через Jinja2 + `window.print()`
**Решение:** серверный рендер HTML, `@media print` CSS скрывает UI-элементы.
**Альтернативы:** WeasyPrint/wkhtmltopdf (тяжёлые зависимости — P2).

### ADR-006. No-build frontend (vanilla JS + CDN)
**Решение:** без webpack/vite, Bootstrap через CDN, модули через нативные ES-модули.
**Обоснование:** учебный проект, минимизация сложности деплоя.

### ADR-007. Детерминированный HMAC-поиск паспорта
**Решение:** отдельный ключ `PASSPORT_SEARCH_KEY`, HMAC-SHA256(passport_no) хранится в индексируемой колонке.
**Риск:** при утечке БД + ключа поиск возможен, но сами значения паспорта всё ещё зашифрованы Fernet.

### ADR-008. `employee_id` только из сессии
**Решение:** handler'ы получают `current_employee` через `Depends`, клиент не может передать чужой ID.
**Следствие:** защита от подделки логов действий.

---

## 13. Risk Register и Tech Debt

| Приоритет | Риск | План |
|---|---|---|
| 🔴 P0 | ПД в открытом виде | Fernet в `client_service` — часть MVP |
| 🔴 P0 | Нет HTTPS | Nginx + самоподписанный сертификат для dev, Let's Encrypt для prod |
| 🔴 P0 | Статус оборудования вне транзакции | `BEGIN..COMMIT` обёртка в `order_service` |
| 🟡 P1 | Нет action_log | `log_service.py` вызывается из всех write-сервисов |
| 🟡 P1 | Поиск клиента после шифрования | `passport_search_hash` (HMAC) |
| 🟡 P1 | Нет rate limit на login | Redis-counter, middleware |
| 🟢 P2 | Нет health check | `GET /api/v1/health` |
| 🟢 P2 | Нет PDF (только HTML) | WeasyPrint — вне MVP |
| 🟢 P2 | Нет ротации ключей шифрования | Миграция с перешифровкой — вне MVP |
| 🟢 P2 | Нет бэкапов БД | `pg_dump` cron — добавить при продакшене |

---

## 14. План реализации (roadmap)

### Milestone 1 — Infra & Auth (1 неделя)
1. docker-compose: nginx, postgres, redis, api (пустой)
2. Alembic + первая миграция (employees, sessions)
3. `security.py`: hash_password, create_session, validate_session
4. `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`
5. HTTPS (self-signed), security headers
6. Frontend: `index.html` + `auth.js`

### Milestone 2 — Clients + Equipment (1 неделя)
1. Миграции `clients`, `equipment`
2. `security.encrypt/decrypt`, `hmac_search`
3. `client_service`: find_by_passport, create
4. `GET /clients?passport`, `POST /clients`
5. `GET /equipment?status=available`
6. Frontend: форма ввода паспорта, форма нового клиента, выбор техники

### Milestone 3 — Orders + Contract (1 неделя)
1. Миграции `orders`, `action_log`
2. `order_service.create_order` (транзакция)
3. `log_service.record`
4. `contract_service` + Jinja2 шаблон
5. `POST /orders`, `POST /orders/{n}/return`, `GET /orders/{n}/contract`
6. Frontend: расчёт стоимости preview, submit, печать

### Milestone 4 — Search + Polishing (3–5 дней)
1. `GET /orders/search?q=…`
2. Frontend: страница поиска, автофокус, обработка сканера
3. Rate limit на `/auth/login`
4. `GET /health`
5. Smoke-тесты основных сценариев
6. Документация для сотрудников (краткая инструкция)

---

## 15. Критерии приёмки (итог по ТЗ)

- [x] **Логирование сотрудника (+1):** уникальный `employee_code`, сессии в PG+Redis, `action_log` на каждое действие.
- [x] **Работа с клиентами:** поиск по паспорту через HMAC-хеш, создание с шифрованием всех ПД.
- [x] **Справочник техники:** фильтр по статусу, автосмена статуса при заказе/возврате.
- [x] **Расчёт стоимости:** `rental_duration × price_per_{unit}`, `price_snapshot` фиксируется.
- [x] **Договор:** Jinja2 HTML + `window.print()`, содержит клиента, технику, срок, стоимость, `order_number`, дату.
- [x] **Сохранение заказа:** UUID + `order_number`, все связи, статус.
- [x] **Поиск по штрих-коду (+1):** `GET /orders/search?q=…` по UNIQUE-индексу.
- [x] **Шифрование (+1):** HTTPS (TLS) + Fernet AES для ПД at-rest.

**Ожидаемый итог: 9/9 баллов.**

---

## 16. Контрольные чек-листы для ревью

### Backend PR
- [ ] ПД шифруются перед записью (`security.encrypt`)
- [ ] Поиск по паспорту — через HMAC-хеш, не по cleartext
- [ ] Статус оборудования меняется в одной транзакции с заказом
- [ ] Действие залогировано в `action_log`
- [ ] `employee_id` берётся из сессии (`Depends(current_employee)`), не из body
- [ ] Только ORM-запросы (нет f-string SQL)
- [ ] Pydantic-схемы покрывают все request/response

### Frontend PR
- [ ] Вывод данных клиента — `textContent` или `escapeHtml`
- [ ] В списке оборудования — только `status='в наличии'`
- [ ] Пересчёт стоимости — preview, финальная сумма приходит с сервера
- [ ] Поле поиска штрих-кода принимает и клавиатуру, и сканер (Enter)

### Database PR
- [ ] Миграция через Alembic
- [ ] FK имеют явное `ON DELETE`
- [ ] Индексы на FK и частые фильтры
- [ ] `EXPLAIN ANALYZE` для JOIN-ов (если добавляются)

---

*Документ является живым — при каждом значимом архитектурном изменении обновляем соответствующий раздел и добавляем новый ADR в §12.*
