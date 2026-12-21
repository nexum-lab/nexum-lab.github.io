/* NEXUM LAB — rituais do dia: plano da manhã (até 3 prioridades) e fechamento da noite.
   Carrega depois de goals.js. */

/* ---------- Parte 1: funções puras (testadas em tests/rituals.test.mjs) ---------- */
// Transforma os textos digitados em prioridades (máx. 3, sem vazios, 80 caracteres).
function rtCleanPriorities(texts, existing = []) {
  const out = [];
  for (const raw of texts || []) {
    const text = String(raw || "")
      .trim()
      .slice(0, 80);
    if (!text) continue;
    const old = existing.find((p) => p.text === text);
    out.push({
      id: old ? old.id : "p" + (out.length + 1) + Math.random().toString(36).slice(2, 6),
      text,
      done: old ? !!old.done : false,
    });
    if (out.length === 3) break;
  }
  return out;
}
function rtProgress(plan) {
  const list = plan && Array.isArray(plan.priorities) ? plan.priorities : [];
  return { total: list.length, done: list.filter((p) => p.done).length };
}
// O fechamento aparece à noite, ou quando tudo do dia já foi cumprido; some depois de salvo.
function rtShouldClose(hour, allDone, closed) {
  return !closed && (hour >= 18 || allDone);
}
// O que levar de ontem para hoje: a "primeira coisa de amanhã" e as prioridades que ficaram pendentes.
function rtCarry(plans, closings, yesterday) {
  const tomorrow = (closings && closings[yesterday] && String(closings[yesterday].tomorrow || "").trim()) || "";
  const list =
    plans && plans[yesterday] && Array.isArray(plans[yesterday].priorities) ? plans[yesterday].priorities : [];
  const undone = list.filter((p) => !p.done).map((p) => p.text);
  const texts = [];
  for (const t of [tomorrow, ...undone]) if (t && !texts.includes(t)) texts.push(t);
  return texts.slice(0, 3);
}

// Avisos no celular (enviados pelo backend a partir de payload.nudgePrefs). Mesmos padrões do servidor.
const RT_NUDGES = [
  ["plan", "Plano da manhã", "Se você ainda não definiu as prioridades do dia.", "08:00"],
  ["idle", "Dia parado", "Se passou da hora e nenhum hábito foi marcado.", "14:00"],
  ["close", "Fechamento da noite", "Se você ainda não fechou o dia.", "21:00"],
];
function rtNudgePrefs(raw) {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const out = {};
  for (const [k, , , def] of RT_NUDGES) {
    const r = src[k] && typeof src[k] === "object" ? src[k] : {};
    out[k] = {
      on: typeof r.on === "boolean" ? r.on : true,
      time: /^([01]\d|2[0-3]):[0-5]\d$/.test(r.time || "") ? r.time : def,
    };
  }
  return out;
}

/* ---------- Parte 2: interface ---------- */
let rtEditingPlan = false;
let rtEditingClosing = false;
const rtDraft = { plan: ["", "", ""], win: "", tomorrow: "" };

function rtCapture() {
  for (let i = 0; i < 3; i++) {
    const el = document.getElementById("rtP" + i);
    if (el) rtDraft.plan[i] = el.value;
  }
  const w = document.getElementById("rtWin");
  if (w) rtDraft.win = w.value;
  const t = document.getElementById("rtTomorrow");
  if (t) rtDraft.tomorrow = t.value;
}
function rtEnsure() {
  if (!data.plans || typeof data.plans !== "object" || Array.isArray(data.plans)) data.plans = {};
  if (!data.closings || typeof data.closings !== "object" || Array.isArray(data.closings)) data.closings = {};
}

