/* ===== Check-in diário e revisão semanal =====
   Parte 1: funções puras (recebem `data`; testadas em tests/review.test.mjs).
   Parte 2: interface (depende de app.js: data, save, today, esc, showPage, $). */

/* ---------- Parte 1: lógica pura ---------- */
const RV_FACTORS = [
  ["sleep", "Sono"],
  ["energy", "Energia"],
  ["mood", "Humor"],
];
function rvAddDays(iso, n) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function rvMonday(iso) {
  const wd = new Date(iso + "T00:00:00Z").getUTCDay(); // 0=domingo
  return rvAddDays(iso, -((wd + 6) % 7));
}
function rvWeekDates(start) {
  return Array.from({ length: 7 }, (_, i) => rvAddDays(start, i));
}
function rvScale(v) {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
}
function rvCheckin(data, date) {
  const c = data?.checkins && typeof data.checkins === "object" ? data.checkins[date] : null;
  if (!c || typeof c !== "object") return {};
  const out = {};
  for (const [k] of RV_FACTORS) {
    const v = rvScale(c[k]);
    if (v) out[k] = v;
  }
  return out;
}
function rvHabitDay(data, date) {
  const wd = new Date(date + "T00:00:00Z").getUTCDay();
  const sched = (data?.habits || []).filter(
    (h) =>
      h &&
      h.active !== false &&
      (h.frequency !== "weekly" || (h.days || []).includes(wd)) &&
      (!h.createdAt || String(h.createdAt).slice(0, 10) <= date),
  );
  const done = sched.filter((h) => data.checks && data.checks[date + "_" + h.id]);
  return { sched, done };
}
const rvNum = (v) => {
  if (v === undefined || v === null || v === "") return NaN;
  const n = Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
};
const rvAvg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);

/* Resumo de uma semana (segunda a domingo); dias após `todayStr` não contam. */
function rvWeekSummary(data, start, todayStr) {
  const dates = rvWeekDates(start).filter((d) => d <= todayStr);
  const inRange = (d) => typeof d === "string" && d >= start && d <= rvAddDays(start, 6);
  let sched = 0,
    done = 0;
  const perDay = [],
    missBy = {};
  for (const date of dates) {
    const r = rvHabitDay(data, date);
    sched += r.sched.length;
    done += r.done.length;
    perDay.push({ date, sched: r.sched.length, done: r.done.length });
    for (const h of r.sched) {
      const m = (missBy[h.id] = missBy[h.id] || { name: h.name, sched: 0, missed: 0 });
      m.sched++;
      if (!r.done.includes(h)) m.missed++;
    }
  }
  const withSched = perDay.filter((d) => d.sched > 0);
  const rate = (d) => d.done / d.sched;
  const best = withSched.length ? withSched.reduce((a, b) => (rate(b) > rate(a) ? b : a)) : null;
  const worst = withSched.length ? withSched.reduce((a, b) => (rate(b) < rate(a) ? b : a)) : null;
  const slipping = Object.values(missBy)
    .filter((m) => m.sched >= 2 && m.missed > 0)
    .sort((a, b) => b.missed / b.sched - a.missed / a.sched || b.missed - a.missed)[0];

  const sessions = (data?.workoutSessions || []).filter((s) => inRange(s?.date));
  const pages = (data?.readings || []).filter((r) => inRange(r?.date)).reduce((n, r) => n + (rvNum(r.pages) || 0), 0);
  const failures = (data?.failures || []).filter((f) => inRange(f?.date));
  const gratitude = (data?.gratitude || []).filter((g) => inRange(g?.date)).length;

  const goal = Number(data?.water?.goalMl) || 0;
  const waterDays = goal ? dates.filter((d) => (Number(data?.water?.daily?.[d]) || 0) >= goal).length : 0;

  const bodyOf = (x) => rvNum(x.bodyWeight ?? x.weight);
  const bodies = (data?.body || []).filter((x) => x && typeof x.date === "string" && Number.isFinite(bodyOf(x)));
  const inWeek = bodies.filter((x) => inRange(x.date)).sort((a, b) => a.date.localeCompare(b.date));
  const before = bodies.filter((x) => x.date < start).sort((a, b) => a.date.localeCompare(b.date));
  const weight = inWeek.length
    ? {
        last: bodyOf(inWeek[inWeek.length - 1]),
        delta: before.length ? bodyOf(inWeek[inWeek.length - 1]) - bodyOf(before[before.length - 1]) : null,
      }
    : null;

  const checkins = {};
  for (const [k] of RV_FACTORS) {
    const vals = dates.map((d) => rvCheckin(data, d)[k]).filter(Boolean);
    checkins[k] = { avg: rvAvg(vals), n: vals.length };
  }
  return {
    start,
    days: dates.length,
    habits: { sched, done, pct: sched ? Math.round((done / sched) * 100) : null, perDay, best, worst, slipping },
    workouts: sessions.length,
    pages,
    failures: { total: failures.length, resolved: failures.filter((f) => f.status === "Resolvida").length },
    gratitude,
    waterDays,
    weight,
    checkins,
  };
}

