/* NEXUM LAB — gamificação: XP, nível e missões do dia, calculados a partir dos dados que já existem
   (hábitos marcados, treinos concluídos e meta de água). Nada novo é salvo na conta.
   Carrega depois de app.js. */

/* ---------- Parte 1: funções puras (testadas em tests/gamify.test.mjs) ---------- */
const GM_XP = { habit: 10, perfectDay: 25, workout: 40, water: 10, block: 20 };
const GM_TITLES = ["Iniciante", "Aprendiz", "Explorador", "Guerreiro", "Veterano", "Mestre", "Lenda"];

// XP acumulado necessário para ENTRAR no nível n (nível 1 = 0 XP).
function gmLevelFloor(n) {
  return 50 * n * (n - 1);
}
function gmTitle(level) {
  return GM_TITLES[Math.min(GM_TITLES.length - 1, Math.floor((Math.max(1, level) - 1) / 3))];
}
function gmLevelInfo(xp) {
  const total = Math.max(0, Math.floor(Number(xp) || 0));
  let level = 1;
  while (total >= gmLevelFloor(level + 1)) level++;
  const floor = gmLevelFloor(level),
    span = gmLevelFloor(level + 1) - floor;
  return {
    xp: total,
    level,
    title: gmTitle(level),
    into: total - floor,
    span,
    pct: Math.round(((total - floor) / span) * 100),
  };
}
function gmDow(dateKey) {
  return new Date(dateKey + "T12:00:00").getDay();
}
function gmScheduledOn(h, dateKey) {
  return h.active !== false && (h.frequency !== "weekly" || (h.days || []).includes(gmDow(dateKey)));
}
// XP total: 10 por hábito marcado, +25 por dia perfeito, +40 por treino concluído, +10 por dia com meta de água batida.
function gmTotalXp(d) {
  const habits = (d && d.habits) || [],
    byId = new Map(habits.map((h) => [String(h.id), h])),
    perDay = {};
  let xp = 0;
  for (const key of Object.keys((d && d.checks) || {})) {
    if (!d.checks[key]) continue;
    const i = key.indexOf("_"),
      date = key.slice(0, i),
      h = byId.get(key.slice(i + 1));
    if (!h) continue;
    xp += GM_XP.habit;
    (perDay[date] = perDay[date] || new Set()).add(String(h.id));
  }
  for (const date of Object.keys(perDay)) {
    const sched = habits.filter((h) => gmScheduledOn(h, date));
    if (sched.length && sched.every((h) => perDay[date].has(String(h.id)))) xp += GM_XP.perfectDay;
  }
  xp += ((d && d.workoutSessions) || []).length * GM_XP.workout;
  for (const day of Object.values((d && d.assistant && d.assistant.log) || {}))
    for (const e of Object.values(day || {})) if (e && e.doneAt) xp += GM_XP.block;
  const goal = Number(d && d.water && d.water.goalMl) || 0,
    daily = (d && d.water && d.water.daily) || {};
  if (goal > 0) for (const date of Object.keys(daily)) if (Number(daily[date]) >= goal) xp += GM_XP.water;
  return xp;
}
// Missões de hoje: hábitos do dia, treino e água.
function gmQuests(d, dateKey) {
  const habits = ((d && d.habits) || []).filter((h) => gmScheduledOn(h, dateKey)),
    done = habits.filter((h) => d.checks && d.checks[dateKey + "_" + h.id]).length,
    trained = ((d && d.workoutSessions) || []).some((s) => s.date === dateKey),
    goal = Number(d && d.water && d.water.goalMl) || 0,
    ml = Number(d && d.water && d.water.daily && d.water.daily[dateKey]) || 0;
  return [
    {
      id: "habits",
      icon: "✓",
      label: "Hábitos",
      progress: done + "/" + habits.length,
      done: habits.length > 0 && done === habits.length,
      xp: GM_XP.habit,
    },
    { id: "workout", icon: "🏋", label: "Treino", progress: trained ? "feito" : "—", done: trained, xp: GM_XP.workout },
    {
      id: "water",
      icon: "💧",
      label: "Água",
      progress: goal ? Math.min(100, Math.round((ml / goal) * 100)) + "%" : "—",
      done: goal > 0 && ml >= goal,
      xp: GM_XP.water,
    },
  ];
}

/* ---------- Parte 2: tela ---------- */
function gmRender() {
  const box = document.getElementById("gmHero");
  if (!box || typeof data === "undefined") return;
  const info = gmLevelInfo(gmTotalXp(data)),
    quests = gmQuests(data, today()).filter((q) => typeof moQuestOn !== "function" || moQuestOn(q.id));
  box.innerHTML =
    `<div class="gm-level" aria-hidden="true"><span>NV</span><strong>${info.level}</strong></div>` +
    `<div class="gm-main"><div class="gm-top"><strong class="gm-title">${esc(info.title)}</strong><span class="gm-xp">${info.into} / ${info.span} XP</span></div>` +
    `<div class="gm-bar" role="progressbar" aria-label="Progresso até o próximo nível" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${info.pct}"><i style="width:${info.pct}%"></i></div>` +
    `<div class="gm-quests">${quests
      .map(
        (q) =>
          `<span class="gm-quest${q.done ? " done" : ""}"><b aria-hidden="true">${q.done ? "✔" : q.icon}</b>${q.label}<small>${q.progress}</small></span>`,
      )
      .join("")}</div></div>`;
  // Aviso de subida de nível (só depois da primeira leitura neste aparelho).
  try {
    const seen = Number(localStorage.getItem("gmLevelSeen"));
    if (seen && info.level > seen && typeof toast === "function")
      toast(`Subiu para o nível ${info.level} — ${info.title}!`, "ok");
    if (info.xp > 0 && info.level !== seen) localStorage.setItem("gmLevelSeen", String(info.level));
  } catch (e) {}
}

// app.js já desenhou a tela Hoje antes deste arquivo carregar; desenha o painel agora.
gmRender();
