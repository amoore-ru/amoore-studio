/* amoore studio — публикация на GitHub и загрузка изменений (чистая логика, работает в браузере и в Node).
   Все изменения уходят ОДНИМ коммитом через Git Data API; файлы вне проекта Studio никогда не удаляются. */
(function (root) {
  "use strict";
  const API = "https://api.github.com";
  class GhError extends Error { constructor(msg, status) { super(msg); this.status = status || 0; } }

  const bytesToB64 = u8 => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const b64ToBytes = b => { const s = atob(String(b).replace(/\s/g, "")), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
  async function gitBlobSha(bytes) {
    const head = new TextEncoder().encode(`blob ${bytes.length}\0`), all = new Uint8Array(head.length + bytes.length); all.set(head); all.set(bytes, head.length);
    return [...new Uint8Array(await root.crypto.subtle.digest("SHA-1", all))].map(b => b.toString(16).padStart(2, "0")).join("");
  }
  function parseRepo(s) {
    const m = /^\s*(?:https?:\/\/github\.com\/)?([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?\s*$/.exec(String(s || ""));
    return m && m[2] !== "." && m[2] !== ".." ? { owner: m[1], repo: m[2] } : null;
  }
  function cleanDir(d) { d = String(d || "").trim().replace(/^\/+|\/+$/g, ""); if (!d) return ""; return /^[\w.\- /]+$/.test(d) && !d.split("/").some(s => s === ".." || s === "." || s === "") ? d : null; }
  async function pool(items, n, fn) { const q = items.slice(); await Promise.all(Array.from({ length: Math.min(n, q.length) }, async () => { while (q.length) await fn(q.shift()); })); }

  function makeClient(token, fetchFn) {
    const f = fetchFn || ((...a) => root.fetch(...a));
    const seg = s => String(s).split("/").map(encodeURIComponent).join("/");
    async function call(method, path, body) {
      let r;
      try { r = await f(API + path, { method, headers: Object.assign({ Accept: "application/vnd.github+json" }, token ? { Authorization: "Bearer " + token } : {}, body ? { "Content-Type": "application/json" } : {}), body: body ? JSON.stringify(body) : undefined }); }
      catch (e) { throw new GhError("Нет связи с GitHub. Проверьте интернет и повторите.", 0); }
      if (r.ok) return r.status === 204 ? null : r.json();
      let msg = ""; try { msg = (await r.json()).message || ""; } catch (e) { /* пустой ответ */ }
      if (r.status === 401) throw new GhError("Токен недействителен или просрочен.", 401);
      if (r.status === 403 || r.status === 429) throw new GhError(/rate limit/i.test(msg) || (r.headers && r.headers.get && r.headers.get("x-ratelimit-remaining") === "0") ? "Достигнут лимит запросов GitHub. Подождите немного и повторите." : "Недостаточно прав. У токена должно быть право «Contents: Read and write» на этот репозиторий.", 403);
      if (r.status === 404) throw new GhError("Репозиторий или ветка не найдены, либо у токена нет к ним доступа.", 404);
      if (r.status === 409 && /empty/i.test(msg)) throw new GhError("Репозиторий пустой. Создайте в нём любой файл на GitHub и повторите.", 409);
      throw new GhError(`Ошибка GitHub (${r.status}): ${msg}`, r.status);
    }
    return {
      repo: (o, r) => call("GET", `/repos/${o}/${r}`),
      async head(o, r, b) { const ref = await call("GET", `/repos/${o}/${r}/git/ref/heads/${seg(b)}`), c = await call("GET", `/repos/${o}/${r}/git/commits/${ref.object.sha}`); return { commit: ref.object.sha, tree: c.tree.sha }; },
      async tree(o, r, sha) { const t = await call("GET", `/repos/${o}/${r}/git/trees/${sha}?recursive=1`); if (t.truncated) throw new GhError("В репозитории слишком много файлов: GitHub обрезал их список.", 0); return new Map(t.tree.filter(x => x.type === "blob").map(x => [x.path, { sha: x.sha, size: x.size || 0 }])); },
      async blob(o, r, sha) { return b64ToBytes((await call("GET", `/repos/${o}/${r}/git/blobs/${sha}`)).content); },
      async createBlob(o, r, bytes) { return (await call("POST", `/repos/${o}/${r}/git/blobs`, { content: bytesToB64(bytes), encoding: "base64" })).sha; },
      async createTree(o, r, base, entries) { return (await call("POST", `/repos/${o}/${r}/git/trees`, { base_tree: base, tree: entries })).sha; },
      async createCommit(o, r, message, tree, parent) { return (await call("POST", `/repos/${o}/${r}/git/commits`, { message, tree, parents: [parent] })).sha; },
      async updateRef(o, r, b, sha) { try { await call("PATCH", `/repos/${o}/${r}/git/refs/heads/${seg(b)}`, { sha, force: false }); } catch (e) { if (e.status === 422 || e.status === 409) throw new GhError("Репозиторий изменился во время публикации. Ничего не опубликовано, повторите.", 422); throw e; } }
    };
  }

  // local, remote, base: Map путь -> git-sha. Решает, что отправить, что скачать и где конфликт.
  function plan(local, remote, base) {
    const o = { upload: [], conflicts: [], deleteRemote: [], pullRemote: [], pullDelete: [], same: [] };
    for (const [p, L] of local) {
      const R = remote.get(p), B = base.get(p);
      if (R === L) { o.same.push(p); continue; }
      if (B === undefined) { (R === undefined ? o.upload : o.conflicts).push(p); continue; }
      const lc = L !== B, rc = R !== B;
      if (lc && !rc) o.upload.push(p); else if (!lc && rc) (R === undefined ? o.pullDelete : o.pullRemote).push(p); else if (lc && rc) o.conflicts.push(p); else o.same.push(p);
    }
    for (const [p, B] of base) { if (local.has(p)) continue; const R = remote.get(p); if (R === undefined) continue; (R === B ? o.deleteRemote : o.conflicts).push(p); }
    for (const p of remote.keys()) if (!local.has(p) && !base.has(p)) o.pullRemote.push(p);
    return o;
  }

  async function prepare(client, cfg, files, base) {
    const pre = cfg.dir ? cfg.dir + "/" : "", head = await client.head(cfg.owner, cfg.repo, cfg.branch), tree = await client.tree(cfg.owner, cfg.repo, head.tree);
    const remote = new Map(), known = new Set(); for (const [p, v] of tree) { known.add(v.sha); if (!pre || p.startsWith(pre)) remote.set(p.slice(pre.length), v.sha); }
    const local = new Map(); for (const [p, b] of files) local.set(p, await gitBlobSha(b));
    return { head, remote, known, local, files, base, plan: plan(local, remote, base) };
  }

  async function execute(client, cfg, ctx, opts) {
    opts = opts || {}; const { owner, repo, branch } = cfg, pre = cfg.dir ? cfg.dir + "/" : "", pl = ctx.plan, over = new Set(opts.overwrite || []);
    const up = pl.upload.concat(pl.conflicts.filter(p => over.has(p) && ctx.local.has(p)));
    const del = pl.deleteRemote.concat(pl.conflicts.filter(p => over.has(p) && !ctx.local.has(p)));
    if (!up.length && !del.length) return { noop: true };
    const blob = new Map();
    await pool(up, 4, async p => { const s = ctx.local.get(p); blob.set(p, ctx.known.has(s) ? s : await client.createBlob(owner, repo, ctx.files.get(p))); });
    const entries = up.map(p => ({ path: pre + p, mode: "100644", type: "blob", sha: blob.get(p) })).concat(del.map(p => ({ path: pre + p, mode: "100644", type: "blob", sha: null })));
    const tree = await client.createTree(owner, repo, ctx.head.tree, entries);
    const commit = await client.createCommit(owner, repo, opts.message || `Обновление сайта из amoore studio: изменено ${up.length}, удалено ${del.length}`, tree, ctx.head.commit);
    await client.updateRef(owner, repo, branch, commit);
    const nb = new Map(ctx.base); for (const p of pl.same) nb.set(p, ctx.local.get(p)); for (const p of up) nb.set(p, ctx.local.get(p)); for (const p of del) nb.delete(p);
    return { commit, newBase: nb, uploaded: up, deleted: del };
  }

  // Скачивание изменений: только файлы, которые в Studio не менялись (или новые). Конфликты не трогаем.
  async function pull(client, cfg, ctx, accept) {
    const pre = cfg.dir ? cfg.dir + "/" : "", paths = ctx.plan.pullRemote.filter(accept), got = [];
    await pool(paths, 6, async p => got.push({ path: p, sha: ctx.remote.get(p), bytes: await client.blob(cfg.owner, cfg.repo, ctx.remote.get(p)) }));
    const nb = new Map(ctx.base); for (const g of got) nb.set(g.path, g.sha); for (const p of ctx.plan.pullDelete) nb.delete(p);
    return { files: got, deleted: ctx.plan.pullDelete.slice(), newBase: nb };
  }

  const api = { GhError, makeClient, plan, prepare, execute, pull, gitBlobSha, parseRepo, cleanDir, bytesToB64, b64ToBytes, pool };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.StudioGithub = api;
})(typeof window !== "undefined" ? window : globalThis);