/* Compara a taxa de hábitos em dias "bons" (>=4) e "ruins" (<=2) de cada fator do check-in. */
function rvPatterns(data, todayStr, windowDays = 60) {
  const from = rvAddDays(todayStr, -(windowDays - 1));
  const days = [];
  for (let d = from; d <= todayStr; d = rvAddDays(d, 1)) {
    const c = rvCheckin(data, d);
    if (!Object.keys(c).length) continue;
    const h = rvHabitDay(data, d);
    days.push({ c, sched: h.sched.length, done: h.done.length });
  }
  const results = [];
  for (const [key, label] of RV_FACTORS) {
    const grp = (test) => {
      const g = days.filter((x) => x.c[key] && test(x.c[key]) && x.sched > 0);
      const s = g.reduce((n, x) => n + x.sched, 0);
      return { n: g.length, rate: s ? g.reduce((n, x) => n + x.done, 0) / s : null };
    };
    const hi = grp((v) => v >= 4),
      lo = grp((v) => v <= 2);
    if (hi.n >= 3 && lo.n >= 3 && hi.rate !== null && lo.rate !== null)
      results.push({ key, label, hi, lo, diff: Math.round((hi.rate - lo.rate) * 100) });
  }
  results.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
  return { checkinDays: days.length, results };
}

function rvMentorPrompt(sum, prev, review) {
  const f = (v, u = "") =>
    v === null || v === undefined ? "sem dados" : String(Math.round(v * 10) / 10).replace(".", ",") + u;
  const lines = [
    `Faça a minha revisão semanal (semana de ${sum.start}). Aponte padrões, o que devo manter e UMA prioridade para a próxima semana.`,
    "",
    `- Hábitos: ${sum.habits.done}/${sum.habits.sched} cumpridos (${f(sum.habits.pct, "%")})${prev?.habits?.pct != null ? `, semana anterior ${prev.habits.pct}%` : ""}`,
    `- Treinos: ${sum.workouts}${prev ? ` (anterior: ${prev.workouts})` : ""}`,
    `- Páginas lidas: ${sum.pages}`,
    `- Falhas registradas: ${sum.failures.total} (${sum.failures.resolved} resolvidas)`,
    `- Check-in médio: energia ${f(sum.checkins.energy.avg)}, humor ${f(sum.checkins.mood.avg)}, sono ${f(sum.checkins.sleep.avg)} (escala 1-5)`,
  ];
  if (sum.weight)
    lines.push(
      `- Peso: ${f(sum.weight.last, " kg")}${sum.weight.delta != null ? ` (${sum.weight.delta > 0 ? "+" : ""}${f(sum.weight.delta, " kg")} vs. antes)` : ""}`,
    );
  if (sum.habits.slipping) lines.push(`- Hábito que mais escapou: ${sum.habits.slipping.name}`);
  if (review) {
    if (review.win) lines.push(`- O que funcionou (minha avaliação): ${review.win}`);
    if (review.block) lines.push(`- O que travou (minha avaliação): ${review.block}`);
    if (review.focus) lines.push(`- Prioridade que pensei: ${review.focus}`);
  }
  return lines.join("\n");
}

