
/* =========================================================
   AMOORE STUDIO 2.0 — APPLICATION CORE
   ========================================================= */

"use strict";

const KEYS = {
  projects: "amoore-studio-projects-v2",
  workspace: "amoore-studio-workspace-v2",
  theme: "amoore-studio-theme-v2"
};

const DB_NAME = "amoore-studio-database";
const DB_VERSION = 1;
const IMAGE_STORE = "images";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

let projects = readJSON(KEYS.projects, []);
let currentProjectId = null;
let pendingTemplate = null;
let toastTimer = null;
let dbPromise = null;
let mediaItems = [];
let mediaSearch = "";
let mediaUrls = [];
const studioListeners = {};

function emitStudioEvent(name, data) {
  (studioListeners[name] || []).forEach(fn => {
    try { fn(data); } catch (error) { console.error("Ошибка обработчика", name, error); }
  });
}

/* -------------------- HELPERS -------------------- */

function readJSON(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    const parsed = value ? JSON.parse(value) : fallback;
    return parsed ?? fallback;
  } catch (error) {
    console.error("Ошибка чтения:", key, error);
    try {
      localStorage.setItem(`${key}-corrupted-${Date.now()}`, localStorage.getItem(key) || "");
      setTimeout(() => toast("Данные повреждены. Исходная копия сохранена, ничего не удалено."), 500);
    } catch (copyError) {
      console.error("Не удалось сохранить копию повреждённых данных", copyError);
    }
    return fallback;
  }
}

function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.error("Ошибка сохранения:", key, error);
    toast("Не удалось сохранить данные. Проверьте свободное место.");
    return false;
  }
}

function uid() {
  return crypto.randomUUID
    ? crypto.randomUUID()
    : `amoore-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function formatDate(value) {
  if (!value) return "Дата неизвестна";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Дата неизвестна";

  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric"
  }).format(date);
}

function toast(message) {
  const element = $("#toast");
  if (!element) return;

  element.textContent = message;
  element.classList.add("show");

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    element.classList.remove("show");
  }, 2800);
}

function confirmAction(message) {
  return window.confirm(message);
}

function saveProjects() {
  const ok = writeJSON(KEYS.projects, projects);
  if (ok) emitStudioEvent("projects:saved");
  return ok;
}

/* -------------------- THEME -------------------- */

function applyTheme(theme) {
  const selected = theme === "dark" ? "dark" : "light";

  document.body.classList.toggle("dark", selected === "dark");

  const toggle = $("#theme-toggle");
  if (toggle) {
    toggle.textContent = selected === "dark" ? "☾" : "☼";
    toggle.setAttribute(
      "aria-label",
      selected === "dark" ? "Включить светлую тему" : "Включить тёмную тему"
    );
  }

  $$("[data-theme-choice]").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.themeChoice === selected
    );
  });

  localStorage.setItem(KEYS.theme, selected);
}

function initTheme() {
  applyTheme(localStorage.getItem(KEYS.theme) || "light");

  $("#theme-toggle")?.addEventListener("click", () => {
    applyTheme(document.body.classList.contains("dark") ? "light" : "dark");
  });

  $$("[data-theme-choice]").forEach(button => {
    button.addEventListener("click", () => {
      applyTheme(button.dataset.themeChoice);
    });
  });
}

/* -------------------- WORKSPACE SETTINGS -------------------- */

function initWorkspace() {
  const input = $("#workspace-name-input");
  const label = $("#sidebar-workspace-name");
  if (!input || !label) return;

  const name = localStorage.getItem(KEYS.workspace) || "Моё пространство";
  input.value = name;
  label.textContent = name;

  $("#save-workspace")?.addEventListener("click", () => {
    const nextName = input.value.trim();

    if (!nextName) {
      toast("Введите название рабочего пространства");
      return;
    }

    localStorage.setItem(KEYS.workspace, nextName);
    label.textContent = nextName;
    toast("Название рабочего пространства сохранено");
  });
}

/* -------------------- NAVIGATION -------------------- */

const viewTitles = {
  projects: "Проекты",
  templates: "Шаблоны",
  media: "Медиатека",
  settings: "Настройки",
  "project-detail": "Управление проектом"
};

function showView(name) {
  const target = $(`#view-${name}`);
  if (!target) return;

  $$(".view").forEach(view => view.classList.remove("active"));
  target.classList.add("active");

  $$(".nav-item").forEach(button => {
    button.classList.toggle("active", button.dataset.view === name);
  });

  const breadcrumb = $("#breadcrumb-current");
  if (breadcrumb) breadcrumb.textContent = viewTitles[name] || "amoore Studio";

  if (name === "projects") renderProjects();
  if (name === "templates") renderTemplates();
  if (name === "media") refreshMedia();
}

