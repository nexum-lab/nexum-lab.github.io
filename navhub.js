/* Navegação: barra de 5 abas (Hoje, Explorar, ＋, Amigos, Você), tela «Explorar» com tudo à vista,
   aba «Você» (perfil) e folha de registro rápido. Tudo local; os atalhos fixados ficam em data.navPins. */
function nvNorm(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}
// Todos os módulos do app, por grupo. «Mentor» só aparece para a conta administradora.
function nvCatalog(isAdmin) {
  const groups = [
    {
      id: "rotina",
      title: "Rotina",
      items: [
        { page: "habits", icon: "✅", label: "Hábitos" },
        { page: "review", icon: "🔁", label: "Revisão semanal" },
        { page: "failures", icon: "↗️", label: "Falhas" },
      ],
    },
    {
      id: "corpo",
      title: "Corpo",
      items: [
        { page: "training", icon: "💪", label: "Treinos" },
        { page: "nutrition", icon: "🍽️", label: "Alimentação" },
        { page: "meds", icon: "💊", label: "Medicação" },
        { page: "physical", icon: "📏", label: "Evolução física" },
      ],
    },
    {
      id: "mente",
      title: "Mente",
      items: [
        { page: "goals", icon: "🎯", label: "Metas" },
        { page: "exec", icon: "⚑", label: "Execução" },
        { page: "vision", icon: "🧭", label: "Plano de vida" },
        { page: "study", icon: "📖", label: "Estudo" },
        { page: "books", icon: "📚", label: "Biblioteca" },
        { page: "dream", icon: "✨", label: "Sonhos" },
        { page: "gratitude", icon: "💛", label: "Gratidão" },
      ].concat(isAdmin ? [{ page: "mentor", icon: "🧠", label: "Mentor" }] : []),
    },
    {
      id: "lazer",
      title: "Lazer",
      items: [
        { page: "screens", icon: "🎬", label: "Filmes e séries" },
        { page: "games", icon: "🎮", label: "Games" },
        { page: "trophies", icon: "🏆", label: "Troféus" },
      ],
    },
    { id: "dinheiro", title: "Dinheiro", items: [{ page: "independencia", icon: "💰", label: "Finanças" }] },
  ];
  // Módulos ocultos em «Personalizar o app» não aparecem; grupo sem itens some.
  if (typeof moPageOn !== "function") return groups;
  return groups.map((g) => ({ ...g, items: g.items.filter((i) => moPageOn(i.page)) })).filter((g) => g.items.length);
}
function nvAllItems(isAdmin) {
  return nvCatalog(isAdmin).flatMap((g) => g.items);
}
function nvDefaultPins() {
  return ["independencia", "goals", "study", "screens"];
}
// Fixados válidos (só páginas que existem para esta conta), sem repetir, no máximo 6.
function nvPins(raw, isAdmin) {
  const ok = new Set(nvAllItems(isAdmin).map((i) => i.page));
  if (!Array.isArray(raw)) return nvDefaultPins().filter((p) => ok.has(p));
  return raw.filter((p, k, a) => typeof p === "string" && ok.has(p) && a.indexOf(p) === k).slice(0, 6);
}
function nvTogglePin(pins, page, isAdmin) {
  const cur = nvPins(pins, isAdmin);
  if (cur.includes(page)) return cur.filter((p) => p !== page);
  if (!nvAllItems(isAdmin).some((i) => i.page === page) || cur.length >= 6) return cur;
  return cur.concat([page]);
}
// Busca por nome, sem acento e sem diferenciar maiúsculas. Grupos vazios saem da lista.
function nvFilter(groups, query) {
  const q = nvNorm(query);
  if (!q) return groups;
  return groups
    .map((g) => ({ ...g, items: g.items.filter((i) => nvNorm(i.label).includes(q) || nvNorm(g.title).includes(q)) }))
    .filter((g) => g.items.length);
}
// Números do perfil: treinos nos últimos 7 dias, livros lidos e jogos zerados no ano.
function nvCounts(d, sinceDate, year) {
  const x = d && typeof d === "object" ? d : {},
    games = x.games && Array.isArray(x.games.items) ? x.games.items : [];
  return {
    workouts: (Array.isArray(x.workoutSessions) ? x.workoutSessions : []).filter((s) => (s.date || "") >= sinceDate)
      .length,
    books: (Array.isArray(x.books) ? x.books : []).filter((b) => b && b.status === "finished").length,
    games: games.filter(
      (g) => g && (g.status === "done" || g.status === "platinum") && String(g.date || "").startsWith(String(year)),
    ).length,
  };
}

