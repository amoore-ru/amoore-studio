const assert = require("assert"), fs = require("fs"), cp = require("child_process");
const SITE = require("./studio-site.js"), X = require("./studio-export.js");
let fail = 0; const tests = []; const t = (n, f) => tests.push([n, f]);
let n = 0; const uid = () => "id" + ++n;
const bytes = s => new TextEncoder().encode(s);
const FIXTURES = require("path").join(__dirname, "tests", "fixtures");
const zipBytes = () => new Uint8Array(fs.readFileSync(require("path").join(FIXTURES, "amoore-site-split.zip")));

t("ZIP со сжатием читается, байты картинок целы", async () => {
  const e = await SITE.readZip(zipBytes()); const names = e.map(x => x.path).sort();
  assert(names.includes("index.html") && names.includes("style.css") && names.includes("images/qr-code.webp"));
  const py = cp.execFileSync("python3", ["-c", "import zipfile,sys;print(len(zipfile.ZipFile(sys.argv[1]).read('images/qr-code.webp')))", require("path").join(FIXTURES, "amoore-site-split.zip")]).toString().trim();
  assert.strictEqual(e.find(x => x.path === "images/qr-code.webp").bytes.length, +py);
});
t("наш собственный ZIP (без сжатия) тоже читается", async () => {
  const z = X.buildZip([{ name: "index.html", data: bytes("<h1>Привет</h1>") }, { name: "папка/файл.css", data: bytes("a{}") }]);
  const e = await SITE.readZip(z); assert.strictEqual(new TextDecoder().decode(e[0].bytes), "<h1>Привет</h1>"); assert.strictEqual(e[1].path, "папка/файл.css");
});
t("ZIP-бомба: размер в заголовке занижен — импорт отклоняется", async () => {
  cp.execSync(`python3 - <<'PY'
import zipfile,struct
z=zipfile.ZipFile('/tmp/bomb.zip','w',zipfile.ZIP_DEFLATED); z.writestr('index.html','0'*5_000_000); z.close()
d=bytearray(open('/tmp/bomb.zip','rb').read()); i=d.rfind(b'PK\\x01\\x02'); struct.pack_into('<I',d,i+24,100); open('/tmp/bomb.zip','wb').write(d)
PY`);
  await assert.rejects(SITE.readZip(new Uint8Array(fs.readFileSync("/tmp/bomb.zip"))), /слишком большой/);
});
t("мусор вместо ZIP и защита паролем", async () => {
  await assert.rejects(SITE.readZip(bytes("это не архив")), /не ZIP/);
  cp.execSync(`python3 -c "import zipfile;z=zipfile.ZipFile('/tmp/e.zip','w');z.writestr('a','b');z.close();d=bytearray(open('/tmp/e.zip','rb').read());i=d.rfind(b'PK\\x01\\x02');d[i+8]|=1;open('/tmp/e.zip','wb').write(d)"`);
  await assert.rejects(SITE.readZip(new Uint8Array(fs.readFileSync("/tmp/e.zip"))), /паролем/);
});
t("пути: небезопасные и служебные отбрасываются, общая папка снимается", () => {
  const r = SITE.normalize([{ path: "../evil.html", bytes: bytes("x") }, { path: "site/index.html", bytes: bytes("x") }, { path: "site/.DS_Store", bytes: bytes("x") }, { path: "__MACOSX/site/._a", bytes: bytes("x") }, { path: "site/a/b.css", bytes: bytes("x") }]);
  assert.deepStrictEqual(r.list.map(e => e.path).sort(), ["a/b.css", "index.html"]); assert(r.skipped.length >= 1);
  assert.strictEqual(SITE.normalize([{ path: "/abs/x.css", bytes: bytes("x") }, { path: "y.css", bytes: bytes("x") }]).list[0].path, "abs/x.css");
});
t("проект из нашего сайта: файлы, картинки, название", async () => {
  const r = SITE.buildProject(await SITE.readZip(zipBytes()), uid, 0);
  assert.strictEqual(r.project.kind, "site"); assert.deepStrictEqual(Object.keys(r.project.site.files).sort(), ["index.html", "news.js", "style.css"]);
  assert.strictEqual(r.assets.length, 10); assert(r.project.name.startsWith("amoore")); assert.strictEqual(r.skipped.length, 0);
  assert(!JSON.stringify(r.project).includes("base64"));
});
t("нет index.html — понятная ошибка; неподдерживаемые файлы пропускаются", () => {
  assert.throws(() => SITE.buildProject([{ path: "about.html", bytes: bytes("x") }], uid), /index\.html/);
  const r = SITE.buildProject([{ path: "index.html", bytes: bytes("<title>T</title>") }, { path: "run.exe", bytes: bytes("x") }, { path: "A.png", bytes: bytes("x") }, { path: "a.PNG", bytes: bytes("y") }], uid);
  assert.strictEqual(r.skipped.length, 2);
});
t("предпросмотр: стили, скрипты и картинки подставлены внутрь", async () => {
  const r = SITE.buildProject(await SITE.readZip(zipBytes()), uid, 0), urls = new Map(r.assets.map(a => [a.path, "data:image/x;base64,QQ=="]));
  const d = SITE.previewDoc(r.project.site.files, urls, "index.html");
  assert(!d.includes('href="style.css"') && d.includes("<style>") && d.includes('--bg:')); assert(!d.includes('src="news.js"') && d.includes("var NEWS"));
  assert(!d.includes("images/") && d.includes("data:image/x;base64,QQ==")); assert(d.includes("amooreNav"));
});
t("предпросмотр: чужая строка с </script> не ломает документ", () => {
  const d = SITE.previewDoc({ "index.html": '<body><script src="a.js"></script></body>', "a.js": 'var x="</script><b>";' }, new Map(), "index.html");
  assert(!d.includes('"</script><b>"') && d.includes("<\\/script>"));
});
t("resolve: относительные пути и внешние ссылки", () => {
  assert.strictEqual(SITE.resolve("index.html", "images/a.png?v=1"), "images/a.png"); assert.strictEqual(SITE.resolve("css/s.css", "../images/a.png"), "images/a.png");
  assert.strictEqual(SITE.resolve("index.html", "https://x.ru/a.png"), null); assert.strictEqual(SITE.resolve("index.html", "#top"), null);
});
(async () => { for (const [name, f] of tests) { try { await f(); console.log("OK  ", name); } catch (e) { fail++; console.log("FAIL", name, "-", e.message); } } console.log(fail ? fail + " упало" : "Все тесты импорта прошли"); process.exit(fail ? 1 : 0); })();