function initNavigation() {
  const mobileMenu = $("#studio-mobile-menu");
  mobileMenu?.addEventListener("click", () => {
    const open = document.querySelector(".sidebar")?.classList.toggle("mobile-open") || false;
    mobileMenu.setAttribute("aria-expanded", String(open));
    mobileMenu.setAttribute("aria-label", open ? "Закрыть меню" : "Открыть меню");
  });
  $$(".nav-item[data-view]").forEach(button => {
    button.addEventListener("click", () => {
      showView(button.dataset.view);
      document.querySelector(".sidebar")?.classList.remove("mobile-open");
      mobileMenu?.setAttribute("aria-expanded", "false");
      mobileMenu?.setAttribute("aria-label", "Открыть меню");
    });
  });

  $(".brand")?.addEventListener("click", event => {
    event.preventDefault();
    showView("projects");
  });

  $("#back-to-projects")?.addEventListener("click", () => {
    showView("projects");
  });

  $$("[data-settings-tab]").forEach(button => {
    button.addEventListener("click", () => {
      const name = button.dataset.settingsTab;

      $$("[data-settings-tab]").forEach(tab => {
        tab.classList.toggle("active", tab === button);
      });

      $$(".settings-content").forEach(panel => {
        panel.classList.toggle("active", panel.id === `settings-${name}`);
      });
    });
  });
}

/* -------------------- PROJECT COUNTERS -------------------- */

function updateCounters() {
  const count = projects.length;

  const sidebarCount = $("#project-count");
  const headingCount = $("#projects-heading-count");

  if (sidebarCount) sidebarCount.textContent = count;
  if (headingCount) headingCount.textContent = count;
}

/* -------------------- PROJECT LIST -------------------- */

function getFilteredProjects() {
  const query = ($("#project-search")?.value || "").trim().toLowerCase();
  const filter = $("#project-filter")?.value || "all";

  return projects.filter(project => {
    const searchable = [
      project.name,
      project.description,
      project.type
    ].join(" ").toLowerCase();

    const matchesQuery = searchable.includes(query);

    const matchesStatus =
      filter === "all" ||
      (filter === "active" && project.status === "active") ||
      (filter === "draft" && project.status === "draft");

    return matchesQuery && matchesStatus;
  });
}

function renderProjects() {
  const grid = $("#projects-grid");
  const empty = $("#projects-empty");
  if (!grid || !empty) return;

  updateCounters();

  const filtered = getFilteredProjects();

  grid.innerHTML = filtered.map((project, index) => {
    const cover = project.cover || `cover-${(index % 4) + 1}`;
    const status = project.status === "active";

    return `
      <article class="project-card">
        <div class="project-cover ${escapeHTML(cover)}">
          <span class="cover-symbol">${escapeHTML(project.name.slice(0, 1).toUpperCase())}</span>
        </div>

        <div class="project-card-body">
          <div class="project-card-top">
            <h3>${escapeHTML(project.name)}</h3>
            <span class="${status ? "active-pill" : "draft-pill"}">
              ${status ? "Опубликован" : "Черновик"}
            </span>
          </div>

          <p>${escapeHTML(project.description || project.type || "Описание отсутствует")}</p>

          <div class="project-card-footer">
            <span>${formatDate(project.updatedAt || project.createdAt)}</span>
            <button class="open-project" data-action="open" data-id="${escapeHTML(project.id)}">
              Открыть →
            </button>
          </div>

          <div class="project-card-actions">
            <button type="button" data-action="edit" data-id="${escapeHTML(project.id)}">Изменить</button>
            <button type="button" data-action="duplicate" data-id="${escapeHTML(project.id)}">Копия</button>
            <button type="button" data-action="delete" data-id="${escapeHTML(project.id)}">Удалить</button>
          </div>
        </div>
      </article>
    `;
  }).join("");

  const hasResults = filtered.length > 0;
  grid.style.display = hasResults ? "grid" : "none";
  empty.classList.toggle("show", !hasResults);

  if (!hasResults) {
    const title = $("h3", empty);
    const description = $("p", empty);
    const query = ($("#project-search")?.value || "").trim();

    if (title) title.textContent = query ? "Ничего не найдено" : "Здесь пока пусто";
    if (description) {
      description.textContent = query
        ? "Попробуйте изменить поисковый запрос или фильтр."
        : "Создайте первый проект, чтобы начать работу.";
    }
  }
}

