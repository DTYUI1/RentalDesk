# Security Audit: Runtime-контур

Дата анализа: 2026-04-21  
Scope: `backend/`, `public/`, `docker/`, `.env.example`, `docker-compose.yml`

## Краткое резюме
По результатам статического security-review подтверждены 5 значимых findings: 2 `High`, 3 `Medium`.

Прямых признаков SQL injection, server-side template injection или сохраняемой XSS по текущему коду не найдено. Основные риски сосредоточены в доверии к proxy-заголовкам, небезопасном bootstrap/конфиге, раскрытии внутреннего состояния и зависимости от внешних CDN-скриптов на страницах с аутентификацией.

## Таблица findings
| Severity | Компонент | Кратко |
|---|---|---|
| High | Auth / Rate limit / Audit | Приложение доверяет клиентскому `X-Forwarded-For`, из-за чего можно обходить rate limit и подделывать IP в аудит-логах |
| High | Bootstrap / Credentials | При пустой БД автоматически создаётся `admin` с дефолтным паролем `admin123`, при этом пароль ещё и пишется в логи |
| Medium | Health endpoint | Публичный `/api/v1/health` без авторизации раскрывает внутренние ошибки PostgreSQL и Redis |
| Medium | Frontend / Supply chain | Страницы, включая логин, загружают внешние скрипты без self-hosting и без SRI; CSP это разрешает |
| Medium | Runtime defaults | Конфигурация и пример `.env` допускают небезопасный production-старт: `ENVIRONMENT=development`, `SESSION_COOKIE_SECURE=false`, placeholder-ключ для `SEARCH_HMAC_KEY` |

## Findings

### 1. High: spoofing `X-Forwarded-For` ломает rate limit и достоверность аудита
Что происходит:
- IP клиента вычисляется из первого значения заголовка `X-Forwarded-For`.
- Nginx проксирует `X-Forwarded-For` через `$proxy_add_x_forwarded_for`, то есть добавляет реальный адрес в конец уже присланной клиентом цепочки.
- Приложение затем берёт первый элемент из цепочки, который контролируется атакующим.

Доказательство:
- [backend/api/v1/auth.py](/home/artwox/workplace/JavaScript/BuisnessProject/backend/api/v1/auth.py:21) берёт `xff.split(",")[0]` и использует этот IP для `login_failed`, `login`, `logout`, а также для сохранения IP в сессии.
- [backend/core/rate_limit.py](/home/artwox/workplace/JavaScript/BuisnessProject/backend/core/rate_limit.py:7) использует тот же разбор `X-Forwarded-For` для ключа rate limit.
- [docker/nginx.conf](/home/artwox/workplace/JavaScript/BuisnessProject/docker/nginx.conf:52) проксирует `X-Real-IP` и `X-Forwarded-For`, причём `X-Forwarded-For` собирается через `$proxy_add_x_forwarded_for`.

Риск:
- Обход ограничения `5 попыток / 15 минут / IP` простой подменой заголовка на каждый запрос.
- Подделка IP в `action_log`, сессиях и расследовании инцидентов.
- Искажение телеметрии по brute-force и по успешным логинам.

Сценарий эксплуатации:
1. Атакующий шлёт `POST /api/v1/auth/login` с `X-Forwarded-For: 1.1.1.1`.
2. Следующую попытку шлёт с `X-Forwarded-For: 2.2.2.2`.
3. Для приложения это разные IP, хотя источник один и тот же.

Рекомендация:
- Не доверять `X-Forwarded-For` напрямую на уровне приложения.
- Либо брать `request.client.host` и доверять только reverse proxy.
- Либо использовать доверенную цепочку proxy и извлекать клиентский IP только после явной настройки trusted proxies.
- Для аудита и rate limit использовать одно нормализованное поле IP, формируемое только доверенным прокси.

### 2. High: автоматический demo-admin с предсказуемым паролем и утечкой в лог
Что происходит:
- На каждом старте приложения выполняется `_seed_demo_data()`.
- Если сотрудников в БД нет, создаётся пользователь `admin`.
- Если `DEMO_EMPLOYEE_PASSWORD` не задан, пароль по умолчанию равен `admin123`.
- Этот пароль дополнительно печатается в лог при старте.

