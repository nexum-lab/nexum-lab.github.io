/* NEXUM LAB — metas e áreas da vida: roda da vida (nota 0–10 por área), metas com próximo passo,
   prazo e hábitos vinculados. Carrega depois de focus.js. */

/* ---------- Parte 1: funções puras (testadas em tests/goals.test.mjs) ---------- */
const GL_AREAS = [
  ["health", "Saúde"],
  ["career", "Carreira"],
  ["money", "Finanças"],
  ["relations", "Relações"],
  ["mind", "Mente"],
  ["fun", "Lazer"],
];
function glAreaName(k) {
  return (GL_AREAS.find(([key]) => key === k) || [k, "Outra"])[1];
}
function glScore(v) {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 10 ? n : null;
}
// Última avaliação até a data (e a anterior), com notas validadas.
function glAssessments(areaScores, upto) {
  const src = areaScores && typeof areaScores === "object" && !Array.isArray(areaScores) ? areaScores : {};
  return Object.keys(src)
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= upto)
    .sort()
    .map((date) => {
      const scores = {};
      for (const [k] of GL_AREAS) {
        const s = glScore(src[date] && src[date][k]);
        if (s !== null) scores[k] = s;
      }
      return { date, scores };
    })
    .filter((a) => Object.keys(a.scores).length);
}
function glWeakest(scores) {
  let best = null;
  for (const [k] of GL_AREAS) if (scores[k] !== undefined && (best === null || scores[k] < scores[best])) best = k;
  return best;
}
// Pontos do polígono do radar (6 eixos, começando no topo, sentido horário).
function glRadarPoints(scores, r, cx, cy) {
  return GL_AREAS.map(([k], i) => {
    const a = ((-90 + 60 * i) * Math.PI) / 180;
    const d = ((scores[k] ?? 0) / 10) * r;
    return Math.round((cx + d * Math.cos(a)) * 10) / 10 + "," + Math.round((cy + d * Math.sin(a)) * 10) / 10;
  }).join(" ");
}
function glDaysLeft(deadline, todayStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(deadline || "")) return null;
  return Math.round((new Date(deadline + "T00:00:00Z") - new Date(todayStr + "T00:00:00Z")) / 86400000);
}
// Constância dos hábitos vinculados nos últimos `days` dias (incluindo hoje).
function glProgress(goal, habits, checks, todayStr, days = 7) {
  const linked = (habits || []).filter((h) => (goal.habitIds || []).includes(h.id));
  let sched = 0,
    done = 0;
  for (let i = 0; i < days; i++) {
    const d = fcAddDays(todayStr, -i);
    for (const h of linked) {
      if (!fcIsScheduled(h, d)) continue;
      sched++;
      if ((checks || {})[d + "_" + h.id]) done++;
    }
  }
  return { linked: linked.length, sched, done, pct: sched ? Math.round((done / sched) * 100) : null };
}
// Meta em foco: a não concluída com prazo mais próximo; sem prazo, a mais antiga.
function glFocusGoal(goals) {
  const open = (goals || []).filter((g) => g && !g.done);
  open.sort(
    (a, b) =>
      (a.deadline || "9999-99-99").localeCompare(b.deadline || "9999-99-99") ||
      (a.createdAt || "").localeCompare(b.createdAt || ""),
  );
  return open[0] || null;
}
function glMentorPrompt(goals, last, todayStr) {
  const open = (goals || []).filter((g) => !g.done);
  const lines = open.map((g) => {
    const left = glDaysLeft(g.deadline, todayStr);
    return `- ${g.title} (${glAreaName(g.area)})${left !== null ? `, prazo em ${left} dias` : ""}${g.next ? `, próximo passo: ${g.next}` : ", sem próximo passo definido"}`;
  });
  const areas = last
    ? GL_AREAS.filter(([k]) => last.scores[k] !== undefined)
        .map(([k, n]) => `${n} ${last.scores[k]}/10`)
        .join(", ")
    : "";
  return `Revise minhas metas e o equilíbrio da minha vida. ${areas ? "Minhas notas por área: " + areas + "." : ""}\n${lines.length ? "Metas abertas:\n" + lines.join("\n") : "Ainda não tenho metas definidas."}\nMe diga onde estou me enganando e qual deve ser meu foco nesta semana.`;
}