function findProject(id) {
  return projects.find(project => String(project.id) === String(id));
}

/* -------------------- PROJECT MODAL -------------------- */

function openProjectModal(project = null, template = null) {
  const modal = $("#project-modal");
  const form = $("#project-form");
  if (!modal || !form) return;

  pendingTemplate = template;
  form.reset();

  const title = $("#project-name");
  const description = $("#project-description");
  const type = $("#project-type");

  if (project) {
    title.value = project.name || "";
    description.value = project.description || "";
    type.value = project.type || "";
    form.dataset.editId = project.id;
  } else {
    delete form.dataset.editId;

    if (template) {
      title.value = template.name;
      description.value = template.description;
      type.value = template.type;
    }
  }

  const heading = $("h2", modal);
  if (heading) heading.textContent = project ? "Редактировать проект" : "Новый проект";

  modal.classList.add("open");
  title?.focus();
}

function closeProjectModal() {
  $("#project-modal")?.classList.remove("open");
  pendingTemplate = null;
  delete $("#project-form")?.dataset.editId;
}

function initProjectModal() {
  $("#new-project-button")?.addEventListener("click", () => openProjectModal());
  $("#empty-create-button")?.addEventListener("click", () => openProjectModal());

  $$("[data-close-modal]").forEach(button => {
    button.addEventListener("click", () => {
      const id = button.dataset.closeModal;
      $(`#${CSS.escape(id)}`)?.classList.remove("open");
    });
  });

  $("#project-modal")?.addEventListener("click", event => {
    if (event.target.id === "project-modal") closeProjectModal();
  });

  $("#project-form")?.addEventListener("submit", event => {
    event.preventDefault();

    const form = event.currentTarget;
    const name = $("#project-name").value.trim();
    const description = $("#project-description").value.trim();
    const type = $("#project-type").value;
    const editId = form.dataset.editId;

    if (!name) {
      toast("Введите название проекта");
      return;
    }

    if (editId) {
      const project = findProject(editId);
      if (!project) return;

      const old = { ...project };
      project.name = name;
      project.description = description;
      project.type = type;
      project.updatedAt = new Date().toISOString();

      if (!saveProjects()) Object.assign(project, old);
      else toast("Проект обновлён");
    } else {
      const templateId = pendingTemplate?.id || null;
      const project = {
        id: uid(),
        name,
        description,
        type,
        status: "draft",
        cover: `cover-${(projects.length % 4) + 1}`,
        templateId,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        pages: [],
        settings: {}
      };

      // Этап 3: шаблон создаёт реальные страницы с блоками
      if (templateId && window.StudioTemplates) {
        const built = window.StudioTemplates.build(templateId);
        if (built) {
          project.pages = built.pages || [];
          project.settings = Object.assign({}, built.settings || {});
        }
      }

      projects.unshift(project);

      if (!saveProjects()) {
        projects.shift();
        return;
      }

      toast(templateId && project.pages.length
        ? `Проект создан по шаблону · страниц: ${project.pages.length}`
        : "Проект создан");

      closeProjectModal();
      renderProjects();
      // сразу открываем, чтобы увидеть страницы и блоки
      openProject(project.id);
      return;
    }

    closeProjectModal();
    renderProjects();
  });
}

