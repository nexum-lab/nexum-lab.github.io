/* NEXUM LAB — Execução: um projeto principal por vez, estacionamento de ideias, trava de troca (só na revisão),
   placar diário de execução e rotinas prontas (turno da noite / dia normal).
   Dados em data.exec = { main, parking, done, overrides, reviewDay }. Carrega depois de assistant.js. */

/* ---------- Parte 1: funções puras (testadas em tests/exec.test.mjs) ---------- */
function exDow(dateKey) {
  return new Date(dateKey + "T12:00:00").getDay();
}
function exAddDays(dateKey, n) {
  const d = new Date(dateKey + "T12:00:00");
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}
// Rotinas prontas. "turno": acorda 13:30, treina 14:00, trabalha 23:00–07:30, dorme ~09:30. "normal": dia comum (férias).
function exRoutine(mode) {
  const b = (id, kind, name, time, minutes, shortcut) => ({
    id,
    kind,
    name,
    time,
    minutes,
    days: "all",
    shortcut: shortcut || "",
    playlist: "",
    active: true,
  });
  return mode === "turno"
    ? [
        b("as-treino", "treino", "Treino", "14:00", 90),
        b("as-estudo", "estudo", "Estudo", "16:00", 60, "Foco Estudo"),
        b("as-leitura", "leitura", "Leitura", "17:15", 30, "Foco Leitura"),
        b("as-projeto", "projeto", "Projeto principal", "17:45", 90, "Foco Projeto"),
        b("as-organizar", "outro", "Organizar o dia seguinte", "21:30", 20),
        b("as-sono", "sono", "Dormir", "09:30", 30),
      ]
    : [
        b("as-treino", "treino", "Treino", "08:00", 90),
        b("as-estudo", "estudo", "Estudo", "10:00", 60, "Foco Estudo"),
        b("as-projeto", "projeto", "Projeto principal", "11:00", 90, "Foco Projeto"),
        b("as-leitura", "leitura", "Leitura", "15:00", 30, "Foco Leitura"),
        b("as-organizar", "outro", "Organizar o dia seguinte", "21:00", 20),
        b("as-sono", "sono", "Dormir", "22:30", 30),
      ];
}
// Placar do dia: blocos do assistente concluídos / programados naquele dia.
function exDayScore(blocks, log, dateKey) {
  const dow = exDow(dateKey),
    list = (Array.isArray(blocks) ? blocks : []).filter(
      (b) => b && b.active !== false && asDaysList(b.days).includes(dow),
    ),
    day = (log && log[dateKey]) || {},
    done = list.filter((b) => day[b.id] && day[b.id].doneAt).length;
  return { done, total: list.length, pct: list.length ? Math.round((done / list.length) * 100) : 0 };
}
// Últimos 7 dias (do mais antigo ao de hoje) e a média dos dias que tinham blocos.
function exWeek(blocks, log, todayKey) {
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const key = exAddDays(todayKey, -i);
    days.push({ key, ...exDayScore(blocks, log, key) });
  }
  const used = days.filter((d) => d.total > 0);
  return { days, avg: used.length ? Math.round(used.reduce((s, d) => s + d.pct, 0) / used.length) : 0 };
}
// Dias (entre os últimos n, contando hoje) em que algum bloco do tipo foi concluído.
function exKindDays(blocks, log, todayKey, kind, n) {
  const ids = (Array.isArray(blocks) ? blocks : []).filter((b) => b && b.kind === kind).map((b) => b.id);
  let c = 0;
  for (let i = 0; i < n; i++) {
    const day = (log && log[exAddDays(todayKey, -i)]) || {};
    if (ids.some((id) => day[id] && day[id].doneAt)) c++;
  }
  return c;
}
// Dia "ok": mínimo do Dia difícil cumprido, ou pelo menos 60% dos blocos concluídos.
function exDayOk(blocks, log, hardDays, key) {
  if (hardDays && hardDays[key]) return true;
  const s = exDayScore(blocks, log, key);
  return s.total > 0 && s.pct >= 60;
}
// Sequência de dias ok até hoje (hoje ainda aberto não quebra a sequência).
function exStreak(blocks, log, hardDays, todayKey) {
  let n = 0,
    key = todayKey;
  if (!exDayOk(blocks, log, hardDays, key)) key = exAddDays(key, -1);
  for (let i = 0; i < 365 && exDayOk(blocks, log, hardDays, key); i++) {
    n++;
    key = exAddDays(key, -1);
  }
  return n;
}
// Gatilhos mais frequentes nas quedas (retrospectiva), do mais comum para o menos.
function exTriggerCounts(autopsies) {
  const m = {};
  for (const q of Array.isArray(autopsies) ? autopsies : []) if (q && q.trigger) m[q.trigger] = (m[q.trigger] || 0) + 1;
  return Object.entries(m).sort((a, b) => b[1] - a[1]);
}
// Ontem tinha blocos e não fechou (menos de 60%): "nunca falhe duas vezes".
function exFailedYesterday(blocks, log, hardDays, todayKey) {
  const y = exAddDays(todayKey, -1);
  return exDayScore(blocks, log, y).total > 0 && !exDayOk(blocks, log, hardDays, y);
}
// Troca de projeto só no dia da revisão semanal (padrão: domingo) ou quando não há projeto principal.
function exCanSwitch(dateKey, reviewDay, hasMain) {
  return !hasMain || exDow(dateKey) === (Number.isInteger(reviewDay) ? reviewDay : 0);
}
function exNormalize(raw) {
  const x = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {},
    list = (v) => (Array.isArray(v) ? v.filter((i) => i && typeof i === "object") : []),
    text = (v, n) => String(v || "").slice(0, n);
  const m = x.main && typeof x.main === "object" && !Array.isArray(x.main) && x.main.name ? x.main : null;
  x.main = m
    ? {
        id: String(m.id || "p" + Date.now()),
        name: text(m.name, 80),
        why: text(m.why, 400),
        pct: Math.min(100, Math.max(0, Math.round(Number(m.pct)) || 0)),
        startedAt: text(m.startedAt, 10),
      }
    : null;
  x.parking = list(x.parking).map((p) => ({ id: String(p.id || ""), text: text(p.text, 120), at: text(p.at, 10) }));
  x.done = list(x.done);
  x.overrides = list(x.overrides);
  const h = x.hard && typeof x.hard === "object" && !Array.isArray(x.hard) ? x.hard : {};
  x.hard = { date: text(h.date, 10), items: [0, 1, 2].map((i) => !!(Array.isArray(h.items) && h.items[i])) };
  const hd = x.hardDays && typeof x.hardDays === "object" && !Array.isArray(x.hardDays) ? x.hardDays : {};
  x.hardDays = {};
  for (const k of Object.keys(hd).sort().slice(-90)) if (/^\d{4}-\d{2}-\d{2}$/.test(k) && hd[k]) x.hardDays[k] = true;
  x.rules = list(x.rules)
    .map((r) => ({
      id: String(r.id || "")
        .replace(/[^\w-]/g, "")
        .slice(0, 30),
      when: text(r.when, 80),
      then: text(r.then, 100),
      time: /^\d{2}:\d{2}$/.test(String(r.time || "")) ? r.time : "",
    }))
    .filter((r) => r.id && r.when && r.then)
    .slice(0, 12);
  const nx = x.next && typeof x.next === "object" && !Array.isArray(x.next) ? x.next : {};
  x.next = { for: text(nx.for, 10), text: text(nx.text, 140) };
  x.autopsies = list(x.autopsies)
    .map((q) => ({
      date: text(q.date, 10),
      project: text(q.project, 80),
      pct: Math.min(100, Math.max(0, Math.round(Number(q.pct)) || 0)),
      what: text(q.what, 300),
      trigger: text(q.trigger, 40),
      next: text(q.next, 300),
    }))
    .slice(-30);
  x.trainTarget = Number.isInteger(x.trainTarget) && x.trainTarget >= 1 && x.trainTarget <= 7 ? x.trainTarget : 5;
  x.reviewDay = Number.isInteger(x.reviewDay) && x.reviewDay >= 0 && x.reviewDay <= 6 ? x.reviewDay : 0;
  return x;
}

