/* amoore Studio 2.0 — v5.7.0: ✨ AI-копирайтер (Edge Function ai-copy → Groq), генерация OG-картинки и фона (Pollinations.ai). */
(function () {
  "use strict";
  const S = window.AmooreStudio; if (!S) return;
  const SB = window.AMOORE_SUPABASE_URL || "https://wogouiecoigzmxqccnsk.supabase.co";
  const KEY = window.AMOORE_SUPABASE_ANON || "sb_publishable_iGhPrxcxzUuop_bKdy-k7g_zWPzTT8Q";
  const $ = (s, r) => (r || document).querySelector(s);

  async function token() {
    const id = window.amooreID; if (!id || !id.sb) return null;
    const { data } = await id.sb.auth.getSession(); return data.session ? data.session.access_token : null;
  }
  async function ai(prompt) {
    const t = await token();
    if (!t) { window.amooreID && amooreID.openLogin("Для ✨ AI нужен вход: пришлём ссылку на почту."); throw new Error("Нужно войти"); }
    const r = await fetch(SB + "/functions/v1/ai-copy", { method: "POST", headers: { "Content-Type": "application/json", apikey: KEY, Authorization: "Bearer " + t }, body: JSON.stringify({ prompt }) });
    const d = await r.json().catch(() => ({}));
    if (r.status === 429) throw new Error("Слишком часто — подождите минуту");
    if (!r.ok || !d.text) throw new Error(r.status === 401 ? "Войдите заново" : "AI временно недоступен");
    return d.text;
  }
  const projectName = () => ($("#detail-title") && $("#detail-title").textContent.trim()) || "сайт";

  // --- кнопки «✨ Сгенерировать» у многострочных полей блоков
  function decorate() {
    document.querySelectorAll("textarea[data-f][data-b]:not([data-ai])").forEach(ta => {
      ta.dataset.ai = "1";
      const btn = document.createElement("button"); btn.type = "button"; btn.className = "secondary-button ai-gen"; btn.textContent = "✨ Сгенерировать"; btn.style.marginTop = "6px";
      btn.addEventListener("click", async () => {
        const b = ta.dataset.b, title = ($('input[data-f="title"][data-b="' + b + '"]') || {}).value || "";
        const label = (ta.closest("label") && ta.closest("label").childNodes[0].textContent || "").trim();
        const prompt = `Сайт: «${projectName()}». Блок: «${title || "без заголовка"}». Поле: «${label}». ` +
          (ta.value.trim() ? `Улучши и расширь этот черновик: ${ta.value.trim().slice(0, 600)}` : "Напиши текст для этого поля: 2–4 коротких предложения, без клише.") +
          " Если в названии поля указан формат (например «заголовок | текст»), соблюдай его строго, по одной записи на строку.";
        btn.disabled = true; const old = btn.textContent; btn.textContent = "Пишу…";
        try { ta.value = await ai(prompt); ta.dispatchEvent(new Event("input", { bubbles: true })); S.toast("Текст готов"); }
        catch (e) { S.toast(e.message); } finally { btn.disabled = false; btn.textContent = old; }
      });
      ta.insertAdjacentElement("afterend", btn);
    });
  }
  new MutationObserver(() => { clearTimeout(decorate.t); decorate.t = setTimeout(decorate, 120); }).observe(document.body, { childList: true, subtree: true });

  // --- Pollinations
  const poll = (p, w, h) => `https://image.pollinations.ai/prompt/${encodeURIComponent(p)}?width=${w}&height=${h}&nologo=true&seed=${Math.floor(Math.random() * 1e6)}`;
  document.addEventListener("click", async e => {
    if (e.target.id === "ed-og-gen") {
      const desc = ($("#ed-seo-desc") || {}).value || "", url = poll(`Minimal premium website cover, abstract gradient, deep blue and gold, theme: ${projectName()} ${desc}`.slice(0, 300), 1200, 630);
      const inp = $("#ed-og-image"), prev = $("#ed-og-prev"); inp.value = url; inp.dispatchEvent(new Event("input", { bubbles: true }));
      prev.hidden = false; prev.src = url; S.toast("OG-картинка подставлена");
    }
    if (e.target.id === "bg-gen") {
      const q = ($("#bg-prompt") || {}).value.trim() || "abstract soft gradient background"; e.target.disabled = true; const old = e.target.textContent; e.target.textContent = "Генерирую…";
      try {
        const res = await fetch(poll(q + ", website background, no text", 1600, 900)); if (!res.ok) throw 0;
        const blob = await res.blob(); await S.addMedia([new File([blob], "bg-" + Date.now() + ".jpg", { type: blob.type || "image/jpeg" })]);
      } catch (_) { S.toast("Не удалось получить картинку — попробуйте ещё раз"); }
      finally { e.target.disabled = false; e.target.textContent = old; }
    }
  });
  // панель «Сгенерировать фон» в разделе «Медиа»
  const media = $("#view-media");
  if (media && !$("#bg-gen")) {
    const box = document.createElement("div"); box.style.cssText = "display:flex;gap:8px;flex-wrap:wrap;margin:12px 0";
    box.innerHTML = '<input id="bg-prompt" type="text" maxlength="200" placeholder="Опишите фон: тёплый закат над морем" style="flex:1;min-width:200px;padding:10px;border-radius:12px;border:1px solid rgba(212,175,55,.25);background:rgba(255,255,255,.05);color:inherit;font-size:16px"><button type="button" class="secondary-button" id="bg-gen">✨ Сгенерировать фон</button>';
    const h = media.querySelector("h2,h1"); (h ? h.insertAdjacentElement("afterend", box) : media.prepend(box));
  }
  // счётчики длины SEO
  document.addEventListener("input", e => {
    if (e.target.id === "ed-seo-title") $("#ed-seo-title-n").textContent = e.target.value.length + "/70";
    if (e.target.id === "ed-seo-desc") $("#ed-seo-desc-n").textContent = e.target.value.length + "/160";
  });
  decorate();
})();