/* ---------- tela ---------- */
let nvEdit = false,
  nvQuery = "";
function nvIsAdmin() {
  return typeof adminAuthorized !== "undefined" && adminAuthorized === true;
}
function nvPinsNow() {
  return nvPins(data.navPins, nvIsAdmin());
}
function nvTileHtml(i, pins) {
  const pinned = pins.includes(i.page);
  return nvEdit
    ? `<button type="button" class="ex-tile${pinned ? " pinned" : ""}" data-on-click="nvPin('${i.page}')" aria-pressed="${pinned}"><span class="ex-ic" aria-hidden="true">${i.icon}</span><span>${esc(i.label)}</span><span class="ex-pin" aria-hidden="true">${pinned ? "⭐" : "☆"}</span></button>`
    : `<button type="button" class="ex-tile" data-on-click="showPage('${i.page}')"><span class="ex-ic" aria-hidden="true">${i.icon}</span><span>${esc(i.label)}</span></button>`;
}
function nvGridHtml() {
  const admin = nvIsAdmin(),
    pins = nvPinsNow(),
    all = nvAllItems(admin),
    pinned = pins.map((p) => all.find((i) => i.page === p)).filter(Boolean),
    groups = nvFilter(nvCatalog(admin), nvQuery);
  let html = "";
  if (!nvQuery && (pinned.length || nvEdit))
    html +=
      `<h3 class="ex-h">⭐ Fixados por você</h3>` +
      (pinned.length
        ? `<div class="ex-grid">${pinned.map((i) => nvTileHtml(i, pins)).join("")}</div>`
        : '<p class="meta">Toque em «✎ Editar fixados» e escolha até 6 atalhos.</p>');
  html += groups
    .map(
      (g) =>
        `<h3 class="ex-h">${esc(g.title)}</h3><div class="ex-grid">${g.items.map((i) => nvTileHtml(i, pins)).join("")}</div>`,
    )
    .join("");
  if (!groups.length) html += `<div class="card"><p class="meta">Nada encontrado para «${esc(nvQuery)}».</p></div>`;
  return html;
}
function nvExploreRender() {
  const box = document.getElementById("exRoot");
  if (!box) return;
  box.innerHTML =
    `<div class="ex-top"><input id="exSearch" type="search" autocomplete="off" placeholder="🔍 Buscar: treino, estudo, filmes…" value="${esc(nvQuery)}" aria-label="Buscar no app">` +
    `<button type="button" class="small${nvEdit ? " primary" : ""}" data-on-click="nvEditToggle()">${nvEdit ? "✓ Pronto" : "✎ Editar fixados"}</button></div>` +
    (nvEdit ? '<p class="meta">Toque numa tela para fixar (⭐) ou tirar dos fixados. Até 6.</p>' : "") +
    `<div id="exGrid">${nvGridHtml()}</div>`;
}
function nvGridRefresh() {
  const g = document.getElementById("exGrid");
  if (g) g.innerHTML = nvGridHtml();
}
function nvMeProfile() {
  const p = typeof pfProfile !== "undefined" && pfProfile ? pfProfile : null;
  return p || { display_name: currentUser && currentUser.email ? currentUser.email.split("@")[0] : "", username: "" };
}
function nvYouRender() {
  const box = document.getElementById("youRoot");
  if (!box) return;
  const p = nvMeProfile(),
    hasProfile = typeof pfProfile !== "undefined" && !!pfProfile,
    since = typeof addDaysStr === "function" ? addDaysStr(today(), -6) : today(),
    c = nvCounts(data, since, new Date().getFullYear()),
    streak = typeof constancyStats === "function" ? constancyStats().streak : 0,
    unread = typeof fpUnread === "function" ? fpUnread() : 0,
    me = currentUser ? esc(currentUser.id) : "",
    name = p.display_name || (p.username ? "@" + p.username : "Você"),
    admin = nvIsAdmin(),
    stat = (n, l) => `<div class="card yo-stat"><div class="yo-n">${n}</div><div class="meta">${l}</div></div>`;
  box.innerHTML =
    `<div class="yo-head">${typeof pfAvatarHtml === "function" ? pfAvatarHtml(p, 92) : ""}<h2>${esc(name)}</h2>` +
    (p.username ? `<div class="meta">@${esc(p.username)}</div>` : "") +
    (p.bio ? `<p>${esc(p.bio)}</p>` : "") +
    `<span class="pill">🔥 ${streak} ${streak === 1 ? "dia seguido" : "dias seguidos"}</span></div>` +
    `<div class="yo-stats">${[
      ["training", stat(c.workouts, "treinos na semana")],
      ["books", stat(c.books, "livros lidos")],
      ["games", stat(c.games, "jogos zerados no ano")],
    ]
      .filter(([pg]) => typeof moPageOn !== "function" || moPageOn(pg))
      .map((x) => x[1])
      .join("")}</div>` +
    `<div class="actions yo-actions"><button type="button" class="small primary" data-on-click="showPage('settings')">${hasProfile ? "Editar perfil" : "Criar meu perfil"}</button>` +
    `<button type="button" class="small" data-on-click="fpOpen('${me}', true)">👀 Como meus amigos me veem</button>` +
    `<button type="button" class="small" data-on-click="fpOpen('${me}')">💬 Meu mural${unread ? ` <span class="tab-badge inline">${unread}</span>` : ""}</button></div>` +
    `<h3 class="ex-h">Meus diários</h3><div class="ex-grid">` +
    [
      ["books", "📚", "Livros"],
      ["screens", "🎬", "Filmes e séries"],
      ["games", "🎮", "Jogos"],
    ]
      .filter(([pg]) => typeof moPageOn !== "function" || moPageOn(pg))
      .map(
        ([pg, ic, l]) =>
          `<button type="button" class="ex-tile" data-on-click="showPage('${pg}')"><span class="ex-ic" aria-hidden="true">${ic}</span><span>${l}</span></button>`,
      )
      .join("") +
    `</div><h3 class="ex-h">Conta</h3><div class="ex-grid">` +
    (typeof moPageOn !== "function" || moPageOn("independencia")
      ? `<button type="button" class="ex-tile" data-on-click="showPage('independencia')"><span class="ex-ic" aria-hidden="true">💰</span><span>Finanças</span></button>`
      : "") +
    `<button type="button" class="ex-tile" data-on-click="showPage('modules')"><span class="ex-ic" aria-hidden="true">🧩</span><span>Personalizar o app</span></button>` +
    (admin
      ? `<button type="button" class="ex-tile" data-on-click="showPage('mentor')"><span class="ex-ic" aria-hidden="true">🧠</span><span>Mentor</span></button>` +
        `<button type="button" class="ex-tile" data-on-click="showPage('admin')"><span class="ex-ic" aria-hidden="true">♙</span><span>Administração</span></button>`
      : "") +
    `<button type="button" class="ex-tile" data-on-click="showPage('settings')"><span class="ex-ic" aria-hidden="true">⚙️</span><span>Configurações</span></button>` +
    `<button type="button" class="ex-tile" data-on-click="helpOpen()"><span class="ex-ic" aria-hidden="true">❓</span><span>Como usar</span></button>` +
    `<button type="button" class="ex-tile" data-on-click="nvLogout()"><span class="ex-ic" aria-hidden="true">🚪</span><span>Sair da conta</span></button></div>`;
}
// Avatar no topo e na aba «Você», e selos de novidade nas abas.
function nvChromeRender() {
  const p = nvMeProfile(),
    av = typeof pfAvatarHtml === "function" ? pfAvatarHtml(p, 34) : "☺",
    top = document.getElementById("topAvatar"),
    ic = document.getElementById("youTabIcon");
  if (top) top.innerHTML = av;
  if (ic) ic.innerHTML = typeof pfAvatarHtml === "function" ? pfAvatarHtml(p, 26) : "☺";
  const req = typeof amList !== "undefined" && amList ? amList.incoming.length : 0,
    unread = typeof fpUnread === "function" ? fpUnread() : 0,
    set = (id, n) => {
      const b = document.getElementById(id);
      if (!b) return;
      b.textContent = n > 9 ? "9+" : String(n);
      b.classList.toggle("hidden", !n);
    };
  set("amTabBadge", req + unread);
  set("youTabBadge", unread);
}
// Fileira de atalhos fixados na tela Hoje (os mesmos de Explorar).
function nvShortcutsRender() {
  const box = document.getElementById("todayShortcuts");
  if (!box) return;
  const all = nvAllItems(nvIsAdmin()),
    items = nvPinsNow()
      .map((p) => all.find((i) => i.page === p))
      .filter(Boolean);
  box.innerHTML =
    `<div class="nv-chips" role="list" aria-label="Atalhos">` +
    items
      .map(
        (i) =>
          `<button type="button" role="listitem" class="nv-chip" data-on-click="showPage('${i.page}')"><span aria-hidden="true">${i.icon}</span>${esc(i.label)}</button>`,
      )
      .join("") +
    `<button type="button" role="listitem" class="nv-chip nv-chip-edit" data-on-click="nvEditPins()" aria-label="Editar atalhos">${items.length ? "✎" : "＋ Fixar atalhos"}</button></div>`;
}
function nvRender() {
  nvChromeRender();
  if (pageVisible("today")) nvShortcutsRender();
  if (pageVisible("explore") && !(document.activeElement && document.activeElement.id === "exSearch"))
    nvExploreRender();
  if (pageVisible("you")) nvYouRender();
}
window.nvEditToggle = () => {
  nvEdit = !nvEdit;
  nvExploreRender();
};
window.nvEditPins = () => {
  nvEdit = true;
  nvQuery = "";
  showPage("explore");
};
window.nvPin = (page) => {
  data.navPins = nvTogglePin(data.navPins, String(page), nvIsAdmin());
  save();
  nvGridRefresh();
};
window.nvLogout = () => {
  const b = document.getElementById("logoutBtn");
  if (b) b.click();
};

