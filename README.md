# amoore-studio

amoore Studio — конструктор сайтов: блоки, шаблоны, визуальный редактор, экспорт в ZIP, публикация в GitHub.

## Стек

HTML, CSS, JavaScript без фреймворков. Клиент Supabase (`@supabase/supabase-js@2`, загружается с jsDelivr). PWA: `manifest.json`, `sw.js`, `offline.html`. Общие модули (`amoore-core.js`, `amoore-id.js`, `amoore-theme.css`, `amoore-splash.js`, `amoore-ux.js`, `amoore-cmdk.js`, `amoore-pwa.js`) генерируются из `src/` корня проекта.

## Конфигурация

Переменные окружения для сборки не требуются: приложение статическое. Публичные параметры подключения к Supabase (URL проекта и publishable-ключ) указаны в файлах `amoore-core.js`, `amoore-id.js`, `studio-v5.js`; общие модули допускают переопределение через `window.AMOORE_SUPABASE_URL` и `window.AMOORE_SUPABASE_ANON`, объявленные до их загрузки. При смене проекта Supabase значения заменяются во всех перечисленных файлах (для `amoore-core.js` и `amoore-id.js` — в `src/shared/core/config.ts` и `src/shared/id/config.ts`, затем `npm run build:shared`). Ключ `service_role` во фронтенде не используется и размещаться в нём не должен.

Серверные зависимости:
- Edge Functions: `ai-copy`, `bot-preview`, `geo`, `sso-exchange`.
- Публикация в GitHub выполняется из браузера по токену пользователя.

## Деплой (Cloudflare Pages)

| Параметр | Значение |
|---|---|
| Root directory | `amoore-studio` |
| Build command | не задаётся |
| Build output directory | `/` |
| Production branch | `main` |

Заголовки и редиректы читаются из `_headers`. Перед первым запуском необходимо применить схему базы данных (`sql/DATABASE_FULL_SCHEMA.sql`) и развернуть используемые Edge Functions.

## Локальный запуск

```bash
cd amoore-studio
npx serve .
```
