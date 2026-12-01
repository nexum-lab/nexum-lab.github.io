/* NEXUM LAB — leituras que viram ação: resumo da semana em uma frase, visão geral de Finanças e
   falhas com ação corretiva. Carrega depois de rituals.js. */

/* ---------- Parte 1: funções puras (testadas em tests/insights.test.mjs) ---------- */
// Prioridades concluídas e dias fechados dentro da semana que começa em `start` (até `todayStr`).
function inWeekRituals(data, start, todayStr) {
  let prioTotal = 0,
    prioDone = 0,
    closed = 0,
    days = 0;
  for (let i = 0; i < 7; i++) {
    const d = fcAddDays(start, i);
    if (d > todayStr) break;
    days++;
    const list = data && data.plans && data.plans[d] && data.plans[d].priorities;
    if (Array.isArray(list)) {
      prioTotal += list.length;
      prioDone += list.filter((p) => p && p.done).length;
    }
    if (data && data.closings && data.closings[d]) closed++;
  }
  return { prioTotal, prioDone, closed, days };
}
// Uma frase com o que importa da semana.
function inHeadline(sum, prev, rit) {
  const h = sum.habits;
  if (h.pct === null && !rit.prioTotal && !rit.closed)
    return "Ainda sem dados suficientes nesta semana. Marque hábitos e feche o dia para ver o resumo aqui.";
  const tone = h.pct === null ? "" : h.pct >= 80 ? "Semana forte. " : h.pct < 50 ? "Semana abaixo do combinado. " : "";
  const parts = [];
  if (h.pct !== null) {
    let delta = "";
    if (prev && prev.habits && prev.habits.pct !== null) {
      const d = h.pct - prev.habits.pct;
      delta =
        d >= 5
          ? ` (${d} pontos a mais que na anterior)`
          : d <= -5
            ? ` (${-d} pontos a menos que na anterior)`
            : " (estável)";
    }
    parts.push(`cumpriu ${h.pct}% dos hábitos${delta}`);
  }
  if (rit.prioTotal) parts.push(`concluiu ${rit.prioDone} de ${rit.prioTotal} prioridades`);
  if (rit.days && rit.closed) parts.push(`fechou ${rit.closed} de ${rit.days} dias`);
  let s = tone + "Você " + parts.join(", ").replace(/, ([^,]*)$/, " e $1") + ".";
  if (h.slipping) s += ` O que mais escapou: ${h.slipping.name}.`;
  return s;
}
// Área com mais falhas nos últimos `days` dias (mínimo 2).
function inFailurePattern(failures, todayStr, days = 30) {
  const from = fcAddDays(todayStr, -(days - 1));
  const count = {};
  for (const f of failures || []) {
    if (f && f.date >= from && f.date <= todayStr && f.area) count[f.area] = (count[f.area] || 0) + 1;
  }
  const top = Object.entries(count).sort((a, b) => b[1] - a[1])[0];
  return top && top[1] >= 2 ? { area: top[0], n: top[1] } : null;
}
function inGoalArea(failureArea) {
  return { Treino: "health", Alimentação: "health", Trabalho: "career", Casa: "fun" }[failureArea] || "mind";
}
// Visão geral de Finanças do mês, com uma dica de próxima ação.
function inFinOverview(x, todayStr) {
  const month = todayStr.slice(0, 7);
  const tx = (x.transactions || []).filter((t) => (t.date || "").slice(0, 7) === month);
  const sum = (type) => tx.filter((t) => t.type === type).reduce((a, t) => a + (Number(t.amount) || 0), 0);
  const income = sum("income"),
    expense = sum("expense");
  const debts = x.debts || [];
  const upcoming = debts
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.due || "") && d.due >= todayStr)
    .sort((a, b) => a.due.localeCompare(b.due))[0];
  const priciest = debts.slice().sort((a, b) => (Number(b.rate) || 0) - (Number(a.rate) || 0))[0];
  let tip;
  if (!tx.length) tip = "Registre sua primeira movimentação do mês para ver o saldo real.";
  else if (expense > income) tip = "Você gastou mais do que entrou neste mês. Revise as 3 maiores saídas.";
  else if (priciest && Number(priciest.rate) > 0)
    tip = `Com saldo positivo, ataque primeiro a dívida mais cara: ${priciest.name} (${String(priciest.rate).replace(".", ",")}% a.m.).`;
  else tip = "Saldo positivo. Direcione uma parte dele para uma meta.";
  return { income, expense, balance: income - expense, count: tx.length, upcoming: upcoming || null, tip };
}

