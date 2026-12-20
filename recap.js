/* NEXUM LAB — Recap do mês (estilo "retrospectiva"): números do mês em cartões para ver e compartilhar.
   Parte 1: funções puras (testadas em tests/recap.test.mjs). Parte 2: tela e imagem para compartilhar. */

const RC_MONTHS = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

function rcMonthLabel(ym) {
  const [y, m] = ym.split("-").map(Number);
  return RC_MONTHS[m - 1] + " de " + y;
}
function rcAddMonth(ym, n) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.getUTCFullYear() + "-" + String(d.getUTCMonth() + 1).padStart(2, "0");
}
function rcDays(ym) {
  const [y, m] = ym.split("-").map(Number),
    n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => ym + "-" + String(i + 1).padStart(2, "0"));
}
const rcNum = (n, dec = 0) =>
  Number(n).toLocaleString("pt-BR", { minimumFractionDigits: dec, maximumFractionDigits: dec });
function rcVal(v) {
  const n = Number(String(v ?? "").replace(",", "."));
  return String(v ?? "").trim() !== "" && Number.isFinite(n) && n > 0 ? n : null;
}
function rcScheduled(h, dateKey) {
  if (!h || h.active === false) return false;
  if (typeof h.createdAt === "string" && h.createdAt.slice(0, 10) > dateKey) return false;
  if (h.frequency !== "weekly") return true;
  return (h.days || []).includes(new Date(dateKey + "T12:00:00").getDay());
}
// Volume levantado (kg × repetições) das séries concluídas de uma sessão.
function rcSessionVolume(s) {
  let v = 0;
  for (const ex of (s && s.exercises) || []) {
    const done = Array.isArray(ex.doneSets) ? ex.doneSets.map(String) : null;
    for (const k of Object.keys(ex.actualLoads || {})) {
      if (done && !done.includes(String(k))) continue;
      const load = rcVal(ex.actualLoads[k]),
        reps = rcVal((ex.actualReps || {})[k]);
      if (load && reps) v += load * reps;
    }
  }
  return v;
}
function rcTraining(d, ym) {
  const mine = ((d && d.workoutSessions) || []).filter((s) => typeof s.date === "string" && s.date.slice(0, 7) === ym);
  return {
    sessions: mine.length,
    days: new Set(mine.map((s) => s.date)).size,
    sets: mine.reduce((a, s) => a + (Number(s.completedSets) || 0), 0),
    minutes: mine.reduce((a, s) => a + (Number(s.duration) || 0), 0),
    volume: Math.round(mine.reduce((a, s) => a + rcSessionVolume(s), 0)),
  };
}
// Evolução física: compara a última medida antes do mês (ou a primeira do mês) com a última do mês.
function rcBody(d, ym) {
  const recs = ((d && d.body) || [])
    .filter((r) => r && typeof r.date === "string")
    .sort((a, b) => a.date.localeCompare(b.date));
  const out = {};
  for (const [key, field, unit] of [
    ["weight", "bodyWeight", "kg"],
    ["fat", "bodyFat", "%"],
    ["waist", "bodyWaist", "cm"],
  ]) {
    const inMonth = recs.filter((r) => r.date.slice(0, 7) === ym && rcVal(r[field]) !== null);
    if (!inMonth.length) continue;
    const before = recs.filter((r) => r.date.slice(0, 7) < ym && rcVal(r[field]) !== null).pop();
    const start = before || (inMonth.length > 1 ? inMonth[0] : null);
    if (!start) continue;
    const to = rcVal(inMonth[inMonth.length - 1][field]),
      from = rcVal(start[field]);
    out[key] = { from, to, delta: Math.round((to - from) * 10) / 10, unit };
  }
  return out;
}
function rcTier(pct) {
  if (pct === null) return { name: "Mês em branco", emoji: "🌱" };
  if (pct >= 85) return { name: "Mês lendário", emoji: "🔥" };
  if (pct >= 70) return { name: "Mês sólido", emoji: "💪" };
  if (pct >= 50) return { name: "Mês de construção", emoji: "🧱" };
  return { name: "Mês de recomeço", emoji: "🌅" };
}
// Meses com algum registro (hábito marcado, treino, medida, bloco do assistente), do mais antigo ao atual.
function rcMonthsAvailable(d, todayKey) {
  const cur = todayKey.slice(0, 7),
    seen = new Set([cur]),
    add = (k) => {
      if (typeof k === "string" && /^\d{4}-\d{2}/.test(k) && k.slice(0, 7) <= cur) seen.add(k.slice(0, 7));
    };
  for (const k of Object.keys((d && d.checks) || {})) if (d.checks[k]) add(k);
  for (const x of (d && d.workoutSessions) || []) add(x && x.date);
  for (const x of (d && d.body) || []) add(x && x.date);
  for (const k of Object.keys((d && d.assistant && d.assistant.log) || {})) add(k);
  const all = [...seen].sort(),
    out = [];
  for (let m = all[0]; m <= cur; m = rcAddMonth(m, 1)) out.push(m);
  return out.reverse(); // mais recente primeiro
}
function rcBuild(d, ym, todayKey) {
  const days = rcDays(ym).filter((k) => k <= todayKey),
    habits = (d && d.habits) || [],
    checks = (d && d.checks) || {},
    per = new Map();
  let sched = 0,
    done = 0,
    perfect = 0,
    run = 0,
    best = 0;
  for (const day of days) {
    const list = habits.filter((h) => rcScheduled(h, day));
    if (!list.length) continue;
    const ok = list.filter((h) => checks[day + "_" + h.id]);
    sched += list.length;
    done += ok.length;
    for (const h of list) {
      const p = per.get(String(h.id)) || { name: h.name, sched: 0, done: 0 };
      p.sched++;
      if (checks[day + "_" + h.id]) p.done++;
      per.set(String(h.id), p);
    }
    if (ok.length === list.length) perfect++;
    if (ok.length) {
      run++;
      best = Math.max(best, run);
    } else run = 0;
  }
  const ranked = [...per.values()]
    .filter((p) => p.sched >= 3)
    .map((p) => ({ ...p, pct: Math.round((p.done / p.sched) * 100) }));
  ranked.sort((a, b) => b.pct - a.pct || b.done - a.done);
  const pct = sched ? Math.round((done / sched) * 100) : null;
  const goalMl = Number(d && d.water && d.water.goalMl) || 0;
  const waterDays = goalMl ? days.filter((k) => (Number(d.water.daily && d.water.daily[k]) || 0) >= goalMl).length : 0;
  const log = (d && d.assistant && d.assistant.log) || {};
  let blocks = 0;
  for (const k of days) for (const e of Object.values(log[k] || {})) if (e && e.doneAt) blocks++;
  const auraIds = ((d && d.assistant && d.assistant.blocks) || []).filter((b) => b.kind === "aura").map((b) => b.id);
  let auraDays = 0;
  for (const k of days) if (auraIds.some((id) => log[k] && log[k][id] && log[k][id].doneAt)) auraDays++;
  const goalsDone = ((d && d.goals) || []).filter(
    (g) => g && g.done && typeof g.doneAt === "string" && g.doneAt.slice(0, 7) === ym,
  ).length;
  const training = rcTraining(d, ym);
  const monthDays = rcDays(ym);
  const trainedDays = [
    ...new Set(
      ((d && d.workoutSessions) || [])
        .filter((x) => typeof x.date === "string" && x.date.slice(0, 7) === ym)
        .map((x) => Number(x.date.slice(8, 10))),
    ),
  ].sort((a, b) => a - b);
  return {
    ym,
    calendar: {
      n: monthDays.length,
      offset: (new Date(ym + "-01T12:00:00").getDay() + 6) % 7, // segunda = 0
      marks: trainedDays,
    },
    daysCounted: days.length,
    habits: {
      sched,
      done,
      pct,
      perfect,
      bestRun: best,
      top: ranked[0] || null,
      weak: ranked.length > 1 ? ranked[ranked.length - 1] : null,
    },
    training,
    prevTraining: rcTraining(d, rcAddMonth(ym, -1)),
    body: rcBody(d, ym),
    waterDays,
    blocks,
    auraDays,
    goalsDone,
    tier: rcTier(pct),
  };
}
// Cores por cartão (estilo retrospectiva): fundo chapado, formas grandes e texto em contraste.
const RC_PAL = {
  capa: { bg: "#1ed760", shape: "#ff6ad5", ink: "#0b0b0b" },
  habitos: { bg: "#ff6b3d", shape: "#ffd23f", ink: "#1a0b00" },
  treino: { bg: "#4d3df5", shape: "#00e5c3", ink: "#ffffff" },
  corpo: { bg: "#ff4d8d", shape: "#ffe14d", ink: "#2a0014" },
  disciplina: { bg: "#00b8d9", shape: "#b6ff4d", ink: "#001a22" },
  resumo: { bg: "#1b0b3a", shape: "#ff6ad5", ink: "#ffffff" },
};
function rcSigned(n, dec, unit) {
  return (n > 0 ? "+" : n < 0 ? "−" : "") + rcNum(Math.abs(n), dec) + " " + unit;
}
// Cartões do recap (mesmos dados para a tela e para a imagem de compartilhar).
function rcSlides(st, level) {
  const slides = [],
    h = st.habits,
    t = st.training,
    label = rcMonthLabel(st.ym);
  slides.push({
    id: "capa",
    eyebrow: "RECAP · " + label.toUpperCase(),
    big: h.pct === null ? "—" : h.pct + "%",
    label: "dos seus objetivos cumpridos",
    lines: [st.tier.emoji + " " + st.tier.name].concat(level ? ["Nível " + level.level + " · " + level.title] : []),
  });
  if (h.sched) {
    const lines = [
      rcNum(h.perfect) + " dia(s) perfeito(s)",
      "Melhor sequência: " + rcNum(h.bestRun) + " dia(s) seguidos",
    ];
    if (h.top) lines.push("Mais constante: " + h.top.name + " (" + h.top.pct + "%)");
    if (h.weak && h.weak.pct < (h.top ? h.top.pct : 100))
      lines.push("Pra melhorar: " + h.weak.name + " (" + h.weak.pct + "%)");
    slides.push({
      id: "habitos",
      eyebrow: "HÁBITOS",
      big: rcNum(h.done) + "/" + rcNum(h.sched),
      label: "hábitos cumpridos",
      lines,
    });
  }
  {
    const lines = [];
    if (t.sessions) {
      lines.push(rcNum(t.minutes) + " min de treino · " + rcNum(t.sets) + " séries");
      if (t.volume) lines.push(rcNum(t.volume) + " kg levantados no total");
      const diff = t.sessions - st.prevTraining.sessions;
      if (st.prevTraining.sessions)
        lines.push(
          diff === 0 ? "Igual ao mês passado" : (diff > 0 ? "+" : "−") + Math.abs(diff) + " treinos vs. mês passado",
        );
    } else lines.push("Nenhum treino registrado. O próximo mês começa em branco.");
    slides.push({
      id: "treino",
      eyebrow: "TREINO",
      big: rcNum(t.sessions),
      label: t.sessions === 1 ? "treino concluído" : "treinos concluídos",
      lines,
      calendar: st.calendar,
    });
  }
  const b = st.body;
  if (b.weight || b.fat || b.waist) {
    const main = b.weight || b.fat || b.waist,
      lines = [];
    if (b.weight) lines.push("Peso: " + rcNum(b.weight.from, 1) + " → " + rcNum(b.weight.to, 1) + " kg");
    if (b.fat) lines.push("Gordura: " + rcNum(b.fat.from, 1) + " → " + rcNum(b.fat.to, 1) + " %");
    if (b.waist) lines.push("Cintura: " + rcNum(b.waist.from, 1) + " → " + rcNum(b.waist.to, 1) + " cm");
    slides.push({
      id: "corpo",
      eyebrow: "EVOLUÇÃO FÍSICA",
      big: rcSigned(main.delta, 1, main.unit),
      label: b.weight ? "no peso" : b.fat ? "na gordura corporal" : "na cintura",
      lines,
    });
  }
  {
    const lines = [];
    if (st.blocks) lines.push(rcNum(st.blocks) + " bloco(s) de foco concluídos");
    if (st.auraDays) lines.push("Aura Parfum: " + rcNum(st.auraDays) + " dia(s) de dedicação");
    if (st.goalsDone) lines.push(rcNum(st.goalsDone) + " meta(s) de vida concluída(s)");
    if (!lines.length) lines.push("Ative os blocos do assistente para ver seu foco aqui.");
    slides.push({
      id: "disciplina",
      eyebrow: "DISCIPLINA",
      big: rcNum(st.waterDays),
      label: "dias com a meta de água batida",
      lines,
    });
  }
  const tiles = [
    [h.pct === null ? "—" : h.pct + "%", "dos hábitos"],
    [rcNum(t.sessions), t.sessions === 1 ? "treino" : "treinos"],
    [rcNum(t.minutes), "min de treino"],
  ];
  if (t.volume) tiles.push([rcNum(t.volume), "kg levantados"]);
  if (st.body.weight) tiles.push([rcSigned(st.body.weight.delta, 1, "kg"), "no peso"]);
  tiles.push([rcNum(st.waterDays), "dias de água"]);
  slides.push({
    id: "resumo",
    eyebrow: "MEU MÊS · " + label.toUpperCase(),
    big: st.tier.emoji,
    label: st.tier.name,
    lines: [],
    tiles: tiles.slice(0, 6),
    calendar: st.calendar,
  });
  for (const sl of slides) sl.pal = RC_PAL[sl.id] || RC_PAL.resumo;
  return slides;
}

