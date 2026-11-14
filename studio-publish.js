/* amoore studio — публикация сайта на GitHub, загрузка изменений и импорт репозитория (интерфейс). */
(function () {
  "use strict";
  const S = window.AmooreStudio, G = window.StudioGithub, SITE = window.StudioSite;
  if (!S || !G || !SITE) { console.error("studio-publish.js: нужны app.js, studio-github.js и studio-site.js"); return; }
  const $ = (q, r = document) => r.querySelector(q), esc = S.escapeHTML, KEY = "amoore-studio-gh-token";
  let token = "", remember = false, host = null, pid = null, busy = false;
  try { const t = localStorage.getItem(KEY); if (t) { token = t; remember = true; } } catch (e) { /* хранилище недоступно */ }
  const proj = () => S.getProject(pid), pubOf = () => (proj() && proj().publish) || {};
  const client = () => G.makeClient(token);
  // файлы, которые Studio умеет вести (html, css, js, картинки); CNAME, .github и прочее служебное остаётся нетронутым и не считается новым
  const managed = path => SITE.classify(path) !== "other" && !path.split("/").some(s => s.startsWith("."));

  function log(msg, kind, html) { const el = $("#gh-log"); if (!el) return; el.className = "gh-log" + (kind === "err" ? " err" : ""); if (html) el.innerHTML = html; else el.textContent = msg; }
  function setBusy(v) { busy = v; if (host) host.querySelectorAll("button").forEach(b => { b.disabled = v; }); }
  const list = (a, n = 12) => a.slice(0, n).map(x => "  • " + x).join("\n") + (a.length > n ? `\n  … и ещё ${a.length - n}` : "");
  const saveMeta = patch => S.updateProject(pid, p => { p.publish = Object.assign({}, p.publish, patch); });

  function render() {
    if (!host) return; const p = pubOf();
    host.innerHTML = `
      <div class="ed-head"><h2>Публикация на GitHub</h2></div>
      <small class="sc-note" id="gh-status">${p.lastAt ? `Последняя публикация: ${new Date(p.lastAt).toLocaleString("ru-RU")}${p.repo ? " · " + esc(p.repo) : ""}` : "Сайт ещё не подключён к GitHub."}</small>
      <details class="gh-help"><summary>Как получить токен (делается один раз)</summary><ol>
        <li>На GitHub: аватар → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token.</li>
        <li>Expiration: выберите срок (до 1 года). Когда он закончится, создайте новый токен.</li>
        <li>Repository access: «Only select repositories» и выберите репозиторий вашего сайта.</li>
        <li>Permissions → Repository permissions → Contents: Read and write. Больше ничего не нужно.</li>
        <li>Нажмите Generate token, скопируйте токен и вставьте в поле ниже. GitHub покажет его только один раз.</li></ol></details>
      <div class="ed-form">
        <label>Репозиторий<input type="text" id="gh-repo" placeholder="владелец/репозиторий" value="${esc(p.repo || "")}" autocomplete="off"></label>
        <label>Ветка (можно оставить пустой)<input type="text" id="gh-branch" value="${esc(p.branch || "")}" autocomplete="off"></label>
        <label>Папка в репозитории (обычно пусто)<input type="text" id="gh-dir" value="${esc(p.dir || "")}" autocomplete="off"></label>
        <label>Токен GitHub<input type="password" id="gh-token" value="${esc(token)}" autocomplete="off"></label>
        <label class="ed-check"><input type="checkbox" id="gh-remember"${remember ? " checked" : ""}> Запомнить токен на этом устройстве</label>
      </div>
      <div class="ed-add"><button class="secondary-button" type="button" data-gh="test">Проверить подключение</button><button class="primary-button" type="button" data-gh="publish">Опубликовать на GitHub</button><button class="secondary-button" type="button" data-gh="pull">Скачать изменения с GitHub</button><button class="ghost-button" type="button" data-gh="off"${p.repo ? "" : " disabled"}>Отключить</button></div>
      <div id="gh-log" class="gh-log" role="status" aria-live="polite"></div>`;
  }

  async function resolveCfg() {
    const repo = G.parseRepo($("#gh-repo").value); if (!repo) throw new Error("Укажите репозиторий в виде «владелец/название».");
    const dir = G.cleanDir($("#gh-dir").value); if (dir === null) throw new Error("Папка указана неверно: только буквы, цифры, дефис, точка и косая черта.");
    if (!token) throw new Error("Вставьте токен GitHub.");
    if (/[^\x21-\x7e]/.test(token)) throw new Error("В токене есть недопустимые символы (пробелы или нелатинские буквы). Скопируйте его с GitHub заново.");
    let branch = $("#gh-branch").value.trim();
    const info = await client().repo(repo.owner, repo.repo);
    if (info.permissions && info.permissions.push === false) throw new Error("У этого токена нет права записи в репозиторий (нужно «Contents: Read and write»).");
    if (!branch) branch = info.default_branch;
    saveMeta({ repo: repo.owner + "/" + repo.repo, branch, dir });
    return { owner: repo.owner, repo: repo.repo, branch, dir, full: info.full_name || repo.owner + "/" + repo.repo };
  }
  async function localFiles() {
    await SITE.flush(); const p = proj(), files = new Map(), enc = new TextEncoder();
    for (const [path, text] of Object.entries(p.site.files)) files.set(path, enc.encode(text));
    const byId = new Map(p.site.assets.map(a => [a.id, a.path])), found = new Set();
    for (const m of await S.getAllMedia()) if (byId.has(m.id)) { files.set(byId.get(m.id), new Uint8Array(await m.blob.arrayBuffer())); found.add(m.id); }
    const lost = p.site.assets.filter(a => !found.has(a.id)).map(a => a.path);
    if (lost.length) throw new Error("В хранилище браузера не найдены картинки:\n" + list(lost) + "\nПубликация остановлена, чтобы не удалить их на GitHub.");
    return files;
  }
  const baseMap = () => new Map(Object.entries(pubOf().shas || {}));

  async function run(fn) {
    if (busy) return; setBusy(true);
    try { await fn(); } catch (e) { console.error(e); log(e.message || String(e), "err"); } finally { setBusy(false); }
  }

  async function test() {
    log("Проверяю подключение…"); const cfg = await resolveCfg(); await client().head(cfg.owner, cfg.repo, cfg.branch);
    log(`Подключено: ${cfg.full}, ветка ${cfg.branch}. Запись разрешена.`); render2(cfg);
  }
  const render2 = cfg => { const f = $("#gh-branch"); if (f && !f.value) f.value = cfg.branch; };

  async function publish() {
    log("Сравниваю файлы…"); const cfg = await resolveCfg(), files = await localFiles(), c = client();
    const ctx = await G.prepare(c, cfg, files, baseMap()), pl = ctx.plan, changes = pl.upload.length + pl.deleteRemote.length;
    if (!changes && !pl.conflicts.length) {
      const nb = new Map(ctx.base); for (const p of pl.same) nb.set(p, ctx.local.get(p)); saveMeta({ shas: Object.fromEntries(nb) });
      const news = pl.pullRemote.filter(managed).length || pl.pullDelete.length;
      return log(news ? "Публиковать нечего. На GitHub есть более новые изменения: нажмите «Скачать изменения с GitHub»." : "Изменений нет: сайт на GitHub совпадает со Studio.");
    }
    if (changes && !confirm(`Опубликовать на ${cfg.full} (ветка ${cfg.branch})?\n\nДобавить или изменить: ${pl.upload.length}\n${list(pl.upload)}\n\nУдалить: ${pl.deleteRemote.length}\n${list(pl.deleteRemote)}`)) return log("Публикация отменена.");
    let overwrite = [];
    if (pl.conflicts.length && confirm(`Эти файлы изменены и на GitHub, и в Studio:\n${list(pl.conflicts)}\n\nПерезаписать версию на GitHub версией из Studio?\n«Отмена» оставит их как есть.`)) overwrite = pl.conflicts;
    if (!changes && !overwrite.length) return log("Ничего не опубликовано: конфликтные файлы оставлены без изменений.");
    log("Публикую…");
    const r = await G.execute(c, cfg, ctx, { overwrite });
    if (r.noop) return log("Изменений нет.");
    saveMeta({ lastCommit: r.commit, lastAt: new Date().toISOString(), shas: Object.fromEntries(r.newBase) });
    const left = pl.conflicts.filter(x => !overwrite.includes(x)).length, a = `https://github.com/${cfg.owner}/${cfg.repo}/commit/${r.commit}`;
    log("", "", `Опубликовано: изменено ${r.uploaded.length}, удалено ${r.deleted.length}. <a href="${esc(a)}" target="_blank" rel="noopener noreferrer">Посмотреть коммит</a>. Сайт на GitHub Pages обновится примерно через минуту.${left ? " Конфликтных файлов оставлено: " + left + "." : ""}`);
    try { const pages = cfg.repo.toLowerCase() === (cfg.owner + ".github.io").toLowerCase() ? `https://${cfg.owner}.github.io/` : `https://${cfg.owner}.github.io/${cfg.repo}/`;
      if (window.amooreID && amooreID.registerSite) amooreID.registerSite(cfg.repo, pages).catch(() => {}); } catch (e) { /* профиль необязателен */ }
    const st = $("#gh-status"); if (st) st.textContent = `Последняя публикация: ${new Date().toLocaleString("ru-RU")} · ${cfg.full}`;
  }

  async function pull() {
    log("Сравниваю файлы…"); const cfg = await resolveCfg(), files = await localFiles(), c = client(), ctx = await G.prepare(c, cfg, files, baseMap()), pl = ctx.plan;
    const ok = managed, add = pl.pullRemote.filter(ok), del = pl.pullDelete;
    if (!add.length && !del.length) return log("На GitHub нет новых изменений для Studio." + (pl.conflicts.length ? `\nКонфликтные файлы (изменены и там, и здесь): ${pl.conflicts.join(", ")}.` : ""));
    if (!confirm(`Скачать с ${cfg.full} в Studio?\n\nНовые или изменённые: ${add.length}\n${list(add)}\n\nУдалённые на GitHub: ${del.length}\n${list(del)}\n\nФайлы, изменённые только в Studio, не затрагиваются.`)) return log("Загрузка отменена.");
    log("Скачиваю…"); const r = await G.pull(c, cfg, ctx, ok), p = proj(), assets = p.site.assets.slice(), dec = new TextDecoder("utf-8"), files2 = Object.assign({}, p.site.files), skipped = [];
    for (const f of r.files) {
      const kind = SITE.classify(f.path);
      if (kind === "text") { if (f.bytes.length > SITE.MAX_TEXT) { skipped.push(f.path); continue; } files2[f.path] = dec.decode(f.bytes); }
      else { const type = SITE.imageType(f.path), ex = assets.find(a => a.path === f.path), id = ex ? ex.id : S.uid();
        await S.putMedia({ id, name: f.path, type, size: f.bytes.length, blob: new Blob([f.bytes], { type }), createdAt: new Date().toISOString(), projectId: pid, path: f.path });
        if (ex) { ex.size = f.bytes.length; } else assets.push({ path: f.path, id, type, size: f.bytes.length }); }
    }
    for (const d of del) { if (d in files2 && d !== "index.html") delete files2[d]; const i = assets.findIndex(a => a.path === d); if (i >= 0) { try { await S.removeMedia(assets[i].id); } catch (e) { console.error(e); } assets.splice(i, 1); } }
    const nb = r.newBase; for (const s of skipped) nb.delete(s);
    S.updateProject(pid, q => { q.site.files = files2; q.site.assets = assets; q.publish = Object.assign({}, q.publish, { shas: Object.fromEntries(nb), lastCommit: ctx.head.commit }); });
    await SITE.reopen(pid); render(); log(`Загружено: ${r.files.length - skipped.length}, удалено: ${del.length}.${pl.conflicts.length ? "\nКонфликтные файлы не тронуты: " + pl.conflicts.join(", ") + "." : ""}`);
  }

  function onClick(e) {
    const b = e.target.closest("[data-gh]"); if (!b || b.disabled) return; const act = b.dataset.gh;
    if (act === "test") return run(test); if (act === "publish") return run(publish); if (act === "pull") return run(pull);
    if (act === "off") { if (!S.confirm("Отключить сайт от GitHub? Файлы на GitHub и в Studio останутся как есть.")) return; S.updateProject(pid, p => { delete p.publish; }); render(); log("Подключение удалено."); }
  }
  function onInput(e) {
    const t = e.target;
    if (t.id === "gh-token") { token = t.value.trim(); if (remember) try { localStorage.setItem(KEY, token); } catch (er) { /* нет места */ } }
    else if (t.id === "gh-remember") { remember = t.checked; try { remember && token ? localStorage.setItem(KEY, token) : localStorage.removeItem(KEY); } catch (er) { /* нет места */ } }
    else if (/^gh-(repo|branch|dir)$/.test(t.id) && e.type === "change") { const r = G.parseRepo($("#gh-repo").value), d = G.cleanDir($("#gh-dir").value); saveMeta({ repo: r ? r.owner + "/" + r.repo : $("#gh-repo").value.trim(), branch: $("#gh-branch").value.trim(), dir: d === null ? "" : d }); }
  }

  function mount(id) {
    pid = id; const site = $("#studio-site"); if (!site) return;
    if (!host) { host = document.createElement("section"); host.id = "studio-publish"; host.className = "editor-panel"; host.addEventListener("click", onClick); host.addEventListener("input", onInput); host.addEventListener("change", onInput); }
    site.after(host); render();
  }
  S.on("site:ready", e => mount(e.id));
  S.on("project:opened", e => { const p = S.getProject(e.id); if (!p || p.kind !== "site") { pid = null; if (host && host.parentNode) host.remove(); } });

  /* ---------- импорт готового сайта из репозитория ---------- */
  async function importFromGithub() {
    if (busy) return; busy = true;
    try {
      const r = G.parseRepo(prompt("Репозиторий GitHub (владелец/название)") || ""); if (!r) return;
      if (!token) token = (prompt("Токен GitHub (для публичного репозитория можно оставить пустым)") || "").trim();
      const c = client(), info = await c.repo(r.owner, r.repo), branch = info.default_branch, head = await c.head(r.owner, r.repo, branch), tree = await c.tree(r.owner, r.repo, head.tree);
      const want = [...tree].filter(([p]) => SITE.classify(p) !== "other" && !p.split("/").some(s => s.startsWith(".")));
      if (!want.length) throw new Error("В репозитории не найдено файлов сайта (html, css, js, картинки).");
      if (want.length > 400) throw new Error("Слишком много файлов для импорта (больше 400).");
      if (want.reduce((n, [, v]) => n + v.size, 0) > 60 * 1048576) throw new Error("Сайт больше 60 МБ, импорт отменён.");
      const got = []; let n = 0; S.toast("Загружаю файлы с GitHub…");
      await G.pool(want, 6, async ([path, v]) => { got.push({ path, bytes: await c.blob(r.owner, r.repo, v.sha), sha: v.sha }); n++; });
      const res = SITE.buildProject(got, S.uid, Date.now(), { keepRoot: true }), shas = {}, keep = new Set(Object.keys(res.project.site.files).concat(res.assets.map(a => a.path)));
      for (const g of got) if (keep.has(g.path)) shas[g.path] = g.sha;
      res.project.publish = { repo: r.owner + "/" + r.repo, branch, dir: "", lastCommit: head.commit, lastAt: new Date().toISOString(), shas };
      await SITE.commitImport(res);
    } catch (e) { console.error(e); alert("Импорт с GitHub не удался: " + e.message); } finally { busy = false; }
  }
  function mountImport() {
    const dir = $("#import-dir"); if (!dir || $("#import-gh")) return;
    const box = dir.closest(".page-heading-actions") || dir.closest(".backup-row");
    if (!box) return;
    const b = document.createElement("button");
    b.type = "button";
    b.id = "import-gh";
    b.className = "secondary-button";
    b.textContent = "Импорт с GitHub";
    b.onclick = importFromGithub;
    box.insertBefore(b, $("#new-project-button"));
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mountImport); else mountImport();
})();
