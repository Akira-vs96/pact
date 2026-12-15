# Pact (Пакт)

Браузерная платформа для пати-игр в формате Jackbox (вход с телефона по 4-буквенному коду или QR-коду) с тремя полноценными режимами: **«Бункер»**, **«Мафия»** и **«Империя»**.

## Возможности и стек
- **Frontend & Server:** Next.js 15 (App Router), TypeScript, Tailwind CSS, единый HTTP + Socket.io сервер (`server.ts`) на одном порту.
- **Database:** PostgreSQL (Neon) + Prisma ORM, строгая **3NF** без JSON-свалок и повторяющихся групп.
- **Темы оформления:** Тёмная (основная) и светлая темы, индивидуальные цветовые акценты для каждой игры.
- **Real-time & Reconnect:** Бесшовное переподключение с сохранением сессионного токена без регистрации.

## Политика нулевого засорения (Auto-Cleanup)
1. **Мгновенная очистка:** При закрытии комнаты хостом или отключении всех игроков от завершённой (`FINISHED`) комнаты запись `rooms` удаляется транзакцией с `ON DELETE CASCADE` для всех дочерних таблиц.
2. **TTL + Неактивность:** Фоновый воркер `node-cron` каждые 30 минут удаляет комнаты, где `expires_at < NOW()` (24 часа) или `last_activity_at < NOW() - 3 часа`.
3. **Эфемерность:** Временные `session_token` живут только на время игровой сессии.

## Локальный запуск
```bash
cp .env.example .env
# Укажите DATABASE_URL (Neon PostgreSQL)
npm install
npx prisma db push
npx prisma db seed
npm run dev
```

## Скрипты
- `npm run typecheck` — проверка типов TypeScript
- `npm run lint` — ESLint
- `npm test` — unit-тесты игровых движков (Vitest)
- `npm run build` — генерация Prisma Client и сборка Next.js
