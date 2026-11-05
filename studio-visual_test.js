const assert = require("assert"), fs = require("fs"); const V = require("./studio-visual.js");
let fail = 0; const t = (n, f) => { try { f(); console.log("OK  ", n); } catch (e) { fail++; console.log("FAIL", n, "-", e.message); } };
const FIXTURES = require("path").join(__dirname, "tests", "fixtures");
const real = fs.readFileSync(require("path").join(FIXTURES, "index.html"), "utf8"), realNews = fs.readFileSync(require("path").join(FIXTURES, "news.js"), "utf8");
const doc = '<!doctype html><html><head><title>T</title><style>p{color:red}</style></head><body><h1 class="x">Привет, &amp; мир</h1><p>Строка<br>вторая</p><a href="a.html" id="l">Ссылка</a><a href=\'b.html\'><img src="images/p.png" alt=""></a><script>var s="<h2>не трогать</h2>";</script><div><span>вложенный</span> текст</div><button id="t"></button></body></html>';

t("разметка: найдены текст, ссылки и картинки; script/style/head пропущены", () => {
  const a = V.annotate(doc), tags = a.map.map(m => m.tag);
  assert.deepStrictEqual(tags, ["h1", "p", "a", "a", "img", "span"]); assert(!a.html.includes('<title data-amoore') && !a.html.includes('<style data-amoore') && a.html.includes('<h1 data-amoore-id="1" data-amoore-text="1" class="x">'));
  assert(a.html.includes('<img data-amoore-id="5" src="images/p.png"') && !a.html.includes('<button data-amoore') && !a.html.includes("не трогать</h2>\" data"));
});
t("правка текста: меняется только нужное место, остальной файл байт в байт", () => {
  const a = V.annotate(doc), r = V.applyText(doc, a.map, 1, "Новый <заголовок> & ещё");
  assert.strictEqual(r.src, doc.replace("Привет, &amp; мир", "Новый &lt;заголовок&gt; &amp; ещё"));
});
t("после правки соседние элементы находятся по сдвинутым позициям", () => {
  const a = V.annotate(doc); let src = doc, map = a.map;
  ({ src, map } = V.applyText(src, map, 1, "Очень длинный новый заголовок для проверки сдвига"));
  ({ src, map } = V.applyText(src, map, 2, "Первая\nВторая")); assert(src.includes("<p>Первая<br>Вторая</p>"));
  ({ src, map } = V.applyAttr(src, map, 3, "href", "новая.html")); ({ src, map } = V.applyText(src, map, 3, "Новая ссылка"));
  ({ src, map } = V.applyAttr(src, map, 5, "src", 'images/"q".png'));
  assert(src.includes('<a href="новая.html" id="l">Новая ссылка</a>') && src.includes('src="images/&quot;q&quot;.png"') && src.includes("<span>вложенный</span> текст"));
  assert.strictEqual(V.rawAttr(src, map, 4, "href"), "b.html"); // атрибут в одинарных кавычках после нескольких правок
  const again = V.annotate(src); assert.strictEqual(again.map.length, a.map.length); // разметка исправленного файла всё ещё корректна
});
t("пустой текст и нечего править — отказ без изменения файла", () => { const a = V.annotate(doc); assert.strictEqual(V.applyText(doc, a.map, 1, "   "), null); assert.strictEqual(V.applyText(doc, a.map, 5, "x"), null); assert.strictEqual(V.applyAttr(doc, a.map, 1, "href", "x"), null); });
t("реальный сайт: размечается без потерь, правка заголовка трогает только его", () => {
  const a = V.annotate(real); assert(a.map.length > 15, "найдено " + a.map.length); assert(a.html.replace(/ data-amoore-id="\d+"( data-amoore-text="1")?/g, "") === real, "разметка изменила исходник");
  const h1 = a.map.find(m => m.tag === "h1"); assert.strictEqual(real.slice(...h1.text), "amoore");
  const r = V.applyText(real, a.map, h1.id, "amoore studio"); assert.strictEqual(r.src, real.replace("<h1>amoore</h1>", "<h1>amoore studio</h1>"));
  const link = a.map.find(m => m.tag === "a" && real.slice(...m.attrs.href).includes("t.me/asoave_bot")); assert(link);
  assert(!a.map.some(m => m.tag === "button" && m.text), "кнопка темы без текста не должна быть редактируемой");
});
t("новости: настоящий news.js разбирается и собирается обратно без потерь", () => {
  const n = V.parseNews(realNews); assert.strictEqual(n.items.length, 3); assert.strictEqual(n.items[2].date, "30.10.2026"); assert(n.header.includes("ЗДЕСЬ МОЖНО САМОМУ"));
  const out = V.buildNews(n.header, n.items); assert.deepStrictEqual(V.parseNews(out).items, n.items);
});
t("новости: кавычки, слэши, юникод, скобки внутри текста", () => {
  const items = [{ type: "news", date: "", title: 'Он сказал: "привет" и \\ слэш', text: "{фигурные} [квадратные]\nвторая строка\t😀 \u2028" }];
  const out = V.buildNews("// заголовок\n", items); assert.deepStrictEqual(V.parseNews(out).items, items);
});
t("новости: чужой формат не принимается", () => {
  assert.strictEqual(V.parseNews("var NEWS = [ {a: 1} ];"), null); assert.strictEqual(V.parseNews("var NEWS = [ {a: foo()} ];"), null);
  assert.strictEqual(V.parseNews("var X = 1;"), null); assert.strictEqual(V.parseNews('var NEWS = [ {a:"b"} ]; alert(1);'), null);
  assert.deepStrictEqual(V.parseNews("var NEWS = [];").items, []);
});
console.log(fail ? fail + " упало" : "Все тесты визуальной правки прошли"); process.exit(fail ? 1 : 0);
