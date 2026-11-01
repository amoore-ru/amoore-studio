const assert = require("assert");
const D = require("../studio-data.js");
const mem = (limit = Infinity) => { const m = new Map(); return { m, getItem: k => m.has(k) ? m.get(k) : null, setItem(k, v) { if ([...m].reduce((n, [, x]) => n + x.length, 0) + v.length > limit) throw new Error("quota"); m.set(k, String(v)); }, removeItem: k => m.delete(k) }; };
const tests = [];
const t = (n, f) => tests.push([n, f]);

t("миграция v2→v3 делает копию и добавляет поля", () => {
  const s = mem(); const raw = JSON.stringify([{ id: 1, name: "A", createdAt: "2026-01-01" }]);
  s.setItem(D.K.projects, raw);
  const r = D.migrate(s); assert(r.migrated);
  const p = JSON.parse(s.getItem(D.K.projects))[0];
  assert.strictEqual(p.schemaVersion, 3); assert.deepStrictEqual(p.pages, []);
  assert.strictEqual(JSON.parse(s.getItem(r.backupKey)).projects, raw);
});
t("повторная миграция ничего не делает", () => {
  const s = mem(); s.setItem(D.K.projects, "[]"); D.migrate(s); assert.strictEqual(D.migrate(s).migrated, false);
});
t("битые проекты уходят в карантин, а не удаляются", () => {
  const s = mem(); s.setItem(D.K.projects, JSON.stringify([{ id: 1, name: "ok" }, { id: 2 }, null, "x"]));
  const r = D.migrate(s); assert.strictEqual(r.quarantined, 3);
  assert.strictEqual(JSON.parse(s.getItem(D.K.quarantine))[0].items.length, 3);
});
t("повреждённый JSON: данные не тронуты, копия есть", () => {
  const s = mem(); s.setItem(D.K.projects, "{oops"); const r = D.migrate(s);
  assert(r.error); assert.strictEqual(s.getItem(D.K.projects), "{oops"); assert(s.getItem(r.backupKey));
});
t("нет места для копии: миграция отменяется, данные целы", () => {
  const raw = JSON.stringify([{ id: 1, name: "A" }]); const s = mem(raw.length + 5); s.setItem(D.K.projects, raw);
  const r = D.migrate(s); assert(r.error); assert.strictEqual(s.getItem(D.K.projects), raw);
});
t("история: лимит 20 и восстановление со снимком «до»", () => {
  const s = mem(); s.setItem(D.K.projects, JSON.stringify([{ id: 1, name: "v1" }]));
  const id = D.snapshot(s, "первый");
  for (let i = 0; i < 25; i++) D.snapshot(s, "x" + i);
  assert.strictEqual(JSON.parse(s.getItem(D.K.history)).length, 20);
  s.setItem(D.K.projects, JSON.stringify([{ id: 1, name: "v2" }]));
  const last = JSON.parse(s.getItem(D.K.history))[19].id;
  assert(D.restore(s, last).ok);
  assert.strictEqual(JSON.parse(s.getItem(D.K.history))[0].label, "Перед восстановлением");
  assert(!D.restore(s, "нет такого").ok);
});
t("резервная копия: проверка и защита от подделки", async () => {
  const b = await D.buildBackup({ projects: [{ id: 1, name: "A" }], workspace: "W", images: [{ id: "i", name: "a.png", type: "image/png", dataUrl: "data:image/png;base64,AAAA" }] });
  assert((await D.parseBackup(JSON.stringify(b))).ok);
  const bad = JSON.parse(JSON.stringify(b)); bad.projects[0].name = "Взломано";
  assert(!(await D.parseBackup(JSON.stringify(bad))).ok);
  assert(!(await D.parseBackup("не json")).ok);
  assert(!(await D.parseBackup(JSON.stringify({ format: "other" }))).ok);
  const future = JSON.parse(JSON.stringify(b)); future.schema = 99; assert(!(await D.parseBackup(JSON.stringify(future))).ok);
  const badImg = await D.buildBackup({ projects: [], images: [{ id: "i", name: "x", dataUrl: "javascript:alert(1)" }] });
  assert(!(await D.parseBackup(JSON.stringify(badImg))).ok);
});
t("импорт не перезаписывает существующие проекты", () => {
  const ex = [{ id: 1, name: "Мой" }], inc = [{ id: 1, name: "Чужой" }, { id: 2, name: "Новый" }];
  const r = D.planImport(ex, inc);
  assert.strictEqual(r.projects.length, 3); assert.strictEqual(r.projects[0].name, "Мой");
  assert.strictEqual(r.renamed, 1); assert(r.projects[1].name.endsWith("(импорт)")); assert.notStrictEqual(r.projects[1].id, 1);
  assert.strictEqual(new Set(r.projects.map(p => p.id)).size, 3);
});

(async () => { let fail = 0; for (const [n, f] of tests) { try { await f(); console.log("OK  ", n); } catch (e) { fail++; console.log("FAIL", n, "-", e.message); } } console.log(fail ? fail + " тест(ов) упало" : "Все " + tests.length + " тестов прошли"); process.exit(fail ? 1 : 0); })();
