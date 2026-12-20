/* NEXUM LAB — foco do dia: "o que faço agora?", cronômetro de foco, hábitos por período,
   check-in compacto, sugestões para o Mentor e estados vazios. Carrega depois de app.js e review.js. */

/* ---------- Parte 1: funções puras (testadas em tests/focus.test.mjs) ---------- */
const FC_PERIODS = [
  ["morning", "Manhã"],
  ["afternoon", "Tarde"],
  ["night", "Noite"],
  ["any", "Durante o dia"],
];
const FC_QUOTES = [
  "Não espere vontade. Honre o compromisso.",
  "Comece pequeno. Começar já é vencer metade.",
  "Você não precisa de motivação, precisa do primeiro passo.",
  "Pequenas decisões. Uma vida em construção.",
  "Um dia ruim não apaga o caminho. Só não falhe duas vezes seguidas.",
  "Disciplina é escolher o que você quer mais, não o que quer agora.",
  "Faça agora a versão de 2 minutos. O resto vem junto.",
  "Quem você será em um ano depende do que você fizer hoje.",
  "Progresso, não perfeição.",
  "Feito é melhor que perfeito. Feito é melhor que adiado.",
  "O hábito que você evita é o que mais precisa de você.",
  "Hoje conta. Todo dia conta.",
];

function fcPeriod(time) {
  const m = /^(\d{1,2}):\d{2}$/.exec(time || "");
  if (!m) return "any";
  const h = +m[1];
  return h < 12 ? "morning" : h < 18 ? "afternoon" : "night";
}
function fcMinutes(time) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time || "");
  return m ? +m[1] * 60 + +m[2] : null;
}
function fcGreeting(hour) {
  return hour < 5 ? "Boa madrugada." : hour < 12 ? "Bom dia." : hour < 18 ? "Boa tarde." : "Boa noite.";
}
function fcQuote(dateStr) {
  const n = String(dateStr || "")
    .split("")
    .reduce((a, c) => a + c.charCodeAt(0), 0);
  return FC_QUOTES[n % FC_QUOTES.length];
}
function fcAddDays(dateStr, n) {
  const d = new Date(dateStr + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function fcDow(dateStr) {
  return new Date(dateStr + "T00:00:00Z").getUTCDay();
}
function fcIsScheduled(h, dateStr) {
  return h.active !== false && (h.frequency !== "weekly" || (h.days || []).includes(fcDow(dateStr)));
}
// Hábitos programados para o dia e ainda não feitos.
function fcPending(habits, checks, dateStr) {
  return (habits || []).filter((h) => fcIsScheduled(h, dateStr) && !(checks || {})[dateStr + "_" + h.id]);
}
// Próxima ação: primeiro o que tem horário já chegado (ou em até 1h), do mais antigo ao mais novo;
// depois o que não tem horário, na ordem da lista; por fim os horários mais tarde.
function fcPick(pending, nowMin, skipIds = []) {
  const list = pending.filter((h) => !skipIds.includes(h.id));
  if (!list.length) return null;
  const timed = list.filter((h) => fcMinutes(h.time) !== null).sort((a, b) => fcMinutes(a.time) - fcMinutes(b.time));
  const due = timed.filter((h) => fcMinutes(h.time) <= nowMin + 60);
  const later = timed.filter((h) => fcMinutes(h.time) > nowMin + 60);
  const untimed = list.filter((h) => fcMinutes(h.time) === null);
  return due[0] || untimed[0] || later[0] || null;
}
// Hábitos programados ontem e não feitos (regra: nunca falhe duas vezes seguidas).
function fcMissed(habits, checks, todayStr) {
  const y = fcAddDays(todayStr, -1);
  return (habits || []).filter(
    (h) =>
      fcIsScheduled(h, y) &&
      fcIsScheduled(h, todayStr) &&
      !(checks || {})[y + "_" + h.id] &&
      !(checks || {})[todayStr + "_" + h.id] &&
      !(h.createdAt && h.createdAt > y),
  );
}
// Sequência do hábito: dias programados consecutivos cumpridos (hoje pendente não quebra a sequência).
function fcHabitStreak(h, checks, todayStr) {
  let streak = 0;
  let d = todayStr;
  const floor = h.createdAt && /^\d{4}-\d{2}-\d{2}$/.test(h.createdAt) ? h.createdAt : fcAddDays(todayStr, -400);
  for (let i = 0; i < 400 && d >= floor; i++, d = fcAddDays(d, -1)) {
    if (!fcIsScheduled({ ...h, active: true }, d)) continue;
    if ((checks || {})[d + "_" + h.id]) streak++;
    else if (d !== todayStr) break;
  }
  return streak;
}
function fcMentorPrompt(kind, ctx) {
  const pend = ctx.pending.length ? ctx.pending.map((h) => h.name).join(", ") : "nenhum";
  const base = `Hoje já cumpri ${ctx.done} de ${ctx.total} compromissos. Pendentes: ${pend}.`;
  if (kind === "start")
    return `Estou procrastinando e não consigo começar. ${base} Me diga qual é o primeiro passo de 2 minutos que devo dar agora.`;
  if (kind === "plan")
    return `Monte meu plano para o resto do dia. ${base} Priorize no máximo 3 coisas e diga em que ordem fazer.`;
  if (kind === "now")
    return `O que eu faço agora? ${base} Olhe meus blocos do dia, a Aura Parfum e meus hábitos pendentes e me diga a única coisa que devo começar agora.`;
  if (kind === "why")
    return `Por que eu começo hábitos e não mantenho? ${base} Seja direto e me dê uma estratégia concreta.`;
  return base;
}

/* ---------- Parte 2: interface ---------- */
const FC_KEY = "nexumFocusTimer";
let fcSkipped = [];
let fcEditCheckin = false;
let fcTicker = null;

function fcReadTimer() {
  try {
    const t = JSON.parse(localStorage.getItem(FC_KEY) || "null");
    return t && t.habitId && Number.isFinite(t.endAt) ? t : null;
  } catch {
    return null;
  }
}
function fcWriteTimer(t) {
  try {
    if (t) localStorage.setItem(FC_KEY, JSON.stringify(t));
    else localStorage.removeItem(FC_KEY);
  } catch {}
}
const fcClock = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
};
const fcNowMin = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};

