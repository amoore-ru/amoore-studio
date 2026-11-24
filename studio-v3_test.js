// Тесты v3.0 для Студии: блоки «Таймер» и «Карта», sitemap.xml / robots.txt при экспорте ZIP. Запуск: node studio-v3_test.js
const assert = require("assert"), vm = require("vm");
const E = require("./studio-export.js"), B = require("./studio-blocks.js");
let fail = 0; const t = (n, f) => { try { f(); console.log("OK  ", n); } catch (e) { fail++; console.log("FAIL", n, "-", e.message); } };
const mk = (type, data) => ({ id: "b" + Math.random(), type, data: Object.assign(B.newBlock(type, "x").data, data) });
const proj = (settings, extraBlocks) => ({ id: "p", name: "Тест", settings: settings || {}, pages: [
  { id: "1", title: "Главная", slug: "index", blocks: [mk("hero", { title: "Привет" })].concat(extraBlocks || []) },
  { id: "2", title: "Контакты", slug: "kontakty", blocks: [mk("map", {})] }] });
const text = (r, name) => Buffer.from(r.files.find(f => f.name === name).data).toString("utf8");

// ---------- Карта ----------
t("карта: по координатам строится встраиваемая карта OpenStreetMap (без ключей)", () => {
  const h = B.blockHTML ? B.blockHTML(mk("map", { lat: "55.7539", lng: "37.6208" })) : B.pageHTML({ title: "x", blocks: [mk("map", { lat: "55.7539", lng: "37.6208" })] }, "s", () => "", {});
  assert(h.includes("openstreetmap.org/export/embed.html?bbox="), "нет OSM-iframe");
  assert(h.includes("marker=55.75390%2C37.62080"), "нет маркера");
  assert(h.includes("Открыть на карте") && h.includes("openstreetmap.org/?mlat=55.75390"));
});
t("карта: запятая как десятичный разделитель и ручная ссылка iframe имеет приоритет", () => {
  const a = B.pageHTML({ title: "x", blocks: [mk("map", { lat: "55,75", lng: "37,62" })] }, "s", () => "", {});
  assert(a.includes("marker=55.75000%2C37.62000"));
  const b = B.pageHTML({ title: "x", blocks: [mk("map", { embed: "https://yandex.ru/map-widget/v1/?um=abc", lat: "1", lng: "1" })] }, "s", () => "", {});
  assert(b.includes("yandex.ru/map-widget") && !b.includes("openstreetmap.org/export"));
});
t("карта: некорректные координаты не ломают страницу, показывается подсказка", () => {
  const h = B.pageHTML({ title: "x", blocks: [mk("map", { lat: "abc", lng: "999", embed: "" })] }, "s", () => "", {});
  assert(h.includes("Укажите координаты") && !h.includes("<iframe"));
});
t("карта: XSS в адресе/заголовке экранируется, javascript: в iframe отбрасывается", () => {
  const h = B.pageHTML({ title: "x", blocks: [mk("map", { title: "<img src=x onerror=alert(1)>", address: "<script>1</script>", embed: "javascript:alert(1)", lat: "10", lng: "10" })] }, "s", () => "", {});
  assert(!h.includes("<img src=x") && !h.includes("<script>1</script>") && !/src="javascript:/i.test(h));
});
t("карта: высота ограничена 200–800 px", () => {
  assert(B.pageHTML({ title: "x", blocks: [mk("map", { lat: "1", lng: "1", height: "99999" })] }, "s", () => "", {}).includes("height:800px"));
  assert(B.pageHTML({ title: "x", blocks: [mk("map", { lat: "1", lng: "1", height: "5" })] }, "s", () => "", {}).includes("height:200px"));
});

// ---------- Таймер ----------
function runCountdown(until, nowMs) {
  const h = B.pageHTML({ title: "x", blocks: [mk("countdown", { until, doneText: "Готово!" })] }, "s", () => "", {});
  const script = h.match(/<section class="b b-countdown"[\s\S]*?<script>([\s\S]*?)<\/script>/)[1];
  const mkEl = () => ({ children: [], hidden: false, firstChild: { textContent: "--" }, lastChild: { textContent: "" } });
  const units = [mkEl(), mkEl(), mkEl(), mkEl()], grid = { children: units, hidden: false }, done = { hidden: true };
  const root = { getAttribute: () => until, querySelector: (q) => q === "[data-countdown]" ? grid : done, closest: () => root };
  const timers = [];
  const sandbox = { document: { currentScript: { previousElementSibling: { closest: () => root } } }, Date: { parse: Date.parse, now: () => nowMs }, setInterval: (f, ms) => { timers.push(f); return timers.length; }, clearInterval: () => {}, String, Math, isNaN };
  vm.runInNewContext(script, sandbox);
  return { units: units.map(u => [u.firstChild.textContent, u.lastChild.textContent]), grid, done, timers };
}
t("таймер: показывает дни/часы/минуты/секунды с правильным склонением", () => {
  const r = runCountdown("2027-01-01T00:00", Date.parse("2026-12-30T22:58:55"));
  assert.deepStrictEqual(r.units.map(u => u[0]), ["1", "01", "01", "05"], JSON.stringify(r.units));
  assert.deepStrictEqual(r.units.map(u => u[1]), ["день", "час", "минута", "секунд"], JSON.stringify(r.units));
  assert(r.timers.length === 1, "таймер должен тикать");
});
t("таймер: склонения 2/5/11/21", () => {
  const r = runCountdown("2027-01-01T00:00", Date.parse("2026-12-10T21:52:51"));   // 21 д 02 ч 07 мин 09 с
  assert.deepStrictEqual(r.units.map(u => u[1]), ["день", "часа", "минут", "секунд"], JSON.stringify(r.units));
});
t("таймер: после даты показывается текст «после окончания», счётчик скрыт, интервал не создаётся", () => {
  const r = runCountdown("2020-01-01T00:00", Date.parse("2026-11-06T00:00"));
  assert(r.grid.hidden === true && r.done.hidden === false && r.timers.length === 0);
});
t("таймер: мусорная дата не ломает страницу (показывает финальный текст)", () => {
  const r = runCountdown("не дата", Date.parse("2026-11-06T00:00"));
  assert(r.grid.hidden === true && r.done.hidden === false);
});
t("таймер: поле даты — календарь datetime-local (не ручной ISO)", () => {
  const f = B.TYPES ? B.TYPES.countdown.fields : null;
  const src = require("fs").readFileSync(__dirname + "/studio-blocks.js", "utf8");
  assert(/\["until", "datetime"/.test(src));
  assert(require("fs").readFileSync(__dirname + "/studio-editor.js", "utf8").includes('type="datetime-local"'));
});

// ---------- sitemap.xml / robots.txt ----------
const fixed = new Date("2026-11-06T12:00:00Z");
t("sitemap: полные адреса из «Адреса сайта», главная = корень, lastmod и priority", () => {
  const s = E.seoFiles(["index.html", "kontakty.html"], "https://amoore.ru/studio", fixed);
  assert(s.sitemap.includes("<loc>https://amoore.ru/studio/</loc>") && s.sitemap.includes("<loc>https://amoore.ru/studio/kontakty.html</loc>"));
  assert(s.sitemap.includes("<lastmod>2026-11-06</lastmod>") && s.sitemap.includes("<priority>1.0</priority>") && s.sitemap.includes("<priority>0.8</priority>"));
  assert(!s.placeholder && !s.sitemap.includes("YOUR-DOMAIN"));
});
t("robots.txt: Allow и абсолютная ссылка на sitemap", () => {
  const s = E.seoFiles(["index.html"], "https://site.ru", fixed);
  assert.strictEqual(s.robots, "User-agent: *\nAllow: /\n\nSitemap: https://site.ru/sitemap.xml\n");
});
t("без адреса сайта: заглушка YOUR-DOMAIN + комментарий + предупреждение", () => {
  const r = E.buildSite(proj(), []);
  assert(r.warnings.sitemapPlaceholder === true);
  assert(text(r, "sitemap.xml").includes("YOUR-DOMAIN.example") && text(r, "sitemap.xml").includes("<!--"));
  assert(!/<loc>\.\//.test(text(r, "sitemap.xml")), "относительные адреса в sitemap недопустимы");
  assert(!text(r, "robots.txt").includes("Sitemap: ./"));
});
t("ZIP-экспорт автоматически содержит sitemap.xml и robots.txt с адресом сайта", () => {
  const r = E.buildSite(proj({ siteUrl: "https://cafe.example/menu?x=1#h" }), []);
  const names = r.files.map(f => f.name);
  assert(names.includes("sitemap.xml") && names.includes("robots.txt"));
  assert(text(r, "sitemap.xml").includes("<loc>https://cafe.example/menu/</loc>"), text(r, "sitemap.xml"));
  assert(text(r, "robots.txt").includes("Sitemap: https://cafe.example/menu/sitemap.xml"));
  assert(r.warnings.sitemapPlaceholder === false);
});
t("адрес сайта: javascript:/мусор отбрасывается, http допускается, query/hash убираются", () => {
  assert.strictEqual(E.normalizeSiteUrl("javascript:alert(1)"), "");
  assert.strictEqual(E.normalizeSiteUrl("не url"), "");
  assert.strictEqual(E.normalizeSiteUrl("http://a.ru/b?q=1#z"), "http://a.ru/b/");
});
t("sitemap: спецсимволы в именах страниц экранируются (валидный XML)", () => {
  const s = E.seoFiles(["a&b.html"], "https://x.ru/", fixed);
  assert(s.sitemap.includes("a&amp;b.html") || s.sitemap.includes("a%26b.html"));
  require("child_process").execSync("python3 -c \"import sys,xml.dom.minidom as m;m.parseString(sys.stdin.buffer.read())\"", { input: s.sitemap });
});
t("sitemap из реального проекта — валидный XML", () => {
  const r = E.buildSite(proj({ siteUrl: "https://x.ru" }), []);
  require("child_process").execSync("python3 -c \"import sys,xml.dom.minidom as m;m.parseString(sys.stdin.buffer.read())\"", { input: text(r, "sitemap.xml") });
});
t("версия экосистемы в core = 6.1.0", () => {
  const c = require("fs").readFileSync(__dirname + "/amoore-core.js", "utf8");
  assert(/AMOORE_VERSION(?: =|:) ?['"]6\.1\.0['"]/.test(c));
});
console.log(fail ? `\n${fail} FAILED` : "\nall ok"); process.exit(fail ? 1 : 0);