/* ---------- Parte 2: interface ---------- */
let rvWeekStart = null;
let rvFormFilledFor = null;
const RV_SCALE_LABELS = { sleep: ["péssimo", "ótimo"], energy: ["baixa", "alta"], mood: ["ruim", "ótimo"] };

window.setCheckin = (key, value) => {
  if (!RV_FACTORS.some(([k]) => k === key)) return;
  const v = rvScale(value);
  if (!v) return;
  data.checkins = data.checkins && typeof data.checkins === "object" ? data.checkins : {};
  const day = { ...rvCheckin(data, today()) };
  if (day[key] === v) delete day[key];
  else day[key] = v;
  if (Object.keys(day).length) data.checkins[today()] = day;
  else delete data.checkins[today()];
  save();
};
function renderCheckinCard() {
  const box = $("todayCheckin");
  if (!box) return;
  const cur = rvCheckin(data, today());
  box.innerHTML = `<div class="ci-card"><div class="ci-head"><strong>Como você está hoje?</strong><span class="meta">10 segundos · alimenta sua revisão semanal</span></div>${RV_FACTORS.map(
    ([key, label]) =>
      `<div class="ci-row" role="group" aria-label="${label}"><span class="ci-label">${label}</span><div class="ci-scale">${[
        1, 2, 3, 4, 5,
      ]
        .map(
          (n) =>
            `<button type="button" class="ci-dot${cur[key] === n ? " on" : ""}" aria-pressed="${cur[key] === n}" aria-label="${label} ${n} de 5" data-on-click="setCheckin('${key}',${n})">${n}</button>`,
        )
        .join(
          "",
        )}</div><span class="ci-ends"><i>${RV_SCALE_LABELS[key][0]}</i><i>${RV_SCALE_LABELS[key][1]}</i></span></div>`,
  ).join("")}</div>`;
}
function renderReviewNudge() {
  const box = $("todayReviewNudge");
  if (!box) return;
  const wd = new Date(today() + "T00:00:00Z").getUTCDay();
  const start = rvMonday(today());
  const done = data.reviews && data.reviews[start];
  box.innerHTML =
    (wd === 0 || wd === 6) && !done
      ? `<div class="rv-nudge"><div><strong>Hora da revisão semanal</strong><span>5 minutos para decidir a prioridade da próxima semana.</span></div><button type="button" class="primary" data-on-click="showPage('review')">Revisar</button></div>`
      : "";
}

const rvFmt = (v, d = 1) =>
  v === null || v === undefined ? "—" : (Math.round(v * 10 ** d) / 10 ** d).toString().replace(".", ",");
