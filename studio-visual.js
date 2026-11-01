/* amoore Studio — визуальная правка готового сайта и редактор новостей (чистая логика, без DOM).
   annotate() размечает исходный HTML, applyText()/applyAttr() вносят правки точечно в нужное место файла. */
(function (root) {
  "use strict";
  const VOID = new Set("area base br col embed hr img input link meta param source track wbr".split(" "));
  const RAW = new Set(["script", "style", "textarea", "title"]);
  const SKIP = new Set(["head", "script", "style", "noscript", "template", "svg", "title", "textarea", "select", "option"]);
  const TEXT = new Set("h1 h2 h3 h4 h5 h6 p li span small b strong em i a button figcaption label td th dt dd blockquote div summary legend caption".split(" "));
  const escText = t => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  function parseHTML(src) {
    const re = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<!doctype[^>]*>|<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/gi;
    const els = [], stack = []; let m;
    while ((m = re.exec(src))) {
      if (!m[2]) continue;
      const tag = m[2].toLowerCase();
      if (m[1] === "/") { for (let i = stack.length - 1; i >= 0; i--) if (stack[i].tag === tag) { stack[i].closeStart = m.index; stack[i].closeEnd = m.index + m[0].length; stack.length = i; break; } continue; }
      const par = stack[stack.length - 1] || null;
      const el = { tag, tagStart: m.index, openEnd: m.index + m[0].length, attrs: m[3], attrsStart: m.index + 1 + m[2].length, closeStart: null, closeEnd: null, childEl: false, br: false, parent: par };
      if (par) { if (tag === "br") par.br = true; else par.childEl = true; }
      els.push(el);
      if (VOID.has(tag) || /\/\s*$/.test(m[3])) continue;
      if (RAW.has(tag)) { const rc = new RegExp("</" + tag + "\\s*>", "ig"); rc.lastIndex = re.lastIndex; const c = rc.exec(src); if (c) { el.closeStart = c.index; el.closeEnd = c.index + c[0].length; re.lastIndex = el.closeEnd; } else re.lastIndex = src.length; continue; }
      stack.push(el);
    }
    return els;
  }
  const skipped = el => { for (let e = el; e; e = e.parent) if (SKIP.has(e.tag)) return true; return false; };
  function attrRange(el, name) {
    const re = /([^\s"'>\/=]+)\s*=\s*("([^"]*)"|'([^']*)')/g; let m;
    while ((m = re.exec(el.attrs))) if (m[1].toLowerCase() === name) { const v = m[3] !== undefined ? m[3] : m[4], s = el.attrsStart + m.index + m[0].length - v.length - 1; return [s, s + v.length]; }
    return null;
  }
  function annotate(src) {
    const els = parseHTML(src), map = [], marks = []; let id = 0;
    for (const el of els) {
      if (skipped(el)) continue;
      let text = null;
      if (TEXT.has(el.tag) && el.closeStart !== null && !el.childEl) {
        const inner = src.slice(el.openEnd, el.closeStart);
        if (!/<!--|{{|<%/.test(inner) && inner.replace(/<br\s*\/?>/gi, " ").replace(/&[a-z#0-9]+;/gi, "x").trim()) text = [el.openEnd, el.closeStart];
      }
      const attrs = {}; if (el.tag === "a") { const r = attrRange(el, "href"); if (r) attrs.href = r; } if (el.tag === "img") { const r = attrRange(el, "src"); if (r) attrs.src = r; }
      if (!text && !Object.keys(attrs).length) continue;
      map.push({ id: ++id, tag: el.tag, br: el.br, text, attrs });
      marks.push([el.attrsStart, ` data-amoore-id="${id}"${text ? ' data-amoore-text="1"' : ""}`]);
    }
    let out = "", p = 0; for (const [pos, add] of marks) { out += src.slice(p, pos) + add; p = pos; } out += src.slice(p);
    return { html: out, map };
  }
  function shift(map, pos, delta, skip) { for (const e of map) { const rs = [e.text, ...Object.values(e.attrs)]; for (const r of rs) if (r && r !== skip && r[0] >= pos) { r[0] += delta; r[1] += delta; } } }
  function applyText(src, map, id, text) {
    const e = map.find(x => x.id === id); if (!e || !e.text) return null;
    const t = String(text).replace(/\r/g, "").trim(); if (!t) return null;
    const inner = e.br ? escText(t).replace(/\n/g, "<br>") : escText(t).replace(/\s*\n+\s*/g, " ");
    const [s, en] = e.text, delta = inner.length - (en - s);
    const out = src.slice(0, s) + inner + src.slice(en); shift(map, en, delta, e.text); e.text[1] = s + inner.length;
    return { src: out, map };
  }
  const rawAttr = (src, map, id, name) => { const e = map.find(x => x.id === id), r = e && e.attrs[name]; return r ? src.slice(r[0], r[1]) : null; };
  function applyAttr(src, map, id, name, value) {
    const e = map.find(x => x.id === id), r = e && e.attrs[name]; if (!r) return null;
    const q = src[r[0] - 1], v = String(value).replace(/[\r\n]+/g, " ").trim().split(q).join(q === '"' ? "&quot;" : "&#39;");
    const delta = v.length - (r[1] - r[0]), end = r[1];
    const out = src.slice(0, r[0]) + v + src.slice(r[1]); shift(map, end, delta, r); r[1] = r[0] + v.length;
    return { src: out, map };
  }

  // Скрипт, который Studio добавляет только в предпросмотр (в сам сайт он никогда не попадает).
  const EDIT_JS = '(function(){var st=document.createElement("style");st.textContent="[data-amoore-id]{cursor:pointer}[data-amoore-id]:hover{outline:2px dashed #c8a869;outline-offset:2px}[data-amoore-edit]{outline:2px solid #c8a869!important;outline-offset:2px;cursor:text}";document.head.appendChild(st);' +
    'var cur=null,orig="",cancel=false;function send(m){parent.postMessage(m,"*")}' +
    'function commit(){if(!cur)return;var el=cur;cur=null;el.removeAttribute("contenteditable");el.removeAttribute("data-amoore-edit");var t=el.innerText.replace(/\\u00a0/g," ");if(cancel){el.innerText=orig;cancel=false;return}if(t.trim()!==orig.trim())send({amooreText:{id:+el.getAttribute("data-amoore-id"),text:t}})}' +
    'function start(el){cur=el;orig=el.innerText;el.setAttribute("data-amoore-edit","");try{el.contentEditable="plaintext-only"}catch(e){el.contentEditable="true"}el.focus();var r=document.createRange();r.selectNodeContents(el);r.collapse(false);var s=getSelection();s.removeAllRanges();s.addRange(r);el.addEventListener("blur",commit,{once:true})}' +
    'document.addEventListener("click",function(e){var el=e.target.closest&&e.target.closest("[data-amoore-id]");if(!el)return;e.preventDefault();e.stopPropagation();if(cur===el)return;if(cur)commit();send({amooreSelect:{id:+el.getAttribute("data-amoore-id"),tag:el.tagName.toLowerCase()}});if(el.hasAttribute("data-amoore-text"))start(el)},true);' +
    'document.addEventListener("keydown",function(e){if(!cur)return;if(e.key==="Escape"){cancel=true;e.preventDefault();cur.blur()}else if(e.key==="Enter"&&!e.shiftKey&&cur.tagName!=="P"){e.preventDefault();cur.blur()}},true);' +
    'document.addEventListener("paste",function(e){if(!cur)return;e.preventDefault();document.execCommand("insertText",false,(e.clipboardData||window.clipboardData).getData("text/plain"))},true);' +
    'addEventListener("message",function(e){var d=e.data&&e.data.amooreSetSrc;if(!d)return;var el=document.querySelector(\'[data-amoore-id="\'+d.id+\'"]\');if(el)el.src=d.url})})();';

  /* ---------- новости: разбор и сборка news.js (без eval) ---------- */
  function parseNews(js) {
    const m = /var\s+NEWS\s*=\s*\[/.exec(js); if (!m) return null;
    const header = js.slice(0, m.index); let i = m.index + m[0].length;
    const ws = () => { for (;;) { while (/[\s,]/.test(js[i] || "x") && i < js.length) i++; if (js.startsWith("//", i)) { i = js.indexOf("\n", i); if (i < 0) i = js.length; } else if (js.startsWith("/*", i)) { const e = js.indexOf("*/", i); if (e < 0) return false; i = e + 2; } else return true; } };
    const str = () => { const q = js[i]; if (q !== '"' && q !== "'") return null; i++; let out = ""; while (i < js.length && js[i] !== q) { let c = js[i++]; if (c === "\\") { const n = js[i++]; if (n === "u") { out += String.fromCharCode(parseInt(js.substr(i, 4), 16)); i += 4; } else out += ({ n: "\n", t: "\t", r: "\r", "\\": "\\", "'": "'", '"': '"', "/": "/" })[n] ?? n; } else if (c === "\n") return null; else out += c; } if (js[i] !== q) return null; i++; return out; };
    const items = [];
    for (;;) {
      if (!ws()) return null; if (js[i] === "]") { i++; break; } if (js[i] !== "{") return null; i++; const it = {};
      for (;;) {
        if (!ws()) return null; if (js[i] === "}") { i++; break; }
        let key; if (js[i] === '"' || js[i] === "'") key = str(); else { const k = /^[A-Za-z_$][\w$]*/.exec(js.slice(i)); if (!k) return null; key = k[0]; i += key.length; }
        if (key === null || !ws() || js[i] !== ":") return null; i++; if (!ws()) return null;
        const v = str(); if (v === null) return null; it[key] = v;
      }
      items.push(it);
    }
    if (js.slice(i).replace(/[;\s]/g, "")) return null;
    return { header, items };
  }
  function buildNews(header, items) {
    const order = ["type", "date", "title", "text"];
    const body = items.map(it => "  {\n" + [...order, ...Object.keys(it).filter(k => !order.includes(k))].filter(k => it[k] !== undefined).map(k => `    ${k}: ${JSON.stringify(String(it[k]))}`).join(",\n") + "\n  }").join(",\n");
    return header + "var NEWS = [\n" + body + (items.length ? "\n" : "") + "];\n";
  }

  const api = { parseHTML, annotate, applyText, applyAttr, rawAttr, EDIT_JS, parseNews, buildNews, escText };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.StudioVisual = api;
})(typeof window !== "undefined" ? window : globalThis);