/* v5.3: «Настройки → Профиль» — единый профиль amoore ID (аватарка, ник, привязка Телеграма), как на сайте и в админке.
   Без входа показываем кнопку «Войти» (то же окно входа по 6-значному коду) и объясняем, зачем он нужен. */
(function () {
  var mounted = false;
  function guest(host) {
    host.textContent = "";
    var box = document.createElement("div"); box.className = "aid-guest";
    var p = document.createElement("p"); p.className = "muted";
    p.textContent = "Войдите в amoore ID, чтобы синхронизировать сайты и профиль между Студией, лендингом и админкой. Мы пришлём 6-значный код на почту — пароль не нужен.";
    var b = document.createElement("button"); b.type = "button"; b.className = "primary-button"; b.id = "studio-login-btn"; b.textContent = "Войти";
    b.addEventListener("click", function () { if (window.amooreID && amooreID.openLogin) amooreID.openLogin(); });
    box.appendChild(p); box.appendChild(b); host.appendChild(box);
  }
  function mount() {
    var host = document.getElementById("studio-profile-host"); if (!host) return;
    if (!window.amooreID) { guest(host); return; }
    try { amooreID.renderProfile(host, "profile").then(function (card) {
      if (!card) { mounted = false; guest(host); } else mounted = true; }).catch(function () { host.innerHTML = '<p class="muted">Профиль временно недоступен.</p>'; }); } catch (e) {}
  }
  document.addEventListener("click", function (e) {
    var t = e.target.closest && e.target.closest('[data-settings-tab="account"]'); if (t && !mounted) setTimeout(mount, 0);
  });
  // после входа/выхода перерисовываем профиль и сообщаем Студии
  document.addEventListener("amoore:login", function () { mounted = false; mount(); });
})();