/* ---------- Parte 2: tela ---------- */
const EX_TRIGGERS = [
  "Perdi a motivação",
  "Ideia nova mais empolgante",
  "Cansaço/baixa energia",
  "Falta de tempo",
  "Ficou difícil",
  "Outro",
];
const EX_DAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
let exSwitchFor = "";
let exAbandoning = false;
function exState() {
  data.exec = exNormalize(data.exec);
  return data.exec;
}
const EX_HARD = [
  "Levantar da cama e tomar água",
  "Comer e tomar o remédio",
  "10 min no projeto principal (ou um treino leve)",
];
function exHardOn() {
  return exState().hard.date === today();
}
function exHardHtml() {
  const s = exState();
  if (!exHardOn())
    return `<button type="button" class="small ex-hard-btn" data-on-click="exHardStart()">🌧 Hoje está difícil</button>`;
  const all = s.hard.items.every(Boolean);
  return (
    `<div class="ex-hard"><strong>Dia difícil: só o mínimo</strong><small class="meta">Hoje basta isso. Cumprindo os 3, o dia conta e a sequência continua.</small>` +
    EX_HARD.map(
      (t, i) =>
        `<label class="as-check"><input type="checkbox" ${s.hard.items[i] ? "checked" : ""} data-on-change="exHardCheck(${i},this.checked)"> ${esc(t)}</label>`,
    ).join("") +
    (all ? `<div class="ex-ok">Mínimo cumprido ✔ A sequência continua.</div>` : "") +
    `<button type="button" class="small" data-on-click="exHardEnd()">Voltar ao dia normal</button></div>`
  );
}
function exScoreHtml() {
  const a = asState(),
    s = exState(),
    wk = exWeek(a.blocks, a.log, today()),
    t = wk.days[wk.days.length - 1],
    streak = exStreak(a.blocks, a.log, s.hardDays, today());
  return (
    `<div class="ex-score"><div><strong>${t.done}/${t.total}</strong><small>blocos hoje · ${t.pct}%</small></div><div><strong>${wk.avg}%</strong><small>média 7 dias</small></div><div><strong>${streak}</strong><small>dias seguidos</small></div></div>` +
    `<div class="ex-week">${wk.days.map((d) => `<i title="${esc(d.key)}: ${d.pct}%" style="height:${Math.max(6, d.pct)}%"></i>`).join("")}</div>`
  );
}
function exNextHtml() {
  const s = exState(),
    a = asState(),
    t = today(),
    tomorrow = exAddDays(t, 1),
    failed = exFailedYesterday(a.blocks, a.log, s.hardDays, t),
    mine = s.next.for === t && s.next.text;
  return (
    (failed
      ? `<div class="ex-fail">Ontem não fechou. A regra é nunca falhar duas vezes: hoje não pode escapar.</div>`
      : "") +
    (mine ? `<div class="as-first">🎯 Sua ação mínima de hoje: <b>${esc(s.next.text)}</b></div>` : "") +
    `<form class="ex-next" data-on-submit="exSetNext(event)"><input name="text" maxlength="140" required placeholder="Amanhã, a menor ação que não posso deixar de fazer é…" value="${esc(s.next.for === tomorrow ? s.next.text : "")}"><button class="small">Salvar</button></form>`
  );
}
function exRulesHtml() {
  const s = exState();
  return s.rules.length
    ? `<div class="ex-rules">${s.rules.map((r) => `<div class="ex-rule">Se <b>${esc(r.when)}</b>, então <b>${esc(r.then)}</b>${r.time ? ` <small>(${esc(r.time)})</small>` : ""}</div>`).join("")}</div>`
    : "";
}
function exTodayRender() {
  const box = document.getElementById("todayExec");
  if (!box || typeof data === "undefined") return;
  const s = exState();
  box.innerHTML = s.main
    ? `<div class="ex-card"><span class="as-eyebrow">PROJETO PRINCIPAL</span><strong>${esc(s.main.name)}</strong>` +
      `<div class="progress"><i style="width:${s.main.pct}%"></i></div><small class="meta">${s.main.pct}% concluído</small>` +
      (s.main.why ? `<p class="ex-why">Por que importa: ${esc(s.main.why)}</p>` : "") +
      exScoreHtml() +
      exRulesHtml() +
      exNextHtml() +
      exHardHtml() +
      `<button type="button" class="small" data-on-click="showPage('exec')">Abrir execução</button></div>`
    : `<div class="ex-card"><span class="as-eyebrow">PROJETO PRINCIPAL</span><strong>Nenhum projeto principal definido</strong><small class="meta">Escolha UM projeto para terminar antes de começar outro.</small><button type="button" class="small primary" data-on-click="showPage('exec')">Definir agora</button>${exHardHtml()}</div>`;
}
function exRender() {
  exTodayRender();
  const box = document.getElementById("execRoot");
  if (!box || typeof data === "undefined") return;
  const s = exState(),
    canSwitch = exCanSwitch(today(), s.reviewDay, !!s.main),
    a = asState(),
    parking = s.parking
      .map(
        (p) =>
          `<div class="ex-idea"><span>${esc(p.text)}</span><span><button type="button" class="small" data-on-click="exPromote('${p.id}')">Tornar principal</button><button type="button" class="small danger" data-on-click="exDropIdea('${p.id}')" aria-label="Remover ideia">✕</button></span></div>` +
          (exSwitchFor === p.id && !canSwitch
            ? `<form class="ex-override" data-on-submit="exOverride(event,'${p.id}')"><p class="meta">Você escolheu «${esc(s.main.name)}»${s.main.why ? " porque: " + esc(s.main.why) : ""}. A troca só é liberada na revisão (${EX_DAYS[s.reviewDay]}). Se precisa mesmo trocar agora, explique:</p><textarea name="reason" rows="3" minlength="15" required placeholder="Por que isso não pode esperar até ${EX_DAYS[s.reviewDay]}?"></textarea><button class="small danger">Trocar mesmo assim (fica registrado)</button></form>`
            : ""),
      )
      .join("");
  box.innerHTML =
    `<div class="card"><h3>Projeto principal</h3>` +
    (s.main
      ? `<strong class="ex-name">${esc(s.main.name)}</strong><label>Por que isso importa</label><textarea rows="3" maxlength="400" data-on-change="exSaveWhy(this.value)">${esc(s.main.why)}</textarea>` +
        `<label>Progresso: <b>${s.main.pct}%</b></label><input type="range" min="0" max="100" step="5" value="${s.main.pct}" data-on-change="exSetPct(this.value)">` +
        `<div class="actions"><button type="button" class="primary small" data-on-click="exFinish()">Concluí este projeto 🏁</button><button type="button" class="small danger" data-on-click="exAbandonOpen()">Vou abandonar</button></div>` +
        (exAbandoning
          ? `<form class="ex-override" data-on-submit="exAbandon(event)"><p class="meta">Antes de largar «${esc(s.main.name)}» (${s.main.pct}%), registre em 3 linhas. Isso vira um padrão para você enxergar.</p><label>O que aconteceu?</label><textarea name="what" rows="2" required maxlength="300"></textarea><label>O que te puxou para longe?</label><select name="trigger">${EX_TRIGGERS.map((t) => `<option>${esc(t)}</option>`).join("")}</select><label>O que você faria diferente?</label><textarea name="next" rows="2" required maxlength="300"></textarea><button class="small danger">Registrar e abandonar</button></form>`
          : "")
      : `<form data-on-submit="exSetMain(event)"><label>Nome do projeto</label><input name="name" required maxlength="80" placeholder="Ex.: Lançar a Aura Parfum"><label>Por que isso importa?</label><textarea name="why" rows="3" maxlength="400" placeholder="O que muda na sua vida quando isso estiver pronto?"></textarea><button class="primary" style="margin-top:12px">Começar este projeto</button></form>`) +
    `</div>` +
    `<div class="card"><h3>Estacionamento de ideias</h3><p class="meta">Ideia nova? Anote aqui e siga no projeto principal. ${canSwitch && s.main ? "Hoje é dia de revisão: a troca está liberada." : "A troca só é liberada no dia da revisão (" + EX_DAYS[s.reviewDay] + ")."}</p>` +
    `<form class="row" data-on-submit="exAddIdea(event)"><input name="text" required maxlength="120" placeholder="Ideia ou projeto novo"><button class="small primary">Estacionar</button></form>` +
    `<div class="ex-ideas">${parking || '<small class="meta">Nenhuma ideia estacionada.</small>'}</div>` +
    `<label>Dia da revisão semanal</label><select data-on-change="exSetReviewDay(this.value)">${EX_DAYS.map((d, i) => `<option value="${i}"${i === s.reviewDay ? " selected" : ""}>${d}</option>`).join("")}</select></div>` +
    `<div class="card"><h3>Frentes com prazo</h3>${exFrontsHtml()}</div>` +
    `<div class="card"><h3>Se → então</h3><p class="meta">Decida antes: quando X acontecer, você faz Y. Com horário, o app te avisa por push.</p>${exRulesHtml()}` +
    s.rules
      .map(
        (r) =>
          `<button type="button" class="small danger" data-on-click="exDropRule('${r.id}')">Remover «${esc(r.when)}»</button>`,
      )
      .join("") +
    `<form class="ex-override" data-on-submit="exAddRule(event)"><input name="when" required maxlength="80" placeholder="Quando… (ex.: eu acordar)"><input name="then" required maxlength="100" placeholder="Então… (ex.: bebo água e calço o tênis)"><input name="time" type="time" aria-label="Horário do lembrete (opcional)"><button class="small primary">Adicionar regra</button></form></div>` +
    `<div class="card"><h3>Dia difícil</h3>${exHardHtml()}<p class="meta">Nas fases de baixa energia, não abandone o sistema: reduza o dia ao mínimo e mantenha a sequência.</p></div>` +
    `<div class="card"><h3>Placar de execução</h3>${exScoreHtml()}<p class="meta">Conta os blocos do assistente concluídos no dia (treino, estudo, projeto, sono…). Um dia ruim não derruba a semana: olhe a média.</p></div>` +
    `<div class="card"><h3>Rotina com hora para tudo</h3><p class="meta">Troca os blocos do assistente por uma rotina pronta. Você ajusta depois em Configurações → Assistente. Atual: ${a.inverted ? "turno da noite" : "dia normal"}.</p>` +
    `<div class="actions"><button type="button" class="small primary" data-on-click="exApplyRoutine('turno')">🌙 Turno da noite</button><button type="button" class="small" data-on-click="exApplyRoutine('normal')">☀ Dia normal (férias)</button></div>` +
    `<p class="meta">Turno: acordar 13:30 · treino 14:00 · trabalho 23:00–07:30 · dormir ~09:30.</p></div>` +
    exAutopsyHtml() +
    (s.overrides.length
      ? `<div class="card"><h3>Trocas fora da revisão</h3>${s.overrides
          .slice(-5)
          .reverse()
          .map((o) => `<div class="meta">${esc(o.at)} · ${esc(o.from)} → ${esc(o.to)} · ${esc(o.reason)}</div>`)
          .join("")}</div>`
      : "") +
    (s.done.length
      ? `<div class="card"><h3>Projetos concluídos</h3>${s.done
          .slice()
          .reverse()
          .map((d) => `<div class="meta">🏁 ${esc(d.name)} · ${esc(d.doneAt)}</div>`)
          .join("")}</div>`
      : "");
}
function exFrontsHtml() {
  const a = asState(),
    s = exState(),
    t = today(),
    courses = ((data.study && data.study.courses) || []).filter((c) => c && c.deadline),
    trained = exKindDays(a.blocks, a.log, t, "treino", 7);
  const rows = courses.map((c) => {
    const p = stCourseProgress(data.study.lessons, c.id, c.totalLessons),
      pace = stPace(p, c.deadline, t);
    const txt = !p.total
      ? "cadastre as aulas para calcular o ritmo"
      : pace.late
        ? `prazo vencido, ${pace.remaining} aula(s) pendente(s)`
        : pace.remaining
          ? `${pace.daysLeft} dia(s) restantes · ${pace.perDay} aula(s)/dia`
          : "concluído 🏁";
    return `<div class="ex-front"><b>📚 ${esc(c.name)}</b><div class="progress"><i style="width:${p.pct}%"></i></div><small class="meta">${p.done}/${p.total || "?"} aulas · ${esc(txt)}${c.impact ? " · impacta " + esc(c.impact) : ""}</small></div>`;
  });
  rows.push(
    `<div class="ex-front"><b>🏋 Treino</b><div class="progress"><i style="width:${Math.min(100, Math.round((trained / s.trainTarget) * 100))}%"></i></div><small class="meta">${trained}/${s.trainTarget} treinos nos últimos 7 dias · impacta Saúde</small><label>Meta de treinos por semana</label><select data-on-change="exSetTrainTarget(this.value)">${[1, 2, 3, 4, 5, 6, 7].map((n) => `<option value="${n}"${n === s.trainTarget ? " selected" : ""}>${n}</option>`).join("")}</select></div>`,
  );
  return (
    rows.join("") +
    (courses.length
      ? ""
      : `<p class="meta">Defina o prazo de um curso em Mais → Estudo para ele aparecer aqui com o ritmo diário.</p>`)
  );
}
window.exSetTrainTarget = (v) => {
  exState().trainTarget = Math.min(7, Math.max(1, Math.round(Number(v)) || 5));
  exSave();
};
window.exHardStart = () => {
  const s = exState();
  s.hard = { date: today(), items: [false, false, false] };
  exSave();
  toast("Dia difícil: só o mínimo hoje.", "ok");
};
window.exHardCheck = (i, v) => {
  const s = exState();
  if (!exHardOn()) return;
  s.hard.items[i] = !!v;
  if (s.hard.items.every(Boolean)) {
    s.hardDays[today()] = true;
    toast("Mínimo cumprido. A sequência continua.", "ok");
  } else delete s.hardDays[today()];
  exSave();
};
window.exHardEnd = () => {
  const s = exState();
  s.hard = { date: "", items: [false, false, false] };
  exSave();
};
function exAutopsyHtml() {
  const s = exState();
  if (!s.autopsies.length) return "";
  const top = exTriggerCounts(s.autopsies)[0];
  return (
    `<div class="card"><h3>Quedas: o que se repete</h3>` +
    (top ? `<p class="meta">Gatilho mais comum: <b>${esc(top[0])}</b> (${top[1]}×).</p>` : "") +
    s.autopsies
      .slice(-4)
      .reverse()
      .map(
        (q) =>
          `<div class="ex-front"><b>${esc(q.project)} · ${q.pct}%</b><small class="meta">${esc(q.date)} · ${esc(q.trigger)}</small><small>${esc(q.what)}</small><small class="meta">Da próxima vez: ${esc(q.next)}</small></div>`,
      )
      .join("") +
    `</div>`
  );
}
// Cartão na Revisão semanal: as quedas recentes e o gatilho que mais se repete.
function exReviewRender() {
  const box = document.getElementById("rvAutopsy");
  if (!box || typeof data === "undefined") return;
  box.innerHTML = exAutopsyHtml();
}
window.exSetNext = (ev) => {
  ev.preventDefault();
  const text = String(new FormData(ev.target).get("text") || "").trim();
  if (!text) return;
  exState().next = { for: exAddDays(today(), 1), text: text.slice(0, 140) };
  exSave();
  toast("Combinado. Amanhã isso não pode falhar.", "ok");
};
window.exAddRule = (ev) => {
  ev.preventDefault();
  const f = new FormData(ev.target),
    s = exState(),
    when = String(f.get("when") || "").trim(),
    then = String(f.get("then") || "").trim();
  if (!when || !then || s.rules.length >= 12) return;
  s.rules.push({ id: "it" + Date.now().toString(36), when, then, time: String(f.get("time") || "") });
  ev.target.reset();
  exSave();
};
window.exDropRule = (id) => {
  const s = exState();
  s.rules = s.rules.filter((r) => r.id !== id);
  exSave();
};
window.exAbandonOpen = () => {
  exAbandoning = !exAbandoning;
  exRender();
};
window.exAbandon = (ev) => {
  ev.preventDefault();
  const f = new FormData(ev.target),
    s = exState();
  if (!s.main) return;
  s.autopsies.push({
    date: today(),
    project: s.main.name,
    pct: s.main.pct,
    what: String(f.get("what") || "").trim(),
    trigger: String(f.get("trigger") || ""),
    next: String(f.get("next") || "").trim(),
  });
  s.parking.push({ id: uid(), text: s.main.name, at: today() });
  s.main = null;
  exAbandoning = false;
  exSave();
  toast("Registrado. O projeto foi para o estacionamento. Escolha o próximo na revisão.", "ok");
};
function exSave() {
  save();
  exRender();
}
window.exSetMain = (ev) => {
  ev.preventDefault();
  const f = new FormData(ev.target),
    s = exState(),
    name = String(f.get("name") || "").trim();
  if (!name) return;
  s.main = { id: uid(), name, why: String(f.get("why") || "").trim(), pct: 0, startedAt: today() };
  exSave();
  toast("Projeto principal definido. Foco nele.", "ok");
};
window.exSaveWhy = (v) => {
  const s = exState();
  if (s.main) s.main.why = String(v || "").slice(0, 400);
  save();
};
window.exSetPct = (v) => {
  const s = exState();
  if (s.main) s.main.pct = Math.min(100, Math.max(0, Math.round(Number(v)) || 0));
  exSave();
};
window.exSetReviewDay = (v) => {
  exState().reviewDay = Math.min(6, Math.max(0, Math.round(Number(v)) || 0));
  exSave();
};
window.exFinish = async () => {
  const s = exState();
  if (!s.main || !(await askConfirm(`Marcar «${s.main.name}» como concluído?`, { ok: "Concluí" }))) return;
  s.done.push({ name: s.main.name, doneAt: today() });
  s.main = null;
  exSave();
  toast("Projeto concluído. Escolha o próximo na revisão.", "ok");
};
window.exAddIdea = (ev) => {
  ev.preventDefault();
  const text = String(new FormData(ev.target).get("text") || "").trim();
  if (!text) return;
  exState().parking.push({ id: uid(), text, at: today() });
  ev.target.reset();
  exSave();
  toast("Ideia estacionada. Volte para o projeto principal.", "ok");
};
window.exDropIdea = (id) => {
  const s = exState();
  s.parking = s.parking.filter((p) => p.id !== id);
  exSave();
};
function exMakeMain(idea, reason) {
  const s = exState(),
    prev = s.main;
  if (reason && prev) s.overrides.push({ at: today(), from: prev.name, to: idea.text, reason: reason.slice(0, 300) });
  if (prev) s.parking.push({ id: uid(), text: prev.name, at: today() });
  s.parking = s.parking.filter((p) => p.id !== idea.id);
  s.main = { id: uid(), name: idea.text, why: "", pct: 0, startedAt: today() };
  exSwitchFor = "";
  exSave();
}
window.exPromote = (id) => {
  const s = exState(),
    idea = s.parking.find((p) => p.id === id);
  if (!idea) return;
  if (exCanSwitch(today(), s.reviewDay, !!s.main)) {
    exMakeMain(idea, "");
    toast("Novo projeto principal definido. Escreva por que ele importa.", "ok");
  } else {
    exSwitchFor = exSwitchFor === id ? "" : id;
    exRender();
  }
};
window.exOverride = (ev, id) => {
  ev.preventDefault();
  const reason = String(new FormData(ev.target).get("reason") || "").trim(),
    idea = exState().parking.find((p) => p.id === id);
  if (!idea || reason.length < 15) return toast("Explique com pelo menos 15 letras.");
  exMakeMain(idea, reason);
  toast("Troca registrada. O projeto anterior foi para o estacionamento.", "ok");
};
window.exApplyRoutine = async (mode) => {
  const a = asState(),
    turno = mode === "turno";
  if (
    !(await askConfirm(
      `Substituir os blocos do assistente pela rotina ${turno ? "do turno da noite" : "de dia normal"}? Os blocos atuais serão trocados.`,
      { ok: "Aplicar" },
    ))
  )
    return;
  if (!!a.inverted !== turno) {
    const keep = a.blocks;
    a.blocks = [];
    asShiftAll(data, turno ? AS_SHIFT_HOURS : -AS_SHIFT_HOURS);
    a.blocks = keep;
    a.inverted = turno;
  }
  a.blocks = asCleanBlocks(exRoutine(mode));
  a.log = a.log || {};
  asWriteTimer(null);
  save();
  renderAll();
  asRender();
  asSettingsRender();
  exRender();
  toast("Rotina aplicada. Ative o push em Configurações → Assistente.", "ok");
};
