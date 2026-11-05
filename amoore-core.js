/**
 * amoore-core.js  v7.0 — Smart Toggles
 *
 * window.AMOORE_SITE_ID / AMOORE_SUPABASE_URL / AMOORE_SUPABASE_ANON
 * window.AMOORE_NEWS_SELECTOR
 * window.amooreRedrawNews  (опционально) — функция перерисовки новостей на странице;
 *   core кладёт данные в window.NEWS и вызывает её. Без неё — рисует сам.
 *
 * v7: глобальный баннер (banner_active/banner_text), скрытие #chat (demo_chat_active),
 *     новости с display_date (ДД.ММ.ГГГГ), live-обновление через Supabase Realtime.
 * God Mode: ?god=TOKEN  (cross-domain via localStorage)
 */
(function () {
  'use strict';

  var SITE_ID  = window.AMOORE_SITE_ID   || 'landing';
  var SB_URL   = window.AMOORE_SUPABASE_URL  || 'https://wogouiecoigzmxqccnsk.supabase.co';
  var SB_ANON  = window.AMOORE_SUPABASE_ANON || 'sb_publishable_iGhPrxcxzUuop_bKdy-k7g_zWPzTT8Q';
  var AUTH_KEY = 'amoore_dev_auth';
  var NEWS_SEL = window.AMOORE_NEWS_SELECTOR || '#news-list, .news-list, [data-amoore-news]';

  // ---------- 5. God Mode domain trap: ?god=TOKEN ----------
  (function captureGodToken() {
    try {
      var params = new URLSearchParams(window.location.search);
      var godToken = params.get('god');
      if (!godToken) return;
      var existing = null;
      try {
        existing = JSON.parse(
          sessionStorage.getItem(AUTH_KEY) ||
          localStorage.getItem(AUTH_KEY) ||
          'null'
        );
      } catch (e) {}
      var session = (existing && existing.access_token) ? existing : {
        admin_id: 'god-mode',
        nickname: 'God'
      };
      session.access_token = godToken;
      session.expires_at = Date.now() + 6 * 60 * 60 * 1000;
      try { sessionStorage.setItem(AUTH_KEY, JSON.stringify(session)); } catch (e) {}
      try { localStorage.setItem(AUTH_KEY, JSON.stringify(session)); } catch (e) {}
      params.delete('god');
      var clean = window.location.pathname +
        (params.toString() ? '?' + params.toString() : '') +
        window.location.hash;
      window.history.replaceState(null, '', clean);
      window.location.reload();
    } catch (e) {}
  })();

  function hasAdminSession() {
    try {
      var raw = sessionStorage.getItem(AUTH_KEY) || localStorage.getItem(AUTH_KEY);
      if (!raw) return false;
      var data = JSON.parse(raw);
      if (!data || !data.access_token) return false;
      if (data.expires_at && Date.now() > data.expires_at) return false;
      return true;
    } catch (e) { return false; }
  }

  function injectStyles(css) {
    var style = document.createElement('style');
    style.setAttribute('data-amoore-core', '1');
    style.textContent = css;
    document.head.appendChild(style);
  }

  function injectStyleOnce(id, css) {
    if (document.getElementById(id)) return;
    var style = document.createElement('style');
    style.id = id;
    style.setAttribute('data-amoore-core', '1');
    style.textContent = css;
    document.head.appendChild(style);
  }

  function createEl(tag, className, html) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (html !== undefined) el.innerHTML = html;
    return el;
  }

  function getClient() {
    if (!window.supabase || !window.supabase.createClient) return null;
    return window.supabase.createClient(SB_URL, SB_ANON);
  }

  // Shared lock CSS — iOS / Telegram WebView (no body position:fixed)
  var LOCK_BASE_CSS = [
    'html.amoore-locked,body.amoore-locked{',
    'overflow:hidden!important;',
    'height:100%!important;',
    'height:100dvh!important;',
    'width:100%!important;',
    'overscroll-behavior:none!important;',
    'touch-action:none!important;',
    '-webkit-overflow-scrolling:auto!important;',
    'transform:none!important;',
    'perspective:none!important;',
    '}',
    '.amoore-lock-screen{',
    'position:fixed!important;',
    'top:0!important;',
    'left:0!important;',
    'right:0!important;',
    'bottom:0!important;',
    'width:100vw!important;',
    'width:100%!important;',
    'height:100vh!important;',
    'height:100dvh!important;',
    'min-height:100vh!important;',
    'min-height:100dvh!important;',
    'max-height:100dvh!important;',
    'z-index:2147483647!important;',
    'display:flex!important;',
    'align-items:center!important;',
    'justify-content:center!important;',
    'margin:0!important;',
    'padding:0!important;',
    'overflow:hidden!important;',
    'overscroll-behavior:none!important;',
    'touch-action:none!important;',
    '-webkit-user-select:none!important;',
    'user-select:none!important;',
    'box-sizing:border-box!important;',
    'font-family:Manrope,system-ui,-apple-system,sans-serif!important;',
    'background:#070b16!important;',
    '}'
  ].join('');

  var OVERLAYS = {
    maintenance: {
      css: LOCK_BASE_CSS + [
        '.amoore-lock-screen{',
        'background:#070b16!important;',
        'background-image:radial-gradient(ellipse at 50% 30%,rgba(212,175,55,0.14),transparent 60%)!important;',
        'color:#e8ecf4!important;',
        '}',
        '.amoore-lock-card{text-align:center;padding:48px 32px;max-width:420px;margin:16px;',
        'background:rgba(16,24,48,0.92);backdrop-filter:blur(24px);-webkit-backdrop-filter:blur(24px);',
        'border:1px solid rgba(212,175,55,0.28);border-radius:20px;box-shadow:0 12px 48px rgba(0,0,0,.55)}',
        '.amoore-lock-icon{font-size:48px;margin-bottom:20px;line-height:1}',
        '.amoore-lock-title{font-size:22px;font-weight:700;margin-bottom:12px;letter-spacing:-0.02em}',
        '.amoore-lock-text{font-size:15px;color:#8b95a8;line-height:1.55}'
      ].join(''),
      html: '<div class="amoore-lock-card"><div class="amoore-lock-icon">⚙️</div><div class="amoore-lock-title">Технические работы</div><div class="amoore-lock-text">Мы проводим технические работы.<br>Скоро вернёмся.</div></div>'
    },
    crash: {
      css: LOCK_BASE_CSS + [
        '.amoore-lock-screen{background:#0a0a0c!important;color:#f0f0f0!important}',
        '.amoore-lock-screen::before{content:"";position:absolute;inset:0;background:repeating-linear-gradient(0deg,transparent,transparent 2px,rgba(255,0,0,.03) 2px,rgba(255,0,0,.03) 4px);pointer-events:none;animation:amoore-scan 4s linear infinite}',
        '@keyframes amoore-scan{to{transform:translateY(40px)}}',
        '.amoore-lock-card{text-align:center;padding:48px 32px;max-width:420px;margin:16px;position:relative;z-index:1}',
        '.amoore-glitch{font-size:24px;font-weight:800;margin-bottom:16px;animation:amoore-glitch 2.5s infinite}',
        '@keyframes amoore-glitch{0%,90%,100%{text-shadow:none}92%{text-shadow:2px 0 #ff0040,-2px 0 #00e5ff}94%{text-shadow:-2px 0 #ff0040,2px 0 #00e5ff}}',
        '.amoore-lock-text{font-size:15px;color:#a0a0a8;line-height:1.55}'
      ].join(''),
      html: '<div class="amoore-lock-card"><div class="amoore-glitch">САЙТ УПАЛ</div><div class="amoore-lock-text">Мы уже чиним.<br>Пожалуйста, подождите.</div></div>'
    },
    private: {
      css: LOCK_BASE_CSS + [
        '.amoore-lock-screen{background:#000!important;color:#fff!important}',
        '.amoore-lock-card{text-align:center;padding:48px 32px;max-width:380px;margin:16px;border:1px solid #333;border-radius:4px}',
        '.amoore-lock-icon{font-size:40px;margin-bottom:20px;opacity:.75;line-height:1}',
        '.amoore-lock-title{font-size:18px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;margin-bottom:10px}',
        '.amoore-lock-text{font-size:13px;color:#888;letter-spacing:.04em}'
      ].join(''),
      html: '<div class="amoore-lock-card"><div class="amoore-lock-icon">🔒</div><div class="amoore-lock-title">Доступ ограничен</div><div class="amoore-lock-text">Private access only</div></div>'
    }
  };

  function preventScroll(e) {
    e.preventDefault();
  }

  function lockBodyScroll() {
    try {
      document.documentElement.classList.add('amoore-locked');
      document.body.classList.add('amoore-locked');
      // Только overflow/height — без position:fixed и top:-scrollY (ломает iOS WebView)
      document.documentElement.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';
      document.body.style.height = '100dvh';
      document.documentElement.style.height = '100dvh';
    } catch (e) {}
  }

  function unlockBodyScroll() {
    try {
      document.documentElement.classList.remove('amoore-locked');
      document.body.classList.remove('amoore-locked');
      document.documentElement.style.overflow = '';
      document.body.style.overflow = '';
      document.body.style.height = '';
      document.documentElement.style.height = '';
      if (window.__amoore_lock_scroll) {
        document.removeEventListener('touchmove', window.__amoore_lock_scroll, { passive: false });
        document.removeEventListener('touchstart', window.__amoore_lock_scroll, { passive: false });
        window.__amoore_lock_scroll = null;
      }
    } catch (e) {}
  }

  // ---------- 1. Lock screens (iOS / Telegram WebView) ----------
  function showLock(type) {
    var o = OVERLAYS[type] || OVERLAYS.maintenance;
    injectStyles(o.css);
    lockBodyScroll();

    // Жёсткая блокировка жестов на всём document (анти-резиновый скролл)
    window.__amoore_lock_scroll = preventScroll;
    document.addEventListener('touchmove', preventScroll, { passive: false });
    document.addEventListener('touchstart', preventScroll, { passive: false });

    var screen = createEl('div', 'amoore-lock-screen', o.html);
    screen.setAttribute('role', 'dialog');
    screen.setAttribute('aria-modal', 'true');
    // На случай если document-слушатель не сработает в части WebView
    screen.addEventListener('touchmove', preventScroll, { passive: false });
    screen.addEventListener('wheel', preventScroll, { passive: false });

    // В самый конец body, поверх всего
    document.body.appendChild(screen);
  }

  // ---------- 2. God Bar: relative + prepend ----------
  function renderGodBar(siteId) {
    injectStyles([
      '.amoore-god-bar{',
      'position:relative!important;',
      'display:flex;align-items:center;justify-content:space-between;',
      'gap:12px;flex-wrap:wrap;',
      'padding:10px 16px;',
      'padding-top:calc(10px + env(safe-area-inset-top,0px));',
      'background:linear-gradient(90deg,#1a1508,#2a220c);',
      'border-bottom:1px solid #d4af37;',
      'font-family:Manrope,system-ui,sans-serif;font-size:13px;color:#e8c96a;',
      'width:100%;box-sizing:border-box;z-index:999998;',
      '}',
      '.amoore-god-btn{padding:8px 14px;min-height:40px;background:#d4af37;color:#0a0e18;border:none;',
      'border-radius:8px;font-family:inherit;font-size:12px;font-weight:700;cursor:pointer}',
      '.amoore-god-btn:active{transform:scale(0.97)}'
    ].join(''));

    var bar = createEl('div', 'amoore-god-bar',
      '<span><strong>Режим Админа:</strong> Сайт закрыт для всех</span>' +
      '<button class="amoore-god-btn" type="button">Открыть</button>');

    bar.querySelector('.amoore-god-btn').addEventListener('click', function () {
      var client = getClient();
      if (!client) return;
      client.from('ecosystem_sites').update({ status: 'open' }).eq('id', siteId)
        .then(function () { location.reload(); });
    });

    // prepend — сдвигает весь контент вниз, не перекрывает шапку
    document.body.prepend(bar);
  }

  // ---------- Site config (одним запросом: status + banner + chat) ----------
  // select('*') — чтобы скрипт не ломался, если SQL-миграция v7 ещё не выполнена.
  var siteCfg = null;

  async function fetchSiteConfig(client) {
    try {
      var res = await client.from('ecosystem_sites').select('*').eq('id', SITE_ID).single();
      if (res.error || !res.data) return null;
      return res.data;
    } catch (e) { return null; }
  }

  function checkStatus(cfg) {
    if (!cfg || cfg.status === 'open') return;
    if (hasAdminSession()) renderGodBar(SITE_ID);
    else showLock(cfg.overlay_type || 'maintenance');
  }

  // ---------- Global banner (Liquid Glass, gold) ----------
  var BANNER_CSS = [
    '.amoore-banner{position:relative;z-index:59;display:flex;align-items:center;justify-content:center;gap:10px;',
    'box-sizing:border-box;margin:8px max(12px,env(safe-area-inset-right,0px)) 0 max(12px,env(safe-area-inset-left,0px));',
    'padding:11px 18px;border-radius:16px;text-align:center;overflow:hidden;',
    'font-family:Manrope,system-ui,-apple-system,sans-serif;font-size:13px;font-weight:600;line-height:1.45;letter-spacing:.01em;',
    'color:#f6e7b0;',
    'background:linear-gradient(135deg,rgba(212,175,55,.30),rgba(232,201,106,.12) 50%,rgba(212,175,55,.24));',
    'backdrop-filter:blur(18px) saturate(1.6);-webkit-backdrop-filter:blur(18px) saturate(1.6);',
    'border:1px solid rgba(232,201,106,.48);',
    'box-shadow:inset 0 1px 0 rgba(255,255,255,.35),inset 0 -1px 0 rgba(212,175,55,.22),0 8px 28px rgba(0,0,0,.28)}',
    '.amoore-banner::before{content:"";position:absolute;inset:0;pointer-events:none;',
    'background:linear-gradient(100deg,transparent 30%,rgba(255,255,255,.20) 50%,transparent 70%);',
    'transform:translateX(-100%);animation:amoore-banner-shine 7s ease-in-out infinite}',
    '@keyframes amoore-banner-shine{0%,60%{transform:translateX(-100%)}100%{transform:translateX(100%)}}',
    '.amoore-banner-dot{flex:0 0 auto;width:8px;height:8px;border-radius:50%;background:#e8c96a;',
    'box-shadow:0 0 10px rgba(232,201,106,.9)}',
    '.amoore-banner-text{position:relative;min-width:0;overflow-wrap:anywhere}',
    'html[data-theme="light"] .amoore-banner{color:#5a4207;border-color:rgba(184,148,42,.55);',
    'background:linear-gradient(135deg,rgba(212,175,55,.38),rgba(255,236,170,.28) 50%,rgba(212,175,55,.32));',
    'box-shadow:inset 0 1px 0 rgba(255,255,255,.6),0 6px 20px rgba(120,90,10,.18)}',
    '@media (prefers-color-scheme:light){html:not([data-theme="dark"]) .amoore-banner{color:#5a4207;border-color:rgba(184,148,42,.55)}}',
    '@media (prefers-reduced-motion:reduce){.amoore-banner::before{animation:none}}'
  ].join('');

  function renderBanner(cfg) {
    var el = document.getElementById('amoore-banner');
    var text = (cfg && cfg.banner_active === true && cfg.banner_text) ? String(cfg.banner_text).trim() : '';
    if (!text) { if (el) el.parentNode.removeChild(el); return; }

    injectStyleOnce('amoore-banner-css', BANNER_CSS);
    if (!el) {
      el = createEl('div', 'amoore-banner',
        '<span class="amoore-banner-dot" aria-hidden="true"></span><span class="amoore-banner-text"></span>');
      el.id = 'amoore-banner';
      el.setAttribute('role', 'status');
      // под шапкой; если шапки нет — самым первым элементом страницы
      var header = document.querySelector('[data-amoore-header], header.topbar, body > header, header, .topbar');
      if (header && header.parentNode) header.parentNode.insertBefore(el, header.nextSibling);
      else document.body.insertBefore(el, document.body.firstChild);
    }
    el.querySelector('.amoore-banner-text').textContent = text;   // textContent — без XSS
  }

  // ---------- Demo chat visibility ----------
  // Скрываем ТОЛЬКО при строгом false: null/undefined (нет колонки) = не трогаем.
  function applyChatVisibility(cfg) {
    injectStyleOnce('amoore-chat-css', '.amoore-chat-hidden{display:none!important}');
    var hide = !!cfg && cfg.demo_chat_active === false;
    document.querySelectorAll('#chat, [data-amoore-chat], a[href="#chat"]').forEach(function (el) {
      el.classList.toggle('amoore-chat-hidden', hide);
    });
  }

  function applySiteConfig(cfg) {
    renderBanner(cfg);
    applyChatVisibility(cfg);
  }

  async function trackVisit(client) {
    try { await client.from('site_visits').insert({ site_id: SITE_ID }); } catch (e) {}
  }

  async function applyFlags(client) {
    try {
      var res = await client.from('feature_flags').select('key, is_enabled');
      if (res.error || !res.data) return;
      res.data.forEach(function (f) {
        if (f.is_enabled) document.body.classList.add('flag-' + f.key);
        else document.body.classList.remove('flag-' + f.key);
      });
      window.AMOORE_FLAGS = res.data.reduce(function (acc, f) {
        acc[f.key] = !!f.is_enabled;
        return acc;
      }, {});
    } catch (e) {}
  }

  function esc(s) {
    var d = document.createElement('div');
    d.textContent = s == null ? '' : String(s);
    return d.innerHTML;
  }

  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  function formatDate(iso) {            // ISO timestamp -> ДД.ММ.ГГГГ
    var d = new Date(iso);
    if (!iso || isNaN(d.getTime())) return '';
    return pad2(d.getDate()) + '.' + pad2(d.getMonth() + 1) + '.' + d.getFullYear();
  }

  function formatNewsDate(n) {          // display_date (YYYY-MM-DD или текст) -> ДД.ММ.ГГГГ
    var v = n.display_date;
    if (v) {
      var s = String(v).trim();
      var m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
      return m ? (m[3] + '.' + m[2] + '.' + m[1]) : s;   // без сдвига часовых поясов
    }
    return formatDate(n.published_at);
  }

  async function fetchNews(client) {
    var base = function (cols) {
      return client.from('news').select(cols)
        .eq('is_published', true)
        .order('published_at', { ascending: false })
        .limit(20);
    };
    var res = await base('id, title, body, type, published_at, display_date');
    // миграция v7 ещё не выполнена -> без display_date
    if (res.error) res = await base('id, title, body, type, published_at');
    return res;
  }

  function renderNewsFallback(target, items) {
    var typeLabel = { news: 'Новость', patch: 'Патч', soon: 'Скоро' };
    target.innerHTML = items.map(function (n) {
      return '<article class="amoore-news-item" data-type="' + esc(n.type) + '">' +
        '<div class="amoore-news-meta"><span class="amoore-news-type">' +
        esc(typeLabel[n.type] || n.type) + '</span><time>' +
        esc(formatNewsDate(n)) + '</time></div>' +
        '<h3 class="amoore-news-title">' + esc(n.title) + '</h3>' +
        '<p class="amoore-news-body">' + esc(n.body) + '</p></article>';
    }).join('');
  }

  async function renderNews(client) {
    var target = document.querySelector(NEWS_SEL);
    if (!target) return;
    try {
      var res = await fetchNews(client);
      // пусто/ошибка — оставляем статичный список из news.js как запасной
      if (res.error || !res.data || !res.data.length) return;

      // Формат, который понимает лендинг (news.js): { type, date, title, text }
      window.NEWS = res.data.map(function (n) {
        return { type: n.type, date: formatNewsDate(n), title: n.title, text: n.body };
      });
      if (typeof window.amooreRedrawNews === 'function') window.amooreRedrawNews();
      else renderNewsFallback(target, res.data);
    } catch (e) {}
  }

  // ---------- Live updates: Realtime + polling-страховка ----------
  function debounce(fn, ms) {
    var t;
    return function () {
      var args = arguments;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(null, args); }, ms);
    };
  }

  function startLive(client) {
    var refreshNews = debounce(function () { renderNews(client); }, 300);
    var refreshCfg = async function () {
      var cfg = await fetchSiteConfig(client);
      if (cfg) { siteCfg = cfg; applySiteConfig(cfg); }
    };

    try {
      if (client.channel) {
        client.channel('amoore-live-' + SITE_ID)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'news' }, refreshNews)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'ecosystem_sites', filter: 'id=eq.' + SITE_ID },
            function (payload) {
              if (payload && payload.new && payload.new.id) { siteCfg = payload.new; applySiteConfig(siteCfg); }
              else refreshCfg();
            })
          .subscribe();
      }
    } catch (e) {}

    // Если Realtime не включён в проекте — обновляемся раз в минуту и при возврате на вкладку
    function tick() {
      if (document.visibilityState && document.visibilityState !== 'visible') return;
      refreshNews(); refreshCfg();
    }
    setInterval(tick, 60 * 1000);
    document.addEventListener('visibilitychange', tick);
  }

  async function boot() {
    var client = getClient();
    if (!client) {
      console.warn('[amoore-core] Supabase not found');
      return;
    }
    siteCfg = await fetchSiteConfig(client);
    checkStatus(siteCfg);
    applySiteConfig(siteCfg);
    await Promise.all([
      trackVisit(client),
      applyFlags(client),
      renderNews(client)
    ]);
    startLive(client);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
