/* amoore Studio — блоки сайта: описание, значения по умолчанию, генерация HTML.
   Без зависимости от DOM, работает и в браузере, и в Node. Этот же код используется для предпросмотра и экспорта. */
(function (root) {
  "use strict";

  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // Разрешаем http(s), mailto, tel, якоря и относительные адреса. Любые другие схемы (javascript:, data:) заменяем на #.
  const safeUrl = u => { u = String(u ?? "").trim(); if (!u) return "#"; return /^[a-z][a-z0-9+.-]*:/i.test(u) ? (/^(https?:|mailto:|tel:)/i.test(u) ? u : "#") : u; };
  const lines = t => String(t ?? "").split("\n").map(l => l.trim()).filter(Boolean).map(l => { const [a, ...b] = l.split("|"); return { title: a.trim(), text: b.join("|").trim() }; });
  const nl = t => esc(t).replace(/\n/g, "<br>");

  const T = {
    hero: { label: "Обложка", def: { title: "Заголовок сайта", subtitle: "Короткое описание", buttonText: "Подробнее", buttonUrl: "#", image: "" },
      fields: [["title", "text", "Заголовок"], ["subtitle", "textarea", "Подзаголовок"], ["buttonText", "text", "Текст кнопки"], ["buttonUrl", "url", "Ссылка кнопки"], ["image", "image", "Фоновое изображение"]],
      html: (d, img) => { const src = img(d.image); return `<section class="b b-hero"${src ? ` style="background-image:linear-gradient(rgba(20,10,35,.55),rgba(20,10,35,.55)),url('${src}')"` : ""}><div class="in"><h1>${esc(d.title)}</h1><p>${nl(d.subtitle)}</p>${d.buttonText ? `<a class="btn" href="${esc(safeUrl(d.buttonUrl))}">${esc(d.buttonText)}</a>` : ""}</div></section>`; } },
    text: { label: "Текст", def: { title: "Заголовок", body: "Напишите здесь свой текст." },
      fields: [["title", "text", "Заголовок"], ["body", "textarea", "Текст"]],
      html: d => `<section class="b b-text"><div class="in">${d.title ? `<h2>${esc(d.title)}</h2>` : ""}<p>${nl(d.body)}</p></div></section>` },
    image: { label: "Изображение", def: { image: "", alt: "", caption: "" },
      fields: [["image", "image", "Изображение"], ["alt", "text", "Описание для незрячих (alt)"], ["caption", "text", "Подпись"]],
      html: (d, img) => { const src = img(d.image); return `<section class="b b-image"><div class="in">${src ? `<figure><img src="${src}" alt="${esc(d.alt)}">${d.caption ? `<figcaption>${esc(d.caption)}</figcaption>` : ""}</figure>` : `<p class="empty">Изображение не выбрано</p>`}</div></section>`; } },
    gallery: { label: "Галерея", def: { title: "Галерея", images: [] },
      fields: [["title", "text", "Заголовок"], ["images", "images", "Изображения"]],
      html: (d, img) => `<section class="b b-gallery"><div class="in">${d.title ? `<h2>${esc(d.title)}</h2>` : ""}<div class="grid">${(d.images || []).map(id => img(id)).filter(Boolean).map(s => `<img src="${s}" alt="">`).join("") || `<p class="empty">Изображения не выбраны</p>`}</div></div></section>` },
    cards: { label: "Карточки", def: { title: "Наши услуги", items: "Первая карточка | Описание\nВторая карточка | Описание\nТретья карточка | Описание" },
      fields: [["title", "text", "Заголовок"], ["items", "lines", "Карточки"]],
      html: d => `<section class="b b-cards"><div class="in">${d.title ? `<h2>${esc(d.title)}</h2>` : ""}<div class="grid">${lines(d.items).map(c => `<article><h3>${esc(c.title)}</h3><p>${esc(c.text)}</p></article>`).join("")}</div></div></section>` },
    features: { label: "Преимущества", def: { title: "Почему мы", items: "Быстро | Работаем без задержек\nНадёжно | Отвечаем за результат\nПросто | Всё понятно с первого раза" },
      fields: [["title", "text", "Заголовок"], ["items", "lines", "Преимущества"]],
      html: d => `<section class="b b-features"><div class="in">${d.title ? `<h2>${esc(d.title)}</h2>` : ""}<ul>${lines(d.items).map(c => `<li><b>${esc(c.title)}</b><span>${esc(c.text)}</span></li>`).join("")}</ul></div></section>` },
    buttons: { label: "Кнопки", def: { items: "Написать нам | #contacts\nПодробнее | #" },
      fields: [["items", "lines", "Кнопки"]],
      html: d => `<section class="b b-buttons"><div class="in">${lines(d.items).map(c => `<a class="btn" href="${esc(safeUrl(c.text))}">${esc(c.title)}</a>`).join("")}</div></section>` },
    contacts: { label: "Контакты", def: { title: "Контакты", email: "", phone: "", address: "" },
      fields: [["title", "text", "Заголовок"], ["email", "text", "Эл. почта"], ["phone", "text", "Телефон"], ["address", "textarea", "Адрес"]],
      html: d => `<section class="b b-contacts" id="contacts"><div class="in">${d.title ? `<h2>${esc(d.title)}</h2>` : ""}<ul>${d.email ? `<li><a href="mailto:${esc(d.email)}">${esc(d.email)}</a></li>` : ""}${d.phone ? `<li><a href="tel:${esc(String(d.phone).replace(/[^\d+]/g, ""))}">${esc(d.phone)}</a></li>` : ""}${d.address ? `<li>${nl(d.address)}</li>` : ""}</ul></div></section>` },
    divider: { label: "Разделитель", def: {}, fields: [], html: () => `<div class="b b-divider"><hr></div>` },
    footer: { label: "Подвал", def: { text: "© Название сайта", links: "" },
      fields: [["text", "text", "Текст"], ["links", "lines", "Ссылки (Название | адрес)"]],
      html: d => `<footer class="b b-footer"><div class="in"><p>${esc(d.text)}</p>${lines(d.links).map(c => `<a href="${esc(safeUrl(c.text))}">${esc(c.title)}</a>`).join(" ")}</div></footer>` }
  };

  const CSS = `*{box-sizing:border-box}body{margin:0;font:17px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1b1722;background:#fff}img{max-width:100%;height:auto}.in{max-width:960px;margin:0 auto;padding:48px 20px}h1{font-size:clamp(32px,7vw,56px);line-height:1.1;margin:0 0 14px}h2{font-size:clamp(24px,5vw,34px);margin:0 0 18px}.btn{display:inline-block;margin:6px 8px 6px 0;padding:12px 22px;border-radius:999px;background:#35204f;color:#fff;text-decoration:none;font-weight:700;border:1.5px solid #a88a4d}.b-hero{background:#35204f center/cover;color:#fff;text-align:center}.b-hero .in{padding:96px 20px}.b-hero p{font-size:1.2em;max-width:36em;margin:0 auto 22px}.grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(240px,1fr))}.b-cards article{border:1px solid #e5e1e9;border-radius:16px;padding:18px}.b-cards h3{margin:0 0 6px}.b-gallery img{width:100%;border-radius:12px;display:block}.b-image figure{margin:0}.b-image img{border-radius:14px}figcaption{color:#716b79;font-size:.9em;margin-top:6px}.b-features ul,.b-contacts ul{list-style:none;padding:0;margin:0;display:grid;gap:12px}.b-features li{border-left:3px solid #a88a4d;padding-left:14px}.b-features b{display:block}.b-divider hr{max-width:960px;margin:0 auto;border:0;border-top:1px solid #d6cfdf}.b-footer{background:#17151d;color:#cfc8d8}.b-footer a{color:#e3cf9f;margin-right:14px}.empty{color:#9a93a3}.site-nav{background:#17151d}.site-nav .in{padding:14px 20px;display:flex;gap:6px 20px;flex-wrap:wrap;align-items:center}.site-nav b{color:#fff;margin-right:auto}.site-nav a{color:#e3cf9f;text-decoration:none;font-weight:600;padding-bottom:2px}.site-nav a[aria-current]{color:#fff;border-bottom:1px solid #a88a4d}`;

  function slugify(t) {
    const m = { а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "c", ч: "ch", ш: "sh", щ: "sch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya" };
    return String(t || "").toLowerCase().split("").map(c => m[c] ?? c).join("").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "page";
  }
  const validSlug = s => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s) && s.length <= 60;
  function uniqueSlug(base, pages, exceptId) { let s = base, n = 2; while (pages.some(p => p.slug === s && p.id !== exceptId)) s = base + "-" + n++; return s; }

  const newBlock = (type, id) => ({ id, type, data: JSON.parse(JSON.stringify(T[type].def)) });
  function move(arr, i, dir) { const j = i + dir; if (i < 0 || j < 0 || i >= arr.length || j >= arr.length) return false; [arr[i], arr[j]] = [arr[j], arr[i]]; return true; }
  const duplicate = (block, id) => Object.assign(JSON.parse(JSON.stringify(block)), { id });

  function blockHTML(b, img) { const t = T[b && b.type]; return t ? t.html(b.data || {}, img || (() => "")) : ""; }
  const navHTML = (site, items) => `<nav class="site-nav"><div class="in"><b>${esc(site)}</b>${items.map(n => `<a href="${esc(n.href)}"${n.current ? ' aria-current="page"' : ""}>${esc(n.title)}</a>`).join("")}</div></nav>`;
  // Общий подвал из settings (этап 4)
  function siteFooterHTML(settings) {
    const s = settings || {};
    const text = typeof s.footerText === "string" ? s.footerText.trim() : "";
    const linksRaw = typeof s.footerLinks === "string" ? s.footerLinks : "";
    if (!text && !String(linksRaw).trim()) return "";
    const linkParts = lines(linksRaw).map(c => `<a href="${esc(safeUrl(c.text))}">${esc(c.title)}</a>`).join(" ");
    return `<footer class="b b-footer b-footer-global"><div class="in">${text ? `<p>${esc(text)}</p>` : ""}${linkParts}</div></footer>`;
  }
  // Палитра/шрифт из settings → CSS-переменные + переопределения базовых классов
  const FONTS = {
    system: 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif',
    dm: '"DM Sans",system-ui,-apple-system,sans-serif',
    manrope: '"Manrope",system-ui,-apple-system,sans-serif',
    serif: 'Georgia,"Times New Roman",serif'
  };
  const isColor = c => typeof c === "string" && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(c.trim());
  function themeCSS(settings) {
    const s = settings || {};
    const primary = isColor(s.primary) ? s.primary.trim() : "#35204f";
    const accent = isColor(s.accent) ? s.accent.trim() : "#a88a4d";
    const text = isColor(s.text) ? s.text.trim() : "#1b1722";
    const bg = isColor(s.bg) ? s.bg.trim() : "#ffffff";
    const font = FONTS[s.font] || FONTS.system;
    const google = s.font === "dm"
      ? '@import url("https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;600;700;800&display=swap");'
      : s.font === "manrope"
        ? '@import url("https://fonts.googleapis.com/css2?family=Manrope:wght@400;600;700;800&display=swap");'
        : "";
    const custom = typeof s.customCss === "string" ? s.customCss : "";
    // не даём ломать страницу через </style>
    const safeCustom = custom.replace(/<\/style/gi, "<\\/style");
    return `${google}
:root{--c-primary:${primary};--c-accent:${accent};--c-text:${text};--c-bg:${bg};--font-body:${font}}
body{font-family:var(--font-body);color:var(--c-text);background:var(--c-bg)}
.btn{background:var(--c-primary);border-color:var(--c-accent)}
.b-hero{background:var(--c-primary)}
.b-features li{border-left-color:var(--c-accent)}
.b-footer{background:color-mix(in srgb,var(--c-primary) 85%,#000);color:#cfc8d8}
.b-footer a{color:var(--c-accent)}
.site-nav{background:color-mix(in srgb,var(--c-primary) 90%,#000)}
.site-nav a{color:var(--c-accent)}
.site-nav a[aria-current]{border-bottom-color:var(--c-accent)}
${safeCustom}`;
  }
  function fullCSS(settings) {
    return CSS + "\n" + themeCSS(settings);
  }

  // opts: { cssHref, nav, settings, cssInline }
    function pageHTML(page, site, img, opts) {
    opts = opts || {};
    const settings = opts.settings || {};
    const brand = (typeof settings.headerBrand === "string" && settings.headerBrand.trim())
      ? settings.headerBrand.trim()
      : site;
    const themed = fullCSS(settings);
    const css = opts.cssHref
      ? `<link rel="stylesheet" href="${esc(opts.cssHref)}">`
      : `<style>${themed}</style>`;
    const nav = opts.nav && opts.nav.length ? navHTML(brand, opts.nav) : "";
    const body = (page.blocks || []).map(b => blockHTML(b, img)).join("\n");
    const footer = siteFooterHTML(settings);
    const customJs = typeof settings.customJs === "string" && settings.customJs.trim()
      ? `<script>${settings.customJs.replace(/<\/script/gi, "<\\/script")}</script>`
      : "";
    return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(page.title)}${site ? " — " + esc(site) : ""}</title>${css}</head><body>${nav}${body}${footer}${customJs}</body></html>`;
  }

  const api = { TYPES: T, CSS, themeCSS, fullCSS, FONTS, esc, safeUrl, lines, slugify, validSlug, uniqueSlug, newBlock, move, duplicate, blockHTML, pageHTML, navHTML, siteFooterHTML };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.StudioBlocks = api;
})(typeof window !== "undefined" ? window : globalThis);
