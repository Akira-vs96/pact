# Pact (Пакт)

Браузерная платформа для пати-игр в формате Jackbox (вход с телефона по 4-буквенному коду или QR-коду) с тремя полноценными режимами: **«Бункер»**, **«Мафия»** и **«Империя»**.

## Возможности и стек
- **Frontend & Server:** Next.js 15 (App Router), TypeScript, Tailwind CSS, единый HTTP + Socket.io сервер (`server.ts`) на одном порту.
- **Database:** PostgreSQL (**Neon**) + Prisma ORM, строгая **3NF** без JSON-свалок и повторяющихся групп.
- **Online Chat & Voice:** Отдельный **Cloudflare Worker** (`cloudflare-worker/`) на D1, R2, Durable Objects и Cloudflare Calls SFU для текстовых/голосовых сообщений и живых каналов в режиме `ONLINE`.
- **Темы оформления:** Тёмная (основная) и светлая темы, индивидуальные цветовые акценты для каждой игры.
- **Real-time & Reconnect:** Бесшовное переподключение с сохранением сессионного токена без регистрации.

## Оптимизации Free Tier (Render + Neon + Cloudflare)
- **Neon compute & N+1:**
  - `loadRoomStateSnapshot()` загружает состояние комнаты один раз за broadcast и синхронно проецирует данные для каждого сокета через `projectRoomStateForPlayer()` (экономия ~90–95% SQL-запросов).
  - Статические словари (`gameSubMode`, `mafiaRole`, `empireTheme`, `bunkerCardCategory`) кэшируются в памяти (`staticCatalogCache.ts`, TTL 10 минут).
  - Рекомендуется использовать pooled URL Neon (`-pooler`, `pgbouncer=true&connection_limit=5`).
  - Добавлен индекс `@@index([roomId, createdAt])` на `bunker_room_events`.
- **Render cold start:**
  - `GET /health` и `GET /api/health` возвращают мгновенный `200 OK` без запроса в Neon (не будят БД во время health-чеков). Для глубокой проверки БД используйте `GET /api/health?db=1`.
  - На фронтенде встроен `ServerWakeBanner`, который мягко сообщает о пробуждении сервера при ожидании > 2.5 с, и безопасный парсинг non-JSON ответов.
  - В `next.config.ts` включены `compress`, `poweredByHeader: false`, заголовки безопасности и `Cache-Control: public, max-age=31536000, immutable` для `/audio/*` и `/images/*`.
- **Безопасность:**
  - В `cloudflare-worker` добавлены белый список audio MIME-типов, `X-Content-Type-Options: nosniff`, `Content-Disposition: inline`, защита от `NaN` в `limit`, `Vary: Origin` и опциональный `ALLOWED_ORIGINS`.
  - В `server.ts` поддерживается опциональный `ALLOWED_ORIGIN` для CORS Socket.io и graceful shutdown (`SIGTERM`/`SIGINT`).

## Политика нулевого засорения (Auto-Cleanup)
1. **Мгновенная очистка:** При закрытии комнаты хостом или отключении всех игроков от завершённой (`FINISHED`) комнаты запись `rooms` удаляется транзакцией с `ON DELETE CASCADE` для всех дочерних таблиц.
2. **TTL + Неактивность:** Фоновый воркер `node-cron` каждые 30 минут удаляет комнаты, где `expires_at < NOW()` (24 часа) или `last_activity_at < NOW() - 3 часа`.
3. **Эфемерность:** Временные `session_token` живут только на время игровой сессии.

## Локальный запуск
```bash
cp .env.example .env
# Укажите DATABASE_URL (Neon PostgreSQL pooled endpoint)
npm install
npx prisma db push
npx prisma db seed
npm run dev
```

## Скрипты
- `npm run typecheck` — проверка типов TypeScript
- `npm run lint` — ESLint
- `npm test` — unit-тесты движков, проекций, API и Worker-валидации (Vitest)
- `npm run build` — генерация Prisma Client и сборка Next.js
- `npx prisma validate` — проверка схемы Prisma