const rvDateBR = (iso) => iso.split("-").reverse().join("/");
function rvDelta(cur, prev, unit = "") {
  if (cur === null || cur === undefined || prev === null || prev === undefined) return "";
  const d = cur - prev;
  if (Math.abs(d) < 0.05) return '<span class="rv-d flat">= igual à anterior</span>';
  return `<span class="rv-d">${d > 0 ? "▲" : "▼"} ${rvFmt(Math.abs(d))}${unit} vs. anterior</span>`;
}
function rvStat(label, value, sub) {
  return `<div class="rv-stat"><span class="rv-stat-label">${label}</span><strong>${value}</strong>${sub ? `<small>${sub}</small>` : ""}</div>`;
}
function renderReview() {
  const t = today();
  const cur = rvMonday(t);
  if (!rvWeekStart || rvWeekStart > cur) rvWeekStart = cur;
  const start = rvWeekStart;
  const end = rvAddDays(start, 6);
  const sum = rvWeekSummary(data, start, t);
  const prev = rvWeekSummary(data, rvAddDays(start, -7), t);
  $("rvRange").textContent = `${rvDateBR(start).slice(0, 5)} – ${rvDateBR(end).slice(0, 5)}`;
  $("rvTitle").textContent =
    start === cur ? "Esta semana" : start === rvAddDays(cur, -7) ? "Semana passada" : "Semana de " + rvDateBR(start);
  $("rvNext").disabled = start >= cur;

  const h = sum.habits;
  const wdName = (d) => ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"][new Date(d + "T00:00:00Z").getUTCDay()];
  const bars = rvWeekDates(start)
    .map((d) => {
      const x = h.perDay.find((p) => p.date === d);
      const pct = x && x.sched ? Math.round((x.done / x.sched) * 100) : null;
      return `<div class="rv-bar" title="${rvDateBR(d)}: ${pct === null ? "sem hábitos" : pct + "%"}"><div class="rv-bar-fill"><i style="height:${pct ?? 0}%"></i></div><span>${wdName(d)}</span></div>`;
    })
    .join("");
  const ci = sum.checkins,
    pci = prev.checkins;
  $("rvStats").innerHTML =
    rvStat(
      "Hábitos",
      h.pct === null ? "—" : h.pct + "%",
      `${h.done}/${h.sched} cumpridos ${rvDelta(h.pct, prev.habits.pct, " pp")}`,
    ) +
    rvStat("Treinos", String(sum.workouts), rvDelta(sum.workouts, prev.workouts)) +
    rvStat("Páginas lidas", String(sum.pages), rvDelta(sum.pages, prev.pages)) +
    rvStat(
      "Peso",
      sum.weight ? rvFmt(sum.weight.last) + " kg" : "—",
      sum.weight
        ? sum.weight.delta != null
          ? rvDelta(sum.weight.last, sum.weight.last - sum.weight.delta, " kg")
          : "Primeira medida"
        : "Sem medida na semana",
    ) +
    rvStat("Falhas", String(sum.failures.total), `${sum.failures.resolved} resolvidas`) +
    rvStat("Gratidões", String(sum.gratitude), "registros no caderno") +
    rvStat("Água", `${sum.waterDays}/${sum.days}`, "dias com a meta batida") +
    RV_FACTORS.map(([k, label]) =>
      rvStat(
        label,
        ci[k].n ? rvFmt(ci[k].avg) + "/5" : "—",
        ci[k].n ? `${ci[k].n} check-in(s) ${rvDelta(ci[k].avg, pci[k].avg)}` : "Sem check-ins",
      ),
    ).join("");
  $("rvHabitBars").innerHTML = bars;
  const notes = [];
  if (h.best && h.worst && h.best.date !== h.worst.date)
    notes.push(
      `Melhor dia: <b>${wdName(h.best.date)}</b> (${Math.round((h.best.done / h.best.sched) * 100)}%) · mais fraco: <b>${wdName(h.worst.date)}</b> (${Math.round((h.worst.done / h.worst.sched) * 100)}%).`,
    );
  if (h.slipping)
    notes.push(
      `Hábito que mais escapou: <b>${esc(h.slipping.name)}</b> (${h.slipping.missed} de ${h.slipping.sched} dias).`,
    );
  $("rvHabitNotes").innerHTML = notes.length
    ? notes.map((n) => `<p>${n}</p>`).join("")
    : `<p class="meta">${h.sched ? "Poucos dias na semana para comparar ainda." : "Nenhum hábito programado nesta semana."}</p>`;

  const pat = rvPatterns(data, t);
  $("rvPatterns").innerHTML = pat.results.length
    ? pat.results
        .map(
          (r) =>
            `<div class="rv-pattern"><strong>${r.label}</strong><p>Em dias de ${r.label.toLowerCase()} alto (4–5) você cumpriu <b>${Math.round(r.hi.rate * 100)}%</b> dos hábitos; em dias baixos (1–2), <b>${Math.round(r.lo.rate * 100)}%</b>${Math.abs(r.diff) >= 10 ? ` — <b>${r.diff > 0 ? "+" : ""}${r.diff} pontos</b> de diferença` : ""}.</p><small>${r.hi.n} dias altos · ${r.lo.n} dias baixos</small></div>`,
        )
        .join("")
    : `<p class="meta">${pat.checkinDays} check-in(s) nos últimos 60 dias. Os padrões aparecem quando há pelo menos 3 dias bons e 3 dias ruins em algum fator — continue registrando na tela Hoje.</p>`;

  // formulário de reflexão: só preenche ao abrir a página ou trocar de semana (não apaga o que está sendo digitado)
  if (rvFormFilledFor !== start) {
    const r = (data.reviews && data.reviews[start]) || {};
    $("rvWin").value = r.win || "";
    $("rvBlock").value = r.block || "";
    $("rvFocus").value = r.focus || "";
    rvFormFilledFor = start;
  }
  const saved = data.reviews && data.reviews[start];
  $("rvSavedAt").textContent =
    saved && saved.savedAt ? "Salva em " + new Date(saved.savedAt).toLocaleDateString("pt-BR") : "Ainda não salva";

  const past = Object.keys(data.reviews || {})
    .filter((k) => k !== start && /^\d{4}-\d{2}-\d{2}$/.test(k))
    .sort()
    .reverse()
    .slice(0, 6);
  $("rvPast").innerHTML = past.length
    ? past
        .map((k) => {
          const r = data.reviews[k] || {};
          return `<details class="rv-past"><summary>Semana de ${rvDateBR(k)}${r.focus ? " · " + esc(String(r.focus).slice(0, 60)) : ""}</summary><div><p><b>Funcionou:</b> ${esc(r.win || "—")}</p><p><b>Travou:</b> ${esc(r.block || "—")}</p><p><b>Prioridade:</b> ${esc(r.focus || "—")}</p></div></details>`;
        })
        .join("")
    : '<p class="meta">Suas revisões anteriores aparecerão aqui.</p>';
  $("rvLastFocus").innerHTML = (() => {
    const prevKey = rvAddDays(start, -7);
    const pf = data.reviews && data.reviews[prevKey] && data.reviews[prevKey].focus;
    return pf
      ? `<div class="rv-lastfocus"><span>Prioridade definida na revisão anterior</span><strong>${esc(pf)}</strong></div>`
      : "";
  })();
}
window.rvShiftWeek = (n) => {
  const cur = rvMonday(today());
  const next = rvAddDays(rvWeekStart || cur, 7 * Number(n));
  if (next > cur) return;
  rvWeekStart = next;
  rvFormFilledFor = null;
  renderReview();
};
window.rvAskMentor = () => {
  const start = rvWeekStart || rvMonday(today());
  const sum = rvWeekSummary(data, start, today());
  const prev = rvWeekSummary(data, rvAddDays(start, -7), today());
  showPage("mentor");
  const input = $("mentorInput");
  if (input) {
    input.value = rvMentorPrompt(sum, prev, (data.reviews && data.reviews[start]) || null);
    input.focus();
  }
};
$("reviewForm").onsubmit = (e) => {
  e.preventDefault();
  const start = rvWeekStart || rvMonday(today());
  const r = { win: $("rvWin").value.trim(), block: $("rvBlock").value.trim(), focus: $("rvFocus").value.trim() };
  if (!r.win && !r.block && !r.focus) {
    toast("Escreva pelo menos uma das três respostas.");
    return;
  }
  data.reviews = data.reviews && typeof data.reviews === "object" ? data.reviews : {};
  data.reviews[start] = { ...r, savedAt: new Date().toISOString() };
  save();
  toast("Revisão salva.");
};

/* Integra com as telas existentes sem alterar a ordem de renderização do app.js */
(function () {
  const _renderToday = renderToday;
  renderToday = function () {
    _renderToday();
    renderCheckinCard();
    renderReviewNudge();
  };
  const _renderAll = renderAll;
  renderAll = function () {
    _renderAll();
    if (pageVisible("review")) renderReview();
    else rvFormFilledFor = null;
  };
})();

renderAll(); // app.js pode ter renderizado antes deste arquivo carregar