Доказательство:
- [backend/main.py](/home/artwox/workplace/JavaScript/BuisnessProject/backend/main.py:38) автоматически вызывает сидирование на старте.
- [backend/main.py](/home/artwox/workplace/JavaScript/BuisnessProject/backend/main.py:48) использует дефолт `admin123`.
- [backend/main.py](/home/artwox/workplace/JavaScript/BuisnessProject/backend/main.py:58) логирует `admin/{password}`.
- [README.md](/home/artwox/workplace/JavaScript/BuisnessProject/README.md:40) документирует автоматическое создание `admin / admin123`.

Риск:
- Любой пустой или заново поднятый production-экземпляр получает предсказуемую учётную запись администратора.
- Доступ к логам равносилен доступу к исходному паролю этого пользователя.
- Компрометация ведёт к полному доступу ко всем PII и операциям аренды.

Рекомендация:
- Полностью отключить demo-seed вне явно заданного dev-режима.
- Не создавать интерактивные учётные записи автоматически в production.
- Убрать логирование паролей.
- Если bootstrap-аккаунт всё же нужен, требовать обязательную передачу случайного секрета через environment и завершать старт при его отсутствии.

### 3. Medium: публичный health endpoint раскрывает внутренние ошибки
Что происходит:
- `/api/v1/health` опубликован во внешнем API без аутентификации.
- При ошибках backend возвращает текст исключения из PostgreSQL и Redis в HTTP-ответе.

Доказательство:
- [backend/api/v1/health.py](/home/artwox/workplace/JavaScript/BuisnessProject/backend/api/v1/health.py:12) объявляет endpoint без `Depends(get_current_employee)`.
- [backend/api/v1/health.py](/home/artwox/workplace/JavaScript/BuisnessProject/backend/api/v1/health.py:22) и [backend/api/v1/health.py](/home/artwox/workplace/JavaScript/BuisnessProject/backend/api/v1/health.py:26) возвращают `fail: {exc}`.
- [backend/api/v1/__init__.py](/home/artwox/workplace/JavaScript/BuisnessProject/backend/api/v1/__init__.py:13) включает роутер в основной публичный API.
- [README.md](/home/artwox/workplace/JavaScript/BuisnessProject/README.md:74) документирует endpoint как обычный API-method.

Риск:
- Внешний пользователь может узнать, какой именно backend деградировал.
- Текст исключения может раскрыть внутренние hostname, сетевые детали, ошибки подключения и детали конфигурации.
- Это упрощает recon перед атакой и ускоряет эксплуатацию инцидентов инфраструктуры.

Рекомендация:
- Сделать health internal-only для docker/k8s probes.
- Либо вынести readiness/liveness на отдельный внутренний порт или путь, недоступный снаружи.
- Во внешнем ответе возвращать только агрегированный статус без текста исключения.

### 4. Medium: внешние CDN-скрипты на страницах логина и рабочего интерфейса создают supply-chain риск
Что происходит:
- Страницы загружают JavaScript с внешних доменов `cdn.tailwindcss.com` и `code.iconify.design`.
- Это происходит и на странице логина, где доступны вводимые логин/пароль.
- CSP прямо разрешает эти источники, а также включает `script-src 'unsafe-inline'`.
- SRI (`integrity`) не используется.

Доказательство:
- [public/login.html](/home/artwox/workplace/JavaScript/BuisnessProject/public/login.html:7) и [public/login.html](/home/artwox/workplace/JavaScript/BuisnessProject/public/login.html:11) подключают внешние скрипты на странице входа.
- Тот же паттерн повторяется в [public/index.html](/home/artwox/workplace/JavaScript/BuisnessProject/public/index.html:7), [public/orders.html](/home/artwox/workplace/JavaScript/BuisnessProject/public/orders.html:7), [public/search.html](/home/artwox/workplace/JavaScript/BuisnessProject/public/search.html:7), [public/equipment.html](/home/artwox/workplace/JavaScript/BuisnessProject/public/equipment.html:7).
- [docker/nginx.conf](/home/artwox/workplace/JavaScript/BuisnessProject/docker/nginx.conf:39) разрешает эти домены в CSP и одновременно оставляет `script-src 'unsafe-inline'`.

Риск:
- Компрометация CDN или подмена скрипта даст атакующему выполнение кода в origin приложения.
- На странице логина это означает кражу учётных данных до отправки на backend.
- `unsafe-inline` дополнительно ослабляет CSP как защиту от XSS.

Рекомендация:
- Self-host критичные JS/CSS-зависимости.
- Для неизбежных внешних ресурсов использовать SRI и фиксированные версии.
- Убрать `script-src 'unsafe-inline'`, если inline-скриптов нет.
- Сузить CSP до реально необходимых источников.

