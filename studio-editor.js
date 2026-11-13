/* amoore Studio — редактор страниц и блоков (этап 2). Подключается после app.js и studio-blocks.js. */
(function () {
  "use strict";
  const S = window.AmooreStudio, B = window.StudioBlocks, X = window.StudioExport;
  if (!S || !B || !X) { console.error("studio-editor.js: нужны app.js, studio-blocks.js и studio-export.js"); return; }

  const $ = (q, r = document) => r.querySelector(q), esc = S.escapeHTML;
  let host, cur = null, pageId = null, openId = null, preview = false, siteMode = false, media = [], saveTimer, prevTimer, dirty = false;
  const dataUrls = new Map();

  const page = () => cur.pages.find(p => p.id === pageId);
  const setState = t => { const el = $("#ed-state"); if (el) el.textContent = t; };

  function flush() {
    clearTimeout(saveTimer);
    if (!cur || !dirty) return;
    const pages = structuredClone(cur.pages);
    const settings = structuredClone(cur.settings || {});
    const versions = structuredClone(cur.versions || []);
    const ok = S.updateProject(cur.id, p => { p.pages = pages; p.settings = settings; p.versions = versions; });
    dirty = !ok; setState(ok ? "Сохранено" : "Ошибка сохранения: проверьте место в браузере");
    if (!ok) S.toast("Не удалось сохранить страницы");
  }
  function changed() { dirty = true; setState("Сохранение…"); clearTimeout(saveTimer); saveTimer = setTimeout(flush, 400); schedulePreview(); }

  const toDataUrl = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
  async function loadImages(pg) {
    const ids = new Set();
    pg.blocks.forEach(b => { if (b.data.image) ids.add(b.data.image); (b.data.images || []).forEach(i => ids.add(i)); });
    for (const id of ids) if (!dataUrls.has(id)) { const m = media.find(x => x.id === id); if (m) dataUrls.set(id, await toDataUrl(m.blob)); }
  }
  function schedulePreview() { if (!preview) return; clearTimeout(prevTimer); prevTimer = setTimeout(drawPreview, 250); }
  async function drawPreview() {
    const fr = $("#ed-frame"), pg = page(); if (!fr || !pg) return;
    try { for (const p of (siteMode ? cur.pages : [pg])) await loadImages(p); } catch (e) { console.error(e); }
    const img = id => dataUrls.get(id) || "";
    fr.setAttribute("sandbox", siteMode ? "allow-scripts" : "");
    const nav = cur.settings.nav ? cur.pages.map(p => ({ title: p.title, href: X.fileName(p), current: p.id === pg.id })) : null;
    fr.srcdoc = siteMode ? X.siteDoc(cur, img) : B.pageHTML(pg, cur.name, img, { nav, settings: cur.settings });
  }

  function summary(b) { const d = b.data; const v = d.title || d.text || d.body || d.items || d.email || d.buttonText || ""; return String(v).replace(/\s+/g, " ").slice(0, 48); }

  function fieldHTML(b, [key, kind, label]) {
    const v = b.data[key]; const a = `data-f="${key}" data-b="${b.id}"`;
    const pick = (b.type === "buttons" && key === "items") || (b.type === "footer" && key === "links") ? "line" : (b.type === "hero" && key === "buttonUrl" ? "set" : "");
    const picker = pick ? `<select class="ed-pick" data-pick="${pick}" data-b="${b.id}" data-pf="${key}" aria-label="Вставить ссылку на страницу"><option value="">+ Ссылка на страницу сайта…</option>${cur.pages.map(p => `<option value="${esc(X.fileName(p))}">${esc(p.title)}</option>`).join("")}</select>` : "";
    if (kind === "textarea" || kind === "lines") return `<label>${esc(label)}<textarea rows="${kind === "lines" ? 5 : 3}" ${a}>${esc(v)}</textarea>${kind === "lines" ? "<small>Каждая строка: Заголовок | Описание (или адрес)</small>" : ""}</label>${picker}`;
    if (kind === "datetime") return `<label>${esc(label)}<input type="datetime-local" ${a} value="${esc(String(v || "").slice(0, 16))}"></label>`;
    if (kind === "image") return `<label>${esc(label)}<select ${a}><option value="">— не выбрано —</option>${media.map(m => `<option value="${esc(m.id)}"${m.id === v ? " selected" : ""}>${esc(m.name)}</option>`).join("")}</select></label>`;
    if (kind === "images") return `<fieldset><legend>${esc(label)}</legend>${media.length ? media.map(m => `<label class="ed-check"><input type="checkbox" data-f="${key}" data-b="${b.id}" data-v="${esc(m.id)}"${(v || []).includes(m.id) ? " checked" : ""}>${esc(m.name)}</label>`).join("") : "<small>Сначала загрузите изображения в медиатеку.</small>"}</fieldset>`;
    return `<label>${esc(label)}<input type="text" ${a} value="${esc(v)}"></label>${picker}`;
  }

  function render() {
    if (!host || !cur) return;
    const pg = page();
    const versionOpts = (cur.versions || []).length
      ? (cur.versions || []).map(v => `<option value="${esc(v.id)}">${esc(v.label)} · ${esc(new Date(v.at).toLocaleString("ru-RU"))}</option>`).join("")
      : "<option value=\"\">Нет сохранённых версий</option>";
    host.innerHTML = `
      <div class="ed-head"><h2>Страницы сайта</h2><span class="ed-state" id="ed-state">${dirty ? "Сохранение…" : "Сохранено"}</span></div>
      <div class="ed-pages">${cur.pages.map(p => `<button type="button" class="ed-chip${p.id === pageId ? " active" : ""}" data-act="page" data-id="${p.id}">${esc(p.title)}</button>`).join("")}<button type="button" class="ed-chip add" data-act="page-add">+ Страница</button></div>
      <div class="ed-tools"><span>Адрес: <b>/${esc(pg.slug === "index" ? "" : pg.slug + ".html")}</b></span>
        <button class="ghost-button" type="button" data-act="page-rename">Переименовать</button>
        <button class="ghost-button" type="button" data-act="page-slug">Изменить адрес</button>
        <button class="ghost-button" type="button" data-act="page-del"${cur.pages.length < 2 ? " disabled" : ""}>Удалить страницу</button></div>
      <div class="ed-blocks">${pg.blocks.length ? pg.blocks.map((b, i) => `
        <article class="ed-block${b.id === openId ? " open" : ""}" data-id="${b.id}">
          <header><div><b>${esc(B.TYPES[b.type].label)}</b><small>${esc(summary(b))}</small></div>
            <div class="ed-btns"><button type="button" aria-label="Вверх" data-act="up"${i === 0 ? " disabled" : ""}>↑</button><button type="button" aria-label="Вниз" data-act="down"${i === pg.blocks.length - 1 ? " disabled" : ""}>↓</button><button type="button" aria-label="Дублировать" data-act="dup">⧉</button><button type="button" aria-label="Редактировать" data-act="edit">✎</button><button type="button" aria-label="Удалить" data-act="del">×</button></div></header>
          ${b.id === openId ? `<div class="ed-form">${B.TYPES[b.type].fields.map(f => fieldHTML(b, f)).join("") || "<small>У этого блока нет настроек.</small>"}</div>` : ""}
        </article>`).join("") : `<p class="ed-empty">На странице пока нет блоков. Добавьте первый.</p>`}</div>
      <div class="ed-add"><select id="ed-type" aria-label="Тип блока">${Object.entries(B.TYPES).map(([k, t]) => `<option value="${k}">${t.label}</option>`).join("")}</select><button class="primary-button" type="button" data-act="block-add">Добавить блок</button></div>
      <div class="ed-add"><button class="secondary-button" type="button" data-act="preview">${preview && !siteMode ? "Скрыть предпросмотр" : "Предпросмотр страницы"}</button><button class="secondary-button" type="button" data-act="preview-site">${preview && siteMode ? "Скрыть предпросмотр" : "Предпросмотр сайта"}</button></div>
      <iframe id="ed-frame" class="ed-frame" sandbox="${siteMode ? "allow-scripts" : ""}" title="Предпросмотр"${preview ? "" : " hidden"}></iframe>
      <h2 class="ed-sub">Оформление сайта</h2>
      <div class="ed-design">
        <label>Основной цвет<input type="color" id="ed-primary" value="${esc(cur.settings.primary || "#35204f")}"></label>
        <label>Акцент<input type="color" id="ed-accent" value="${esc(cur.settings.accent || "#a88a4d")}"></label>
        <label>Текст<input type="color" id="ed-text" value="${esc(cur.settings.text || "#1b1722")}"></label>
        <label>Фон<input type="color" id="ed-bg" value="${esc(cur.settings.bg || "#ffffff")}"></label>
        <label>Шрифт<select id="ed-font">
          <option value="system"${(cur.settings.font || "system") === "system" ? " selected" : ""}>Системный</option>
          <option value="dm"${cur.settings.font === "dm" ? " selected" : ""}>DM Sans</option>
          <option value="manrope"${cur.settings.font === "manrope" ? " selected" : ""}>Manrope</option>
          <option value="serif"${cur.settings.font === "serif" ? " selected" : ""}>Антиква</option>
        </select></label>
      </div>
      <label class="ed-check ed-navopt"><input type="checkbox" id="ed-nav"${cur.settings.nav ? " checked" : ""}> Меню навигации на всех страницах сайта</label>
      <div class="ed-design ed-design-wide">
        <label class="ed-span-2">Адрес сайта для sitemap.xml и robots.txt<input type="url" id="ed-site-url" maxlength="200" placeholder="https://example.com/" inputmode="url" autocapitalize="none" value="${esc(cur.settings.siteUrl || "")}"><small>Нужен поисковикам: ссылки в карте сайта должны быть полными.</small></label>
        <label>Название в шапке<input type="text" id="ed-header-brand" maxlength="60" placeholder="Как в меню" value="${esc(cur.settings.headerBrand || "")}"></label>
        <label>Текст общего подвала<input type="text" id="ed-footer-text" maxlength="120" placeholder="© Название сайта" value="${esc(cur.settings.footerText || "")}"></label>
        <label class="ed-span-2">Ссылки подвала (Название | адрес, по строке)<textarea id="ed-footer-links" rows="3" placeholder="Контакты | contacts.html">${esc(cur.settings.footerLinks || "")}</textarea></label>
      </div>
      <h2 class="ed-sub">SEO и превью в Telegram</h2>
      <div class="ed-design ed-design-wide">
        <label class="ed-span-2">Meta-title <small id="ed-seo-title-n"></small><input type="text" id="ed-seo-title" maxlength="70" placeholder="До 60–70 символов" value="${esc(cur.settings.seoTitle || "")}"></label>
        <label class="ed-span-2">Meta-description <small id="ed-seo-desc-n"></small><textarea id="ed-seo-desc" rows="3" maxlength="160" placeholder="До 160 символов">${esc(cur.settings.seoDescription || "")}</textarea></label>
        <label class="ed-span-2">OpenGraph-картинка (https, 1200×630)<input type="url" id="ed-og-image" maxlength="500" placeholder="https://…" inputmode="url" autocapitalize="none" value="${esc(cur.settings.ogImage || "")}"></label>
        <div class="ed-span-2"><button type="button" class="secondary-button" id="ed-og-gen">✨ Сгенерировать OG-картинку</button> <img id="ed-og-prev" alt="" loading="lazy" hidden style="max-width:100%;border-radius:12px;margin-top:8px"></div>
      </div>
      <details class="ed-advanced"><summary>Свой CSS</summary>
        <textarea id="ed-custom-css" rows="6" placeholder="/* Дополнительные стили сайта */">${esc(cur.settings.customCss || "")}</textarea>
      </details>
      <details class="ed-advanced"><summary>Свой JS (в конец страниц)</summary>
        <textarea id="ed-custom-js" rows="5" placeholder="// Не используйте для хранения секретов">${esc(cur.settings.customJs || "")}</textarea>
      </details>

      <h2 class="ed-sub">Версии проекта</h2>
      <div class="ed-add">
        <button class="secondary-button" type="button" data-act="ver-save">Сохранить версию</button>
        <select id="ed-versions" aria-label="Версии">${versionOpts}</select>
        <button class="ghost-button" type="button" data-act="ver-restore" ${(cur.versions || []).length ? "" : "disabled"}>Восстановить</button>
      </div>

      <h2 class="ed-sub">Экспорт</h2>
      <div class="ed-add"><button class="primary-button" type="button" data-act="export-page">Скачать страницу (HTML)</button><button class="primary-button" type="button" data-act="export-zip">Скачать сайт (ZIP)</button></div>`;
    if (preview) drawPreview();
  }

  function onClick(e) {
    const btn = e.target.closest("[data-act]"); if (!btn || btn.disabled) return;
    const act = btn.dataset.act, pg = page(), card = btn.closest(".ed-block"), bid = card && card.dataset.id;
    const idx = bid ? pg.blocks.findIndex(b => b.id === bid) : -1;
    if (act === "page") { flush(); pageId = btn.dataset.id; openId = null; return render(); }
    if (act === "page-add") {
      const title = (prompt("Название новой страницы") || "").trim(); if (!title) return;
      const id = S.uid(); cur.pages.push({ id, title, slug: B.uniqueSlug(B.slugify(title), cur.pages), blocks: [] });
      pageId = id; openId = null; changed(); return render();
    }
    if (act === "page-rename") { const t = (prompt("Новое название страницы", pg.title) || "").trim(); if (!t) return; pg.title = t; changed(); return render(); }
    if (act === "page-slug") {
      const v = (prompt("Адрес страницы: латинские буквы, цифры и дефисы", pg.slug) || "").trim().toLowerCase(); if (!v) return;
      if (!B.validSlug(v)) return S.toast("Адрес может содержать только a–z, 0–9 и дефисы");
      if (cur.pages.some(p => p.slug === v && p.id !== pg.id)) return S.toast("Такой адрес уже занят");
      pg.slug = v; changed(); return render();
    }
    if (act === "page-del") { if (!S.confirm(`Удалить страницу «${pg.title}» вместе с блоками?`)) return; cur.pages = cur.pages.filter(p => p.id !== pg.id); pageId = cur.pages[0].id; openId = null; changed(); return render(); }
    if (act === "block-add") { const b = B.newBlock($("#ed-type", host).value, S.uid()); pg.blocks.push(b); openId = b.id; changed(); return render(); }
    if (act === "preview") { preview = siteMode ? true : !preview; siteMode = false; return render(); }
    if (act === "preview-site") { preview = siteMode ? !preview : true; siteMode = true; return render(); }
    if (act === "export-page") { flush(); return X.downloadPage(cur, pg); }
    if (act === "export-zip") { flush(); return X.downloadSite(cur); }
    if (act === "ver-save") {
      flush();
      if (!Array.isArray(cur.versions)) cur.versions = [];
      const label = (prompt("Название версии", "Версия " + (cur.versions.length + 1)) || "").trim();
      if (!label) return;
      cur.versions.unshift({
        id: S.uid(),
        at: new Date().toISOString(),
        label,
        pages: structuredClone(cur.pages),
        settings: structuredClone(cur.settings || {})
      });
      cur.versions = cur.versions.slice(0, 15);
      dirty = true; changed(); flush(); return render();
    }
    if (act === "ver-restore") {
      const sel = $("#ed-versions", host);
      if (!sel || !sel.value) return;
      const ver = (cur.versions || []).find(v => v.id === sel.value);
      if (!ver || !Array.isArray(ver.pages)) return S.toast("Версия не найдена");
      if (!S.confirm("Восстановить версию «" + ver.label + "»? Текущее состояние можно сохранить как версию заранее.")) return;
      // auto snapshot before restore
      if (!Array.isArray(cur.versions)) cur.versions = [];
      cur.versions.unshift({
        id: S.uid(), at: new Date().toISOString(), label: "Перед восстановлением",
        pages: structuredClone(cur.pages), settings: structuredClone(cur.settings || {})
      });
      cur.versions = cur.versions.slice(0, 15);
      cur.pages = structuredClone(ver.pages);
      cur.settings = structuredClone(ver.settings || {});
      pageId = cur.pages[0] ? cur.pages[0].id : null;
      openId = null;
      dirty = true; changed(); flush(); return render();
    }
    if (idx < 0) return;
    if (act === "edit") { openId = openId === bid ? null : bid; return render(); }
    if (act === "up" || act === "down") { if (B.move(pg.blocks, idx, act === "up" ? -1 : 1)) { changed(); render(); } return; }
    if (act === "dup") { const c = B.duplicate(pg.blocks[idx], S.uid()); pg.blocks.splice(idx + 1, 0, c); changed(); return render(); }
    if (act === "del") { if (!S.confirm("Удалить блок?")) return; pg.blocks.splice(idx, 1); if (openId === bid) openId = null; changed(); return render(); }
  }

  function onInput(e) {
    if (e.target.id === "ed-nav") { cur.settings.nav = e.target.checked; changed(); schedulePreview(); return; }
    if (e.target.id === "ed-site-url") { cur.settings.siteUrl = e.target.value.trim(); changed(); return; }
    if (e.target.id === "ed-header-brand") { cur.settings.headerBrand = e.target.value; changed(); schedulePreview(); return; }
    if (e.target.id === "ed-footer-text") { cur.settings.footerText = e.target.value; changed(); schedulePreview(); return; }
    if (e.target.id === "ed-seo-title") { cur.settings.seoTitle = e.target.value; changed(); schedulePreview(); return; }
    if (e.target.id === "ed-seo-desc") { cur.settings.seoDescription = e.target.value; changed(); schedulePreview(); return; }
    if (e.target.id === "ed-og-image") { cur.settings.ogImage = e.target.value.trim(); changed(); schedulePreview(); return; }
    if (e.target.id === "ed-footer-links") { cur.settings.footerLinks = e.target.value; changed(); schedulePreview(); return; }
    if (e.target.id === "ed-primary") { cur.settings.primary = e.target.value; changed(); schedulePreview(); return; }
    if (e.target.id === "ed-accent") { cur.settings.accent = e.target.value; changed(); schedulePreview(); return; }
    if (e.target.id === "ed-text") { cur.settings.text = e.target.value; changed(); schedulePreview(); return; }
    if (e.target.id === "ed-bg") { cur.settings.bg = e.target.value; changed(); schedulePreview(); return; }
    if (e.target.id === "ed-font") { cur.settings.font = e.target.value; changed(); schedulePreview(); return; }
    if (e.target.id === "ed-custom-css") { cur.settings.customCss = e.target.value; changed(); schedulePreview(); return; }
    if (e.target.id === "ed-custom-js") { cur.settings.customJs = e.target.value; changed(); return; }
    const pk = e.target.closest("[data-pick]");
    if (pk) {
      if (!pk.value) return;
      const b = page().blocks.find(x => x.id === pk.dataset.b), field = host.querySelector(`[data-f="${pk.dataset.pf}"][data-b="${pk.dataset.b}"]`);
      if (b && field) {
        const title = pk.options[pk.selectedIndex].text;
        field.value = pk.dataset.pick === "line" ? (field.value.trim() ? field.value.replace(/\s+$/, "") + "\n" : "") + title + " | " + pk.value : pk.value;
        b.data[pk.dataset.pf] = field.value; changed();
      }
      pk.value = ""; return;
    }
    const el = e.target.closest("[data-f]"); if (!el) return;
    const b = page().blocks.find(x => x.id === el.dataset.b); if (!b) return;
    if (el.type === "checkbox") { const set = new Set(b.data[el.dataset.f] || []); el.checked ? set.add(el.dataset.v) : set.delete(el.dataset.v); b.data[el.dataset.f] = [...set]; }
    else b.data[el.dataset.f] = el.value;
    const sm = el.closest(".ed-block") && $("header small", el.closest(".ed-block")); if (sm) sm.textContent = summary(b);
    changed();
  }

  async function open(id) {
    flush();
    const project = S.getProject(id); if (!project) return;
    if (project.kind === "site") { if (host && host.parentNode) host.remove(); cur = null; dirty = false; return; }
    if (!Array.isArray(project.pages)) project.pages = [];
    if (!project.pages.length) { project.pages.push({ id: S.uid(), title: "Главная", slug: "index", blocks: [] }); dirty = true; }
    if (!project.settings || typeof project.settings !== "object") project.settings = {};
    if (!Array.isArray(project.versions)) project.versions = [];
    cur = project; pageId = cur.pages[0].id; openId = null; preview = false; siteMode = false;
    try { media = await S.getAllMedia(); } catch (e) { media = []; }
    const view = $("#view-project-detail"); if (!view) return;
    if (!host) { host = document.createElement("section"); host.id = "studio-editor"; host.className = "editor-panel"; host.addEventListener("click", onClick); host.addEventListener("input", onInput); host.addEventListener("change", onInput); }
    view.appendChild(host); render(); if (dirty) changed();
  }

  S.on("project:opened", e => open(e.id));
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => { if (document.hidden) flush(); });
})();
