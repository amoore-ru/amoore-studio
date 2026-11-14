/* amoore studio — импорт готового сайта (ZIP или папка), редактор кода, предпросмотр, экспорт.
   Проект такого вида имеет kind:"site" и хранит файлы в project.site; картинки лежат в IndexedDB с полями projectId и path. */
(function (root) {
  "use strict";
  const MAX_FILES = 400, MAX_FILE = 20 * 1024 * 1024, MAX_TOTAL = 60 * 1024 * 1024, MAX_TEXT = 2 * 1024 * 1024;
  const TEXT = new Set(["html", "htm", "css", "js", "json", "txt", "xml", "md"]);
  const IMG = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", svg: "image/svg+xml", ico: "image/x-icon", bmp: "image/bmp" };
  const ext = p => (/\.([a-z0-9]+)$/i.exec(p) || [])[1]?.toLowerCase() || "";
  const classify = p => TEXT.has(ext(p)) ? "text" : IMG[ext(p)] ? "image" : "other";

  /* ---------- чтение ZIP (store и deflate) с защитой от «бомб» ---------- */
  async function inflate(bytes, limit) {
    const rd = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader(), chunks = []; let n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.length; if (n > limit) { rd.cancel(); throw new Error("Файл в архиве слишком большой"); } chunks.push(value); }
    const out = new Uint8Array(n); let p = 0; for (const c of chunks) { out.set(c, p); p += c.length; } return out;
  }
  async function readZip(u8) {
    const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); let e = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error("Это не ZIP-архив или он повреждён");
    const count = v.getUint16(e + 10, true); let p = v.getUint32(e + 16, true);
    if (count > MAX_FILES * 3) throw new Error("В архиве слишком много файлов");
    const out = []; let total = 0; const dec = new TextDecoder();
    for (let i = 0; i < count; i++) {
      if (v.getUint32(p, true) !== 0x02014b50) throw new Error("Архив повреждён");
      const flags = v.getUint16(p + 8, true), method = v.getUint16(p + 10, true), cs = v.getUint32(p + 20, true), us = v.getUint32(p + 24, true);
      const nl = v.getUint16(p + 28, true), el = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
      const name = dec.decode(u8.subarray(p + 46, p + 46 + nl)); p += 46 + nl + el + cl;
      if (name.endsWith("/")) continue;
      if (flags & 1) throw new Error("Архив защищён паролем");
      if (cs === 0xFFFFFFFF || us === 0xFFFFFFFF) throw new Error("Архивы ZIP64 не поддерживаются");
      if (us > MAX_FILE) throw new Error(`Файл «${name}» слишком большой`);
      total += us; if (total > MAX_TOTAL) throw new Error("Сайт слишком большой для импорта (более 60 МБ)");
      const ds = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true), raw = u8.subarray(ds, ds + cs);
      out.push({ path: name, bytes: method === 0 ? raw.slice() : method === 8 ? await inflate(raw, us + 1) : (() => { throw new Error("Неподдерживаемый способ сжатия в архиве"); })() });
    }
    return out;
  }

  /* ---------- нормализация и сборка проекта ---------- */
  function normalize(entries, keepRoot) {
    const skipped = []; let list = [];
    for (const e of entries) {
      const path = String(e.path).replace(/\\/g, "/").replace(/^\.?\/+/, "");
      const seg = path.split("/");
      if (!path || seg.some(s => s === ".." || s === "")) { skipped.push({ path: e.path, why: "небезопасный путь" }); continue; }
      if (seg[0] === "__MACOSX" || seg.some(s => s.startsWith("."))) continue; // служебное: .DS_Store, .git и т.п.
      list.push({ path, bytes: e.bytes });
    }
    if (!keepRoot && list.length && list.every(e => e.path.includes("/") && e.path.split("/")[0] === list[0].path.split("/")[0])) { const root = list[0].path.split("/")[0] + "/"; list = list.map(e => ({ path: e.path.slice(root.length), bytes: e.bytes })); }
    return { list, skipped };
  }
  function buildProject(entries, newId, now, opts) {
    const { list, skipped } = normalize(entries, opts && opts.keepRoot), dec = new TextDecoder("utf-8");
    if (list.length > MAX_FILES) throw new Error("В сайте слишком много файлов (больше " + MAX_FILES + ")");
    const files = {}, assets = [], seen = new Set();
    for (const e of list) {
      const key = e.path.toLowerCase(); if (seen.has(key)) { skipped.push({ path: e.path, why: "повтор имени" }); continue; } seen.add(key);
      const kind = classify(e.path);
      if (kind === "text") { if (e.bytes.length > MAX_TEXT) { skipped.push({ path: e.path, why: "слишком большой текстовый файл" }); continue; } files[e.path] = dec.decode(e.bytes); }
      else if (kind === "image") assets.push({ path: e.path, id: newId(), type: IMG[ext(e.path)], size: e.bytes.length, bytes: e.bytes });
      else skipped.push({ path: e.path, why: "тип файла не поддерживается" });
    }
    if (typeof files["index.html"] !== "string") throw new Error("В корне сайта не найден файл index.html");
    const title = (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(files["index.html"]) || [])[1], desc = (/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i.exec(files["index.html"]) || [])[1];
    const t = new Date(now || Date.now()).toISOString();
    const project = { id: newId(), name: (title || "Импортированный сайт").replace(/\s+/g, " ").trim().slice(0, 80), description: (desc || "Импортированный сайт").slice(0, 160), type: "Другое", status: "draft", createdAt: t, updatedAt: t, schemaVersion: 3, kind: "site", pages: [], settings: {}, site: { entry: "index.html", files, assets: assets.map(a => ({ path: a.path, id: a.id, type: a.type, size: a.size })) } };
    return { project, assets, skipped };
  }

  /* ---------- предпросмотр: всё подставляется внутрь одного документа ---------- */
  function resolve(base, ref) {
    ref = String(ref || "").trim(); if (!ref || /^(#|[a-z][a-z0-9+.-]*:|\/\/)/i.test(ref)) return null;
    try { return decodeURIComponent(new URL(ref.split(/[?#]/)[0], "http://x/" + base).pathname.slice(1)); } catch (e) { return null; }
  }
  function fixCss(css, base, urls) { return css.replace(/url\(\s*(["']?)([^)"']+)\1\s*\)/g, (m, q, u) => { const p = resolve(base, u); return p && urls.has(p) ? `url("${urls.get(p)}")` : m; }); }
  const NAV_JS = 'document.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest("a");if(!a)return;var h=a.getAttribute("href")||"";if(!h||h.charAt(0)==="#")return;e.preventDefault();parent.postMessage({amooreNav:h},"*")},true)';
  const safeJs = t => t.replace(/<\/script/gi, "<\\/script");
  function previewDoc(files, urls, entry, opts) {
    opts = opts || {};
    let h = files[entry]; if (typeof h !== "string") return "<p>Файл не найден</p>";
    h = h.replace(/<link\b[^>]*>/gi, tag => { if (!/rel=["']?stylesheet/i.test(tag)) return tag; const m = /href=["']([^"']+)["']/i.exec(tag), p = m && resolve(entry, m[1]); return p && typeof files[p] === "string" ? `<style>${fixCss(files[p], p, urls)}</style>` : tag; });
    h = h.replace(/<script\b([^>]*)\bsrc=["']([^"']+)["']([^>]*)><\/script>/gi, (all, a, src, b) => { const p = resolve(entry, src); return p && typeof files[p] === "string" ? `<script${a}${b}>${safeJs(files[p])}</script>` : all; });
    h = h.replace(/\b(src|href|poster)=(["'])([^"']+)\2/gi, (all, attr, q, val) => { const p = resolve(entry, val); return p && urls.has(p) ? `${attr}=${q}${urls.get(p)}${q}` : all; });
    h = h.replace(/style=(["'])([^"']*)\1/gi, (all, q, st) => `style=${q}${fixCss(st, entry, urls)}${q}`);
    h = h.replace(/<style\b[^>]*>([\s\S]*?)<\/style>/gi, (all, css) => all.replace(css, fixCss(css, entry, urls)));
    const tail = "<script>" + (opts.scrollY ? 'addEventListener("load",function(){scrollTo(0,' + (+opts.scrollY | 0) + ")});" : "") + 'addEventListener("scroll",function(){parent.postMessage({amooreScroll:scrollY},"*")},{passive:true});' + (opts.editScript || NAV_JS) + "</script>";
    return /<\/body>/i.test(h) ? h.replace(/<\/body>/i, () => tail + "</body>") : h + tail;
  }

  const imageType = p => IMG[ext(p)] || "";
  const api = { classify, readZip, normalize, buildProject, previewDoc, resolve, MAX_TEXT, imageType };
  if (typeof module !== "undefined" && module.exports) { module.exports = api; return; }

  /* ---------- браузерная часть ---------- */
  const S = root.AmooreStudio, X = root.StudioExport, V = root.StudioVisual;
  if (!S || !X || !V) { console.error("studio-site.js: нужны app.js, studio-export.js и studio-visual.js"); return; }
  const $ = (q, r = document) => r.querySelector(q), esc = S.escapeHTML;
  let host, cur = null, file = "index.html", prevFile = "index.html", showPrev = true, urls = new Map(), timer, prevTimer, dirty = false, visual = true, emap = null, esrc = "", sel = null, lastScroll = 0, news = null;
  const toUrl = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
  const setState = t => { const el = $("#sc-state"); if (el) el.textContent = t; };
  const order = () => Object.keys(cur.site.files).sort((a, b) => (a === "index.html" ? -1 : b === "index.html" ? 1 : a.localeCompare(b)));
  const kb = n => n < 1024 ? n + " Б" : n < 1048576 ? (n / 1024).toFixed(1) + " КБ" : (n / 1048576).toFixed(1) + " МБ";

  function flush() {
    clearTimeout(timer); if (!cur || !dirty) return;
    const site = structuredClone(cur.site), ok = S.updateProject(cur.id, p => { p.site = site; });
    dirty = !ok; setState(ok ? "Сохранено" : "Ошибка сохранения"); if (!ok) S.toast("Не удалось сохранить файлы сайта");
  }
  function changed(noPreview) { dirty = true; setState("Сохранение…"); clearTimeout(timer); timer = setTimeout(flush, 500); if (!noPreview) { clearTimeout(prevTimer); prevTimer = setTimeout(drawPreview, 600); } }
  async function loadUrls() {
    urls = new Map(); const byId = new Map(cur.site.assets.map(a => [a.id, a.path]));
    for (const m of await S.getAllMedia()) if (byId.has(m.id)) urls.set(byId.get(m.id), await toUrl(m.blob));
  }
  function drawPreview() {
    const fr = $("#sc-frame"); if (!fr || !showPrev || !cur) return;
    const src = cur.site.files[prevFile];
    if (visual && typeof src === "string" && /\.html?$/i.test(prevFile)) {
      const a = V.annotate(src); emap = a.map; esrc = src;
      fr.srcdoc = previewDoc(Object.assign({}, cur.site.files, { [prevFile]: a.html }), urls, prevFile, { editScript: V.EDIT_JS, scrollY: lastScroll });
    } else { emap = null; fr.srcdoc = previewDoc(cur.site.files, urls, prevFile, { scrollY: lastScroll }); }
  }
  const rel = (from, to) => "../".repeat(from.split("/").length - 1) + to;
  function applyVisual(kind, id, a1, a2) {
    if (cur.site.files[prevFile] !== esrc) { S.toast("Файл изменился. Предпросмотр обновлён, повторите правку."); drawPreview(); return false; }
    const r = kind === "text" ? V.applyText(esrc, emap, id, a1) : V.applyAttr(esrc, emap, id, a1, a2);
    if (!r) { S.toast("Не удалось применить правку"); return false; }
    esrc = r.src; cur.site.files[prevFile] = esrc;
    if (file === prevFile) { const t = $("#sc-text"); if (t) { t.value = esrc; gutter(); } }
    changed(true); return true;
  }
  function renderInspector() {
    const box = $("#sc-insp"); if (!box) return; box.innerHTML = "";
    const e = visual && sel && emap && emap.find(x => x.id === sel.id); if (!e) return;
    if (e.attrs.href) {
      const raw = V.rawAttr(esrc, emap, e.id, "href");
      box.innerHTML = `<label>Ссылка<input type="text" id="sc-attr" value="${esc(raw)}"></label><select id="sc-attr-pick" aria-label="Ссылка на страницу сайта"><option value="">Страница сайта…</option>${Object.keys(cur.site.files).filter(f => /\.html?$/i.test(f)).map(f => `<option>${esc(f)}</option>`).join("")}</select><button class="primary-button" type="button" data-sc="iapply" data-attr="href">Применить</button>`;
    } else if (e.attrs.src) {
      const raw = V.rawAttr(esrc, emap, e.id, "src"), cur0 = resolve(prevFile, raw);
      box.innerHTML = `<label>Изображение<select id="sc-attr">${cur.site.assets.some(a => a.path === cur0) ? "" : `<option value="${esc(raw)}" selected>${esc(raw)}</option>`}${cur.site.assets.map(a => `<option value="${esc(rel(prevFile, a.path))}"${a.path === cur0 ? " selected" : ""}>${esc(a.path)}</option>`).join("")}</select></label><button class="primary-button" type="button" data-sc="iapply" data-attr="src">Применить</button>`;
    }
  }
  // новости: разбор news.js и обратная сборка
  const NTYPES = [["news", "Новость"], ["patch", "Патч"], ["soon", "Скоро"]];
  function loadNews() {
    const js = cur.site.files["news.js"], n = typeof js === "string" ? V.parseNews(js) : null;
    if (n) { const again = V.parseNews(V.buildNews(n.header, n.items)); if (!again || JSON.stringify(again.items) !== JSON.stringify(n.items)) return null; }
    return n;
  }
  function newsHTML() {
    if (!news) return typeof cur.site.files["news.js"] === "string" ? `<h2 class="ed-sub">Новости сайта</h2><small class="sc-note">Формат файла news.js не распознан, его можно править кодом.</small>` : "";
    return `<h2 class="ed-sub">Новости сайта (${news.items.length})</h2><div class="ed-add"><button class="secondary-button" type="button" data-sc="nadd">+ Добавить запись</button></div><div class="ed-blocks">${news.items.map((it, i) => `<article class="ed-block open" data-ni="${i}"><header><div><b>${esc(it.title || "Без названия")}</b></div><div class="ed-btns"><button type="button" aria-label="Вверх" data-sc="nup"${i === 0 ? " disabled" : ""}>↑</button><button type="button" aria-label="Вниз" data-sc="ndown"${i === news.items.length - 1 ? " disabled" : ""}>↓</button><button type="button" aria-label="Удалить" data-sc="ndel">×</button></div></header><div class="ed-form"><label>Тип<select data-nf="type">${(NTYPES.some(t => t[0] === it.type) ? NTYPES : NTYPES.concat([[it.type, it.type]])).map(t => `<option value="${esc(t[0])}"${t[0] === it.type ? " selected" : ""}>${esc(t[1])}</option>`).join("")}</select></label><label>Дата<input type="text" data-nf="date" value="${esc(it.date || "")}"></label><label>Заголовок<input type="text" data-nf="title" value="${esc(it.title || "")}"></label><label>Текст<textarea rows="3" data-nf="text">${esc(it.text || "")}</textarea></label></div></article>`).join("")}</div>`;
  }
  function saveNews() { cur.site.files["news.js"] = V.buildNews(news.header, news.items); if (file === "news.js") { const t = $("#sc-text"); if (t) { t.value = cur.site.files["news.js"]; gutter(); } } changed(); }
  const redrawNews = () => { const b = $("#sc-news"); if (b) b.innerHTML = newsHTML(); };
  function gutter() { const t = $("#sc-text"), g = $("#sc-gutter"); if (!t || !g) return; g.textContent = Array.from({ length: t.value.split("\n").length }, (_, i) => i + 1).join("\n"); g.scrollTop = t.scrollTop; }

  function render() {
    if (!host || !cur) return;
    const files = order(), htmls = files.filter(f => /\.html?$/i.test(f));
    host.innerHTML = `
      <div class="ed-head"><h2>Файлы сайта</h2><span class="ed-state" id="sc-state">${dirty ? "Сохранение…" : "Сохранено"}</span></div>
      <div class="ed-pages">${files.map(f => `<button type="button" class="ed-chip${f === file ? " active" : ""}" data-sc="open" data-p="${esc(f)}">${esc(f)}</button>`).join("")}<button type="button" class="ed-chip add" data-sc="add">+ Файл</button></div>
      <div class="ed-tools"><button class="ghost-button" type="button" data-sc="rename"${file === "index.html" ? " disabled" : ""}>Переименовать</button><button class="ghost-button" type="button" data-sc="del"${file === "index.html" ? " disabled" : ""}>Удалить файл</button></div>
      <div class="sc-code"><pre class="sc-gutter" id="sc-gutter" aria-hidden="true"></pre><textarea id="sc-text" spellcheck="false" wrap="off" aria-label="Код файла ${esc(file)}">${esc(cur.site.files[file] ?? "")}</textarea></div>
      <div class="ed-add"><button class="secondary-button" type="button" data-sc="prev">${showPrev ? "Скрыть предпросмотр" : "Показать предпросмотр"}</button>
        <button class="secondary-button" type="button" data-sc="visual" aria-pressed="${visual}">${visual ? "Правка кликом: вкл" : "Правка кликом: выкл"}</button>
        <select id="sc-prevsel" aria-label="Страница для предпросмотра">${htmls.map(f => `<option${f === prevFile ? " selected" : ""}>${esc(f)}</option>`).join("")}</select></div>
      <small class="sc-note">${visual ? "Нажмите на текст в предпросмотре и печатайте: Enter сохраняет, Esc отменяет. Нажмите на ссылку или картинку, чтобы изменить адрес." : "Скрипты сайта работают в предпросмотре изолированно. Внешние ссылки в нём не открываются."}</small>
      <div class="sc-insp" id="sc-insp"></div>
      <iframe id="sc-frame" class="ed-frame" sandbox="allow-scripts" title="Предпросмотр сайта"${showPrev ? "" : " hidden"}></iframe>
      <div id="sc-news">${newsHTML()}</div>
      <h2 class="ed-sub">Изображения сайта (${cur.site.assets.length})</h2>
      <div class="history-list">${cur.site.assets.map(a => `<div class="history-item"><span><b>${esc(a.path)}</b><small>${kb(a.size)}</small></span><button class="ghost-button" type="button" data-sc="delimg" data-id="${esc(a.id)}">Удалить</button></div>`).join("") || "<p>Изображений нет.</p>"}</div>
      <div class="ed-add"><label class="secondary-button" for="sc-img">+ Добавить изображение</label><input type="file" id="sc-img" accept="image/*" hidden></div>
      <h2 class="ed-sub">Экспорт</h2>
      <div class="ed-add"><button class="primary-button" type="button" data-sc="zip">Скачать сайт (ZIP)</button></div>`;
    gutter(); drawPreview(); renderInspector();
  }

  const validName = (n, taken) => /^[A-Za-z0-9_\-./]+\.(html?|css|js|json|txt|xml|md)$/i.test(n) && !n.includes("..") && !n.startsWith("/") && !n.split("/").some(s => s.startsWith(".")) && !taken.some(t => t.toLowerCase() === n.toLowerCase());
  async function onClick(e) {
    const b = e.target.closest("[data-sc]"); if (!b || b.disabled) return; const act = b.dataset.sc, f = cur.site.files;
    if (act === "open") { flush(); file = b.dataset.p; return render(); }
    if (act === "prev") { showPrev = !showPrev; return render(); }
    if (act === "add") { const n = (prompt("Имя нового файла (например, about.html или css/extra.css)") || "").trim(); if (!n) return; if (!validName(n, Object.keys(f))) return S.toast("Недопустимое или занятое имя файла"); f[n] = ""; file = n; changed(); return render(); }
    if (act === "rename") { const n = (prompt("Новое имя файла", file) || "").trim(); if (!n || n === file) return; if (!validName(n, Object.keys(f).filter(x => x !== file))) return S.toast("Недопустимое или занятое имя файла"); f[n] = f[file]; delete f[file]; file = n; if (prevFile === file) prevFile = "index.html"; changed(); return render(); }
    if (act === "del") { if (!S.confirm(`Удалить файл «${file}»?`)) return; delete f[file]; file = "index.html"; if (!f[prevFile]) prevFile = "index.html"; changed(); return render(); }
    if (act === "delimg") { const a = cur.site.assets.find(x => x.id === b.dataset.id); if (!a) return; const used = Object.values(f).filter(t => t.includes(a.path)).length; if (!S.confirm(`Удалить изображение «${a.path}»?` + (used ? ` Оно упоминается в файлах сайта (${used}), там появятся битые ссылки.` : ""))) return; cur.site.assets = cur.site.assets.filter(x => x.id !== a.id); try { await S.removeMedia(a.id); } catch (er) { console.error(er); } urls.delete(a.path); changed(); return render(); }
    if (act === "visual") { visual = !visual; sel = null; return render(); }
    if (act === "iapply") {
      if (!sel) return; const name = b.dataset.attr, v = $("#sc-attr").value;
      if (applyVisual("attr", sel.id, name, v)) { if (name === "src") { const fr = $("#sc-frame"), pth = resolve(prevFile, v); if (fr && fr.contentWindow) fr.contentWindow.postMessage({ amooreSetSrc: { id: sel.id, url: urls.get(pth) || v } }, "*"); } S.toast("Применено"); renderInspector(); }
      return;
    }
    if (act === "nadd" && news) { news.items.unshift({ type: "news", date: "", title: "Новая запись", text: "" }); saveNews(); return redrawNews(); }
    if (/^n(up|down|del)$/.test(act) && news) {
      const i = +b.closest("[data-ni]").dataset.ni;
      if (act === "ndel") { if (!S.confirm(`Удалить запись «${news.items[i].title || "Без названия"}»?`)) return; news.items.splice(i, 1); }
      else { const j = act === "nup" ? i - 1 : i + 1; if (j < 0 || j >= news.items.length) return; [news.items[i], news.items[j]] = [news.items[j], news.items[i]]; }
      saveNews(); return redrawNews();
    }
    if (act === "zip") { flush(); return exportZip(); }
  }
  function onInput(e) {
    const nf = e.target.closest && e.target.closest("[data-nf]");
    if (nf && news) { const card = nf.closest("[data-ni]"), it = news.items[+card.dataset.ni]; it[nf.dataset.nf] = nf.value; if (nf.dataset.nf === "title") card.querySelector("header b").textContent = nf.value || "Без названия"; saveNews(); return; }
    if (e.target.id === "sc-text") { cur.site.files[file] = e.target.value; gutter(); if (file === "news.js") { news = loadNews(); redrawNews(); } changed(); }
    else if (e.target.id === "sc-prevsel") { prevFile = e.target.value; lastScroll = 0; sel = null; drawPreview(); renderInspector(); }
    else if (e.target.id === "sc-attr-pick") { if (e.target.value) $("#sc-attr").value = rel(prevFile, e.target.value); e.target.value = ""; }
    else if (e.target.id === "sc-img" && e.type === "change" && e.target.files[0]) addImage(e.target.files[0], e.target);
  }
  async function addImage(f, input) {
    try {
      if (!f.type.startsWith("image/") || f.size > MAX_FILE) { input.value = ""; return S.toast("Нужно изображение до 20 МБ"); }
      const taken = new Set(cur.site.assets.map(a => a.path.toLowerCase())), base = "images/" + f.name.replace(/[^A-Za-z0-9_.-]+/g, "-").replace(/^-+/, "");
      let path = base, i = 2; while (taken.has(path.toLowerCase())) path = base.replace(/(\.[^.]*)?$/, `-${i++}$1`);
      const id = S.uid(); await S.putMedia({ id, name: path, type: f.type, size: f.size, blob: f, createdAt: new Date().toISOString(), projectId: cur.id, path });
      cur.site.assets.push({ path, id, type: f.type, size: f.size }); urls.set(path, await toUrl(f)); changed(); render(); S.toast("Добавлено: " + path);
    } catch (er) { console.error(er); S.toast("Не удалось добавить изображение"); }
  }
  async function exportZip() {
    try {
      const out = Object.keys(cur.site.files).map(p => ({ name: p, data: new TextEncoder().encode(cur.site.files[p]) })), byId = new Map(cur.site.assets.map(a => [a.id, a.path])); let n = 0;
      for (const m of await S.getAllMedia()) if (byId.has(m.id)) { out.push({ name: byId.get(m.id), data: new Uint8Array(await m.blob.arrayBuffer()) }); n++; }
      const lost = cur.site.assets.length - n, blob = new Blob([X.buildZip(out)], { type: "application/zip" }), a = document.createElement("a"), u = URL.createObjectURL(blob);
      a.href = u; a.download = (cur.name.replace(/[^\wА-Яа-яЁё-]+/g, "-").replace(/^-+|-+$/g, "") || "site") + ".zip"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 1500);
      S.toast(`Сайт скачан: файлов ${out.length}`); if (lost) alert(`Не найдено изображений в хранилище: ${lost}. Они не попали в архив.`);
    } catch (er) { console.error(er); S.toast("Не удалось собрать ZIP: " + er.message); }
  }

  async function open(id) {
    flush(); const p = S.getProject(id); if (!p) return;
    if (p.kind !== "site" || !p.site || typeof p.site.files !== "object") { if (host && host.parentNode) host.remove(); cur = null; dirty = false; return; }
    cur = p; if (!Array.isArray(cur.site.assets)) cur.site.assets = []; file = prevFile = "index.html"; showPrev = true; dirty = false; visual = true; sel = null; lastScroll = 0; news = loadNews();
    try { await loadUrls(); } catch (er) { console.error(er); urls = new Map(); }
    const view = $("#view-project-detail"); if (!view) return;
    if (!host) { host = document.createElement("section"); host.id = "studio-site"; host.className = "editor-panel"; host.addEventListener("click", onClick); host.addEventListener("input", onInput); host.addEventListener("change", onInput);
      host.addEventListener("keydown", e => { if (e.target.id === "sc-text" && e.key === "Tab") { e.preventDefault(); const t = e.target, s = t.selectionStart; t.setRangeText("  ", s, t.selectionEnd, "end"); onInput({ target: t }); } });
      host.addEventListener("scroll", e => { if (e.target.id === "sc-text") $("#sc-gutter").scrollTop = e.target.scrollTop; }, true); }
    view.appendChild(host); render(); S.emit("site:ready", { id: cur.id });
  }

  async function commitImport(res) {
    const put = [];
    try { for (const a of res.assets) { await S.putMedia({ id: a.id, name: a.path, type: a.type, size: a.size, blob: new Blob([a.bytes], { type: a.type }), createdAt: new Date().toISOString(), projectId: res.project.id, path: a.path }); put.push(a.id); } }
    catch (er) { for (const id of put) await S.removeMedia(id).catch(() => {}); throw er; }
    if (!S.setProjects(S.getProjects().concat([res.project]))) { for (const id of put) await S.removeMedia(id).catch(() => {}); throw new Error("Не удалось сохранить проект (мало места в браузере)"); }
    S.toast(`Сайт импортирован: файлов ${Object.keys(res.project.site.files).length}, изображений ${res.assets.length}`);
    if (res.skipped.length) alert("Эти файлы не импортированы:\n• " + res.skipped.map(s => `${s.path} (${s.why})`).join("\n• "));
    S.openProject(res.project.id);
  }
  async function importFiles(entries) {
    try { await commitImport(buildProject(entries, S.uid, Date.now())); }
    catch (er) { console.error(er); alert("Импорт отменён: " + er.message); }
  }
  async function fromZip(f) { try { await importFiles(await readZip(new Uint8Array(await f.arrayBuffer()))); } catch (er) { console.error(er); alert("Импорт отменён: " + er.message); } }
  async function fromFolder(list) { const entries = []; for (const f of list) entries.push({ path: f.webkitRelativePath || f.name, bytes: new Uint8Array(await f.arrayBuffer()) }); await importFiles(entries); }

  function mountImport() {
    const btn = $("#new-project-button"); if (!btn || $("#import-zip")) return;
    const mk = (id, label, attrs) => {
      const w = document.createElement("span");
      w.className = "import-btn-wrap";
      w.innerHTML = `<label class="secondary-button" for="${id}" style="cursor:pointer">${label}</label><input type="file" id="${id}" hidden ${attrs}>`;
      return w;
    };
    const z = mk("import-zip", "Импорт ZIP", 'accept=".zip,application/zip"');
    const d = mk("import-dir", "Импорт папки", "webkitdirectory multiple");
    const box = document.createElement("div");
    box.className = "page-heading-actions";
    const parent = btn.parentElement;
    box.append(z, d, btn);
    parent.appendChild(box);
    $("#import-zip").onchange = e => { const f = e.target.files[0]; e.target.value = ""; if (f) fromZip(f); };
    $("#import-dir").onchange = e => { const l = [...e.target.files]; e.target.value = ""; if (l.length) fromFolder(l); };
  }

  // сообщения из предпросмотра: правки текста, выбор элементов, прокрутка, переходы по ссылкам
  window.addEventListener("message", e => {
    const fr = $("#sc-frame"); if (!cur || !fr || e.source !== fr.contentWindow) return; const d = e.data || {};
    if (d.amooreScroll !== undefined) { lastScroll = +d.amooreScroll || 0; return; }
    if (d.amooreSelect) { sel = d.amooreSelect; renderInspector(); return; }
    if (d.amooreText) { applyVisual("text", d.amooreText.id, d.amooreText.text); return; }
    const h = d.amooreNav; if (typeof h !== "string") return;
    const p = resolve(prevFile, h);
    if (p && typeof cur.site.files[p] === "string" && /\.html?$/i.test(p)) { prevFile = p; lastScroll = 0; sel = null; const s2 = $("#sc-prevsel"); if (s2) s2.value = p; drawPreview(); renderInspector(); }
    else S.toast("Эта ссылка в предпросмотре не открывается");
  });
  root.StudioSite = Object.assign({}, api, { flush, reopen: id => open(id), commitImport });
  S.on("project:opened", e => open(e.id));
  S.on("project:deleted", async ({ project }) => { // удаляем картинки сайта, если ими не пользуется другой проект
    if (!project || !project.site || !project.site.assets) return;
    const keep = new Set(S.getProjects().flatMap(p => (p.site && p.site.assets || []).map(a => a.id)));
    for (const a of project.site.assets) if (!keep.has(a.id)) { try { await S.removeMedia(a.id); } catch (er) { console.error(er); } }
  });
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => { if (document.hidden) flush(); });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mountImport); else mountImport();
})(typeof window !== "undefined" ? window : globalThis);