/* ---------- registro rápido (＋) ---------- */
const NV_QUICK = [
  ["food", "🍽️", "Alimento"],
  ["water", "💧", "Água +250 ml"],
  ["workout", "💪", "Treino"],
  ["habit", "✅", "Hábito"],
  ["book", "📚", "Livro"],
  ["movie", "🎬", "Filme ou série"],
  ["game", "🎮", "Jogo"],
  ["gratitude", "💛", "Gratidão"],
];
let nvLastFocus = null;
function nvSheet() {
  return document.getElementById("quickSheet");
}
window.nvQuickOpen = () => {
  const s = nvSheet();
  if (!s) return;
  nvLastFocus = document.activeElement;
  s.classList.add("open");
  document.body.classList.add("more-open");
  const f = s.querySelector(".more-item");
  if (f) f.focus();
};
window.nvQuickClose = () => {
  const s = nvSheet();
  if (!s) return;
  s.classList.remove("open");
  document.body.classList.remove("more-open");
  if (nvLastFocus && nvLastFocus.focus) nvLastFocus.focus();
};
window.nvQuickGo = (kind) => {
  window.nvQuickClose();
  switch (kind) {
    case "food":
      return dpGo("add_food");
    case "water":
      return addWater(250);
    case "workout":
      return showPage("training");
    case "habit":
      return showPage("habits");
    case "book":
      return showPage("books");
    case "gratitude":
      return showPage("gratitude");
    case "movie":
      showPage("screens");
      return typeof tvNew === "function" && tvNew();
    case "game":
      showPage("games");
      return typeof gmNew === "function" && gmNew();
  }
};
function nvQuickRefresh() {
  const s = nvSheet();
  if (s)
    s.querySelector(".more-grid").innerHTML = NV_QUICK.filter(([k]) => typeof moQuickOn !== "function" || moQuickOn(k))
      .map(
        ([k, ic, l]) =>
          `<button type="button" class="more-item" data-on-click="nvQuickGo('${k}')"><span class="mi" aria-hidden="true">${ic}</span><span>${l}</span></button>`,
      )
      .join("");
}
(function () {
  nvQuickRefresh();
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-qa-close]")) window.nvQuickClose();
  });
  document.addEventListener("keydown", (e) => {
    const sh = nvSheet();
    if (e.key === "Escape" && sh && sh.classList.contains("open")) window.nvQuickClose();
  });
  document.addEventListener("input", (e) => {
    if (e.target && e.target.id === "exSearch") {
      nvQuery = e.target.value;
      nvGridRefresh();
    }
  });
})();