window.fcStart = (id, minutes) => {
  const h = data.habits.find((x) => x.id === id);
  if (!h) return;
  fcWriteTimer({ habitId: id, endAt: Date.now() + minutes * 60000, minutes, name: h.name });
  renderFocusCard();
};
window.fcCancel = () => {
  fcWriteTimer(null);
  renderFocusCard();
};
window.fcDone = (id) => {
  fcWriteTimer(null);
  toggleHabit(id, true);
};
window.fcMin = (id) => {
  fcWriteTimer(null);
  toggleHabit(id, true);
  data.minDone = data.minDone && typeof data.minDone === "object" ? data.minDone : {};
  data.minDone[checkKey(id)] = true;
  save();
  toast("O mínimo conta. Você manteve o hábito vivo. ✓", "ok");
};
window.fcSkip = (id) => {
  fcSkipped.push(id);
  renderFocusCard();
};
window.fcMore = (id, minutes) => {
  fcStart(id, minutes);
};

function fcTick() {
  const t = fcReadTimer();
  const el = document.getElementById("fcClock");
  if (!t) {
    clearInterval(fcTicker);
    fcTicker = null;
    return;
  }
  const left = t.endAt - Date.now();
  if (left <= 0) {
    clearInterval(fcTicker);
    fcTicker = null;
    if (!t.notified) {
      fcWriteTimer({ ...t, notified: true });
      try {
        playRestBeep();
      } catch {}
      toast("Tempo de foco encerrado. Concluiu?", "ok");
    }
    renderFocusCard();
  } else if (el) el.textContent = fcClock(left);
}

