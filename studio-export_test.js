const assert = require("assert"), fs = require("fs"), cp = require("child_process");
const E = require("./studio-export.js"), B = require("./studio-blocks.js");
let fail = 0; const t = (n, f) => { try { f(); console.log("OK  ", n); } catch (e) { fail++; console.log("FAIL", n, "-", e.message); } };
const png = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000001e221bc330000000049454e44ae426082", "hex");
const block = (type, data) => ({ id: "b" + Math.random(), type, data: Object.assign(B.newBlock(type, "x").data, data) });
const project = (extra) => Object.assign({ id: "p", name: "Кафе «Уют»", settings: {}, pages: [
  { id: "1", title: "Главная", slug: "index", blocks: [block("hero", { title: "Привет", image: "i1", buttonUrl: "menu.html" }), block("buttons", { items: "Меню | menu.html\nУдалённая | gone.html\nСайт | https://a.ru" })] },
  { id: "2", title: "Меню", slug: "menu", blocks: [block("image", { image: "i1" }), block("gallery", { images: ["i1", "i404"] })] }] }, extra);
const imgs = [{ id: "i1", name: "Фото кафе.PNG", type: "image/png", bytes: new Uint8Array(png) }];

t("CRC32 совпадает с эталоном", () => assert.strictEqual(E.crc32(Buffer.from("123456789")), 0xCBF43926));
t("ZIP открывается внешними программами, имена и байты целы", () => {
  const files = [{ name: "index.html", data: Buffer.from("<h1>Привет</h1>") }, { name: "assets/images/фото.png", data: new Uint8Array(png) }, { name: "assets/пусто.txt", data: new Uint8Array(0) }];
  fs.writeFileSync("/tmp/t.zip", E.buildZip(files));
  cp.execSync("unzip -tq /tmp/t.zip", { stdio: "pipe" });
  const out = cp.execSync(`python3 -c "import zipfile;z=zipfile.ZipFile('/tmp/t.zip');print(z.testzip());print(sorted(z.namelist()));print(z.read('assets/images/фото.png')==open('/dev/stdin','rb').read() if 0 else len(z.read('assets/images/фото.png')))"`).toString();
  assert(out.startsWith("None")); assert(out.includes("assets/пусто.txt")); assert(out.trim().endsWith(String(png.length)));
});
t("сайт: страницы, стили, картинка один раз, относительные пути", () => {
  const r = E.buildSite(project(), imgs), names = r.files.map(f => f.name);
  assert.deepStrictEqual(names.filter(n => !n.startsWith("assets/images")), ["index.html", "menu.html", "assets/styles.css", "sitemap.xml", "robots.txt"]);
  assert.strictEqual(names.filter(n => n.startsWith("assets/images")).length, 1);
  const idx = Buffer.from(r.files[0].data).toString();
  assert(idx.includes('href="assets/styles.css"') && idx.includes("assets/images/foto-kafe.png") && !idx.includes("data:image") && !idx.includes("<script"));
});
t("замечания: потерянная картинка и ссылка на несуществующую страницу", () => {
  const w = E.buildSite(project(), imgs).warnings;
  assert.deepStrictEqual(w.missingImages, ["i404"]); assert.strictEqual(w.brokenLinks.length, 1); assert.strictEqual(w.brokenLinks[0].link, "gone.html");
});
t("нет страницы index: первая страница дублируется как index.html", () => {
  const p = project(); p.pages[0].slug = "home"; const names = E.buildSite(p, imgs).files.map(f => f.name);
  assert(names.includes("index.html") && names.includes("home.html"));
});
t("меню навигации включается настройкой", () => {
  const off = Buffer.from(E.buildSite(project(), imgs).files[0].data).toString();
  const on = Buffer.from(E.buildSite(project({ settings: { nav: true } }), imgs).files[1].data).toString();
  assert(!off.includes("site-nav")); assert(on.includes('class="site-nav"') && on.includes('href="menu.html" aria-current="page"') && on.includes('href="index.html"'));
});
t("имена картинок уникальны и безопасны", () => {
  const used = new Set(); const a = E.imageName({ name: "a b.jpg", type: "image/jpeg" }, used), b = E.imageName({ name: "a b.jpg", type: "image/jpeg" }, used);
  assert.strictEqual(a, "a-b.jpg"); assert.strictEqual(b, "a-b-2.jpg"); assert(!E.imageName({ name: "../../x.png", type: "image/png" }, new Set()).includes(".."));
});
t("предпросмотр сайта: все страницы, переключатель, без внешних запросов", () => {
  const d = E.siteDoc(project({ settings: { nav: true } }), id => "data:x"); assert(d.includes('data-page="index"') && d.includes('data-page="menu"') && d.includes("__missing") && !/https?:\/\/[^"' ]*\.(js|css)/.test(d));
});
t("ошибки: пустой сайт", () => assert.throws(() => E.buildSite({ name: "x", pages: [] }, [])));
console.log(fail ? fail + " упало" : "Все тесты экспорта прошли"); process.exit(fail ? 1 : 0);