// Hoje em seções: lembra aberta/fechada neste aparelho, mostra um resumo no cabeçalho e some quando está vazia.
const TS_KEY = "nexum-today-sections";
function tsState() {
  try {
    const v = JSON.parse(localStorage.getItem(TS_KEY) || "{}");
    return v && typeof v === "object" ? v : {};
  } catch (e) {
    return {};
  }
}
function tsText(id) {
  const el = document.getElementById(id);
  return el ? el.textContent.trim() : "";
}
function tsFilled(ids) {
  return ids.filter((id) => {
    const el = document.getElementById(id);
    if (!el || el.textContent.trim() === "") return false;
    return !(el.dataset.mod && typeof moOn === "function" && !moOn(el.dataset.mod)); // módulo oculto não conta
  }).length;
}
function tsSummaries() {
  const n = tsFilled(["todayAssistant", "todayExec", "todayPlan", "todayFocus", "clToday"]);
  const on = (id) => typeof moOn !== "function" || moOn(id);
  const water = on("nutrition") ? tsText("waterPercent") : "";
  const streak = on("habits") ? tsText("cnStreak") : "";
  const mente = tsFilled(["todayStudy", "todayDream", "todayCheckin"]);
  return {
    agenda: { n, text: n ? (n === 1 ? "1 item" : n + " itens") : "" },
    corpo: { n: on("training") || on("nutrition") ? 1 : 0, text: water ? "Água " + water.replace(" da meta", "") : "" },
    mente: { n: 1, text: mente ? (mente === 1 ? "1 lembrete" : mente + " lembretes") : "" },
    balanco: {
      n: 1,
      text: streak && streak !== "0" ? "Sequência de " + streak + (streak === "1" ? " dia" : " dias") : "",
    },
  };
}
function tsRender() {
  const sums = tsSummaries();
  for (const key of Object.keys(sums)) {
    const box = document.getElementById("tsec-" + key);
    if (!box) continue;
    const sum = document.getElementById("tsSum-" + key);
    if (sum && sum.textContent !== sums[key].text) sum.textContent = sums[key].text;
    box.classList.toggle("ts-empty", !sums[key].n);
  }
}
(function () {
  const root = document.getElementById("page-today");
  if (!root) return;
  const saved = tsState();
  root.querySelectorAll("details.today-sec").forEach((box) => {
    const key = box.dataset.sec;
    if (typeof saved[key] === "boolean") box.open = saved[key];
    box.addEventListener("toggle", () => {
      const st = tsState();
      st[key] = box.open;
      try {
        localStorage.setItem(TS_KEY, JSON.stringify(st));
      } catch (e) {}
    });
  });
  let queued = false;
  const later = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      tsRender();
    });
  };
  new MutationObserver(later).observe(root, { childList: true, subtree: true, characterData: true });
  tsRender();
})();