function renderPlanCard() {
  const box = document.getElementById("todayPlan");
  if (!box) return;
  rtCapture();
  rtEnsure();
  const t0 = today();
  const plan = data.plans[t0];
  const has = plan && plan.priorities && plan.priorities.length;
  if (has && !rtEditingPlan) {
    const p = rtProgress(plan);
    box.innerHTML = `<div class="rt-card"><div class="rt-head"><span class="fc-eyebrow">PRIORIDADES DE HOJE</span><span class="meta">${p.done}/${p.total}${p.done === p.total ? " ✓" : ""}</span></div>${plan.priorities
      .map(
        (x) =>
          `<label class="rt-item ${x.done ? "done" : ""}"><input type="checkbox" ${x.done ? "checked" : ""} data-on-change="rtTogglePriority('${x.id}',this.checked)"><span>${esc(x.text)}</span></label>`,
      )
      .join(
        "",
      )}<div class="rt-foot"><button type="button" class="linklike" data-on-click="rtEditPlan(true)">Editar</button></div></div>`;
    return;
  }
  let values = rtDraft.plan;
  if (!values.some((v) => v.trim())) {
    values = has ? plan.priorities.map((x) => x.text) : rtCarry(data.plans, data.closings, fcAddDays(t0, -1));
    values = [values[0] || "", values[1] || "", values[2] || ""];
  }
  const carried = !has && values.some(Boolean) && !rtDraft.plan.some((v) => v.trim());
  box.innerHTML = `<div class="rt-card"><div class="rt-head"><span class="fc-eyebrow">${has ? "EDITAR PRIORIDADES" : "PLANO DO DIA"}</span></div><h3>${has ? "Suas prioridades" : "Quais 3 coisas fazem hoje valer a pena?"}</h3>${carried ? '<p class="fc-hint">Sugeridas a partir de ontem. Ajuste como quiser.</p>' : ""}${[
    0, 1, 2,
  ]
    .map(
      (i) =>
        `<input id="rtP${i}" class="rt-input" maxlength="80" aria-label="Prioridade ${i + 1}" placeholder="${i === 0 ? "A mais importante" : i === 1 ? "A segunda" : "A terceira (opcional)"}" value="${esc(values[i] || "")}">`,
    )
    .join(
      "",
    )}<div class="fc-actions"><button type="button" class="primary" data-on-click="rtSavePlan()">${has ? "Salvar" : "Definir meu dia"}</button>${has ? '<button type="button" data-on-click="rtEditPlan(false)">Cancelar</button>' : ""}</div></div>`;
}
window.rtEditPlan = (v) => {
  rtCapture();
  rtEditingPlan = !!v;
  if (!v) rtDraft.plan = ["", "", ""];
  renderPlanCard();
};
window.rtSavePlan = () => {
  rtCapture();
  rtEnsure();
  const t0 = today();
  const old = data.plans[t0] && data.plans[t0].priorities;
  const list = rtCleanPriorities(rtDraft.plan, old || []);
  if (!list.length) {
    toast("Escreva pelo menos uma prioridade.");
    return;
  }
  data.plans[t0] = { priorities: list, savedAt: new Date().toISOString() };
  rtEditingPlan = false;
  rtDraft.plan = ["", "", ""];
  save();
};
window.rtTogglePriority = (id, v) => {
  rtEnsure();
  const plan = data.plans[today()];
  const p = plan && plan.priorities.find((x) => x.id === id);
  if (!p) return;
  p.done = !!v;
  save();
  if (v && rtProgress(plan).done === rtProgress(plan).total) toast("Todas as prioridades cumpridas. ✓", "ok");
};

