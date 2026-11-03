# amoore Studio — Этап 2 (Mega Upgrade) + bugfix

## Что сделано

### Дизайн-система
- Liquid Glass 2.0: `backdrop-filter: blur(20px) saturate(1.4)` на sidebar, topbar, карточках, модалках, панелях
- SVG-фильтр `feTurbulence` в DOM (не применяется к тексту — иначе размытие)
- Курсорный блик на `.project-card` через `--mouse-x` / `--mouse-y`
- Палитра ближе к ТЗ: `#070b16` / `#0d1220`, акцент `#8b7cf7`, золото `#d4b65a`
- Favicon 16/32/192/512 + `?v=2`
- CSS `style.css?v=4`

### Fluid Layout
- Сетки: `repeat(auto-fit, minmax(min(280px, 100%), 1fr))`
- `clamp()` для заголовков и отступов, `100dvh`
- Adaptive topbar: `.topbar-inner` + ResizeObserver → `.wrapped`

### Анимации
- glass-reveal (blur → clear + лёгкий rotateZ)
- Магнитные `.primary-button` (делегирование, без двойных слушателей)
- 3D-параллакс welcome-banner (только desktop)
- Фоновые частицы

### Оптимизация
- Только transform/opacity
- will-change + translate3d
- IntersectionObserver → animation-play-state: paused
- loading="lazy" decoding="async"
- pointermove/resize через rAF / debounce
- prefers-reduced-motion полностью отключает motion

## Исправления после перепроверки
1. Магнитные кнопки — event delegation (динамические кнопки работают, нет double-bind)
2. `filter: url(#glass-turbulence)` снят с welcome-banner (ломало чёткость текста)
3. Случайный `position: relative` на модалке — откат, modal снова `position: fixed`
4. Mobile sidebar — более плотный glass-фон, без параллакса
5. Particles — не пересоздаются зря на каждый resize (debounce + skip same count)
6. IntersectionObserver через WeakSet, без dataset-мутаций
7. CSS `!important` на auto-fit, чтобы победить старые fixed media-query колонки
8. z-index: particles под UI, modal 100, toast 200

## Тесты
- studio-data_test.js — 8/8 OK
- studio-export_test.js — 9/9 OK
- studio-github_test.js — 10/10 OK
- node --check на всех JS — OK
- HTML structure — без незакрытых тегов

## Запуск
Откройте `index.html` в современном браузере.