function renderFocusCard() {
  const box = document.getElementById("todayFocus");
  if (!box) return;
  const t0 = today();
  const sched = data.habits.filter((h) => fcIsScheduled(h, t0));
  const pending = fcPending(data.habits, data.checks, t0);
  const timer = fcReadTimer();
  const th = timer && data.habits.find((h) => h.id === timer.habitId);
  if (timer && (!th || data.checks[checkKey(timer.habitId)])) fcWriteTimer(null);
  const live = timer && th && !data.checks[checkKey(timer.habitId)] ? timer : null;

  if (live) {
    const left = live.endAt - Date.now();
    if (left > 0) {
      box.innerHTML = `<div class="fc-card running"><span class="fc-eyebrow">EM FOCO</span><h3>${esc(th.name)}</h3><div class="fc-clock" id="fcClock" role="timer">${fcClock(left)}</div><p class="fc-hint">Só isto. Esconda o celular e fique com uma coisa.</p><div class="fc-actions"><button type="button" class="primary" data-on-click="fcDone('${th.id}')">Concluí ✓</button><button type="button" data-on-click="fcCancel()">Cancelar</button></div></div>`;
      if (!fcTicker) fcTicker = setInterval(fcTick, 500);
    } else {
      box.innerHTML = `<div class="fc-card done-time"><span class="fc-eyebrow">TEMPO ENCERRADO</span><h3>${esc(th.name)}</h3><p class="fc-hint">Você começou. Isso é o mais difícil. Concluiu?</p><div class="fc-actions"><button type="button" class="primary" data-on-click="fcDone('${th.id}')">Concluí ✓</button><button type="button" data-on-click="fcMore('${th.id}',10)">+10 min</button><button type="button" data-on-click="fcCancel()">Ainda não</button></div></div>`;
    }
    return;
  }
  if (fcTicker) {
    clearInterval(fcTicker);
    fcTicker = null;
  }

  if (!sched.length) {
    box.innerHTML = `<div class="fc-card"><span class="fc-eyebrow">FOCO AGORA</span><h3>Nenhum compromisso para hoje</h3><p class="fc-hint">Escolha uma coisa pequena para construir. Uma só.</p><div class="fc-actions"><button type="button" class="primary" data-on-click="showPage('habits')">Criar um hábito</button></div></div>`;
    return;
  }
  if (!pending.length) {
    box.innerHTML = `<div class="fc-card complete"><span class="fc-eyebrow">DIA CUMPRIDO</span><h3>Tudo feito hoje. ✓</h3><p class="fc-hint">Feche o dia: registre uma gratidão e descanse sem culpa.</p></div>`;
    return;
  }
  const missed = fcMissed(data.habits, data.checks, t0);
  const pickFrom = (skip) =>
    fcPick(
      pending.filter((h) => missed.some((m) => m.id === h.id)),
      fcNowMin(),
      skip,
    ) || fcPick(pending, fcNowMin(), skip);
  let next = pickFrom(fcSkipped);
  if (!next) {
    fcSkipped = [];
    next = pickFrom([]);
  }
  const isMissed = missed.some((m) => m.id === next.id);
  const idle = !isMissed && new Date().getHours() >= 14 && pending.length === sched.length;
  const eyebrow = isMissed ? "NUNCA FALHE DUAS VEZES" : idle ? "O DIA ESTÁ PASSANDO" : "FOCO AGORA";
  const meta = [next.target, next.time ? "às " + next.time : "", next.category].filter(Boolean).join(" · ");
  const more = pending.length - 1;
  const hint = next.minimal
    ? `Dia difícil? Faça só a versão mínima: <b>${esc(next.minimal)}</b>.`
    : isMissed
      ? "Ontem ficou de fora. Hoje, comece só por 2 minutos."
      : idle
        ? "Nada feito ainda. Comece pela menor coisa possível, agora."
        : "Comece só por 2 minutos. Depois você decide se continua.";
  box.innerHTML = `<div class="fc-card${isMissed || idle ? " warn" : ""}"><span class="fc-eyebrow">${eyebrow}</span><h3>${esc(next.name)}</h3><p class="fc-meta">${esc(meta)}</p><p class="fc-hint">${hint}</p><div class="fc-actions"><button type="button" class="primary fc-main" data-on-click="fcDone('${next.id}')">Já fiz ✓</button>${next.minimal ? `<button type="button" class="fc-min" data-on-click="fcMin('${next.id}')">Fiz o mínimo</button>` : ""}<button type="button" data-on-click="fcStart('${next.id}',10)">Foco 10 min</button><button type="button" data-on-click="fcStart('${next.id}',25)">25 min</button></div>${more > 0 ? `<div class="fc-foot"><span>Faltam ${pending.length} hoje</span><button type="button" class="linklike" data-on-click="fcSkip('${next.id}')">Outro agora ↻</button></div>` : ""}</div>`;
}

