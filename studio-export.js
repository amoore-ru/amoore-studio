/* amoore studio — предпросмотр сайта и экспорт (HTML, ZIP). Подключается после studio-blocks.js и app.js. */
(function (root) {
  "use strict";
  const B = root.StudioBlocks || (typeof require !== "undefined" ? require("./studio-blocks.js") : null);
  const enc = s => new TextEncoder().encode(s);

  /* ---------- ZIP без внешних библиотек (метод «без сжатия», имена в UTF-8) ---------- */
  let TABLE;
  function crc32(u8) {
    if (!TABLE) { TABLE = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; TABLE[n] = c >>> 0; } }
    let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = TABLE[(c ^ u8[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  function buildZip(files, date) {
    const d = date || new Date();
    const dt = ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xFFFF;
    const dd = (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xFFFF;
    if (files.length > 65535) throw new Error("Слишком много файлов для ZIP");
    let total = 22;
    const items = files.map(f => { const name = enc(f.name); total += 76 + 2 * name.length + f.data.length; return { name, data: f.data, crc: crc32(f.data) }; });
    if (total > 0xFFFFFFFF) throw new Error("Сайт слишком большой для ZIP (больше 4 ГБ)");
    const out = new Uint8Array(total), v = new DataView(out.buffer); let p = 0; const offs = [];
    for (const it of items) {
      offs.push(p); v.setUint32(p, 0x04034b50, true); v.setUint16(p + 4, 20, true); v.setUint16(p + 6, 0x0800, true);
      v.setUint16(p + 10, dt, true); v.setUint16(p + 12, dd, true); v.setUint32(p + 14, it.crc, true);
      v.setUint32(p + 18, it.data.length, true); v.setUint32(p + 22, it.data.length, true); v.setUint16(p + 26, it.name.length, true);
      out.set(it.name, p + 30); out.set(it.data, p + 30 + it.name.length); p += 30 + it.name.length + it.data.length;
    }
    const cd = p;
    items.forEach((it, i) => {
      v.setUint32(p, 0x02014b50, true); v.setUint16(p + 4, 20, true); v.setUint16(p + 6, 20, true); v.setUint16(p + 8, 0x0800, true);
      v.setUint16(p + 12, dt, true); v.setUint16(p + 14, dd, true); v.setUint32(p + 16, it.crc, true);
      v.setUint32(p + 20, it.data.length, true); v.setUint32(p + 24, it.data.length, true); v.setUint16(p + 28, it.name.length, true);
      v.setUint32(p + 42, offs[i], true); out.set(it.name, p + 46); p += 46 + it.name.length;
    });
    v.setUint32(p, 0x06054b50, true); v.setUint16(p + 8, items.length, true); v.setUint16(p + 10, items.length, true);
    v.setUint32(p + 12, p - cd, true); v.setUint32(p + 16, cd, true);
    return out;
  }

  /* ---------- сборка сайта ---------- */
  const EXT = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif", "image/svg+xml": "svg", "image/avif": "avif" };
  const fileName = p => (p.slug === "index" ? "index.html" : p.slug + ".html");
  const pageLink = /^(?:\.\/)?([a-z0-9-]+)\.html$/i;

  function imageIds(pages) {
    const ids = new Set();
    (pages || []).forEach(p => (p.blocks || []).forEach(b => { if (b.data && b.data.image) ids.add(b.data.image); ((b.data && b.data.images) || []).forEach(i => ids.add(i)); }));
    return ids;
  }
  function imageName(m, used) {
    const base = B.slugify(String(m.name || "image").replace(/\.[^.]+$/, ""));
    const m2 = String(m.name || "").match(/\.([a-z0-9]{2,5})$/i);
    const ext = EXT[m.type] || (m2 && m2[1].toLowerCase()) || "img";
    let n = `${base}.${ext}`, i = 2; while (used.has(n)) n = `${base}-${i++}.${ext}`; used.add(n); return n;
  }
  function blockLinks(b) {
    const d = b.data || {};
    if (b.type === "hero") return [d.buttonUrl];
    if (b.type === "buttons") return B.lines(d.items).map(x => x.text);
    if (b.type === "footer") return B.lines(d.links).map(x => x.text);
    return [];
  }

  // Нормализация адреса сайта: только http(s), без query/hash, обязательный завершающий «/».
  function normalizeSiteUrl(raw) {
    try {
      const u = new URL(String(raw || "").trim());
      if (u.protocol !== "https:" && u.protocol !== "http:") return "";
      u.search = ""; u.hash = "";
      let out = u.href; if (!out.endsWith("/")) out += "/";
      return out;
    } catch (e) { return ""; }
  }
  const xmlEsc = v => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  // pageNames: ["index.html", "menu.html"...]. now — для детерминированных тестов.
  function seoFiles(pageNames, siteUrl, now) {
    const base = normalizeSiteUrl(siteUrl), placeholder = !base, root = base || "https://YOUR-DOMAIN.example/";
    const day = (now instanceof Date ? now : new Date()).toISOString().slice(0, 10);
    const loc = n => n === "index.html" ? root : root + encodeURI(n);        // главная — корень сайта
    const rows = pageNames.map(n => `  <url>\n    <loc>${xmlEsc(loc(n))}</loc>\n    <lastmod>${day}</lastmod>\n    <priority>${n === "index.html" ? "1.0" : "0.8"}</priority>\n  </url>`);
    const sitemap = ['<?xml version="1.0" encoding="UTF-8"?>']
      .concat(placeholder ? ["<!-- Замените YOUR-DOMAIN.example на адрес сайта (Настройки сайта → «Адрес сайта») и скачайте архив заново -->"] : [])
      .concat(['<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'], rows, ["</urlset>", ""]).join("\n");
    const robots = ["User-agent: *", "Allow: /", "", "Sitemap: " + root + "sitemap.xml", ""].join("\n");
    return { sitemap, robots, placeholder, base: root };
  }

  // images: [{id, name, type, bytes}] — только реально нужные файлы
  function buildSite(project, images) {
    const pages = project.pages || [];
    if (!pages.length) throw new Error("В проекте нет страниц");
    const used = new Set(), map = new Map(), imgFiles = [], missingImages = [], byId = new Map((images || []).map(m => [m.id, m]));
    imageIds(pages).forEach(id => {
      const m = byId.get(id); if (!m) { missingImages.push(id); return; }
      const n = "assets/images/" + imageName(m, used); map.set(id, n); imgFiles.push({ name: n, data: m.bytes });
    });
    const hasIndex = pages.some(p => p.slug === "index");
    const nav = project.settings && project.settings.nav ? pages.map(p => ({ title: p.title, href: fileName(p), slug: p.slug })) : null;
    const pageFiles = [];
    pages.forEach((p, i) => {
      const html = B.pageHTML(p, project.name, id => map.get(id) || "", { cssHref: "assets/styles.css", settings: project.settings, nav: nav && nav.map(n => Object.assign({}, n, { current: n.slug === p.slug })) });
      pageFiles.push({ name: fileName(p), data: enc(html) });
      if (!hasIndex && i === 0) pageFiles.push({ name: "index.html", data: enc(html) }); // у сайта всегда есть index.html
    });
    const names = new Set(pageFiles.map(f => f.name)), brokenLinks = [];
    pages.forEach(p => (p.blocks || []).forEach(b => blockLinks(b).forEach(l => { const m = pageLink.exec(String(l || "").trim()); if (m && !names.has(m[1].toLowerCase() + ".html")) brokenLinks.push({ page: p.title, link: l }); })));
    const cssText = B.fullCSS ? B.fullCSS(project.settings) : B.CSS;
    const pageNames = pageFiles.map(f => f.name).filter(n => n.endsWith('.html'));
    // sitemap.xml и robots.txt (v3.0): полные адреса из настройки «Адрес сайта»; без неё — понятная заглушка
    const seo = seoFiles(pageNames, project.settings && project.settings.siteUrl);
    const sitemap = seo.sitemap, robots = seo.robots;
    const files = pageFiles.concat(
      [{ name: "assets/styles.css", data: enc(cssText) }],
      imgFiles,
      [{ name: "sitemap.xml", data: enc(sitemap) }, { name: "robots.txt", data: enc(robots) }]
    );
    return { files, warnings: { missingImages, brokenLinks, sitemapPlaceholder: seo.placeholder }, pages: pages.length, images: imgFiles.length };
  }

  // Предпросмотр всего сайта одним документом: страницы переключаются скриптом, внутри изолированного iframe.
  function siteDoc(project, img) {
    const pages = project.pages || [], settings = project.settings || {}, withNav = !!settings.nav;
    const brand = (typeof settings.headerBrand === "string" && settings.headerBrand.trim()) ? settings.headerBrand.trim() : project.name;
    const foot = B.siteFooterHTML ? B.siteFooterHTML(settings) : "";
    const navFor = cur => B.navHTML(brand, pages.map(p => ({ title: p.title, href: fileName(p), current: p === cur })));
    const body = pages.map(p => `<div data-page="${B.esc(p.slug)}" hidden>${withNav ? navFor(p) : ""}${(p.blocks || []).map(b => B.blockHTML(b, img)).join("\n")}${foot}</div>`).join("\n");
    const first = JSON.stringify(pages[0] ? pages[0].slug : "").replace(/</g, "\\u003c");
    const script = `var FIRST=${first};function show(s){if(s==="index"&&!document.querySelector('[data-page="index"]'))s=FIRST;var f=false;document.querySelectorAll("[data-page]").forEach(function(d){var on=d.dataset.page===s;d.hidden=!on;if(on)f=true});if(!f)document.querySelector('[data-page="__missing"]').hidden=false;scrollTo(0,0)}document.addEventListener("click",function(e){var a=e.target.closest("a");if(!a)return;var m=/^(?:\\.\\/)?([a-z0-9-]+)\\.html$/i.exec(a.getAttribute("href")||"");if(m){e.preventDefault();show(m[1].toLowerCase())}});show(FIRST);`;
    const css = B.fullCSS ? B.fullCSS(project.settings) : B.CSS;
    return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${B.esc(project.name)}</title><style>${css}</style></head><body>${body}<div data-page="__missing" hidden><section class="b b-text"><div class="in"><h2>Такой страницы нет в проекте</h2><p>Проверьте адрес ссылки.</p></div></section></div><script>${script}</script></body></html>`;
  }

  const api = { crc32, buildZip, buildSite, siteDoc, imageIds, imageName, fileName, blockLinks, seoFiles, normalizeSiteUrl };
  if (typeof module !== "undefined" && module.exports) { module.exports = api; return; }

  /* ---------- браузерная часть ---------- */
  const S = root.AmooreStudio;
  if (!S) { console.error("studio-export.js нужно подключать после app.js"); return; }
  const toDataUrl = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
  function save(name, blob) { const a = document.createElement("a"), u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 1500); }
  const base = project => B.slugify(project.name);

  function report(res, what) {
    const w = res.warnings, lines = [];
    if (w.missingImages.length) lines.push("Не найдено изображений в медиатеке: " + w.missingImages.length + " (они не попали в сайт).");
    w.brokenLinks.forEach(l => lines.push(`Страница «${l.page}»: ссылка ${l.link} ведёт на несуществующую страницу.`));
    if (w.sitemapPlaceholder) lines.push("В sitemap.xml и robots.txt стоит адрес-заглушка YOUR-DOMAIN.example: укажите «Адрес сайта» в настройках сайта и скачайте архив заново.");
    S.toast(`${what}: страниц ${res.pages}, изображений ${res.images}`);
    if (lines.length) alert("Сайт скачан, но есть замечания:\n• " + lines.join("\n• "));
  }
  async function downloadSite(project) {
    try {
      const ids = imageIds(project.pages), list = (await S.getAllMedia()).filter(m => ids.has(m.id));
      const images = await Promise.all(list.map(async m => ({ id: m.id, name: m.name, type: m.type || m.blob.type, bytes: new Uint8Array(await m.blob.arrayBuffer()) })));
      const res = buildSite(project, images);
      save(base(project) + "-site.zip", new Blob([buildZip(res.files)], { type: "application/zip" }));
      report(res, "Сайт скачан");
    } catch (e) { console.error(e); S.toast("Не удалось собрать ZIP: " + e.message); }
  }
  async function downloadPage(project, page) {
    try {
      const ids = imageIds([page]), map = new Map();
      for (const m of (await S.getAllMedia())) if (ids.has(m.id)) map.set(m.id, await toDataUrl(m.blob));
      const html = B.pageHTML(page, project.name, id => map.get(id) || "", { settings: project.settings });
      save(page.slug + ".html", new Blob([html], { type: "text/html" }));
      S.toast("Страница скачана одним файлом, картинки внутри");
    } catch (e) { console.error(e); S.toast("Не удалось скачать страницу"); }
  }
  root.StudioExport = Object.assign({}, api, { downloadSite, downloadPage });
})(typeof window !== "undefined" ? window : globalThis);
