/* Painel inicial personalizável: o usuário escolhe e ordena os cards (atalhos com resumo) que aparecem em Hoje. */
const DP_CATALOG = [
  { id: "add_food", icon: "🍽️", title: "Adicionar alimento", hint: "Calculadora de macros" },
  { id: "macros", icon: "🥩", title: "Macros de hoje", hint: "Calorias e proteína do dia" },
  { id: "agua", icon: "💧", title: "Água", hint: "Consumo do dia, com botão +250 ml" },
  { id: "habitos", icon: "✅", title: "Hábitos de hoje", hint: "Quantos já foram feitos" },
  { id: "treino", icon: "💪", title: "Treino", hint: "Central de treino e treinos da semana" },
  { id: "peso", icon: "⚖️", title: "Evolução física", hint: "Último peso registrado" },
  { id: "estudo", icon: "✎", title: "Estudo", hint: "Tempo estudado na semana" },
  { id: "leitura", icon: "📚", title: "Leitura", hint: "Livro atual e progresso" },
  { id: "execucao", icon: "⚑", title: "Execução", hint: "Projeto principal e próxima ação" },
  { id: "sonhos", icon: "✨", title: "Sonhos", hint: "Visualize e cumpra seus compromissos" },
  { id: "plano", icon: "🧭", title: "Plano de vida", hint: "Manhã protegida, trilhas e trocas" },
  { id: "metas", icon: "🎯", title: "Metas", hint: "Metas e Roda da vida" },
  { id: "revisao", icon: "🔁", title: "Revisão semanal", hint: "Para onde a semana foi" },
  { id: "mentor", icon: "🕯️", title: "Mentor", hint: "Conversa direta" },
  { id: "gratidao", icon: "♡", title: "Gratidão", hint: "Diário" },
  { id: "falhas", icon: "↗", title: "Falhas", hint: "Registre e corrija" },
  { id: "financas", icon: "💰", title: "Finanças", hint: "Seus projetos financeiros" },
  { id: "recap", icon: "📊", title: "Recap do mês", hint: "Resumo em histórias" },
  { id: "guia", icon: "📖", title: "Como usar o app", hint: "Guia de cada função" },
];
function dpDefault() {
  return ["add_food", "agua", "habitos", "treino"];
}
const DP_PAGES = {
  add_food: "nutrition",
  macros: "nutrition",
  treino: "training",
  peso: "physical",
  estudo: "study",
  leitura: "books",
  execucao: "exec",
  metas: "goals",
  plano: "vision",
  sonhos: "dream",
  revisao: "review",
  mentor: "mentor",
  gratidao: "gratitude",
  falhas: "failures",
  financas: "independencia",
};
// Garante a forma de data.panel: nome curto e lista de ids conhecidos, sem repetição.
function dpNormalize(raw) {
  const p = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {},
    known = new Set(DP_CATALOG.map((c) => c.id)),
    cards = Array.isArray(p.cards) ? [...new Set(p.cards.map(String).filter((id) => known.has(id)))] : null;
  return {
    name: String(p.name || "")
      .trim()
      .slice(0, 30),
    cards,
  };
}
// O Mentor só existe para a conta administradora.
function dpAllowed(id) {
  if (typeof moDpOn === "function" && !moDpOn(id)) return false; // módulo oculto
  return id !== "mentor" || (typeof adminAuthorized !== "undefined" && adminAuthorized === true);
}
function dpIds(panel) {
  const p = dpNormalize(panel);
  return (p.cards === null ? dpDefault() : p.cards).filter(dpAllowed);
}
// Move um card uma posição (-1 sobe, +1 desce); devolve a nova lista.
function dpMove(ids, id, dir) {
  const a = ids.slice(),
    i = a.indexOf(id),
    j = i + dir;
  if (i < 0 || j < 0 || j >= a.length) return a;
  [a[i], a[j]] = [a[j], a[i]];
  return a;
}
// Classe de layout conforme a quantidade de cards (o grid se redistribui sozinho).
function dpLayout(n) {
  return n <= 1 ? "n1" : n === 2 ? "n2" : n === 3 ? "n3" : "nx";
}
const dpFmt = (v) => Math.round((Number(v) || 0) * 10) / 10;
// Resumo (texto principal, linha de apoio e % opcional) de cada card, a partir do contexto do dia.
function dpSummary(id, c) {
  const pct = (a, b) => (b > 0 ? Math.min(100, Math.round((a / b) * 100)) : 0);
  switch (id) {
    case "add_food":
      return { main: "+ Alimento", sub: `${dpFmt(c.kcal)} de ${c.kcalGoal} kcal hoje`, pct: pct(c.kcal, c.kcalGoal) };
    case "macros":
      return {
        main: `${dpFmt(c.protein)} g prot.`,
        sub: `meta ${c.proteinGoal} g · ${dpFmt(c.kcal)}/${c.kcalGoal} kcal`,
        pct: pct(c.protein, c.proteinGoal),
      };
    case "agua":
      return { main: c.waterLabel, sub: `meta ${c.waterGoalLabel}`, pct: pct(c.waterMl, c.waterGoalMl) };
    case "habitos":
      return {
        main: `${c.habitsDone}/${c.habitsTotal}`,
        sub: c.habitsTotal ? "feitos hoje" : "nenhum previsto hoje",
        pct: pct(c.habitsDone, c.habitsTotal),
      };
    case "treino":
      return { main: `${c.workoutsWeek} treino${c.workoutsWeek === 1 ? "" : "s"}`, sub: "nos últimos 7 dias" };
    case "peso":
      return c.weight
        ? { main: `${dpFmt(c.weight)} kg`, sub: c.weightDate ? "em " + c.weightDate : "" }
        : { main: "Registrar", sub: "nenhuma avaliação" };
    case "estudo":
      return { main: c.studyLabel, sub: "estudados na semana" };
    case "leitura":
      return c.book
        ? { main: c.book, sub: c.bookPct !== null ? c.bookPct + "% lido" : "lendo agora", pct: c.bookPct }
        : { main: "Sem livro", sub: "adicione um livro" };
    case "execucao":
      return c.execMain
        ? { main: c.execMain, sub: c.execNext ? "→ " + c.execNext : "defina a próxima ação" }
        : { main: "Definir projeto", sub: "um por vez" };
    case "sonhos":
      return c.dream
        ? {
            main: c.dream,
            sub: c.dreamNext ? "→ " + c.dreamNext : c.dreamSeen ? "visualizado hoje ✓" : "visualize hoje",
          }
        : { main: "Criar sonho", sub: "descreva em detalhes" };
    case "plano":
      return {
        main: `${c.morningDone}/5 da manhã`,
        sub: c.morningStreak ? `${c.morningStreak} dia(s) sem celular ao acordar` : "comece pelo celular só depois",
        pct: pct(c.morningDone, 5),
      };
    case "metas":
      return { main: `${c.goals} meta${c.goals === 1 ? "" : "s"}`, sub: "ativas" };
    default: {
      const d = DP_CATALOG.find((x) => x.id === id);
      return { main: d ? d.hint : "", sub: "" };
    }
  }
}