function renderTodayHead() {
  const g = document.getElementById("todayGreeting");
  const nm = typeof data !== "undefined" && data.panel && data.panel.name ? data.panel.name : "";
  if (g)
    g.textContent = nm
      ? fcGreeting(new Date().getHours()).replace(/\.$/, ", " + nm + ".")
      : fcGreeting(new Date().getHours());
  const eb = document.querySelector(".today-head .dashboard-eyebrow");
  if (eb) eb.lastChild.textContent = nm ? " BEM-VINDO, " + nm.toUpperCase() : " NEXUM LAB · HOJE";
  const q = document.getElementById("todayQuote");
  if (q) q.textContent = fcQuote(today());
}

function renderTodayHabitsGrouped() {
  const box = document.getElementById("todayHabits");
  if (!box) return;
  const t0 = today();
  const hs = data.habits.filter((h) => fcIsScheduled(h, t0));
  if (!hs.length) return; // mantém a mensagem original
  const isDone = (h) => !!data.checks[checkKey(h.id)];
  const row = (h) =>
    `<div class="habit ${isDone(h) ? "done" : ""}"><input type="checkbox" aria-label="${esc(h.name)}" ${isDone(h) ? "checked" : ""} data-on-change="toggleHabit('${h.id}',this.checked)"><div class="name"><div>${esc(h.name)}${data.minDone && data.minDone[checkKey(h.id)] && isDone(h) ? ' <span class="hb-min">mínimo</span>' : ""}</div><div class="meta">${esc(h.target || h.category)} ${h.time ? "· " + esc(h.time) : ""}</div></div><span class="pill">${esc(h.category)}</span></div>`;
  const pending = hs.filter((h) => !isDone(h));
  const done = hs.filter(isDone);
  const groups = FC_PERIODS.map(([k, label]) => [
    label,
    pending.filter((h) => fcPeriod(h.time) === k).sort((a, b) => (fcMinutes(a.time) ?? 0) - (fcMinutes(b.time) ?? 0)),
  ]).filter(([, l]) => l.length);
  const titled = groups.length > 1;
  let html = groups
    .map(
      ([label, list]) =>
        (titled ? `<div class="hp-title">${label}<span>${list.length}</span></div>` : "") + list.map(row).join(""),
    )
    .join("");
  if (!pending.length) html = '<div class="empty">Tudo cumprido hoje. Bom trabalho.</div>';
  if (done.length)
    html += `<details class="hp-done"><summary>Concluídos <span>${done.length}</span></summary>${done.map(row).join("")}</details>`;
  const wasOpen = box.querySelector(".hp-done")?.open;
  box.innerHTML = html;
  if (wasOpen) box.querySelector(".hp-done").open = true;
}

// Check-in: depois de preenchido vira uma linha compacta.
const _fcOrigCheckin = renderCheckinCard;
renderCheckinCard = function () {
  const box = document.getElementById("todayCheckin");
  if (!box) return;
  const cur = rvCheckin(data, today());
  const filled = RV_FACTORS.every(([k]) => cur[k]);
  if (!filled || fcEditCheckin) {
    _fcOrigCheckin();
    if (filled)
      box.insertAdjacentHTML(
        "beforeend",
        `<div class="ci-close"><button type="button" class="small" data-on-click="fcCheckinEdit(false)">Pronto</button></div>`,
      );
    return;
  }
  box.innerHTML = `<div class="ci-compact"><span>✓ Check-in feito</span><span class="ci-sum">${RV_FACTORS.map(([k, l]) => `${l} ${cur[k]}`).join(" · ")}</span><button type="button" class="small" data-on-click="fcCheckinEdit(true)">Editar</button></div>`;
};
window.fcCheckinEdit = (v) => {
  fcEditCheckin = !!v;
  renderCheckinCard();
};