/* ---------- Parte 2: tela e compartilhamento ---------- */
let rcYm = "",
  rcIdx = 0;
function rcCurrent() {
  const st = rcBuild(data, rcYm, today());
  let level = null;
  try {
    level = gmLevelInfo(gmTotalXp(data));
  } catch {}
  return { st, slides: rcSlides(st, level) };
}
function rcHandle() {
  try {
    return (localStorage.getItem("nexumRecapHandle") || "").trim();
  } catch {
    return "";
  }
}
window.rcSetHandle = (v) => {
  try {
    localStorage.setItem(
      "nexumRecapHandle",
      String(v || "")
        .trim()
        .slice(0, 30),
    );
  } catch {}
};
function rcCalHtml(c) {
  if (!c) return "";
  const cells = Array.from({ length: c.offset }, () => "<i></i>")
    .concat(Array.from({ length: c.n }, (_, k) => `<i class="d${c.marks.includes(k + 1) ? " on" : ""}">${k + 1}</i>`))
    .join("");
  return `<div class="rc-cal" aria-label="Dias treinados no mês">${cells}</div>`;
}
function rcRender() {
  const box = document.getElementById("rcOverlay");
  if (!box) return;
  const { slides } = rcCurrent();
  rcIdx = Math.min(Math.max(rcIdx, 0), slides.length - 1);
  const s = slides[rcIdx],
    p = s.pal;
  box.style.setProperty("--rc-bg", p.bg);
  box.style.setProperty("--rc-shape", p.shape);
  box.style.setProperty("--rc-ink", p.ink);
  box.innerHTML =
    `<div class="rc-top"><button type="button" class="small" data-on-click="rcMonth(-1)" aria-label="Mês anterior">‹</button><select id="rcMonthSel" aria-label="Escolher o mês" data-on-change="rcPick(this.value)">${rcMonthsAvailable(
      data,
      today(),
    )
      .map(
        (m) =>
          `<option value="${m}"${m === rcYm ? " selected" : ""}>${esc(rcMonthLabel(m).replace(/^./, (c) => c.toUpperCase()))}</option>`,
      )
      .join("")}</select>` +
    `<button type="button" class="small" data-on-click="rcMonth(1)" aria-label="Próximo mês">›</button>` +
    `<button type="button" class="small rc-close" data-on-click="rcClose()" aria-label="Fechar">✕</button></div>` +
    `<div class="rc-bars">${slides.map((_, i) => `<i class="${i <= rcIdx ? "on" : ""}"></i>`).join("")}</div>` +
    `<div class="rc-card"><span class="rc-eyebrow">${esc(s.eyebrow)}</span><strong class="rc-big${s.big.length > 6 ? " long" : ""}">${esc(s.big)}</strong><span class="rc-label">${esc(s.label)}</span>` +
    (s.lines.length ? `<ul>${s.lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>` : "") +
    (s.tiles
      ? `<div class="rc-tiles">${s.tiles.map(([v, l]) => `<div><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join("")}</div>`
      : "") +
    rcCalHtml(s.calendar) +
    `<span class="rc-foot">${esc(rcHandle() || "NEXUM LAB")}</span></div>` +
    `<input id="rcHandleInput" class="rc-handle" maxlength="30" placeholder="Seu nome ou @ nas imagens" value="${esc(rcHandle())}" data-on-change="rcSetHandle(this.value)">` +
    `<div class="rc-nav"><button type="button" data-on-click="rcStep(-1)">‹ Anterior</button>` +
    `<button type="button" class="primary" data-on-click="rcShare()">Compartilhar</button>` +
    `<button type="button" data-on-click="rcStep(1)">Próximo ›</button></div>`;
}
window.rcOpen = () => {
  const d = new Date(),
    cur = today().slice(0, 7);
  // Até o dia 5 o foco é o mês que acabou de fechar.
  rcYm = d.getDate() <= 5 ? rcAddMonth(cur, -1) : cur;
  rcIdx = 0;
  const box = document.getElementById("rcOverlay");
  box.classList.remove("hidden");
  rcRender();
};
window.rcClose = () => document.getElementById("rcOverlay").classList.add("hidden");
window.rcStep = (n) => {
  rcIdx += n;
  rcRender();
};
window.rcPick = (ym) => {
  if (!/^\d{4}-\d{2}$/.test(ym) || ym > today().slice(0, 7)) return;
  rcYm = ym;
  rcIdx = 0;
  rcRender();
};
window.rcMonth = (n) => {
  const next = rcAddMonth(rcYm, n);
  if (next > today().slice(0, 7)) return;
  rcYm = next;
  rcIdx = 0;
  rcRender();
};
function rcWrap(ctx, text, maxW) {
  const words = String(text).split(" "),
    out = [];
  let line = "";
  for (const w of words) {
    const t = line ? line + " " + w : w;
    if (ctx.measureText(t).width > maxW && line) {
      out.push(line);
      line = w;
    } else line = t;
  }
  if (line) out.push(line);
  return out;
}
function rcRound(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function rcDraw(slide, idx, total) {
  const cv = document.createElement("canvas");
  cv.width = 1080;
  cv.height = 1920;
  const ctx = cv.getContext("2d"),
    p = slide.pal,
    F = "system-ui, -apple-system, sans-serif";
  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, 1080, 1920);
  ctx.fillStyle = p.shape;
  ctx.beginPath();
  ctx.arc(960, 220, 420, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.arc(60, 1560, 330, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = p.ink;
  ctx.textAlign = "left";
  ctx.font = "800 46px " + F;
  ctx.fillText(slide.eyebrow, 80, 190);
  const hasTiles = !!slide.tiles;
  let y;
  if (hasTiles) {
    // Resumo: selo + nome do mês, grade de números e calendário de treinos.
    ctx.font = "900 130px " + F;
    ctx.fillText(slide.big, 80, 360);
    ctx.font = "900 72px " + F;
    ctx.fillText(slide.label, 260, 345);
    y = 440;
    const tw = 450,
      th = 170;
    slide.tiles.forEach(([v, l], i) => {
      const x = 80 + (i % 2) * (tw + 20),
        ty = y + Math.floor(i / 2) * (th + 16);
      ctx.fillStyle = "rgba(255,255,255,.16)";
      rcRound(ctx, x, ty, tw, th, 32);
      ctx.fill();
      ctx.fillStyle = p.ink;
      ctx.font = "900 " + (String(v).length > 7 ? 54 : 76) + "px " + F;
      ctx.fillText(v, x + 32, ty + 90);
      ctx.font = "600 34px " + F;
      ctx.fillText(l, x + 32, ty + 138);
    });
    y += Math.ceil(slide.tiles.length / 2) * (th + 16);
  } else {
    ctx.font = "900 " + (slide.big.length > 7 ? 190 : 320) + "px " + F;
    y = 740;
    ctx.fillText(slide.big, 80, y);
    ctx.font = "800 70px " + F;
    y += 100;
    for (const l of rcWrap(ctx, slide.label, 920)) {
      ctx.fillText(l, 80, y);
      y += 82;
    }
    ctx.font = "600 52px " + F;
    y += 30;
    for (const line of slide.lines)
      for (const l of rcWrap(ctx, line, 920)) {
        ctx.fillText(l, 80, y);
        y += 72;
      }
  }
  const c = slide.calendar;
  if (c) {
    const cell = hasTiles ? 100 : 110,
      rad = hasTiles ? 38 : 42,
      x0 = 80 + (920 - cell * 7) / 2,
      top = y + 90;
    ctx.textAlign = "left";
    ctx.fillStyle = p.ink;
    ctx.font = "700 36px " + F;
    ctx.fillText("Dias treinados", 80, top - 30);
    for (let k = 0; k < c.n; k++) {
      const pos = c.offset + k,
        cx = x0 + (pos % 7) * cell + cell / 2,
        cy = top + Math.floor(pos / 7) * cell + cell / 2,
        on = c.marks.includes(k + 1);
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      if (on) {
        ctx.fillStyle = p.ink;
        ctx.fill();
        ctx.fillStyle = p.bg;
      } else {
        ctx.strokeStyle = p.ink;
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = p.ink;
      }
      ctx.font = "800 " + (hasTiles ? 30 : 34) + "px " + F;
      ctx.textAlign = "center";
      ctx.fillText(String(k + 1), cx, cy + 11);
    }
  }
  ctx.fillStyle = p.ink;
  ctx.textAlign = "left";
  ctx.font = "800 46px " + F;
  ctx.fillText(rcHandle() || "NEXUM LAB", 80, 1810);
  ctx.textAlign = "right";
  ctx.font = "700 38px " + F;
  ctx.globalAlpha = 0.75;
  ctx.fillText(rcHandle() ? "NEXUM LAB" : idx + 1 + " / " + total, 1000, 1810);
  ctx.globalAlpha = 1;
  return cv;
}
window.rcShare = async () => {
  const { slides } = rcCurrent(),
    s = slides[rcIdx],
    cv = rcDraw(s, rcIdx, slides.length);
  const blob = await new Promise((r) => cv.toBlob(r, "image/png"));
  if (!blob) return toast("Não foi possível gerar a imagem.");
  const file = new File([blob], "nexum-recap-" + rcYm + "-" + s.id + ".png", { type: "image/png" });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: "Meu recap · " + rcMonthLabel(rcYm) });
      return;
    }
  } catch (e) {
    if (e && e.name === "AbortError") return;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast("Imagem salva. Agora é só postar.", "ok");
};