/* ---------- Parte 2: interface ---------- */
// Revisão semanal: frase de abertura, números principais e "mais números" recolhidos.
function renderReviewHeadline() {
  const box = $("rvHeadline");
  if (!box) return;
  const start = rvWeekStart || rvMonday(today());
  const sum = rvWeekSummary(data, start, today());
  const prev = rvWeekSummary(data, rvAddDays(start, -7), today());
  const rit = inWeekRituals(data, start, today());
  box.textContent = inHeadline(sum, prev, rit);
  const grid = $("rvStats");
  const cards = [...grid.children];
  const main = cards.slice(0, 2);
  const rest = cards.slice(2);
  grid.innerHTML = "";
  main.forEach((c) => grid.appendChild(c));
  grid.insertAdjacentHTML(
    "beforeend",
    rvStat("Prioridades", rit.prioTotal ? `${rit.prioDone}/${rit.prioTotal}` : "—", "concluídas na semana") +
      rvStat("Dias fechados", rit.days ? `${rit.closed}/${rit.days}` : "—", "com o fechamento da noite"),
  );
  const more = document.createElement("details");
  more.className = "rv-more";
  more.innerHTML = "<summary>Mais números da semana</summary><div class='rv-stats'></div>";
  rest.forEach((c) => more.querySelector(".rv-stats").appendChild(c));
  grid.appendChild(more);
}
// O Mentor também recebe prioridades e fechamentos.
const _inMentorPrompt = rvMentorPrompt;
rvMentorPrompt = function (sum, prev, review) {
  const base = _inMentorPrompt(sum, prev, review);
  const rit = inWeekRituals(data, sum.start, today());
  const extra = [];
  if (rit.prioTotal) extra.push(`- Prioridades do dia concluídas: ${rit.prioDone}/${rit.prioTotal}`);
  if (rit.days) extra.push(`- Dias fechados (fechamento da noite): ${rit.closed}/${rit.days}`);
  return extra.length ? base + "\n" + extra.join("\n") : base;
};

// Finanças: visão geral com números e próxima ação.
function renderFinOverview() {
  const box = $("indOverview");
  if (!box) return;
  const o = inFinOverview(indData(), today());
  box.innerHTML = `<div class="fin-ov-grid"><div><span>Entradas</span><strong>${indMoney(o.income)}</strong></div><div><span>Saídas</span><strong>${indMoney(o.expense)}</strong></div><div><span>Saldo</span><strong class="${o.balance < 0 ? "neg" : ""}">${indMoney(o.balance)}</strong></div></div>${o.upcoming ? `<p class="fin-ov-line">Próximo vencimento: <b>${esc(o.upcoming.name)}</b> em ${esc(o.upcoming.due.split("-").reverse().join("/"))}.</p>` : ""}<p class="fin-ov-tip">${esc(o.tip)}</p>`;
}

