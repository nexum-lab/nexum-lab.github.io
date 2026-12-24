/* NEXUM LAB — Plano de vida: «quem quero ser», trilhas de estudo de longo prazo ligadas aos cursos, manhã protegida,
   auditoria semanal de tempo, trocas graduais de hábito e playlists/referências por trilha.
   Tudo local, em data.vision (vai junto com os seus dados). Carrega depois de study.js. */

/* ---------- Parte 1: funções puras (testadas em tests/visao.test.mjs) ---------- */
const VS_MORNING = [
  ["phone", "📵 Sem celular ao acordar"],
  ["rise", "🚿 Levantar e lavar o rosto"],
  ["water", "🧊 Copo de água gelada"],
  ["light", "☀️ Luz natural"],
  ["coffee", "☕ Café sem pressa"],
  ["read", "📖 Leitura"],
];
const VS_WASTE = [
  ["social", "📱 Redes sociais"],
  ["news", "📰 Notícias"],
  ["series", "🎬 Séries e filmes"],
  ["videos", "▶️ Vídeos aleatórios"],
  ["fights", "💬 Discussões"],
  ["games", "🎮 Jogos"],
  ["other", "❓ Outro"],
];
const VS_DATE = /^\d{4}-\d{2}-\d{2}$/;
function vsText(v, n) {
  return String(v == null ? "" : v)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, " ")
    .trim()
    .slice(0, n);
}
// Só https (links de playlist e de perfis de referência).
function vsSafeUrl(u) {
  const t = String(u || "").trim();
  return /^https:\/\/[^\s<>"']+$/i.test(t) && t.length <= 300 ? t : "";
}
function vsLinks(raw) {
  return (Array.isArray(raw) ? raw : [])
    .map((x) => ({ t: vsText(x && x.t, 60), url: vsSafeUrl(x && x.url) }))
    .filter((x) => x.url)
    .map((x) => ({ t: x.t || x.url.replace(/^https:\/\//, "").slice(0, 40), url: x.url }))
    .slice(0, 10);
}
// Garante a forma de data.vision sem apagar nada válido.
function vsNormalize(raw) {
  const s = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {},
    obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {}),
    out = {
      who: vsText(s.who, 400),
      years: Math.min(10, Math.max(1, Math.round(Number(s.years)) || 5)),
      tracks: [],
      audits: {},
      swaps: [],
      morning: { log: {} },
    };
  out.tracks = (Array.isArray(s.tracks) ? s.tracks : [])
    .filter((t) => t && typeof t === "object" && typeof t.id === "string" && vsText(t.name, 60))
    .slice(0, 12)
    .map((t) => ({
      id: t.id.slice(0, 40),
      name: vsText(t.name, 60),
      courseId: typeof t.courseId === "string" ? t.courseId.slice(0, 40) : "",
      weeklyMin: Math.min(3000, Math.max(0, Math.round(Number(t.weeklyMin)) || 0)),
      playlists: vsLinks(t.playlists),
      refs: vsLinks(t.refs),
    }));
  const au = obj(s.audits),
    weeks = Object.keys(au)
      .filter((k) => VS_DATE.test(k))
      .sort()
      .slice(-60);
  for (const w of weeks) {
    const a = obj(au[w]);
    out.audits[w] = {
      waste: (Array.isArray(a.waste) ? a.waste : []).filter((k) => VS_WASTE.some((x) => x[0] === k)).slice(0, 7),
      from: vsText(a.from, 80),
      to: vsText(a.to, 80),
    };
  }
  out.swaps = (Array.isArray(s.swaps) ? s.swaps : [])
    .filter((x) => x && typeof x === "object" && typeof x.id === "string" && vsText(x.from, 60) && vsText(x.to, 60))
    .slice(0, 10)
    .map((x) => {
      const done = {};
      for (const d of Object.keys(obj(x.done))
        .filter((k) => VS_DATE.test(k) && x.done[k] === true)
        .sort()
        .slice(-120))
        done[d] = true;
      return {
        id: x.id.slice(0, 40),
        from: vsText(x.from, 60),
        to: vsText(x.to, 60),
        minutes: Math.min(120, Math.max(5, Math.round(Number(x.minutes)) || 10)),
        startedOn: VS_DATE.test(String(x.startedOn || "")) ? x.startedOn : "",
        done,
      };
    });
  const log = obj(obj(s.morning).log),
    days = Object.keys(log)
      .filter((k) => VS_DATE.test(k))
      .sort()
      .slice(-120);
  for (const d of days)
    out.morning.log[d] = (Array.isArray(log[d]) ? log[d] : []).filter((k) => VS_MORNING.some((m) => m[0] === k));
  return out;
}
function vsAddDays(dateKey, n) {
  const d = new Date(dateKey + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
// Segunda-feira da semana que contém a data.
function vsWeekStart(dateKey) {
  const dow = (new Date(dateKey + "T12:00:00Z").getUTCDay() + 6) % 7;
  return vsAddDays(dateKey, -dow);
}
// Minutos estudados nesta semana no curso da trilha, contra a meta semanal.
function vsTrackProgress(track, sessions, todayKey) {
  const start = vsWeekStart(todayKey),
    min = (Array.isArray(sessions) ? sessions : [])
      .filter((x) => x && track.courseId && x.courseId === track.courseId && x.date >= start && x.date <= todayKey)
      .reduce((a, x) => a + (Number(x.minutes) || 0), 0),
    goal = Number(track.weeklyMin) || 0;
  return { minutes: min, goal, pct: goal > 0 ? Math.min(100, Math.round((min / goal) * 100)) : null };
}
// Dias seguidos com «sem celular ao acordar» (hoje conta se já marcado; senão conta a partir de ontem).
function vsMorningStreak(log, todayKey) {
  const l = log && typeof log === "object" ? log : {},
    has = (d) => Array.isArray(l[d]) && l[d].includes("phone");
  let d = has(todayKey) ? todayKey : vsAddDays(todayKey, -1),
    n = 0;
  while (has(d)) {
    n++;
    d = vsAddDays(d, -1);
  }
  return n;
}
// Quantos itens do tipo «desperdício» marcou em cada uma das últimas semanas (da mais antiga à atual).
function vsAuditTrend(audits, todayKey, weeks) {
  const a = audits && typeof audits === "object" ? audits : {},
    n = weeks || 4,
    cur = vsWeekStart(todayKey),
    out = [];
  for (let i = n - 1; i >= 0; i--) {
    const w = vsAddDays(cur, -7 * i);
    out.push({ week: w, done: !!a[w], count: a[w] ? a[w].waste.length : 0 });
  }
  return out;
}
// Troca gradual: dias cumpridos nos últimos 7 e sequência atual.
function vsSwapStats(swap, todayKey) {
  const done = (swap && swap.done) || {};
  let week = 0;
  for (let i = 0; i < 7; i++) if (done[vsAddDays(todayKey, -i)]) week++;
  let d = done[todayKey] ? todayKey : vsAddDays(todayKey, -1),
    streak = 0;
  while (done[d]) {
    streak++;
    d = vsAddDays(d, -1);
  }
  return { week, streak };
}
// Só sugere subir quando a semana foi boa (5 dos 7 dias) — passos de 5 minutos, no máximo 120.
function vsSwapSuggest(swap, todayKey) {
  const st = vsSwapStats(swap, todayKey);
  return st.week >= 5 && swap.minutes < 120 ? swap.minutes + 5 : 0;
}

/* ---------- Parte 2: tela ---------- */
function vsState() {
  data.vision = vsNormalize(data.vision);
  return data.vision;
}
function vsCourses() {
  return typeof stState === "function" ? stState().courses : [];
}
function vsSessions() {
  return typeof stState === "function" ? stState().sessions : [];
}
function vsLinksHtml(t, kind) {
  const list = t[kind];
  return list.length
    ? `<div class="vs-links">${list
        .map(
          (x, i) =>
            `<span class="st-map"><a class="small" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${kind === "playlists" ? "▶" : "👤"} ${esc(x.t)}</a><button type="button" class="small danger" aria-label="Remover link" data-on-click="vsDelLink('${esc(t.id)}','${kind}',${i})">✕</button></span>`,
        )
        .join("")}</div>`
    : "";
}
function vsTrackHtml(t, todayKey) {
  const p = vsTrackProgress(t, vsSessions(), todayKey),
    courses = vsCourses();
  return (
    `<div class="listitem vs-track"><div class="row" style="justify-content:space-between;align-items:center"><strong>${esc(t.name)}</strong>` +
    `<button type="button" class="small danger" data-on-click="vsDelTrack('${esc(t.id)}')">Excluir</button></div>` +
    `<div class="formgrid"><div><label>Curso de Estudo</label><select data-on-change="vsTrackCourse('${esc(t.id)}',this.value)"><option value="">— nenhum —</option>${courses.map((c) => `<option value="${esc(c.id)}"${c.id === t.courseId ? " selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>` +
    `<div><label>Meta da semana (min)</label><input type="number" min="0" max="3000" step="15" inputmode="numeric" value="${t.weeklyMin || ""}" data-on-change="vsTrackMin('${esc(t.id)}',this.value)"></div></div>` +
    (p.pct !== null
      ? `<div class="vs-bar" role="progressbar" aria-valuenow="${p.pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${p.pct}%"></i></div><small class="meta">${p.minutes} de ${p.goal} min esta semana (${p.pct}%)</small>`
      : t.courseId
        ? `<small class="meta">${p.minutes} min esta semana. Defina uma meta semanal para ver o progresso.</small>`
        : `<small class="meta">Ligue a um curso de Estudo para acompanhar os minutos da semana.</small>`) +
    `<label>Playlists e perfis de referência</label>${vsLinksHtml(t, "playlists")}${vsLinksHtml(t, "refs")}` +
    `<form class="row" style="flex-wrap:wrap" data-on-submit="vsAddLink(event,'${esc(t.id)}')"><select name="kind" style="max-width:130px"><option value="playlists">▶ Playlist</option><option value="refs">👤 Referência</option></select><input name="t" maxlength="60" placeholder="Nome" style="flex:1;min-width:110px"><input name="url" type="url" inputmode="url" maxlength="300" placeholder="https://…" style="flex:2;min-width:160px"><button class="small" type="submit">Salvar link</button></form></div>`
  );
}
function vsSwapHtml(x, todayKey) {
  const st = vsSwapStats(x, todayKey),
    up = vsSwapSuggest(x, todayKey);
  return (
    `<div class="listitem"><label class="as-check"><input type="checkbox" ${x.done[todayKey] ? "checked" : ""} data-on-change="vsSwapDone('${esc(x.id)}',this.checked)"> Hoje: ${x.minutes} min de <b>${esc(x.to)}</b> no lugar de <b>${esc(x.from)}</b></label>` +
    `<small class="meta">${st.week} de 7 dias${st.streak ? " · " + st.streak + " seguido(s)" : ""}</small>` +
    `<div class="actions">${up ? `<button type="button" class="small primary" data-on-click="vsSwapMore('${esc(x.id)}')">Semana boa! Subir para ${up} min</button>` : ""}<button type="button" class="small danger" data-on-click="vsDelSwap('${esc(x.id)}')">Remover</button></div></div>`
  );
}
function vsRender() {
  const box = document.getElementById("vsRoot");
  if (!box || typeof data === "undefined") return;
  const v = vsState(),
    t0 = today(),
    wk = vsWeekStart(t0),
    au = v.audits[wk] || { waste: [], from: "", to: "" },
    streak = vsMorningStreak(v.morning.log, t0),
    todayLog = v.morning.log[t0] || [],
    trend = vsAuditTrend(v.audits, t0, 4);
  box.innerHTML =
    `<div class="card"><h3>🧭 Quem eu quero ser</h3><p class="meta">Organize a vida em torno da pessoa que você quer se tornar, não do entretenimento. Escreva com calma: onde você quer estar profissionalmente?</p>` +
    `<label>Daqui a <select style="width:auto;display:inline-block" data-on-change="vsSetYears(this.value)">${[1, 2, 3, 5, 7, 10].map((n) => `<option value="${n}"${n === v.years ? " selected" : ""}>${n} ${n === 1 ? "ano" : "anos"}</option>`).join("")}</select> eu quero ser…</label>` +
    `<textarea rows="3" maxlength="400" placeholder="Ex.: uma vendedora/empresária que fecha contratos grandes, lidera um time e vive de forma tranquila." data-on-change="vsSaveWho(this.value)">${esc(v.who)}</textarea></div>` +
    `<div class="card"><h3>📚 Trilhas de estudo</h3><p class="meta">Habilidades que levam até essa pessoa. Cada trilha pode se ligar a um curso de Estudo e ter uma meta de minutos por semana. Pense em anos, não em semanas.</p>` +
    (v.tracks.length
      ? v.tracks.map((t) => vsTrackHtml(t, t0)).join("")
      : '<p class="meta">Nenhuma trilha ainda. Crie a primeira abaixo (ex.: «Vendas», «Marketing digital»).</p>') +
    `<form class="st-form" data-on-submit="vsAddTrack(event)"><label>Nova trilha</label><div class="row" style="flex-wrap:wrap"><input name="name" required maxlength="60" placeholder="Habilidade (ex.: Vendas consultivas)" style="flex:1;min-width:180px"><input name="weeklyMin" type="number" min="0" max="3000" step="15" inputmode="numeric" placeholder="min/semana" style="width:120px"><button class="primary small" type="submit">+ Trilha</button></div></form></div>` +
    `<div class="card"><h3>☀️ Manhã protegida</h3><p class="meta">Não entregue os primeiros minutos do dia às redes sociais. ${streak ? `<b>${streak} dia(s) seguido(s)</b> sem celular ao acordar.` : "Marque o primeiro item amanhã cedo."}</p>` +
    `<div class="vs-chips">${VS_MORNING.map(([k, l]) => `<label class="as-check"><input type="checkbox" ${todayLog.includes(k) ? "checked" : ""} data-on-change="vsMorning('${k}',this.checked)"> ${l}</label>`).join("")}</div></div>` +
    `<div class="card"><h3>🔎 Auditoria de tempo da semana</h3><p class="meta">Antes de procurar mais tempo, descubra para onde ele está indo. Marque o que mais te roubou tempo nesta semana.</p>` +
    `<div class="vs-chips">${VS_WASTE.map(([k, l]) => `<label class="as-check"><input type="checkbox" ${au.waste.includes(k) ? "checked" : ""} data-on-change="vsAuditToggle('${k}',this.checked)"> ${l}</label>`).join("")}</div>` +
    `<div class="formgrid"><div><label>O que vou cortar</label><input maxlength="80" value="${esc(au.from)}" placeholder="Ex.: 10 min de Instagram" data-on-change="vsAuditText('from',this.value)"></div><div><label>No lugar, vou fazer</label><input maxlength="80" value="${esc(au.to)}" placeholder="Ex.: ler 10 min" data-on-change="vsAuditText('to',this.value)"></div></div>` +
    `<div class="actions"><button type="button" class="small primary" data-on-click="vsAuditToSwap()">Virar troca gradual</button></div>` +
    `<small class="meta">Últimas semanas: ${trend.map((w) => (w.done ? w.count + " item(ns)" : "—")).join(" → ")}</small></div>` +
    `<div class="card"><h3>🔁 Trocas graduais</h3><p class="meta">Mudanças pequenas e constantes valem mais que reformas que você não mantém. Comece com 10 minutos e só suba depois de uma boa semana.</p>` +
    (v.swaps.length ? v.swaps.map((x) => vsSwapHtml(x, t0)).join("") : '<p class="meta">Nenhuma troca ainda.</p>') +
    `<form class="st-form" data-on-submit="vsAddSwap(event)"><label>Nova troca</label><div class="row" style="flex-wrap:wrap"><input name="from" required maxlength="60" placeholder="Tirar (ex.: Instagram)" style="flex:1;min-width:140px"><input name="to" required maxlength="60" placeholder="Pôr (ex.: leitura)" style="flex:1;min-width:140px"><input name="minutes" type="number" min="5" max="120" step="5" inputmode="numeric" value="10" style="width:90px"><button class="primary small" type="submit">+ Troca</button></div></form></div>`;
}
// Cartão fixo da tela Hoje: manhã protegida em destaque, depois visão, trilha principal e troca do dia.
function vsTodayRender() {
  const box = document.getElementById("todayVision");
  if (!box || typeof data === "undefined") return;
  const v = vsState(),
    t0 = today(),
    log = v.morning.log[t0] || [],
    done = log.length,
    all = done === VS_MORNING.length,
    streak = vsMorningStreak(v.morning.log, t0),
    hour = new Date().getHours(),
    track = v.tracks.find((t) => t.courseId && t.weeklyMin > 0) || v.tracks[0],
    prog = track ? vsTrackProgress(track, vsSessions(), t0) : null,
    swaps = v.swaps.filter((x) => !x.done[t0]).slice(0, 2),
    needAudit = new Date().getDay() === 0 && !v.audits[vsWeekStart(t0)],
    head = `<div class="vs-home-head"><span class="as-eyebrow">🧭 PLANO DE VIDA</span><button type="button" class="small" data-on-click="showPage('vision')">Abrir</button></div>`;
  let html = "";
  if (!v.who && !v.tracks.length && !v.swaps.length && !Object.keys(v.morning.log).length) {
    box.innerHTML = `<div class="vs-home">${head}<strong>Defina quem você quer ser</strong><small class="meta">Visão de longo prazo, trilhas de estudo, manhã sem celular e trocas pequenas de hábito.</small><div class="actions"><button type="button" class="small primary" data-on-click="showPage('vision')">Começar</button></div></div>`;
    return;
  }
  // Manhã: completa depois do meio-dia vira uma linha; senão, os 5 itens grandes.
  if (all && hour >= 12)
    html += `<div class="vs-morning done">☀️ Manhã protegida completa ✔${streak ? ` · ${streak} dia(s) seguidos` : ""}</div>`;
  else
    html +=
      `<div class="vs-morning"><div class="vs-morning-top"><b>☀️ Manhã protegida</b><span class="pill">${done}/${VS_MORNING.length}${streak ? " · 🔥 " + streak : ""}</span></div>` +
      `<small class="meta">${log.includes("phone") ? "Sem celular ao acordar ✔ Continue." : "Os primeiros minutos do dia não são das redes sociais."}</small>` +
      `<div class="vs-steps">${VS_MORNING.map(([k, l]) => `<button type="button" class="vs-step${log.includes(k) ? " on" : ""}" aria-pressed="${log.includes(k)}" data-on-click="vsMorningToggle('${k}')">${l}</button>`).join("")}</div></div>`;
  if (v.who) html += `<p class="vs-who">“${esc(v.who.length > 110 ? v.who.slice(0, 107) + "…" : v.who)}”</p>`;
  if (track)
    html +=
      `<div class="vs-line"><span>📚 ${esc(track.name)}</span>` +
      (prog && prog.pct !== null
        ? `<span class="meta">${prog.minutes}/${prog.goal} min</span></div><div class="vs-bar"><i style="width:${prog.pct}%"></i></div>`
        : `<span class="meta">${prog ? prog.minutes : 0} min na semana</span></div>`);
  if (swaps.length)
    html += swaps
      .map(
        (x) =>
          `<label class="as-check"><input type="checkbox" data-on-change="vsSwapDone('${esc(x.id)}',this.checked)"> ${x.minutes} min de ${esc(x.to)} no lugar de ${esc(x.from)}</label>`,
      )
      .join("");
  if (needAudit)
    html += `<div class="vs-line"><span>🔎 Domingo: auditoria de tempo</span><button type="button" class="small primary" data-on-click="showPage('vision')">Fazer agora</button></div>`;
  box.innerHTML = `<div class="vs-home">${head}${html}</div>`;
}
window.vsMorningToggle = (k) => {
  if (!VS_MORNING.some((m) => m[0] === k)) return;
  vsMorning(k, !(vsState().morning.log[today()] || []).includes(k));
};
function vsUpdate() {
  save();
  vsRender();
  vsTodayRender();
}
window.vsSaveWho = (v) => {
  vsState().who = vsText(v, 400);
  save();
};
window.vsSetYears = (v) => {
  vsState().years = Math.min(10, Math.max(1, Math.round(Number(v)) || 5));
  save();
};
window.vsAddTrack = (ev) => {
  ev.preventDefault();
  const f = ev.target,
    name = vsText(f.name.value, 60);
  if (!name) return;
  const s = vsState();
  if (s.tracks.length >= 12) return toast("Máximo de 12 trilhas.");
  s.tracks.push({
    id: uid(),
    name,
    courseId: "",
    weeklyMin: Math.min(3000, Math.max(0, Math.round(Number(f.weeklyMin.value)) || 0)),
    playlists: [],
    refs: [],
  });
  f.reset();
  vsUpdate();
};
window.vsDelTrack = async (id) => {
  if (!(await askConfirm("Excluir esta trilha? O curso e as anotações continuam.", { ok: "Excluir", danger: true })))
    return;
  const s = vsState();
  s.tracks = s.tracks.filter((t) => t.id !== id);
  vsUpdate();
};
window.vsTrackCourse = (id, v) => {
  const t = vsState().tracks.find((x) => x.id === id);
  if (!t) return;
  t.courseId = String(v || "");
  vsUpdate();
};
window.vsTrackMin = (id, v) => {
  const t = vsState().tracks.find((x) => x.id === id);
  if (!t) return;
  t.weeklyMin = Math.min(3000, Math.max(0, Math.round(Number(v)) || 0));
  vsUpdate();
};
window.vsAddLink = (ev, id) => {
  ev.preventDefault();
  const f = ev.target,
    t = vsState().tracks.find((x) => x.id === id),
    url = vsSafeUrl(f.url.value),
    kind = f.kind.value === "refs" ? "refs" : "playlists";
  if (!t) return;
  if (!url) return toast("Use um link que comece com https://");
  if (t[kind].length >= 10) return toast("Máximo de 10 links por lista.");
  t[kind].push({ t: vsText(f.t.value, 60) || url.replace(/^https:\/\//, "").slice(0, 40), url });
  vsUpdate();
};
window.vsDelLink = (id, kind, i) => {
  const t = vsState().tracks.find((x) => x.id === id);
  if (!t || !["playlists", "refs"].includes(kind)) return;
  t[kind].splice(Number(i), 1);
  vsUpdate();
};
window.vsMorning = (k, on) => {
  if (!VS_MORNING.some((m) => m[0] === k)) return;
  const log = vsState().morning.log,
    d = today(),
    cur = new Set(log[d] || []);
  if (on === true) cur.add(k);
  else cur.delete(k);
  log[d] = [...cur];
  vsUpdate();
};
function vsAudit() {
  const s = vsState(),
    w = vsWeekStart(today());
  return s.audits[w] || (s.audits[w] = { waste: [], from: "", to: "" });
}
window.vsAuditToggle = (k, on) => {
  const a = vsAudit(),
    cur = new Set(a.waste);
  if (on === true) cur.add(k);
  else cur.delete(k);
  a.waste = [...cur];
  vsUpdate();
};
window.vsAuditText = (f, v) => {
  if (f !== "from" && f !== "to") return;
  vsAudit()[f] = vsText(v, 80);
  vsUpdate();
};
window.vsAuditToSwap = () => {
  const a = vsAudit();
  if (!a.from || !a.to) return toast("Preencha «O que vou cortar» e «No lugar, vou fazer».");
  const s = vsState();
  if (s.swaps.length >= 10) return toast("Máximo de 10 trocas.");
  s.swaps.push({ id: uid(), from: a.from, to: a.to, minutes: 10, startedOn: today(), done: {} });
  toast("Troca criada. Comece com 10 minutos. 💪", "ok");
  vsUpdate();
};
window.vsAddSwap = (ev) => {
  ev.preventDefault();
  const f = ev.target,
    from = vsText(f.from.value, 60),
    to = vsText(f.to.value, 60),
    s = vsState();
  if (!from || !to) return;
  if (s.swaps.length >= 10) return toast("Máximo de 10 trocas.");
  s.swaps.push({
    id: uid(),
    from,
    to,
    minutes: Math.min(120, Math.max(5, Math.round(Number(f.minutes.value)) || 10)),
    startedOn: today(),
    done: {},
  });
  f.reset();
  vsUpdate();
};
window.vsSwapDone = (id, on) => {
  const x = vsState().swaps.find((s) => s.id === id);
  if (!x) return;
  if (on === true) x.done[today()] = true;
  else delete x.done[today()];
  vsUpdate();
};
window.vsSwapMore = (id) => {
  const x = vsState().swaps.find((s) => s.id === id),
    up = x ? vsSwapSuggest(x, today()) : 0;
  if (!up) return;
  x.minutes = up;
  vsUpdate();
};
window.vsDelSwap = async (id) => {
  if (!(await askConfirm("Remover esta troca?", { ok: "Remover", danger: true }))) return;
  const s = vsState();
  s.swaps = s.swaps.filter((x) => x.id !== id);
  vsUpdate();
};