### 5. Medium: конфигурация допускает небезопасный production-старт
Что происходит:
- Значения по умолчанию и `.env.example` оставляют приложение в `development`.
- Cookie сессии по умолчанию создаётся без флага `Secure`.
- Для `SEARCH_HMAC_KEY` допускается placeholder-значение, которое будет использоваться в рантайме, если оператор не заменит его.

Доказательство:
- [backend/core/config.py](/home/artwox/workplace/JavaScript/BuisnessProject/backend/core/config.py:27) задаёт placeholder для `SEARCH_HMAC_KEY`.
- [backend/core/config.py](/home/artwox/workplace/JavaScript/BuisnessProject/backend/core/config.py:34) оставляет `ENVIRONMENT=\"development\"`.
- [backend/core/config.py](/home/artwox/workplace/JavaScript/BuisnessProject/backend/core/config.py:40) оставляет `SESSION_COOKIE_SECURE=False`.
- [backend/main.py](/home/artwox/workplace/JavaScript/BuisnessProject/backend/main.py:101) и [backend/main.py](/home/artwox/workplace/JavaScript/BuisnessProject/backend/main.py:103) в non-production публикуют Swagger/OpenAPI.
- [backend/main.py](/home/artwox/workplace/JavaScript/BuisnessProject/backend/main.py:108) включает development-поведение CORS.
- [.env.example](/home/artwox/workplace/JavaScript/BuisnessProject/.env.example:25) и [.env.example](/home/artwox/workplace/JavaScript/BuisnessProject/.env.example:31) повторяют `ENVIRONMENT=development` и `SESSION_COOKIE_SECURE=false`.
- [backend/api/v1/auth.py](/home/artwox/workplace/JavaScript/BuisnessProject/backend/api/v1/auth.py:72) применяет cookie-флаги напрямую из этих настроек.

Риск:
- При запуске с неаккуратно подготовленным `.env` сервис может уйти в production с dev-профилем.
- Несекьюрная cookie будет передаваться и по HTTP, если пользователь или внешняя инфраструктура допустит обращение не по TLS.
- Placeholder `SEARCH_HMAC_KEY` делает защиту поиска по паспорту предсказуемой и одинаковой между инсталляциями, где ключ забыли заменить.

Важно:
- Это условный, но практический риск misconfiguration; он срабатывает не всегда, а при ошибке деплоя.
- `SECRET_KEY` в текущем коде не участвует в сессионной модели, поэтому как runtime-control здесь значимее именно `SEARCH_HMAC_KEY`, `ENVIRONMENT` и cookie flags.

Рекомендация:
- Fail closed: в production завершать старт, если `ENVIRONMENT != production` или если security-ключи равны placeholder-значениям.
- Делать `SESSION_COOKIE_SECURE=true` по умолчанию.
- Развести dev/prod конфиги и не использовать dev-значения в `.env.example` для production-подобного запуска.

## Не подтверждено / требует runtime-проверки
- Актуальные значения в реальном `.env` не проверялись, чтобы не вытаскивать секреты в отчёт. Поэтому finding №5 относится к коду и шаблону конфигурации, а не к фактически развернутой среде.
- DAST, brute-force тестирование и проверка поведения через живой reverse proxy не проводились; выводы сделаны по коду и конфигам.
- Признаков SQL injection не найдено: доступ к БД идёт через SQLAlchemy, а ручной SQL в просмотренном scope ограничен `SELECT 1` и advisory lock.
- Признаков SSTI не найдено: договор рендерится через Jinja2 с `autoescape`, а пользовательские значения попадают в шаблон как данные, а не как шаблонный код.
- Высокорисковая клиентская XSS в просмотренных сценариях не подтверждена: динамические значения на фронтенде в основном проходят через `escapeHtml`, а договор рендерится на сервере с экранированием. Основной клиентский риск здесь supply-chain/CSP, а не отражённая XSS по найденному коду.

## Приоритет remediation
1. Исправить доверие к `X-Forwarded-For` и перепроверить rate limit на логин.
2. Убрать demo-bootstrap и логирование стартового пароля.
3. Закрыть или минимизировать внешний `health`.
4. Убрать внешние JS-зависимости с auth/runtime-страниц или зафиксировать их через self-hosting/SRI.
5. Сделать production-конфиг fail-safe по environment, cookie flags и ключам.