// Mentor: sugestões de conversa com o contexto do dia.
function fcMentorChips() {
  const box = document.getElementById("mentorChips");
  if (!box || box.dataset.ready) return;
  box.dataset.ready = "1";
  const items = [
    ["now", "O que eu faço agora?"],
    ["start", "Estou procrastinando"],
    ["plan", "Monte meu plano de hoje"],
    ["why", "Por que não mantenho hábitos?"],
    ["week", "Analise minha semana"],
  ];
  box.innerHTML = items.map(([k, l]) => `<button type="button" class="chip" data-chip="${k}">${l}</button>`).join("");
  box.addEventListener("click", (e) => {
    const b = e.target.closest("[data-chip]");
    if (!b) return;
    if (b.dataset.chip === "week") return rvAskMentor();
    const pending = fcPending(data.habits, data.checks, today());
    const total = data.habits.filter((h) => fcIsScheduled(h, today())).length;
    const input = document.getElementById("mentorInput");
    input.value = fcMentorPrompt(b.dataset.chip, { pending, total, done: total - pending.length });
    input.focus();
  });
  const msgs = document.getElementById("mentorMessages");
  const sync = () => box.classList.toggle("hidden", !msgs.querySelector(".mentor-welcome"));
  new MutationObserver(sync).observe(msgs, { childList: true });
  sync();
}

// Hábitos: sequência de cada um.
function renderHabitStreaks() {
  document.querySelectorAll("#habitList .listitem").forEach((el, i) => {
    const h = data.habits[i];
    const meta = el.querySelector(".meta");
    if (!h || !meta || meta.querySelector(".hb-streak")) return;
    const s = fcHabitStreak(h, data.checks, today());
    meta.insertAdjacentHTML("beforeend", s >= 2 ? ` <span class="hb-streak">🔥 ${s} seguidos</span>` : "");
  });
}

// Estados vazios: Evolução física e Treino.
window.bodyOpenForm = () => {
  const f = document.getElementById("bodyFold");
  if (!f) return;
  f.open = true;
  f.scrollIntoView({ behavior: "smooth", block: "start" });
  setTimeout(() => document.getElementById("bodyWeight")?.focus(), 250);
};
function renderPhysicalEmpty() {
  const empty = !(data.body || []).length;
  const chart = document.querySelector("#page-physical .pv-chart-card");
  if (chart) chart.classList.toggle("hidden", empty);
  const sum = document.getElementById("bodySummary");
  if (sum && empty)
    sum.innerHTML = `<div class="pv-empty-cta"><strong>Comece pela primeira medida</strong><p>Só o peso já basta. A evolução aparece a partir da segunda avaliação.</p><button type="button" class="primary" data-on-click="bodyOpenForm()">Registrar primeira avaliação</button></div>`;
}
function renderTrainingEmpty() {
  const title = document.getElementById("thTitle");
  if (!title) return;
  const none = !(data.workoutPrograms || []).length;
  const text = document.getElementById("thText");
  const cta = document.getElementById("thCta");
  if (none) {
    title.textContent = "Monte sua primeira ficha.";
    text.textContent = "Sem plano não há treino. Leva 2 minutos e depois é só apertar iniciar.";
    cta.innerHTML = "Criar minha ficha <span>→</span>";
    cta.setAttribute("data-on-click", "trainingNavigate('create')");
  } else {
    title.textContent = "Hora de evoluir.";
    text.textContent = "Escolha uma ficha e entre em execução.";
    cta.innerHTML = "Ver minhas fichas <span>→</span>";
    cta.setAttribute("data-on-click", "trainingNavigate('library')");
  }
}

(function () {
  const _renderToday = renderToday;
  renderToday = function () {
    _renderToday();
    renderTodayHead();
    renderTodayHabitsGrouped();
    renderFocusCard();
  };
  const _renderHabits = renderHabits;
  renderHabits = function () {
    _renderHabits();
    renderHabitStreaks();
  };
  const _renderPhysical = renderPhysical;
  renderPhysical = function () {
    _renderPhysical();
    renderPhysicalEmpty();
  };
  const _renderTraining = renderTraining;
  renderTraining = function () {
    _renderTraining();
    renderTrainingEmpty();
  };
})();
fcMentorChips();
renderAll();