// Falhas: da constatação à correção.
function renderFailures() {
  const box = $("failureHistory");
  const pat = inFailurePattern(data.failures, today());
  const banner = pat
    ? `<div class="fail-pattern"><strong>Padrão: ${esc(pat.area)}</strong><span>${pat.n} falhas nos últimos 30 dias. Repetir não é azar, é sistema.</span><button type="button" class="small" data-on-click="failAskMentor('${esc(pat.area)}')">Falar com o Mentor</button></div>`
    : "";
  box.innerHTML =
    banner +
      data.failures
        .slice()
        .reverse()
        .map((f) => {
          const open = (f.status || "Pendente") !== "Resolvida";
          const fix = String(f.fix || "").trim();
          return `<div class="listitem"><div class="row"><strong>${esc(f.date)} · ${esc(f.area)}</strong><span class="pill">${esc(f.status || "Pendente")}</span></div><p>${esc(f.what)}</p><div class="meta"><strong>Causa:</strong> ${esc(f.why || "Não registrada")}</div>${
            fix
              ? `<div class="meta"><strong>Correção:</strong> ${esc(fix)}</div>`
              : `<div class="fail-fix"><input id="failFix_${f.id}" maxlength="200" placeholder="Qual é a correção? (uma ação concreta)" aria-label="Correção"><button type="button" class="small primary" data-on-click="failSaveFix('${f.id}')">Salvar</button></div>`
          }<div class="actions" style="margin-top:8px">${
            open && fix
              ? `<button class="small primary" data-on-click="failToPriority('${f.id}')">Virar prioridade de hoje</button><button class="small" data-on-click="failToGoal('${f.id}')">Virar meta</button>`
              : ""
          }${open ? `<button class="small" data-on-click="resolveFailure('${f.id}')">Marcar resolvida</button>` : ""}<button class="small danger" data-on-click="deleteFailure('${f.id}')">Excluir</button></div></div>`;
        })
        .join("") ||
    '<div class="empty">Nenhuma falha registrada. Quando errar, registre: o erro bem entendido vira ajuste.</div>';
}
window.failSaveFix = (id) => {
  const f = data.failures.find((x) => x.id === id);
  const v = ($("failFix_" + id)?.value || "").trim().slice(0, 200);
  if (!f || !v) return toast("Escreva a correção em uma frase.");
  f.fix = v;
  save();
};
window.failToPriority = (id) => {
  const f = data.failures.find((x) => x.id === id);
  if (!f || !f.fix) return;
  rtEnsure();
  const t0 = today();
  const plan = data.plans[t0] || { priorities: [] };
  const text = String(f.fix).trim().slice(0, 80);
  if (plan.priorities.length >= 3) return toast("Suas 3 prioridades de hoje já estão definidas. Troque uma em Hoje.");
  if (plan.priorities.some((p) => p.text === text)) return toast("Essa correção já é uma prioridade de hoje.");
  plan.priorities.push({ id: "f" + Math.random().toString(36).slice(2, 7), text, done: false });
  data.plans[t0] = { ...plan, savedAt: new Date().toISOString() };
  save();
  toast("Adicionada às prioridades de hoje. ✓", "ok");
};
window.failToGoal = (id) => {
  const f = data.failures.find((x) => x.id === id);
  if (!f) return;
  showPage("goals");
  glNewGoalFor(inGoalArea(f.area));
  $("glTitle").value = String(f.fix || f.what || "").slice(0, 120);
  $("glNext").value = String(f.fix || "").slice(0, 200);
};
window.failAskMentor = (area) => {
  const list = data.failures.filter((f) => f.area === area).slice(-5);
  showPage("mentor");
  $("mentorInput").value =
    `Tenho errado repetidamente em "${area}". Minhas últimas falhas:\n` +
    list.map((f) => `- ${f.what}${f.why ? " (causa: " + f.why + ")" : ""}`).join("\n") +
    "\nO que está se repetindo e qual mudança concreta devo fazer?";
  $("mentorInput").focus();
};

(function () {
  const _renderReview = renderReview;
  renderReview = function () {
    _renderReview();
    renderReviewHeadline();
  };
  const _renderIndependencia = renderIndependencia;
  renderIndependencia = function () {
    _renderIndependencia();
    renderFinOverview();
  };
})();
renderAll();