/* ---------- Parte 2: interface ---------- */
function glEnsure() {
  if (!Array.isArray(data.goals)) data.goals = [];
  if (!data.areaScores || typeof data.areaScores !== "object" || Array.isArray(data.areaScores)) data.areaScores = {};
}
function glWheelSvg(scores, prev) {
  const S = 300,
    c = S / 2,
    r = 100;
  const ring = (f) => glRadarPoints(Object.fromEntries(GL_AREAS.map(([k]) => [k, 10 * f])), r, c, c);
  const rings = [0.2, 0.4, 0.6, 0.8, 1].map((f) => `<polygon class="gl-ring" points="${ring(f)}"/>`).join("");
  const axes = GL_AREAS.map((_, i) => {
    const a = ((-90 + 60 * i) * Math.PI) / 180;
    return `<line class="gl-axis" x1="${c}" y1="${c}" x2="${Math.round((c + r * Math.cos(a)) * 10) / 10}" y2="${Math.round((c + r * Math.sin(a)) * 10) / 10}"/>`;
  }).join("");
  const labels = GL_AREAS.map(([k, n], i) => {
    const a = ((-90 + 60 * i) * Math.PI) / 180;
    const x = c + (r + 26) * Math.cos(a),
      y = c + (r + 20) * Math.sin(a) + 4;
    const anchor = Math.abs(Math.cos(a)) < 0.2 ? "middle" : Math.cos(a) > 0 ? "start" : "end";
    return `<text class="gl-label" x="${Math.round(x)}" y="${Math.round(y)}" text-anchor="${anchor}">${n}${scores[k] !== undefined ? ` <tspan class="gl-val">${scores[k]}</tspan>` : ""}</text>`;
  }).join("");
  const before = prev ? `<polygon class="gl-prev" points="${glRadarPoints(prev.scores, r, c, c)}"/>` : "";
  return `<svg viewBox="-45 0 ${S + 90} ${S}" role="img" aria-label="Roda da vida: ${GL_AREAS.map(([k, n]) => `${n} ${scores[k] ?? "sem nota"}`).join(", ")}">${rings}${axes}${before}<polygon class="gl-now" points="${glRadarPoints(scores, r, c, c)}"/>${labels}</svg>`;
}
function renderWheel() {
  const box = $("glWheel");
  if (!box) return;
  const all = glAssessments(data.areaScores, today());
  const last = all[all.length - 1];
  const prev = all[all.length - 2];
  $("glWheelDate").textContent = last ? "Avaliada em " + last.date.split("-").reverse().join("/") : "";
  const fold = $("glAssessFold");
  fold.classList.toggle("hidden", !last && !fold.open);
  if (!last) {
    box.innerHTML = `<div class="gl-empty"><strong>Como está o equilíbrio da sua vida?</strong><p>Dê uma nota de 0 a 10 para cada área. Leva 1 minuto e mostra onde você mais precisa agir.</p><button type="button" class="primary" data-on-click="glOpenAssess()">Avaliar minhas áreas</button></div>`;
    $("glInsight").innerHTML = "";
    return;
  }
  box.innerHTML = glWheelSvg(last.scores, prev);
  const weak = glWeakest(last.scores);
  const diffs = prev
    ? GL_AREAS.filter(
        ([k]) => last.scores[k] !== undefined && prev.scores[k] !== undefined && last.scores[k] !== prev.scores[k],
      ).map(
        ([k, n]) => `${n} ${last.scores[k] > prev.scores[k] ? "▲" : "▼"}${Math.abs(last.scores[k] - prev.scores[k])}`,
      )
    : [];
  $("glInsight").innerHTML =
    `<p>Área mais baixa: <strong>${glAreaName(weak)} (${last.scores[weak]}/10)</strong>. <button type="button" class="linklike" data-on-click="glNewGoalFor('${weak}')">Criar uma meta para ela →</button></p>${diffs.length ? `<p class="meta">Desde a avaliação anterior: ${diffs.join(" · ")}</p>` : ""}`;
}
function renderAssessSliders() {
  const box = $("glSliders");
  if (!box || box.dataset.ready) return;
  box.dataset.ready = "1";
  box.innerHTML = GL_AREAS.map(
    ([k, n]) =>
      `<div class="gl-slider"><label for="glScore_${k}">${n}</label><input id="glScore_${k}" type="range" min="0" max="10" step="1" value="5" data-area="${k}"><output id="glOut_${k}">5</output></div>`,
  ).join("");
  box.addEventListener("input", (e) => {
    const k = e.target.dataset && e.target.dataset.area;
    if (k) $("glOut_" + k).textContent = e.target.value;
  });
}
window.glOpenAssess = () => {
  renderAssessSliders();
  const all = glAssessments(data.areaScores, today());
  const last = all[all.length - 1];
  for (const [k] of GL_AREAS) {
    const v = last && last.scores[k] !== undefined ? last.scores[k] : 5;
    $("glScore_" + k).value = v;
    $("glOut_" + k).textContent = v;
  }
  $("glAssessFold").classList.remove("hidden");
  $("glAssessFold").open = true;
  $("glAssessFold").scrollIntoView({ behavior: "smooth", block: "center" });
};
function glHabitBoxes(selected = []) {
  $("glHabits").innerHTML = data.habits.length
    ? data.habits
        .map(
          (h) =>
            `<label class="check-line"><input type="checkbox" value="${h.id}" ${selected.includes(h.id) ? "checked" : ""}> <span>${esc(h.name)}</span></label>`,
        )
        .join("")
    : '<p class="meta">Crie hábitos primeiro para vinculá-los a uma meta.</p>';
}
function glResetForm() {
  $("goalForm").reset();
  $("glId").value = "";
  $("glFormTitle").textContent = "Nova meta";
  $("glCancel").classList.add("hidden");
  glHabitBoxes([]);
}
window.glNewGoalFor = (area) => {
  glResetForm();
  if (area) $("glArea").value = area;
  $("goalFold").open = true;
  $("goalFold").scrollIntoView({ behavior: "smooth", block: "start" });
  setTimeout(() => $("glTitle").focus(), 250);
};
window.glEdit = (id) => {
  const g = (data.goals || []).find((x) => x.id === id);
  if (!g) return;
  $("glId").value = g.id;
  $("glTitle").value = g.title;
  $("glArea").value = g.area;
  $("glDeadline").value = g.deadline || "";
  $("glNext").value = g.next || "";
  glHabitBoxes(g.habitIds || []);
  $("glFormTitle").textContent = "Editar meta";
  $("glCancel").classList.remove("hidden");
  $("goalFold").open = true;
  $("goalFold").scrollIntoView({ behavior: "smooth", block: "start" });
};
window.glCancelEdit = () => glResetForm();
window.glToggleDone = (id) => {
  const g = (data.goals || []).find((x) => x.id === id);
  if (!g) return;
  g.done = !g.done;
  g.doneAt = g.done ? today() : "";
  save();
  if (g.done) toast("Meta concluída. Isso é evolução de verdade. ✓", "ok");
};
window.glDelete = async (id) => {
  if (await askConfirm("Excluir esta meta?", { ok: "Excluir", danger: true })) {
    data.goals = (data.goals || []).filter((g) => g.id !== id);
    save();
  }
};
function goalCard(g) {
  const p = glProgress(g, data.habits, data.checks, today());
  const left = glDaysLeft(g.deadline, today());
  const dl =
    left === null
      ? ""
      : g.done
        ? ""
        : left < 0
          ? `<span class="gl-due late">Atrasada ${-left}d</span>`
          : left === 0
            ? '<span class="gl-due soon">Vence hoje</span>'
            : `<span class="gl-due ${left <= 7 ? "soon" : ""}">Faltam ${left}d</span>`;
  const bar = p.linked
    ? p.pct === null
      ? '<p class="meta">Hábitos vinculados sem dias programados nesta semana.</p>'
      : `<div class="gl-prog"><div class="day-progress"><i style="width:${p.pct}%"></i></div><span class="meta">${p.pct}% dos hábitos vinculados nos últimos 7 dias (${p.done}/${p.sched})</span></div>`
    : '<p class="meta">Vincule hábitos para acompanhar o progresso.</p>';
  return `<div class="gl-goal ${g.done ? "done" : ""}"><div class="gl-goal-top"><span class="pill">${esc(glAreaName(g.area))}</span>${dl}</div><h4>${esc(g.title)}</h4>${g.next && !g.done ? `<p class="gl-next"><b>Próximo passo:</b> ${esc(g.next)}</p>` : !g.done ? '<p class="gl-next missing">Sem próximo passo definido. Defina o menor passo possível.</p>' : ""}${g.done ? "" : bar}<div class="actions"><button type="button" class="small ${g.done ? "" : "primary"}" data-on-click="glToggleDone('${g.id}')">${g.done ? "Reabrir" : "Concluir ✓"}</button><button type="button" class="small" data-on-click="glEdit('${g.id}')">Editar</button><button type="button" class="small danger" data-on-click="glDelete('${g.id}')">Excluir</button></div></div>`;
}
function renderGoals() {
  glEnsure();
  renderAssessSliders();
  renderWheel();
  const list = $("glList");
  if (!list) return;
  const goals = data.goals
    .slice()
    .sort((a, b) => !!a.done - !!b.done || (a.deadline || "9999").localeCompare(b.deadline || "9999"));
  $("glCount").textContent = data.goals.filter((g) => !g.done).length + " em andamento";
  list.innerHTML = goals.length
    ? goals.map(goalCard).join("")
    : '<div class="empty">Nenhuma meta ainda. Uma meta boa é específica, tem prazo e um primeiro passo pequeno.</div>';
  if (!$("goalForm").dataset.ready) {
    $("goalForm").dataset.ready = "1";
    glHabitBoxes([]);
  }
}
$("glAssessForm").onsubmit = (e) => {
  e.preventDefault();
  glEnsure();
  const day = {};
  for (const [k] of GL_AREAS) day[k] = glScore($("glScore_" + k).value) ?? 5;
  data.areaScores[today()] = day;
  $("glAssessFold").open = false;
  save();
  toast("Avaliação salva.", "ok");
};
$("goalForm").onsubmit = (e) => {
  e.preventDefault();
  glEnsure();
  const id = $("glId").value;
  const old = data.goals.find((g) => g.id === id);
  const g = {
    id: id || uid(),
    title: $("glTitle").value.trim().slice(0, 120),
    area: GL_AREAS.some(([k]) => k === $("glArea").value) ? $("glArea").value : "health",
    deadline: $("glDeadline").value,
    next: $("glNext").value.trim().slice(0, 200),
    habitIds: [...document.querySelectorAll("#glHabits input:checked")].map((i) => i.value),
    done: old ? !!old.done : false,
    doneAt: old ? old.doneAt || "" : "",
    createdAt: old ? old.createdAt : today(),
  };
  if (!g.title) return;
  if (old) Object.assign(old, g);
  else data.goals.push(g);
  glResetForm();
  $("goalFold").open = false;
  save();
};