/* -------------------- PROJECT ACTIONS -------------------- */

function duplicateProject(id) {
  const original = findProject(id);
  if (!original) return;

  // глубокая копия: pages/settings/site не должны делиться с оригиналом
  let copy;
  try {
    copy = structuredClone(original);
  } catch (e) {
    copy = JSON.parse(JSON.stringify(original));
  }
  copy.id = uid();
  copy.name = `${original.name} — копия`;
  copy.status = "draft";
  copy.createdAt = new Date().toISOString();
  copy.updatedAt = new Date().toISOString();
  if (copy.publish) delete copy.publish; // копия не привязана к GitHub оригинала
  copy.versions = []; // версии оригинала не копируем

  // новые id у страниц и блоков, чтобы не пересекаться
  if (Array.isArray(copy.pages)) {
    copy.pages = copy.pages.map(pg => {
      const page = Object.assign({}, pg, { id: uid() });
      if (Array.isArray(page.blocks)) {
        page.blocks = page.blocks.map(b => Object.assign({}, b, {
          id: uid(),
          data: b.data ? Object.assign({}, b.data) : {}
        }));
      }
      return page;
    });
  }

  projects.unshift(copy);

  if (!saveProjects()) {
    projects.shift();
    return;
  }

  renderProjects();
  toast("Копия проекта создана");
}

function deleteProject(id) {
  const project = findProject(id);
  if (!project) return;

  if (!confirmAction(`Удалить проект «${project.name}»? Это действие нельзя отменить.`)) {
    return;
  }

  const previous = projects;
  projects = projects.filter(item => String(item.id) !== String(id));

  if (!saveProjects()) {
    projects = previous;
    return;
  }

  emitStudioEvent("project:deleted", { project });

  if (String(currentProjectId) === String(id)) {
    currentProjectId = null;
    showView("projects");
  } else {
    renderProjects();
  }

  toast("Проект удалён");
}

function handleProjectAction(event) {
  const button = event.target.closest("[data-action]");
  if (!button) return;

  const { action, id } = button.dataset;
  const project = findProject(id);
  if (!project) return;

  if (action === "open") openProject(id);
  if (action === "edit") openProjectModal(project);
  if (action === "duplicate") duplicateProject(id);
  if (action === "delete") deleteProject(id);
}

function initProjectActions() {
  $("#projects-grid")?.addEventListener("click", handleProjectAction);

  $("#project-search")?.addEventListener("input", renderProjects);
  $("#project-filter")?.addEventListener("change", renderProjects);
}

/* -------------------- PROJECT DETAIL -------------------- */

function openProject(id) {
  const project = findProject(id);
  if (!project) return;

  currentProjectId = id;

  $("#detail-title").textContent = project.name;
  $("#detail-description").textContent =
    project.description || project.type || "Описание не добавлено";

  const status = $("#detail-status");
  status.textContent = project.status === "active" ? "Опубликован" : "Черновик";
  status.className = project.status === "active" ? "active-pill" : "draft-pill";

  showView("project-detail");
  renderProjectDetailActions(project);
  emitStudioEvent("project:opened", { id });
}

function renderProjectDetailActions(project) {
  const host = $("#view-project-detail");
  if (!host) return;

  let actions = $("#project-detail-actions");

  if (!actions) {
    actions = document.createElement("div");
    actions.id = "project-detail-actions";
    actions.className = "project-detail-actions";

    const header = $(".project-detail-header", host) || host.firstElementChild;
    if (header) header.appendChild(actions);
    else host.prepend(actions);
  }

  actions.innerHTML = `
    <button class="secondary-button" type="button" data-detail-action="edit">Редактировать</button>
    <button class="secondary-button" type="button" data-detail-action="status">
      ${project.status === "active" ? "Вернуть в черновики" : "Отметить как опубликованный"}
    </button>
  `;

  actions.onclick = event => {
    const button = event.target.closest("[data-detail-action]");
    if (!button) return;

    const current = findProject(currentProjectId);
    if (!current) return;

    if (button.dataset.detailAction === "edit") {
      openProjectModal(current);
    }

    if (button.dataset.detailAction === "status") {
      const previous = current.status;
      current.status = previous === "active" ? "draft" : "active";
      current.updatedAt = new Date().toISOString();

      if (!saveProjects()) {
        current.status = previous;
        return;
      }

      openProject(current.id);
      renderProjects();
      toast("Статус проекта изменён");
    }
  };
}