/* ---------- tela ---------- */
let dpEdit = false;
function dpState() {
  data.panel = dpNormalize(data.panel);
  return data.panel;
}
function dpContext() {
  const logs = (data.nutritionLog && data.nutritionLog[today()]) || [],
    sum = (k) => logs.reduce((a, x) => a + (Number(x[k]) || 0), 0),
    g = data.nutritionGoals || { kcal: 2200, protein: 160, carbs: 220, fat: 70 },
    hs = data.habits.filter(scheduled),
    since = typeof fcAddDays === "function" ? fcAddDays(today(), -6) : today(),
    body = (data.body || []).slice().sort((a, b) => (b.date || "").localeCompare(a.date || ""))[0],
    book = (data.books || []).find((b) => b.status === "reading"),
    st = data.study && Array.isArray(data.study.sessions) ? data.study.sessions : [],
    ex = data.exec || {},
    waterGoal = Math.max(250, Number(data.water?.goalMl) || 3000);
  return {
    kcal: sum("kcal"),
    kcalGoal: g.kcal || 0,
    protein: sum("protein"),
    proteinGoal: g.protein || 0,
    waterMl: waterTodayTotal(),
    waterGoalMl: waterGoal,
    waterLabel: formatWaterMl(waterTodayTotal()),
    waterGoalLabel: formatWaterMl(waterGoal),
    habitsDone: hs.filter((h) => data.checks[checkKey(h.id)]).length,
    habitsTotal: hs.length,
    workoutsWeek: (data.workoutSessions || []).filter((s) => (s.date || "") >= since).length,
    weight: body ? Number(body.bodyWeight ?? body.weight) || 0 : 0,
    weightDate: body && body.date ? body.date.slice(8, 10) + "/" + body.date.slice(5, 7) : "",
    morningDone: typeof vsState === "function" ? (vsState().morning.log[today()] || []).length : 0,
    morningStreak: typeof vsState === "function" ? vsMorningStreak(vsState().morning.log, today()) : 0,
    studyLabel:
      typeof stFmtMin === "function" && typeof stWeekStats === "function"
        ? stFmtMin(stWeekStats(st, today()).minutes)
        : "—",
    book: book ? book.title : "",
    bookPct: book && book.total ? Math.min(100, Math.round(((book.current || 0) / book.total) * 100)) : null,
    execMain: ex.main && ex.main.name ? ex.main.name : "",
    execNext: ex.next && ex.next.text ? ex.next.text : "",
    dream: (() => {
      const x = typeof drPick === "function" && data.dreams ? drPick(data.dreams.list, today()) : null;
      return x ? x.title : "";
    })(),
    dreamNext: (() => {
      const x = typeof drPick === "function" && data.dreams ? drPick(data.dreams.list, today()) : null,
        n = x && typeof drNextStep === "function" ? drNextStep(x) : null;
      return n ? n.text : "";
    })(),
    dreamSeen: (() => {
      const x = typeof drPick === "function" && data.dreams ? drPick(data.dreams.list, today()) : null;
      return !!(x && data.dreams.log && (data.dreams.log[today()] || []).includes(x.id));
    })(),
    goals: (data.goals || []).filter((x) => x && !x.done).length,
  };
}
function dpCardHtml(id, ctx) {
  const d = DP_CATALOG.find((x) => x.id === id);
  if (!d) return "";
  const s = dpSummary(id, ctx);
  return (
    `<div class="dp-card" data-card="${id}"><button type="button" class="dp-main" data-on-click="dpGo('${id}')"><span class="dp-ico" aria-hidden="true">${d.icon}</span>` +
    `<span class="dp-title">${esc(d.title)}</span><strong class="dp-val">${esc(s.main)}</strong>` +
    (s.sub ? `<small class="dp-sub">${esc(s.sub)}</small>` : "") +
    (s.pct !== undefined && s.pct !== null ? `<span class="dp-bar"><i style="width:${s.pct}%"></i></span>` : "") +
    `</button>` +
    (id === "agua"
      ? `<button type="button" class="dp-quick" data-on-click="addWater(250)" aria-label="Adicionar 250 ml de água">+250 ml</button>`
      : "") +
    `</div>`
  );
}
function dpEditHtml(ids) {
  const rest = DP_CATALOG.filter((c) => !ids.includes(c.id) && dpAllowed(c.id)),
    by = (id) => DP_CATALOG.find((c) => c.id === id);
  return (
    `<div class="dp-edit"><label>Como devo te chamar?</label><input maxlength="30" value="${esc(dpState().name)}" placeholder="Seu nome" data-on-change="dpSetName(this.value)">` +
    `<h4>No seu painel</h4>` +
    (ids.length
      ? ids
          .map(
            (id, i) =>
              `<div class="dp-row"><span>${by(id).icon} ${esc(by(id).title)}</span><span class="dp-btns"><button type="button" class="small" data-on-click="dpMoveCard('${id}',-1)" aria-label="Subir"${i === 0 ? " disabled" : ""}>↑</button><button type="button" class="small" data-on-click="dpMoveCard('${id}',1)" aria-label="Descer"${i === ids.length - 1 ? " disabled" : ""}>↓</button><button type="button" class="small danger" data-on-click="dpToggle('${id}')" aria-label="Remover">✕</button></span></div>`,
          )
          .join("")
      : '<p class="meta">Nenhum card. Adicione abaixo.</p>') +
    `<h4>Disponíveis</h4>` +
    (rest.length
      ? rest
          .map(
            (c) =>
              `<div class="dp-row"><span>${c.icon} ${esc(c.title)}<small class="meta"> · ${esc(c.hint)}</small></span><button type="button" class="small primary" data-on-click="dpToggle('${c.id}')">+ Adicionar</button></div>`,
          )
          .join("")
      : '<p class="meta">Todos os cards já estão no painel.</p>') +
    `<div class="actions"><button type="button" class="small" data-on-click="dpReset()">Restaurar padrão</button><button type="button" class="small primary" data-on-click="dpEditToggle()">Pronto</button></div></div>`
  );
}
function dpRender() {
  const box = document.getElementById("todayPanel");
  if (!box || typeof data === "undefined") return;
  const ids = dpIds(data.panel),
    ctx = dpContext();
  box.innerHTML =
    `<div class="dp-top"><b>${dpState().name ? "Bem-vindo, " + esc(dpState().name) : "Seu painel"}</b><button type="button" class="small" data-on-click="dpEditToggle()">${dpEdit ? "Fechar" : "⚙ Personalizar"}</button></div>` +
    (dpEdit
      ? dpEditHtml(ids)
      : (!dpState().name
          ? `<form class="dp-name" data-on-submit="dpNameForm(event)"><input name="n" maxlength="30" placeholder="Como devo te chamar?" aria-label="Seu nome"><button class="small primary" type="submit">Salvar</button></form>`
          : "") +
        (ids.length
          ? `<div class="dp-grid dp-${dpLayout(ids.length)}">${ids.map((id) => dpCardHtml(id, ctx)).join("")}</div>`
          : '<p class="meta">Painel vazio. Toque em «Personalizar» para escolher seus atalhos.</p>'));
}
function dpAfterChange() {
  save();
  dpRender();
  if (typeof renderTodayHead === "function") renderTodayHead();
}
window.dpEditToggle = () => {
  dpEdit = !dpEdit;
  dpRender();
};
window.dpSetName = (v) => {
  dpState().name = String(v || "")
    .trim()
    .slice(0, 30);
  dpAfterChange();
};
window.dpNameForm = (ev) => {
  ev.preventDefault();
  window.dpSetName(new FormData(ev.target).get("n"));
};
window.dpToggle = (id) => {
  const p = dpState(),
    ids = dpIds(p);
  p.cards = ids.includes(id) ? ids.filter((x) => x !== id) : ids.concat(id);
  p.cards = dpNormalize(p).cards;
  dpAfterChange();
};
window.dpMoveCard = (id, dir) => {
  const p = dpState();
  p.cards = dpMove(dpIds(p), id, Number(dir));
  dpAfterChange();
};
window.dpReset = () => {
  dpState().cards = null;
  dpAfterChange();
};
window.dpGo = (id) => {
  if (id === "recap") return rcOpen();
  if (id === "guia") return helpOpen();
  if (id === "agua" || id === "habitos") {
    const el = document.getElementById(id === "agua" ? "waterConsumed" : "todayHabits");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }
  const page = DP_PAGES[id];
  if (!page) return;
  showPage(page);
  window.scrollTo(0, 0);
  if (id === "add_food")
    setTimeout(() => {
      const f = document.getElementById("nutritionFoodSearch");
      if (f) {
        f.scrollIntoView({ block: "center" });
        f.focus();
      }
    }, 60);
};
