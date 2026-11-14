/* amoore studio — слой данных: схема, миграции, история, резервные копии.
   Работает в браузере (после app.js) и в Node (для тестов). */
(function (root) {
  "use strict";

  const SCHEMA = 3;
  const FORMAT = "amoore-studio-backup";
  const K = {
    projects: "amoore-studio-projects-v2",
    workspace: "amoore-studio-workspace-v2",
    meta: "amoore-studio-meta",
    history: "amoore-studio-history",
    quarantine: "amoore-studio-quarantine"
  };
  const MAX_HISTORY = 20;

  /* ---------- чистая логика (тестируется в Node) ---------- */
  const read = (s, k, f) => { try { const v = s.getItem(k); return v ? JSON.parse(v) : f; } catch (e) { return f; } };
  const write = (s, k, v) => { try { s.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  const isProject = p => !!p && typeof p === "object" && !Array.isArray(p) && p.id !== undefined && typeof p.name === "string";
  const newId = () => (root.crypto && root.crypto.randomUUID ? root.crypto.randomUUID() : "amoore-" + Date.now() + "-" + Math.random().toString(16).slice(2));

  function upgradeProject(p) {
    return Object.assign({}, p, {
      pages: Array.isArray(p.pages) ? p.pages : [],
      updatedAt: p.updatedAt || p.createdAt || new Date().toISOString(),
      schemaVersion: SCHEMA
    });
  }

  function stash(s, items, reason) {
    const list = read(s, K.quarantine, []);
    list.push({ at: new Date().toISOString(), reason, items });
    return write(s, K.quarantine, list);
  }

  // Миграция v2 -> v3. Сначала точная копия сырых данных, и только если она записалась — меняем данные.
  function migrate(s) {
    const meta = read(s, K.meta, null);
    const from = meta && meta.schema ? meta.schema : 2;
    if (from >= SCHEMA) return { migrated: false, from };

    const rawProjects = s.getItem(K.projects);
    const backupKey = "amoore-studio-premigration-" + Date.now();
    const saved = write(s, backupKey, { at: new Date().toISOString(), from, projects: rawProjects, workspace: s.getItem(K.workspace) });
    if (!saved) return { migrated: false, from, error: "Не удалось сохранить резервную копию перед миграцией. Данные не тронуты." };

    let list; try { list = rawProjects ? JSON.parse(rawProjects) : []; } catch (e) { return { migrated: false, from, error: "Данные проектов повреждены. Копия сохранена: " + backupKey, backupKey }; }
    if (!Array.isArray(list)) return { migrated: false, from, error: "Формат проектов неверный. Копия сохранена: " + backupKey, backupKey };

    const good = list.filter(isProject), bad = list.filter(p => !isProject(p));
    if (bad.length) stash(s, bad, "миграция v2→v3");
    if (!write(s, K.projects, good.map(upgradeProject))) { s.setItem(K.projects, rawProjects || "[]"); return { migrated: false, from, error: "Не хватило места. Данные возвращены.", backupKey }; }
    write(s, K.meta, { schema: SCHEMA, migratedAt: new Date().toISOString(), backupKey });
    return { migrated: true, from, backupKey, quarantined: bad.length };
  }

  function snapshot(s, label) {
    const projects = read(s, K.projects, []);
    let h = read(s, K.history, []);
    h.unshift({ id: newId(), at: new Date().toISOString(), label: label || "Снимок", projects });
    h = h.slice(0, MAX_HISTORY);
    while (!write(s, K.history, h) && h.length > 1) h.pop();
    return h.length ? h[0].id : null;
  }

  function restore(s, id) {
    const item = read(s, K.history, []).find(x => x.id === id);
    if (!item || !Array.isArray(item.projects) || !item.projects.every(isProject)) return { ok: false, error: "Снимок не найден или повреждён" };
    snapshot(s, "Перед восстановлением");
    if (!write(s, K.projects, item.projects)) return { ok: false, error: "Не хватило места" };
    return { ok: true };
  }

  async function sha256(text) {
    const buf = await root.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
  }

  async function buildBackup({ projects, workspace, images }) {
    const body = { workspace: workspace || null, projects, images: images || [] };
    return { format: FORMAT, schema: SCHEMA, createdAt: new Date().toISOString(), ...body, checksum: await sha256(JSON.stringify(body)) };
  }

  async function parseBackup(text) {
    const errors = []; let b;
    try { b = JSON.parse(text); } catch (e) { return { ok: false, errors: ["Файл не является корректным JSON"] }; }
    if (!b || b.format !== FORMAT) return { ok: false, errors: ["Это не резервная копия amoore studio"] };
    if (typeof b.schema !== "number" || b.schema > SCHEMA) return { ok: false, errors: ["Копия создана более новой версией Studio"] };
    if (!Array.isArray(b.projects)) return { ok: false, errors: ["В копии нет списка проектов"] };
    const body = { workspace: b.workspace, projects: b.projects, images: b.images || [] };
    if (b.checksum !== await sha256(JSON.stringify(body))) errors.push("Контрольная сумма не совпала: файл изменён или повреждён");
    b.projects.forEach((p, i) => { if (!isProject(p)) errors.push("Проект №" + (i + 1) + " повреждён"); });
    body.images.forEach((im, i) => { if (!im || !im.id || !im.name || typeof im.dataUrl !== "string" || !im.dataUrl.startsWith("data:image/")) errors.push("Изображение №" + (i + 1) + " повреждено"); });
    return errors.length ? { ok: false, errors } : { ok: true, backup: b };
  }

  // Импорт никогда не перезаписывает: проект с занятым id получает новый id и пометку.
  function planImport(existing, incoming) {
    const used = new Set(existing.map(p => String(p.id)));
    let renamed = 0;
    const add = incoming.map(upgradeProject).map(p => {
      if (!used.has(String(p.id))) { used.add(String(p.id)); return p; }
      renamed++; const id = newId(); used.add(id);
      return Object.assign({}, p, { id, name: p.name + " (импорт)" });
    });
    return { projects: existing.concat(add), added: add.length, renamed };
  }

  const api = { SCHEMA, K, isProject, upgradeProject, migrate, snapshot, restore, buildBackup, parseBackup, planImport, stash, read, write, sha256 };
  if (typeof module !== "undefined" && module.exports) { module.exports = api; return; }

  /* ---------- браузерная часть: интерфейс «Резервные копии» ---------- */
  const S = root.AmooreStudio;
  if (!S) { console.error("studio-data.js нужно подключать после app.js"); return; }
  const ls = root.localStorage;
  const $ = (q, r = document) => r.querySelector(q);
  const fmt = iso => new Date(iso).toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" });
  const esc = S.escapeHTML;

  const blobToDataUrl = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
  const dataUrlToBlob = u => fetch(u).then(r => r.blob());
  const download = (name, text) => { const a = document.createElement("a"), url = URL.createObjectURL(new Blob([text], { type: "application/json" })); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); };

  async function exportBackup(ids) {
    try {
      const all = S.getProjects(), projects = ids ? all.filter(p => ids.includes(String(p.id))) : all;
      const media = await S.getAllMedia();
      const images = await Promise.all(media.map(async m => ({ id: m.id, name: m.name, type: m.type || m.blob.type, projectId: m.projectId, path: m.path, dataUrl: await blobToDataUrl(m.blob) })));
      const backup = await buildBackup({ projects, workspace: S.getWorkspace(), images });
      download("amoore-studio-" + (ids ? "project" : "all") + "-" + new Date().toISOString().slice(0, 10) + ".json", JSON.stringify(backup));
      S.toast("Резервная копия скачана (" + projects.length + " проект., " + images.length + " изобр.)");
    } catch (e) { console.error(e); S.toast("Не удалось создать копию"); }
  }

  async function importBackup(file) {
    try {
      const res = await parseBackup(await file.text());
      if (!res.ok) { S.toast(res.errors[0]); console.warn(res.errors); alert("Импорт отменён:\n• " + res.errors.join("\n• ")); return; }
      snapshot(ls, "Перед импортом");
      const plan = planImport(S.getProjects(), res.backup.projects);
      const have = new Set((await S.getAllMedia()).map(m => m.id));
      for (const im of res.backup.images) if (!have.has(im.id)) await S.putMedia({ id: im.id, name: im.name, type: im.type, blob: await dataUrlToBlob(im.dataUrl), size: im.size || 0, projectId: im.projectId, path: im.path, createdAt: new Date().toISOString() });
      S.setProjects(plan.projects); await S.refreshMedia(); renderPanel();
      S.toast("Импортировано проектов: " + plan.added + (plan.renamed ? " (с новым именем: " + plan.renamed + ")" : ""));
    } catch (e) { console.error(e); S.toast("Не удалось импортировать файл"); }
  }

  function renderPanel() {
    const p = $("#settings-backup"); if (!p) return;
    const hist = read(ls, K.history, []), q = read(ls, K.quarantine, []);
    const projects = S.getProjects();
    p.innerHTML = `
      <h2>Резервные копии</h2>
      <p>Копия включает проекты, настройки и изображения из медиатеки. Импорт ничего не перезаписывает.</p>
      <div class="backup-row">
        <button class="primary-button" type="button" id="bk-all">Скачать все проекты</button>
        <label class="secondary-button" for="bk-file">Импортировать копию</label>
        <input type="file" id="bk-file" accept="application/json,.json" hidden>
      </div>
      <div class="backup-row">
        <select id="bk-one" class="settings-field-select" aria-label="Проект">${projects.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join("")}</select>
        <button class="secondary-button" type="button" id="bk-one-btn" ${projects.length ? "" : "disabled"}>Скачать выбранный проект</button>
      </div>
      <h3>История версий</h3>
      <div class="backup-row"><button class="secondary-button" type="button" id="bk-snap">Сохранить снимок сейчас</button></div>
      <div class="history-list">${hist.length ? hist.map(h => `<div class="history-item"><span><b>${esc(h.label)}</b><small>${fmt(h.at)} · проектов: ${h.projects.length}</small></span><button class="ghost-button" type="button" data-restore="${esc(h.id)}">Восстановить</button></div>`).join("") : "<p>Снимков пока нет.</p>"}</div>
      ${q.length ? `<h3>Повреждённые данные</h3><p>Найдено записей: ${q.reduce((n, x) => n + (x.items ? x.items.length : 0), 0)}. Они сохранены и не удалены.</p><button class="secondary-button" type="button" id="bk-q">Скачать повреждённые данные</button>` : ""}`;
    $("#bk-all", p).onclick = () => exportBackup(null);
    $("#bk-one-btn", p).onclick = () => exportBackup([$("#bk-one", p).value]);
    $("#bk-file", p).onchange = e => { const f = e.target.files[0]; e.target.value = ""; if (f) importBackup(f); };
    $("#bk-snap", p).onclick = () => { snapshot(ls, "Ручной снимок"); renderPanel(); S.toast("Снимок сохранён"); };
    p.querySelectorAll("[data-restore]").forEach(b => b.onclick = () => {
      if (!S.confirm("Восстановить эту версию? Текущее состояние будет сохранено как снимок.")) return;
      const r = restore(ls, b.dataset.restore); if (!r.ok) return S.toast(r.error);
      S.reloadFromStorage(); renderPanel(); S.toast("Версия восстановлена");
    });
    const qb = $("#bk-q", p); if (qb) qb.onclick = () => download("amoore-studio-corrupted.json", JSON.stringify(q, null, 2));
  }

  function mountPanel() {
    const firstTab = document.querySelector("[data-settings-tab]"), firstPanel = document.querySelector(".settings-content");
    if (!firstTab || !firstPanel || $("#settings-backup")) return;
    const tab = firstTab.cloneNode(false); tab.type = "button"; tab.textContent = "Резервные копии"; tab.dataset.settingsTab = "backup"; tab.classList.remove("active");
    firstTab.parentElement.appendChild(tab);
    const panel = document.createElement("div"); panel.className = "settings-content"; panel.id = "settings-backup";
    firstPanel.parentElement.appendChild(panel);
    tab.addEventListener("click", () => {
      document.querySelectorAll("[data-settings-tab]").forEach(t => t.classList.toggle("active", t === tab));
      document.querySelectorAll(".settings-content").forEach(c => c.classList.toggle("active", c === panel));
      renderPanel();
    });
  }

  function start() {
    const res = migrate(ls);
    if (res.error) { S.toast(res.error); console.error(res.error); }
    else if (res.migrated) { S.reloadFromStorage(); S.toast("Данные обновлены до версии 3. Копия сохранена."); }
    if (!read(ls, K.history, []).length) snapshot(ls, "Начальный снимок");
    let last = Date.now();
    S.on("projects:saved", () => { if (Date.now() - last > 5 * 60 * 1000) { last = Date.now(); snapshot(ls, "Автоснимок"); } });
    mountPanel();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})(typeof window !== "undefined" ? window : globalThis);