/* -------------------- TEMPLATES -------------------- */

const templates = [
  {
    id: "business",
    name: "Бизнес и компания",
    description: "Строгий сайт для компании, бренда или сервиса.",
    type: "Сайт компании",
    tone: "tone-lilac",
    category: "Бизнес"
  },
  {
    id: "portfolio",
    name: "Портфолио",
    description: "Пространство для работ, проектов и достижений.",
    type: "Портфолио",
    tone: "tone-sand",
    category: "Личное"
  },
  {
    id: "journal",
    name: "Журнал и медиа",
    description: "Редакционная структура для публикаций и новостей.",
    type: "Блог или журнал",
    tone: "tone-dark",
    category: "Медиа"
  },
  {
    id: "shop",
    name: "Интернет-магазин",
    description: "Каталог и страницы товаров для онлайн-магазина.",
    type: "Интернет-магазин",
    tone: "tone-mint",
    category: "Бизнес"
  },
  {
    id: "personal",
    name: "Личный сайт",
    description: "Персональная страница с информацией о вас.",
    type: "Личный проект",
    tone: "tone-blue",
    category: "Личное"
  },
  {
    id: "creative",
    name: "Креативная студия",
    description: "Сайт для дизайн-команды или творческого агентства.",
    type: "Другое",
    tone: "tone-peach",
    category: "Креатив"
  }
];

function renderTemplates() {
  const grid = $("#template-grid");
  if (!grid) return;

  grid.innerHTML = templates.map(template => `
    <article class="template-card">
      <div class="template-preview ${template.tone}">
        <div class="preview-paper">
          <div class="preview-line"></div>
          <div class="preview-line long"></div>
          <div class="preview-line"></div>
          <div class="preview-blocks"><i></i><i></i><i></i></div>
        </div>
      </div>

      <div class="template-card-body">
        <span class="template-category">${escapeHTML(template.category)}</span>
        <h3>${escapeHTML(template.name)}</h3>
        <p>${escapeHTML(template.description)}</p>
        <button class="template-use" type="button" data-use-template="${template.id}">
          Использовать шаблон →
        </button>
      </div>
    </article>
  `).join("");
}

function initTemplates() {
  $("#template-grid")?.addEventListener("click", event => {
    const button = event.target.closest("[data-use-template]");
    if (!button) return;

    const template = templates.find(item => item.id === button.dataset.useTemplate);
    if (!template) return;

    openProjectModal(null, template);
  });
}

/* -------------------- INDEXED DB -------------------- */

function openDatabase() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("IndexedDB не поддерживается"));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const database = request.result;

      if (!database.objectStoreNames.contains(IMAGE_STORE)) {
        database.createObjectStore(IMAGE_STORE, { keyPath: "id" });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  return dbPromise;
}

async function mediaTransaction(mode, operation) {
  const database = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(IMAGE_STORE, mode);
    const store = transaction.objectStore(IMAGE_STORE);
    const request = operation(store);

    let result;
    request.onsuccess = () => {
      result = request.result;
      if (mode === "readonly") resolve(result);
    };
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error || new Error("Транзакция отменена"));
  });
}

async function getAllMedia() {
  return mediaTransaction("readonly", store => store.getAll());
}

async function putMedia(item) {
  return mediaTransaction("readwrite", store => store.put(item));
}

async function removeMedia(id) {
  return mediaTransaction("readwrite", store => store.delete(id));
}

/* -------------------- MEDIA LIBRARY -------------------- */

