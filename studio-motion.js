/* amoore Studio — Stage 2: Liquid Glass motion, fluid header, particles, performance
   Без двойных слушателей, делегирование событий, уважение prefers-reduced-motion. */
(function () {
  "use strict";

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (q, r = document) => r.querySelector(q);
  const $$ = (q, r = document) => [...r.querySelectorAll(q)];

  function rafThrottle(fn) {
    let ticking = false;
    let lastArgs = null;
    let lastThis = null;
    return function (...args) {
      lastArgs = args;
      lastThis = this;
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        fn.apply(lastThis, lastArgs);
      });
    };
  }

  /* ---------- Cursor specular on project cards (delegation) ---------- */
  function initCursorGlow() {
    if (reduce) return;
    const onMove = rafThrottle((e) => {
      const card = e.target && e.target.closest && e.target.closest(".project-card");
      if (!card) return;
      const r = card.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const x = ((e.clientX - r.left) / r.width) * 100;
      const y = ((e.clientY - r.top) / r.height) * 100;
      card.style.setProperty("--mouse-x", x.toFixed(2) + "%");
      card.style.setProperty("--mouse-y", y.toFixed(2) + "%");
    });
    document.addEventListener("pointermove", onMove, { passive: true });
  }

  /* ---------- Magnetic primary buttons (delegation, no double-bind) ---------- */
  function initMagnetic() {
    if (reduce) return;
    const STRENGTH = 10;
    const RADIUS = 72;
    let active = null;

    const onMove = rafThrottle((e) => {
      const btn = e.target && e.target.closest && e.target.closest(".primary-button, .media-upload-label");
      if (!btn || btn.disabled) {
        if (active) {
          active.style.transform = "";
          active.classList.remove("is-magnetic");
          active = null;
        }
        return;
      }
      const r = btn.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const x = e.clientX - cx;
      const y = e.clientY - cy;
      const dist = Math.hypot(x, y);
      if (dist > RADIUS) {
        if (active === btn) {
          btn.style.transform = "";
          btn.classList.remove("is-magnetic");
          active = null;
        }
        return;
      }
      if (active && active !== btn) {
        active.style.transform = "";
        active.classList.remove("is-magnetic");
      }
      active = btn;
      const k = (1 - dist / RADIUS) * STRENGTH;
      btn.classList.add("is-magnetic");
      btn.style.transform = `translate3d(${((x / RADIUS) * k).toFixed(2)}px, ${((y / RADIUS) * k).toFixed(2)}px, 0)`;
    });

    const reset = () => {
      if (!active) return;
      active.style.transform = "";
      active.classList.remove("is-magnetic");
      active = null;
    };

    document.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", reset, { passive: true });
    document.addEventListener("pointerup", reset, { passive: true });
  }

  /* ---------- 3D parallax on welcome banner ---------- */
  function initParallax() {
    if (reduce) return;
    const banner = $(".welcome-banner");
    if (!banner) return;
    banner.classList.add("is-parallax");

    const onMove = rafThrottle((e) => {
      const r = banner.getBoundingClientRect();
      // only while pointer is near the banner
      if (
        e.clientX < r.left - 20 ||
        e.clientX > r.right + 20 ||
        e.clientY < r.top - 20 ||
        e.clientY > r.bottom + 20
      ) {
        banner.style.transform = "rotateX(0deg) rotateY(0deg)";
        return;
      }
      const px = (e.clientX - r.left) / Math.max(r.width, 1) - 0.5;
      const py = (e.clientY - r.top) / Math.max(r.height, 1) - 0.5;
      banner.style.transform =
        `perspective(900px) rotateX(${(-py * 5).toFixed(2)}deg) rotateY(${(px * 7).toFixed(2)}deg)`;
    });

    const reset = () => {
      banner.style.transform = "rotateX(0deg) rotateY(0deg)";
    };

    document.addEventListener("pointermove", onMove, { passive: true });
    banner.addEventListener("pointerleave", reset, { passive: true });
  }

  /* ---------- Background particles ---------- */
  let particleTimer = null;
  function initParticles() {
    const host = $("#bg-particles");
    if (!host || reduce) return;
    const count = Math.min(12, Math.max(5, Math.floor(window.innerWidth / 160)));
    // skip rebuild if count unchanged and already filled
    if (host.childElementCount === count) return;
    host.innerHTML = "";
    const frag = document.createDocumentFragment();
    for (let i = 0; i < count; i++) {
      const el = document.createElement("span");
      el.className = "bg-particle";
      const size = 36 + Math.random() * 80;
      el.style.width = size + "px";
      el.style.height = size + "px";
      el.style.left = Math.random() * 100 + "%";
      el.style.top = Math.random() * 100 + "%";
      el.style.setProperty("--dx", (Math.random() * 70 - 35) + "px");
      el.style.setProperty("--dy", (Math.random() * -60 - 8) + "px");
      el.style.animationDuration = 14 + Math.random() * 16 + "s";
      el.style.animationDelay = (-Math.random() * 18) + "s";
      frag.appendChild(el);
    }
    host.appendChild(frag);
  }

  function scheduleParticles() {
    clearTimeout(particleTimer);
    particleTimer = setTimeout(initParticles, 180);
  }

  /* ---------- Pause off-screen animations ---------- */
  function initPauseOffscreen() {
    if (!("IntersectionObserver" in window) || reduce) return;

    const io = new IntersectionObserver(
      (entries) => {
        for (const en of entries) {
          en.target.classList.toggle("is-paused", !en.isIntersecting);
        }
      },
      { rootMargin: "60px", threshold: 0 }
    );

    const seen = new WeakSet();
    const watch = () => {
      $$(".project-card, .template-card, .media-item, .bg-particle").forEach((el) => {
        if (seen.has(el)) return;
        seen.add(el);
        io.observe(el);
      });
    };

    watch();

    const mo = new MutationObserver(watch);
    ["#projects-grid", "#template-grid", "#media-grid", "#bg-particles"].forEach((sel) => {
      const g = $(sel);
      if (g) mo.observe(g, { childList: true });
    });
  }

  /* ---------- Stagger index for entrance animation ---------- */
  function stampIndices() {
    $$("#projects-grid .project-card, .projects-grid .project-card").forEach((el, i) => {
      el.style.setProperty("--i", String(i));
    });
    $$("#template-grid .template-card, .template-grid .template-card").forEach((el, i) => {
      el.style.setProperty("--i", String(i));
    });
  }

  /* ---------- Adaptive topbar (ResizeObserver) ---------- */
  function initAdaptiveHeader() {
    const topbar = $(".topbar");
    if (!topbar) return;

    let inner = $(".topbar-inner", topbar);
    if (!inner) {
      inner = document.createElement("div");
      inner.className = "topbar-inner";
      while (topbar.firstChild) inner.appendChild(topbar.firstChild);
      topbar.appendChild(inner);
    }

    if (!("ResizeObserver" in window)) return;
    const ro = new ResizeObserver(() => {
      const overflow = inner.scrollWidth > inner.clientWidth + 4;
      topbar.classList.toggle("wrapped", overflow);
    });
    ro.observe(inner);
  }

  /* ---------- Lazy images ---------- */
  function initLazyImages() {
    $$("img:not([loading])").forEach((img) => {
      img.setAttribute("loading", "lazy");
      img.setAttribute("decoding", "async");
    });
  }

  /* ---------- Public refresh (safe, no double listeners) ---------- */
  function refresh() {
    stampIndices();
    initLazyImages();
  }

  function start() {
    initCursorGlow();
    initMagnetic();
    initParallax();
    initParticles();
    initPauseOffscreen();
    initAdaptiveHeader();
    refresh();

    const grid = $("#projects-grid");
    if (grid) {
      new MutationObserver(() => {
        stampIndices();
        initLazyImages();
      }).observe(grid, { childList: true });
    }

    const mediaGrid = $("#media-grid");
    if (mediaGrid) {
      new MutationObserver(initLazyImages).observe(mediaGrid, { childList: true });
    }

    window.addEventListener("resize", scheduleParticles, { passive: true });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }

  window.StudioMotion = { refresh };
})();