function renderClosingCard() {
  const box = document.getElementById("todayClosing");
  if (!box) return;
  rtCapture();
  rtEnsure();
  const t0 = today();
  const closed = data.closings[t0];
  const sched = data.habits.filter((h) => fcIsScheduled(h, t0));
  const allDone = sched.length > 0 && sched.every((h) => data.checks[checkKey(h.id)]);
  if (closed && !rtEditingClosing) {
    box.innerHTML = `<div class="rt-closed"><span>🌙 Dia fechado</span><span class="ci-sum">${closed.tomorrow ? "Amanhã começa por: " + esc(closed.tomorrow) : "Bom descanso."}</span><button type="button" class="small" data-on-click="rtEditClosing(true)">Editar</button></div>`;
    return;
  }
  if (!closed && !rtShouldClose(new Date().getHours(), allDone, false)) {
    box.innerHTML = "";
    return;
  }
  const win = rtDraft.win || (closed && closed.win) || "";
  const tomorrow = rtDraft.tomorrow || (closed && closed.tomorrow) || "";
  box.innerHTML = `<div class="rt-card closing"><div class="rt-head"><span class="fc-eyebrow">FECHAMENTO DO DIA</span></div><h3>Feche o dia em 1 minuto</h3><label for="rtWin">O que foi bom hoje?</label><input id="rtWin" class="rt-input" maxlength="160" placeholder="Uma vitória, por pequena que seja" value="${esc(win)}"><label for="rtTomorrow">Qual a primeira coisa de amanhã?</label><input id="rtTomorrow" class="rt-input" maxlength="80" placeholder="Já deixe decidido" value="${esc(tomorrow)}"><div class="fc-actions"><button type="button" class="primary" data-on-click="rtSaveClosing()">Fechar o dia</button>${closed ? '<button type="button" data-on-click="rtEditClosing(false)">Cancelar</button>' : ""}</div></div>`;
}
window.rtEditClosing = (v) => {
  rtCapture();
  rtEditingClosing = !!v;
  renderClosingCard();
};
window.rtSaveClosing = () => {
  rtCapture();
  rtEnsure();
  data.closings[today()] = {
    win: rtDraft.win.trim().slice(0, 160),
    tomorrow: rtDraft.tomorrow.trim().slice(0, 80),
    savedAt: new Date().toISOString(),
  };
  rtDraft.win = "";
  rtDraft.tomorrow = "";
  rtEditingClosing = false;
  save();
  toast("Dia fechado. Descanse sem culpa. 🌙", "ok");
};

function renderNudgeSettings() {
  const box = document.getElementById("nudgeRows");
  if (!box || box.contains(document.activeElement)) return;
  const prefs = rtNudgePrefs(data.nudgePrefs);
  box.innerHTML = RT_NUDGES.map(
    ([k, label, hint]) =>
      `<div class="nudge-row"><label class="check-line"><input type="checkbox" data-nudge="${k}" ${prefs[k].on ? "checked" : ""}><span><strong>${label}</strong><small>${hint}</small></span></label><input type="time" data-nudge-time="${k}" value="${prefs[k].time}" aria-label="Horário: ${label}" ${prefs[k].on ? "" : "disabled"}></div>`,
  ).join("");
  const sl = document.getElementById("sleepTime");
  if (sl && !sl.matches(":focus")) sl.value = (data.profile && data.profile.sleepTime) || "";
  const note = document.getElementById("nudgeNote");
  if (note) note.textContent = "Os avisos só saem se houver algo pendente. Se você já fez, o aviso não chega.";
}
function rtSaveNudge(k, patch) {
  const prefs = rtNudgePrefs(data.nudgePrefs);
  prefs[k] = { ...prefs[k], ...patch };
  data.nudgePrefs = prefs;
  save();
}
document.getElementById("sleepTime")?.addEventListener("change", (e) => {
  const v = e.target.value;
  data.profile = data.profile || {};
  if (/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) {
    data.profile.sleepTime = v;
    const prefs = rtNudgePrefs(data.nudgePrefs);
    prefs.close = { on: true, time: obShiftTime(v, -60) };
    data.nudgePrefs = prefs;
  } else delete data.profile.sleepTime;
  save();
  renderNudgeSettings();
});
document.getElementById("nudgeRows")?.addEventListener("change", (e) => {
  const on = e.target.dataset.nudge;
  const time = e.target.dataset.nudgeTime;
  if (on) rtSaveNudge(on, { on: e.target.checked });
  else if (time && /^([01]\d|2[0-3]):[0-5]\d$/.test(e.target.value)) rtSaveNudge(time, { time: e.target.value });
});

(function () {
  const _renderToday = renderToday;
  renderToday = function () {
    _renderToday();
    renderPlanCard();
    renderClosingCard();
  };
  const _renderAll = renderAll;
  renderAll = function () {
    _renderAll();
    if (pageVisible("settings")) renderNudgeSettings();
  };
})();
renderAll();