async function refreshMedia() {
  const grid = $("#media-grid");
  if (!grid) return;

  try {
    mediaItems = (await getAllMedia()).filter(item => !item.projectId);
    renderMedia();
  } catch (error) {
    console.error("Ошибка медиатеки:", error);
    toast("Не удалось открыть медиатеку");
  }
}

function trackObjectUrl(blob) {
  const url = URL.createObjectURL(blob);
  mediaUrls.push(url);
  return url;
}

function renderMedia() {
  const grid = $("#media-grid");
  const empty = $("#media-empty");
  if (!grid || !empty) return;

  mediaUrls.forEach(url => URL.revokeObjectURL(url));
  mediaUrls = [];

  const filtered = mediaItems.filter(item =>
    item.name.toLowerCase().includes(mediaSearch.toLowerCase())
  );

  const count = $("#media-count");
  if (count) count.textContent = `${mediaItems.length} файлов`;

  grid.innerHTML = filtered.map(item => `
    <article class="media-item">
      <button class="media-preview-button" type="button"
        data-media-preview="${escapeHTML(item.id)}"
        aria-label="Просмотреть ${escapeHTML(item.name)}">
        <img src="${trackObjectUrl(item.blob)}" alt="${escapeHTML(item.name)}">
      </button>
      <div class="media-item-info">
        <span title="${escapeHTML(item.name)}">${escapeHTML(item.name)}</span>
        <button type="button" data-media-delete="${escapeHTML(item.id)}"
          aria-label="Удалить изображение">×</button>
      </div>
    </article>
  `).join("");

  grid.style.display = filtered.length ? "grid" : "none";
  empty.classList.toggle("show", filtered.length === 0);

  const title = $("h3", empty);
  const description = $("p", empty);

  if (title) title.textContent = mediaSearch ? "Ничего не найдено" : "Медиатека пока пуста";
  if (description) {
    description.textContent = mediaSearch
      ? "Попробуйте другое название файла."
      : "Загрузите изображения, чтобы использовать их в проектах.";
  }
}

async function addMediaFiles(files) {
  const selected = [...files].filter(file => file.type.startsWith("image/"));

  if (!selected.length) {
    toast("Выберите изображения");
    return;
  }

  const maxFileSize = 12 * 1024 * 1024;
  const invalid = selected.filter(file => file.size > maxFileSize);

  if (invalid.length) {
    toast("Размер одного изображения не должен превышать 12 МБ");
    return;
  }

  try {
    for (const file of selected) {
      await putMedia({
        id: uid(),
        name: file.name,
        type: file.type,
        size: file.size,
        createdAt: new Date().toISOString(),
        blob: file
      });
    }

    await refreshMedia();
    toast(`Загружено изображений: ${selected.length}`);
  } catch (error) {
    console.error("Ошибка загрузки:", error);
    toast("Не удалось сохранить изображения");
  }
}

function initMedia() {
  $("#media-upload")?.addEventListener("change", event => {
    addMediaFiles(event.target.files);
    event.target.value = "";
  });

  $("#media-upload-empty")?.addEventListener("change", event => {
    addMediaFiles(event.target.files);
    event.target.value = "";
  });

  $("#media-grid")?.addEventListener("click", async event => {
    const deleteButton = event.target.closest("[data-media-delete]");
    const previewButton = event.target.closest("[data-media-preview]");

    if (deleteButton) {
      const id = deleteButton.dataset.mediaDelete;
      const item = mediaItems.find(media => media.id === id);
      if (!item) return;
      const serializedProjects = JSON.stringify(projects || []);
      const isUsed = serializedProjects.includes(`\"${id}\"`);
      const warning = isUsed
        ? `Файл «${item.name}» используется в одном или нескольких проектах. Удаление может привести к отсутствующим изображениям. Продолжить?`
        : `Удалить файл «${item.name}»? Это действие нельзя отменить.`;
      if (!confirmAction(warning)) return;

      try {
        await removeMedia(id);
        await refreshMedia();
        toast("Файл удалён");
      } catch (error) {
        toast("Не удалось удалить файл");
      }
    }

    if (previewButton) {
      const item = mediaItems.find(media => media.id === previewButton.dataset.mediaPreview);
      if (item) openImagePreview(item);
    }
  });

  $("#media-search")?.addEventListener("input", event => {
    mediaSearch = event.target.value.trim().toLowerCase();
    renderMedia();
  });
}

