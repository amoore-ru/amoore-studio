# amoore Studio

Локальный конструктор сайтов (Vanilla HTML/CSS/JS). Без бэкенда: localStorage + IndexedDB.

## Запуск

1. Распакуйте архив в папку.
2. Откройте `index.html` в современном браузере (Chrome, Firefox, Safari, Edge).

## Возможности

### Проекты и данные
- Создание, редактирование, дублирование, удаление проектов
- Медиатека (IndexedDB)
- Резервные копии JSON + история снимков (Настройки)
- Миграции схемы с резервной копией

### Конструктор (блочные проекты)
- Страницы и блоки (hero, text, image, gallery, cards, features, buttons, contacts, divider, footer)
- **Шаблоны** (бизнес, портфолио, журнал, магазин, личный, креатив) — сразу создают страницы с блоками
- **Оформление:** цвета, шрифты, свой CSS/JS
- **Общие компоненты:** название в шапке, общий подвал на всех страницах
- **Версии проекта** с откатом
- Предпросмотр страницы / всего сайта
- Экспорт HTML и ZIP (свой CRC32, без внешних библиотек)

### Импорт готового сайта
- ZIP / файлы → проект `kind: "site"`
- Редактор кода, визуальная правка, новости
- Публикация на GitHub Pages

### UI
- Тёмная / светлая тема
- Liquid Glass, fluid-сетки, motion (с `prefers-reduced-motion`)
- Favicon и версионирование CSS (`?v=`)

## Стек

Статика. Хостинг: GitHub Pages / Cloudflare Pages / любой static host.

## Ограничения

Нет серверной CMS, облачной синхронизации и совместной работы (пока). Данные живут в браузере устройства.


## Интеграция с экосистемой amoore
В конце `index.html` подключён общий `amoore-core.js` (статус сайта, заставки, баннер, God Mode `?god=ТОКЕН`, аналитика):
```html
<script>window.AMOORE_SITE_ID = 'studio';</script>
<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>
<script src="amoore-core.js"></script>
```
Управляется из админки amoore Dev. Эталон скрипта лежит в репозитории amoore-dev (`shared/amoore-core.js`).
Сам конструктор по-прежнему работает локально (localStorage + IndexedDB), без бэкенда.