// Hoje: meta em foco.
function renderTodayGoal() {
  const box = $("todayGoal");
  if (!box) return;
  glEnsure();
  const g = glFocusGoal(data.goals);
  if (!g) {
    box.innerHTML = data.goals.length
      ? ""
      : `<div class="gl-today empty"><div><span class="fc-eyebrow">PARA ONDE VOCÊ VAI?</span><strong>Defina sua primeira meta</strong><small>Avalie as áreas da vida e escolha uma prioridade.</small></div><button type="button" data-on-click="showPage('goals')">Começar</button></div>`;
    return;
  }
  const left = glDaysLeft(g.deadline, today());
  box.innerHTML = `<div class="gl-today"><div><span class="fc-eyebrow">META EM FOCO · ${esc(glAreaName(g.area).toUpperCase())}</span><strong>${esc(g.title)}</strong><small>${g.next ? "Próximo passo: " + esc(g.next) : "Defina o próximo passo."}${left !== null ? " · " + (left < 0 ? "atrasada " + -left + "d" : "faltam " + left + "d") : ""}</small></div><button type="button" data-on-click="showPage('goals')">Ver</button></div>`;
}

// Mentor: chip para revisar metas.
function glMentorChip() {
  const box = $("mentorChips");
  if (!box || box.querySelector("[data-gchip]")) return;
  box.insertAdjacentHTML(
    "beforeend",
    '<button type="button" class="chip" data-gchip="goals">Revise minhas metas</button>',
  );
  box.addEventListener("click", (e) => {
    if (!e.target.closest("[data-gchip]")) return;
    glEnsure();
    const all = glAssessments(data.areaScores, today());
    $("mentorInput").value = glMentorPrompt(data.goals, all[all.length - 1], today());
    $("mentorInput").focus();
  });
}

(function () {
  const _renderToday = renderToday;
  renderToday = function () {
    _renderToday();
    renderTodayGoal();
  };
  const _renderAll = renderAll;
  renderAll = function () {
    _renderAll();
    if (pageVisible("goals")) renderGoals();
  };
})();
glMentorChip();
renderAll();