function openImagePreview(item) {
  const old = $("#media-preview-modal");
  old?.remove();

  const url = URL.createObjectURL(item.blob);
  const modal = document.createElement("div");

  modal.id = "media-preview-modal";
  modal.className = "modal-backdrop open";
  modal.innerHTML = `
    <div class="media-lightbox" role="dialog" aria-modal="true">
      <button type="button" class="media-lightbox-close" aria-label="Закрыть">×</button>
      <img src="${url}" alt="${escapeHTML(item.name)}">
      <p>${escapeHTML(item.name)}</p>
    </div>
  `;

  document.body.appendChild(modal);

  const close = () => {
    URL.revokeObjectURL(url);
    modal.remove();
  };

  $(".media-lightbox-close", modal).addEventListener("click", close);
  modal.addEventListener("click", event => {
    if (event.target === modal) close();
  });
}

/* -------------------- KEYBOARD -------------------- */

function initKeyboard() {
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      closeProjectModal();
      $("#media-preview-modal")?.remove();
    }

    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      $("#project-search")?.focus();
    }
  });
}

/* -------------------- START -------------------- */

function validateProjects() {
  const isValid = project =>
    project && typeof project === "object" && !Array.isArray(project) &&
    project.id !== undefined && typeof project.name === "string";

  const broken = [];

  if (!Array.isArray(projects)) {
    broken.push(projects);
    projects = [];
  } else {
    const good = projects.filter(isValid);
    broken.push(...projects.filter(project => !isValid(project)));
    projects = good;
  }

  if (broken.length) {
    const list = readJSON("amoore-studio-quarantine", []);
    list.push({ at: new Date().toISOString(), reason: "проверка при запуске", items: broken });
    writeJSON("amoore-studio-quarantine", list);
    toast(`Найдены повреждённые записи: ${broken.length}. Они сохранены, см. Настройки → Резервные копии.`);
  }
}

window.AmooreStudio = Object.freeze({
  version: "3.0-stage5",
  on(name, fn) { (studioListeners[name] ||= []).push(fn); },
  emit: emitStudioEvent,
  toast,
  confirm: confirmAction,
  escapeHTML,
  uid,
  getProjects: () => structuredClone(projects),
  setProjects(list) {
    if (!Array.isArray(list)) throw new TypeError("Ожидался список проектов");
    projects = list;
    if (!saveProjects()) return false;
    renderProjects();
    updateCounters();
    return true;
  },
  reloadFromStorage() {
    projects = readJSON(KEYS.projects, []);
    validateProjects();
    renderProjects();
    updateCounters();
  },
  getProject(id) {
    const project = projects.find(item => String(item.id) === String(id));
    return project ? structuredClone(project) : null;
  },
  updateProject(id, mutate) {
    const index = projects.findIndex(item => String(item.id) === String(id));
    if (index < 0) return false;
    const previous = projects[index];
    const next = structuredClone(previous);
    mutate(next);
    next.updatedAt = new Date().toISOString();
    projects[index] = next;
    if (!saveProjects()) {
      projects[index] = previous;
      return false;
    }
    return true;
  },
  getWorkspace: () => localStorage.getItem(KEYS.workspace) || "",
  getAllMedia,
  putMedia,
  removeMedia,
  openProject: id => openProject(id),
  refreshMedia
});

function initApp() {
  validateProjects();

  initTheme();
  initWorkspace();
  initNavigation();
  initProjectModal();
  initProjectActions();
  initTemplates();
  initMedia();
  initKeyboard();

  renderProjects();
  renderTemplates();
  refreshMedia();

  console.info("amoore Studio 3.0 (этап 4–5 — дизайн и версии) initialized");
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initApp);
} else {
  initApp();
}
