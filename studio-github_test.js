const assert = require("assert"); const G = require("../studio-github.js");
let fail = 0; const tests = []; const t = (n, f) => tests.push([n, f]);
const B = s => new TextEncoder().encode(s);

// Упрощённый «GitHub» в памяти: те же адреса и ответы, что у настоящего API.
async function fakeGithub(initial, token = "tok") {
  const gh = { blobs: new Map(), commits: new Map(), ref: null, calls: [], created: 0, headers: [] };
  const mk = async files => { const tree = new Map(); for (const [p, b] of files) { const sha = await G.gitBlobSha(b); gh.blobs.set(sha, b); tree.set(p, sha); } return tree; };
  let n = 0; const csha = () => "c" + String(++n).padStart(39, "0");
  const first = csha(); gh.commits.set(first, { tree: await mk(initial), parent: null }); gh.ref = first;
  gh.commit = async files => { const c = csha(), tree = await mk(files); gh.commits.set(c, { tree, parent: gh.ref }); gh.ref = c; return c; };
  gh.files = () => new Map([...gh.commits.get(gh.ref).tree].map(([p, s]) => [p, gh.blobs.get(s)]));
  const trees = new Map(); let tn = 0;
  const reply = (status, body, headers = {}) => ({ ok: status < 300, status, json: async () => body, headers: { get: k => headers[k.toLowerCase()] || null } });
  gh.fetch = async (url, init = {}) => {
    gh.headers.push(init.headers || {}); const u = new URL(url), p = u.pathname, m = init.method || "GET", body = init.body ? JSON.parse(init.body) : null; gh.calls.push(m + " " + p);
    if (url.includes(token)) throw new Error("токен попал в адрес");
    if ((init.headers || {}).Authorization !== "Bearer " + token) return reply(401, { message: "Bad credentials" });
    let r;
    if ((r = /^\/repos\/o\/r$/.exec(p))) return reply(200, { default_branch: "main", permissions: { push: true } });
    if (!/^\/repos\/o\/r\//.test(p)) return reply(404, { message: "Not Found" });
    if (m === "GET" && (r = /\/git\/ref\/heads\/(.+)$/.exec(p))) return r[1] === "main" ? reply(200, { object: { sha: gh.ref } }) : reply(404, { message: "Not Found" });
    if (m === "GET" && (r = /\/git\/commits\/(\w+)$/.exec(p))) { const c = gh.commits.get(r[1]); const id = "t" + (++tn); trees.set(id, c.tree); return reply(200, { tree: { sha: id } }); }
    if (m === "GET" && (r = /\/git\/trees\/(\w+)$/.exec(p))) return reply(200, { truncated: false, tree: [...trees.get(r[1])].map(([path, sha]) => ({ path, type: "blob", sha, size: gh.blobs.get(sha).length })) });
    if (m === "GET" && (r = /\/git\/blobs\/(\w+)$/.exec(p))) { const b = gh.blobs.get(r[1]); return b ? reply(200, { encoding: "base64", content: G.bytesToB64(b).replace(/(.{60})/g, "$1\n") }) : reply(404, {}); }
    if (m === "POST" && /\/git\/blobs$/.test(p)) { const b = G.b64ToBytes(body.content), sha = await G.gitBlobSha(b); gh.blobs.set(sha, b); gh.created++; return reply(201, { sha }); }
    if (m === "POST" && /\/git\/trees$/.test(p)) { const base = new Map(trees.get(body.base_tree)); for (const e of body.tree) e.sha === null ? base.delete(e.path) : base.set(e.path, e.sha); const id = "t" + (++tn); trees.set(id, base); return reply(201, { sha: id }); }
    if (m === "POST" && /\/git\/commits$/.test(p)) { const c = csha(); gh.commits.set(c, { tree: trees.get(body.tree), parent: body.parents[0] }); return reply(201, { sha: c }); }
    if (m === "PATCH" && /\/git\/refs\/heads\/main$/.test(p)) { if (gh.commits.get(body.sha).parent !== gh.ref) return reply(422, { message: "Update is not a fast forward" }); gh.ref = body.sha; return reply(200, {}); }
    return reply(404, { message: "Not Found" });
  };
  return gh;
}
const cfg = { owner: "o", repo: "r", branch: "main", dir: "" };
const files = o => new Map(Object.entries(o).map(([k, v]) => [k, typeof v === "string" ? B(v) : v]));
const shas = async o => { const m = new Map(); for (const [k, v] of Object.entries(o)) m.set(k, await G.gitBlobSha(typeof v === "string" ? B(v) : v)); return m; };
const text = (gh, p) => new TextDecoder().decode(gh.files().get(p));

t("план: таблица случаев", () => {
  const L = new Map([["same", "1"], ["newL", "2"], ["edit", "9"], ["remoteEdit", "5"], ["both", "7"], ["noBaseExists", "8"]]);
  const R = new Map([["same", "1"], ["edit", "3"], ["remoteEdit", "6"], ["both", "6"], ["noBaseExists", "4"], ["onlyRemote", "x"], ["delByUs", "3"], ["delByUs2", "4"]]);
  const Bs = new Map([["same", "1"], ["edit", "3"], ["remoteEdit", "5"], ["both", "3"], ["delByUs", "3"], ["delByUs2", "3"], ["gone", "1"]]);
  const p = G.plan(L, R, Bs);
  assert.deepStrictEqual(p.same, ["same"]); assert.deepStrictEqual(p.upload.sort(), ["edit", "newL"]); assert.deepStrictEqual(p.pullRemote.sort(), ["onlyRemote", "remoteEdit"]);
  assert.deepStrictEqual(p.conflicts.sort(), ["both", "delByUs2", "noBaseExists"]); assert.deepStrictEqual(p.deleteRemote, ["delByUs"]);
});
t("публикация: новые, изменённые, удалённые файлы одним коммитом; чужие файлы целы", async () => {
  const gh = await fakeGithub([["index.html", B("old")], ["style.css", B("a{}")], ["gone.js", B("x")], ["CNAME", B("amoore.ru")], [".github/w.yml", B("ci")]]);
  const base = await shas({ "index.html": "old", "style.css": "a{}", "gone.js": "x" });
  const ctx = await G.prepare(G.makeClient("tok", gh.fetch), cfg, files({ "index.html": "NEW", "style.css": "a{}", "add.png": new Uint8Array([0, 255, 1, 2]) }), base);
  assert.deepStrictEqual([ctx.plan.upload.sort(), ctx.plan.deleteRemote, ctx.plan.same], [["add.png", "index.html"], ["gone.js"], ["style.css"]]);
  const before = gh.commits.size, r = await G.execute(G.makeClient("tok", gh.fetch), cfg, ctx);
  assert.strictEqual(gh.commits.size, before + 1); assert.strictEqual(text(gh, "index.html"), "NEW"); assert(!gh.files().has("gone.js"));
  assert.strictEqual(text(gh, "CNAME"), "amoore.ru"); assert.strictEqual(text(gh, ".github/w.yml"), "ci"); assert.deepStrictEqual([...gh.files().get("add.png")], [0, 255, 1, 2]);
  assert.strictEqual(gh.created, 2, "неизменённый style.css не должен загружаться заново"); assert.strictEqual(r.newBase.get("index.html"), await G.gitBlobSha(B("NEW"))); assert(!r.newBase.has("gone.js"));
});
t("нет изменений — коммит не создаётся", async () => {
  const gh = await fakeGithub([["index.html", B("a")]]); const base = await shas({ "index.html": "a" }), n = gh.commits.size;
  const ctx = await G.prepare(G.makeClient("tok", gh.fetch), cfg, files({ "index.html": "a" }), base);
  assert.strictEqual((await G.execute(G.makeClient("tok", gh.fetch), cfg, ctx)).noop, true); assert.strictEqual(gh.commits.size, n);
});
t("правка на GitHub не затирается, если в Studio файл не менялся", async () => {
  const gh = await fakeGithub([["index.html", B("v1")], ["news.js", B("n1")]]); const base = await shas({ "index.html": "v1", "news.js": "n1" });
  await gh.commit([["index.html", B("v1")], ["news.js", B("n2 с сайта GitHub")]]);
  const c = G.makeClient("tok", gh.fetch), ctx = await G.prepare(c, cfg, files({ "index.html": "v2", "news.js": "n1" }), base);
  assert.deepStrictEqual(ctx.plan.pullRemote, ["news.js"]); await G.execute(c, cfg, ctx);
  assert.strictEqual(text(gh, "index.html"), "v2"); assert.strictEqual(text(gh, "news.js"), "n2 с сайта GitHub");
});
t("конфликт: без разрешения не перезаписывается, с разрешением — да", async () => {
  const gh = await fakeGithub([["a.html", B("v1")], ["b.html", B("b1")]]); const base = await shas({ "a.html": "v1", "b.html": "b1" });
  await gh.commit([["a.html", B("remote")], ["b.html", B("b1")]]);
  const c = G.makeClient("tok", gh.fetch); let ctx = await G.prepare(c, cfg, files({ "a.html": "local", "b.html": "b2" }), base);
  assert.deepStrictEqual(ctx.plan.conflicts, ["a.html"]); await G.execute(c, cfg, ctx);
  assert.strictEqual(text(gh, "a.html"), "remote"); assert.strictEqual(text(gh, "b.html"), "b2");
  ctx = await G.prepare(c, cfg, files({ "a.html": "local", "b.html": "b2" }), base); await G.execute(c, cfg, ctx, { overwrite: ["a.html"] }); assert.strictEqual(text(gh, "a.html"), "local");
});
t("гонка: ветка сдвинулась во время публикации — ничего не публикуется", async () => {
  const gh = await fakeGithub([["a.html", B("1")]]); const base = await shas({ "a.html": "1" }), c = G.makeClient("tok", gh.fetch);
  const ctx = await G.prepare(c, cfg, files({ "a.html": "2" }), base); await gh.commit([["a.html", B("кто-то другой")]]);
  await assert.rejects(G.execute(c, cfg, ctx), e => e.status === 422 && /Ничего не опубликовано/.test(e.message)); assert.strictEqual(text(gh, "a.html"), "кто-то другой");
});
t("подпапка: затрагиваются только файлы внутри неё", async () => {
  const gh = await fakeGithub([["docs/index.html", B("d1")], ["README.md", B("r")], ["docs/old.css", B("o")]]); const c = G.makeClient("tok", gh.fetch), cf = { ...cfg, dir: "docs" };
  const base = await shas({ "index.html": "d1", "old.css": "o" }), ctx = await G.prepare(c, cf, files({ "index.html": "d2" }), base);
  await G.execute(c, cf, ctx); assert.strictEqual(text(gh, "docs/index.html"), "d2"); assert(!gh.files().has("docs/old.css")); assert.strictEqual(text(gh, "README.md"), "r");
});
t("скачивание: новые и изменённые файлы, байты картинок целы, конфликты не трогаются", async () => {
  const bin = new Uint8Array(256).map((_, i) => i), gh = await fakeGithub([["i.html", B("1")], ["p.png", B("x")]]);
  const base = await shas({ "i.html": "1", "p.png": "x" }); await gh.commit([["i.html", B("2")], ["p.png", bin], ["new.css", B("n")]]);
  const c = G.makeClient("tok", gh.fetch), ctx = await G.prepare(c, cfg, files({ "i.html": "1", "p.png": "x" }), base), r = await G.pull(c, cfg, ctx, () => true);
  assert.deepStrictEqual(r.files.map(f => f.path).sort(), ["i.html", "new.css", "p.png"]); assert.deepStrictEqual([...r.files.find(f => f.path === "p.png").bytes], [...bin]);
  assert.strictEqual(r.newBase.get("i.html"), await G.gitBlobSha(B("2")));
});
t("ошибки доступа понятны, токен не светится в адресе", async () => {
  const gh = await fakeGithub([["a", B("1")]]);
  await assert.rejects(G.makeClient("плохой", gh.fetch).repo("o", "r"), /недействителен/); await assert.rejects(G.makeClient("tok", gh.fetch).repo("o", "нет"), /не найдены/);
  await assert.rejects(G.makeClient("tok", async () => ({ ok: false, status: 403, json: async () => ({ message: "API rate limit exceeded" }), headers: { get: () => "0" } })).repo("o", "r"), /лимит/);
  await assert.rejects(G.makeClient("tok", async () => ({ ok: false, status: 403, json: async () => ({ message: "Resource not accessible" }), headers: { get: () => null } })).repo("o", "r"), /Contents: Read and write/);
  await assert.rejects(G.makeClient("tok", async () => { throw new TypeError("fail"); }).repo("o", "r"), /Нет связи/);
  assert((await G.makeClient("tok", gh.fetch).repo("o", "r")).permissions.push); assert(gh.headers.every(h => h.Authorization === "Bearer tok" || h.Authorization === "Bearer плохой" || !h.Authorization));
});
t("разбор адреса репозитория и папки", () => {
  assert.deepStrictEqual(G.parseRepo("amoore-ru/amoore-ru.github.io"), { owner: "amoore-ru", repo: "amoore-ru.github.io" }); assert.deepStrictEqual(G.parseRepo("https://github.com/a/b.git"), { owner: "a", repo: "b" });
  assert.strictEqual(G.parseRepo("не репозиторий"), null); assert.strictEqual(G.parseRepo("a/../b"), null); assert.strictEqual(G.cleanDir("/docs/site/"), "docs/site"); assert.strictEqual(G.cleanDir(""), ""); assert.strictEqual(G.cleanDir("../x"), null);
});
(async () => { for (const [n, f] of tests) { try { await f(); console.log("OK  ", n); } catch (e) { fail++; console.log("FAIL", n, "-", e.message); } } console.log(fail ? fail + " упало" : "Все тесты GitHub-публикации прошли"); process.exit(fail ? 1 : 0); })();
