/* amoore Studio — Этап 3: движок шаблонов.
   Шаблоны создают реальные страницы с блоками (StudioBlocks).
   Без DOM; работает после studio-blocks.js. */
(function (root) {
  "use strict";

  function build(B, uid) {
    if (!B || typeof uid !== "function") return null;

    const block = (type, data) => {
      const b = B.newBlock(type, uid());
      if (data && typeof data === "object") Object.assign(b.data, data);
      return b;
    };

    const page = (title, slug, blocks) => ({
      id: uid(),
      title,
      slug,
      blocks: blocks || []
    });

    /* ---------- blueprints ---------- */
    const blueprints = {
      business: () => ({
        settings: { nav: true },
        pages: [
          page("Главная", "index", [
            block("hero", {
              title: "Ваша компания",
              subtitle: "Коротко расскажите, чем вы полезны клиентам.",
              buttonText: "Связаться",
              buttonUrl: "contacts.html"
            }),
            block("features", {
              title: "Почему выбирают нас",
              items: "Опыт | Работаем с 2015 года\nКачество | Контроль на каждом этапе\nПоддержка | На связи в рабочие дни"
            }),
            block("cards", {
              title: "Услуги",
              items: "Консультация | Разберём задачу и предложим решение\nВнедрение | Запустим проект под ключ\nСопровождение | Поддержим после запуска"
            }),
            block("buttons", {
              items: "О компании | about.html\nКонтакты | contacts.html"
            }),
            block("footer", {
              text: "© Ваша компания",
              links: "Контакты | contacts.html\nО нас | about.html"
            })
          ]),
          page("О компании", "about", [
            block("text", {
              title: "О компании",
              body: "Расскажите историю бренда, миссию и подход к работе."
            }),
            block("features", {
              title: "Наши ценности",
              items: "Честность | Говорим прямо\nСкорость | Ценим время клиента\nРезультат | Ориентируемся на измеримый эффект"
            }),
            block("footer", { text: "© Ваша компания", links: "Главная | index.html" })
          ]),
          page("Контакты", "contacts", [
            block("contacts", {
              title: "Контакты",
              email: "hello@example.com",
              phone: "+7 (900) 000-00-00",
              address: "Город, улица, дом"
            }),
            block("text", {
              title: "Напишите нам",
              body: "Ответим в течение одного рабочего дня."
            }),
            block("footer", { text: "© Ваша компания", links: "Главная | index.html" })
          ])
        ]
      }),

      portfolio: () => ({
        settings: { nav: true },
        pages: [
          page("Главная", "index", [
            block("hero", {
              title: "Портфолио",
              subtitle: "Избранные проекты и кейсы.",
              buttonText: "Смотреть работы",
              buttonUrl: "works.html"
            }),
            block("text", {
              title: "Обо мне",
              body: "Кратко представьтесь: чем занимаетесь и какой подход к проектам."
            }),
            block("cards", {
              title: "Навыки",
              items: "Дизайн | UI/UX, бренд, айдентика\nРазработка | Вёрстка и интерфейсы\nСтратегия | Исследование и структура"
            }),
            block("buttons", {
              items: "Работы | works.html\nКонтакты | contacts.html"
            }),
            block("footer", {
              text: "© Портфолио",
              links: "Работы | works.html\nКонтакты | contacts.html"
            })
          ]),
          page("Работы", "works", [
            block("text", {
              title: "Избранные работы",
              body: "Добавьте описания проектов и изображения из медиатеки."
            }),
            block("gallery", { title: "Галерея", images: [] }),
            block("cards", {
              title: "Кейсы",
              items: "Проект А | Короткое описание результата\nПроект Б | Короткое описание результата\nПроект В | Короткое описание результата"
            }),
            block("footer", { text: "© Портфолио", links: "Главная | index.html" })
          ]),
          page("Контакты", "contacts", [
            block("contacts", {
              title: "Связаться",
              email: "hello@example.com",
              phone: "",
              address: ""
            }),
            block("footer", { text: "© Портфолио", links: "Главная | index.html" })
          ])
        ]
      }),

      journal: () => ({
        settings: { nav: true },
        pages: [
          page("Главная", "index", [
            block("hero", {
              title: "Журнал",
              subtitle: "Статьи, заметки и материалы редакции.",
              buttonText: "Читать",
              buttonUrl: "articles.html"
            }),
            block("cards", {
              title: "Свежие материалы",
              items: "Заметка 1 | Краткий лид первой статьи\nЗаметка 2 | Краткий лид второй статьи\nЗаметка 3 | Краткий лид третьей статьи"
            }),
            block("text", {
              title: "О издании",
              body: "Опишите тематику и аудиторию журнала."
            }),
            block("footer", {
              text: "© Журнал",
              links: "Статьи | articles.html\nО нас | about.html"
            })
          ]),
          page("Статьи", "articles", [
            block("text", {
              title: "Все статьи",
              body: "Здесь будет список публикаций. Добавьте блоки текста и изображений."
            }),
            block("divider", {}),
            block("text", {
              title: "Пример статьи",
              body: "Вставьте текст материала. При необходимости добавьте галерею."
            }),
            block("footer", { text: "© Журнал", links: "Главная | index.html" })
          ]),
          page("О нас", "about", [
            block("text", {
              title: "Редакция",
              body: "Расскажите о команде и миссии издания."
            }),
            block("contacts", {
              title: "Связь с редакцией",
              email: "editor@example.com",
              phone: "",
              address: ""
            }),
            block("footer", { text: "© Журнал", links: "Главная | index.html" })
          ])
        ]
      }),

      shop: () => ({
        settings: { nav: true },
        pages: [
          page("Главная", "index", [
            block("hero", {
              title: "Магазин",
              subtitle: "Качественные товары с доставкой.",
              buttonText: "В каталог",
              buttonUrl: "catalog.html"
            }),
            block("cards", {
              title: "Популярное",
              items: "Товар 1 | Краткое описание и цена\nТовар 2 | Краткое описание и цена\nТовар 3 | Краткое описание и цена"
            }),
            block("features", {
              title: "Преимущества",
              items: "Доставка | По всей стране\nГарантия | Официальная\nОплата | Удобные способы"
            }),
            block("footer", {
              text: "© Магазин",
              links: "Каталог | catalog.html\nКонтакты | contacts.html"
            })
          ]),
          page("Каталог", "catalog", [
            block("text", {
              title: "Каталог",
              body: "Добавьте карточки товаров и изображения из медиатеки."
            }),
            block("cards", {
              title: "Товары",
              items: "Категория А | Подборка товаров\nКатегория Б | Подборка товаров\nКатегория В | Подборка товаров"
            }),
            block("gallery", { title: "Витрина", images: [] }),
            block("footer", { text: "© Магазин", links: "Главная | index.html" })
          ]),
          page("Контакты", "contacts", [
            block("contacts", {
              title: "Контакты магазина",
              email: "shop@example.com",
              phone: "+7 (900) 000-00-00",
              address: "Город, улица, дом"
            }),
            block("footer", { text: "© Магазин", links: "Главная | index.html" })
          ])
        ]
      }),

      personal: () => ({
        settings: { nav: true },
        pages: [
          page("Главная", "index", [
            block("hero", {
              title: "Привет, я …",
              subtitle: "Личная страница: кто вы и чем занимаетесь.",
              buttonText: "Написать",
              buttonUrl: "contacts.html"
            }),
            block("text", {
              title: "Обо мне",
              body: "Короткий рассказ о себе, интересах и текущих проектах."
            }),
            block("features", {
              title: "Чем могу быть полезен",
              items: "Навык 1 | Кратко\nНавык 2 | Кратко\nНавык 3 | Кратко"
            }),
            block("buttons", {
              items: "Проекты | projects.html\nКонтакты | contacts.html"
            }),
            block("footer", {
              text: "© Личный сайт",
              links: "Контакты | contacts.html"
            })
          ]),
          page("Проекты", "projects", [
            block("text", {
              title: "Проекты",
              body: "Список личных и рабочих проектов."
            }),
            block("cards", {
              title: "Избранное",
              items: "Проект 1 | Описание\nПроект 2 | Описание"
            }),
            block("footer", { text: "© Личный сайт", links: "Главная | index.html" })
          ]),
          page("Контакты", "contacts", [
            block("contacts", {
              title: "Связаться",
              email: "me@example.com",
              phone: "",
              address: ""
            }),
            block("footer", { text: "© Личный сайт", links: "Главная | index.html" })
          ])
        ]
      }),

      creative: () => ({
        settings: { nav: true },
        pages: [
          page("Главная", "index", [
            block("hero", {
              title: "Креативная студия",
              subtitle: "Дизайн, идея, реализация.",
              buttonText: "Смотреть проекты",
              buttonUrl: "work.html"
            }),
            block("features", {
              title: "Подход",
              items: "Исследование | Понимаем задачу\nКонцепция | Сильная идея\nИсполнение | Аккуратная реализация"
            }),
            block("cards", {
              title: "Услуги",
              items: "Брендинг | Айдентика и носители\nDigital | Сайты и интерфейсы\nКонтент | Визуал и тексты"
            }),
            block("footer", {
              text: "© Студия",
              links: "Проекты | work.html\nКонтакты | contacts.html"
            })
          ]),
          page("Проекты", "work", [
            block("text", {
              title: "Проекты",
              body: "Кейсы студии. Добавьте изображения в галерею."
            }),
            block("gallery", { title: "Визуал", images: [] }),
            block("cards", {
              title: "Кейсы",
              items: "Клиент А | Результат\nКлиент Б | Результат\nКлиент В | Результат"
            }),
            block("footer", { text: "© Студия", links: "Главная | index.html" })
          ]),
          page("Контакты", "contacts", [
            block("contacts", {
              title: "Обсудить проект",
              email: "studio@example.com",
              phone: "",
              address: ""
            }),
            block("buttons", {
              items: "Написать | mailto:studio@example.com"
            }),
            block("footer", { text: "© Студия", links: "Главная | index.html" })
          ])
        ]
      })
    };

    return {
      ids: Object.keys(blueprints),
      has(id) {
        return Object.prototype.hasOwnProperty.call(blueprints, id);
      },
      /** @returns {{ settings: object, pages: array } | null} */
      build(templateId) {
        const fn = blueprints[templateId];
        if (!fn) return null;
        return fn();
      }
    };
  }

  function api() {
    const B = root.StudioBlocks;
    if (!B) return null;
    const uid =
      (root.AmooreStudio && root.AmooreStudio.uid) ||
      (() =>
        root.crypto && root.crypto.randomUUID
          ? root.crypto.randomUUID()
          : "amoore-" + Date.now() + "-" + Math.random().toString(16).slice(2));
    return build(B, uid);
  }

  root.StudioTemplates = {
    /** Build pages+settings for template id. Requires StudioBlocks. */
    build(templateId) {
      const eng = api();
      return eng ? eng.build(templateId) : null;
    },
    has(templateId) {
      const eng = api();
      return eng ? eng.has(templateId) : false;
    },
    ids() {
      const eng = api();
      return eng ? eng.ids.slice() : [];
    }
  };
})(typeof window !== "undefined" ? window : globalThis);
