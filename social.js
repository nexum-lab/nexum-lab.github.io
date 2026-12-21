/* Stories sociais: sequência de hábitos, recorde pessoal no treino e resumo da semana (imagem 1080×1920 + legenda). */
const SO_STYLES = [
  { id: "roxo", name: "Roxo", a: "#a875f5", b: "#7c3aed", bg: "#0b0614" },
  { id: "verde", name: "Verde", a: "#34d399", b: "#059669", bg: "#04130d" },
  { id: "fogo", name: "Fogo", a: "#fb923c", b: "#dc2626", bg: "#160806" },
];
const soFont = "system-ui, -apple-system, 'Segoe UI', sans-serif";
function soNum(v) {
  const n = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? n : 0;
}
function soKg(n) {
  const v = Math.round((Number(n) || 0) * 10) / 10;
  return v.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " kg";
}
function soDateBR(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
  return m ? `${m[3]}/${m[2]}` : "";
}
// Maior carga de cada exercício (séries concluídas) em uma sessão.
function soTopLoads(session) {
  const out = {};
  for (const ex of Array.isArray(session?.exercises) ? session.exercises : []) {
    const done = (Array.isArray(ex.doneSets) ? ex.doneSets : []).map(Number),
      loads = ex.actualLoads && typeof ex.actualLoads === "object" ? ex.actualLoads : {};
    let top = 0;
    for (const k of done) top = Math.max(top, soNum(loads[k] ?? ex.currentLoad ?? ex.load));
    const key = String(ex.name || "")
      .trim()
      .toLowerCase();
    if (key && top > 0) out[key] = { name: String(ex.name).trim(), load: Math.max(top, out[key]?.load || 0) };
  }
  return out;
}
// Recordes: exercícios cuja maior carga passou tudo que já foi feito antes (precisa haver histórico).
function soRecords(session, sessions) {
  if (!session) return [];
  const mine = soTopLoads(session),
    prev = {};
  for (const s of Array.isArray(sessions) ? sessions : []) {
    if (!s || s.id === session.id || (s.date || "") > (session.date || "")) continue;
    for (const [k, v] of Object.entries(soTopLoads(s))) prev[k] = Math.max(prev[k] || 0, v.load);
  }
  return Object.entries(mine)
    .filter(([k, v]) => prev[k] > 0 && v.load > prev[k])
    .map(([k, v]) => ({ name: v.name, load: v.load, prev: prev[k] }))
    .sort((a, b) => b.load - b.prev - (a.load - a.prev))
    .slice(0, 3);
}
function soCaption(kind, p) {
  const tag = "\n\n#NexumLab #constância #disciplina";
  if (kind === "streak")
    return `🔥 ${p.streak} ${p.streak === 1 ? "dia seguido" : "dias seguidos"} cumprindo meus hábitos. Melhor sequência: ${p.best}. Um dia de cada vez.${tag}`;
  if (kind === "pr")
    return (
      `🏆 Recorde pessoal! ` +
      p.records.map((r) => `${r.name}: ${soKg(r.load)} (antes ${soKg(r.prev)})`).join(" · ") +
      `. Evolução na prática.${tag} #treino`
    );
  return `📅 Minha semana: ${p.habitsPct === null ? "—" : p.habitsPct + "%"} dos hábitos, ${p.workouts} treino(s), ${p.pages} páginas lidas, ${soKg(p.volume)} levantados.${tag}`;
}

/* ---------- imagem ---------- */
function soRound(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function soFit(ctx, text, max, size, weight = "900") {
  let s = size;
  ctx.font = `${weight} ${s}px ${soFont}`;
  while (ctx.measureText(text).width > max && s > 24) {
    s -= 4;
    ctx.font = `${weight} ${s}px ${soFont}`;
  }
}
function soBrand(ctx, W, y, st) {
  ctx.save();
  ctx.textAlign = "center";
  const g = ctx.createLinearGradient(W / 2 - 300, 0, W / 2 + 300, 0);
  g.addColorStop(0, st.a);
  g.addColorStop(1, "#ffffff");
  ctx.font = "italic 900 88px Impact, 'Arial Black', 'Trebuchet MS', system-ui, sans-serif";
  if ("letterSpacing" in ctx) ctx.letterSpacing = "6px";
  ctx.shadowColor = st.a;
  ctx.shadowBlur = 36;
  ctx.fillStyle = g;
  ctx.fillText("Nexum Lab", W / 2, y);
  ctx.shadowBlur = 0;
  ctx.fillStyle = st.a;
  ctx.fillRect(W / 2 - 130, y + 22, 260, 6);
  ctx.restore();
}
function soTile(ctx, st, x, y, w, h, label, value) {
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  soRound(ctx, x, y, w, h, 30);
  ctx.fill();
  ctx.textAlign = "left";
  ctx.fillStyle = st.a;
  ctx.font = "800 26px " + soFont;
  ctx.fillText(label, x + 28, y + 52);
  ctx.fillStyle = "#fff";
  soFit(ctx, value, w - 50, 72);
  ctx.fillText(value, x + 28, y + h - 40);
}
function soDraw(kind, p, styleId) {
  const st = SO_STYLES.find((s) => s.id === styleId) || SO_STYLES[0],
    W = 1080,
    H = 1920,
    cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext("2d");
  const bg = ctx.createLinearGradient(0, 0, W * 0.5, H);
  bg.addColorStop(0, st.bg);
  bg.addColorStop(1, st.b);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = st.a;
  ctx.beginPath();
  ctx.arc(980, 260, 380, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(60, 1500, 320, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  const fr = ctx.createLinearGradient(0, 0, W, H);
  fr.addColorStop(0, st.a);
  fr.addColorStop(1, st.b);
  ctx.strokeStyle = fr;
  ctx.lineWidth = 14;
  soRound(ctx, 30, 30, W - 60, H - 60, 56);
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = st.a;
  ctx.font = "800 44px " + soFont;
  const label = kind === "streak" ? "SEQUÊNCIA" : kind === "pr" ? "NOVO RECORDE" : "MINHA SEMANA";
  ctx.fillText(label, W / 2, 290);
  if (kind === "streak") {
    ctx.font = "240px " + soFont;
    ctx.fillText("🔥", W / 2, 620);
    ctx.fillStyle = "#fff";
    ctx.font = "900 400px " + soFont;
    ctx.fillText(String(p.streak), W / 2, 1000);
    ctx.font = "800 72px " + soFont;
    ctx.fillText(p.streak === 1 ? "dia seguido" : "dias seguidos", W / 2, 1100);
    soTile(ctx, st, 80, 1190, 440, 190, "MELHOR SEQUÊNCIA", String(p.best));
    soTile(ctx, st, 560, 1190, 440, 190, "HÁBITOS CUMPRIDOS", p.rate + "%");
    // mapa dos últimos 30 dias
    const col = { none: "rgba(255,255,255,0.12)", miss: "rgba(255,255,255,0.22)", part: st.b, full: st.a };
    (p.days || []).slice(-30).forEach((d, i) => {
      const cx = 80 + (i % 15) * 62,
        cy = 1450 + Math.floor(i / 15) * 62;
      ctx.fillStyle = col[d.state] || col.none;
      soRound(ctx, cx, cy, 50, 50, 14);
      ctx.fill();
    });
  } else if (kind === "pr") {
    ctx.font = "200px " + soFont;
    ctx.fillText("🏆", W / 2, 560);
    ctx.fillStyle = "#fff";
    ctx.font = "800 44px " + soFont;
    ctx.fillText([p.label, soDateBR(p.date)].filter(Boolean).join(" · "), W / 2, 650);
    p.records.slice(0, 3).forEach((r, i) => {
      const y = 740 + i * 270;
      ctx.fillStyle = "rgba(255,255,255,0.12)";
      soRound(ctx, 80, y, 920, 240, 34);
      ctx.fill();
      ctx.textAlign = "left";
      ctx.fillStyle = "#fff";
      soFit(ctx, r.name, 840, 54, "800");
      ctx.fillText(r.name, 120, y + 72);
      ctx.fillStyle = st.a;
      ctx.font = "900 110px " + soFont;
      ctx.fillText(soKg(r.load), 120, y + 190);
      ctx.fillStyle = "rgba(255,255,255,0.75)";
      ctx.font = "600 38px " + soFont;
      ctx.textAlign = "right";
      ctx.fillText("antes " + soKg(r.prev), 960, y + 190);
      ctx.textAlign = "center";
    });
  } else {
    ctx.fillStyle = "#fff";
    ctx.font = "900 84px " + soFont;
    ctx.fillText(p.range, W / 2, 440);
    const t = [
      ["HÁBITOS", p.habitsPct === null ? "—" : p.habitsPct + "%"],
      ["TREINOS", String(p.workouts)],
      ["VOLUME", soKg(p.volume)],
      ["PÁGINAS LIDAS", String(p.pages)],
      ["ÁGUA", p.waterDays + "/" + p.days + " dias"],
      ["SEQUÊNCIA", p.streak + (p.streak === 1 ? " dia" : " dias")],
    ];
    t.forEach(([l, v], i) => soTile(ctx, st, 80 + (i % 2) * 480, 540 + Math.floor(i / 2) * 270, 440, 240, l, v));
  }
  soBrand(ctx, W, 1760, st);
  return cv;
}

/* ---------- dados ---------- */
function soPayload(kind, id) {
  if (kind === "streak") {
    const c = constancyStats();
    return { streak: c.streak, best: c.best, rate: c.rate, days: c.days };
  }
  if (kind === "pr") {
    const s = (data.workoutSessions || []).find((x) => x.id === id);
    if (!s) return null;
    return {
      records: soRecords(s, data.workoutSessions),
      label: s.dayLabel || s.programName || "Treino",
      date: s.date,
    };
  }
  const t = today(),
    start = rvMonday(t),
    sum = rvWeekSummary(data, start, t),
    c = constancyStats();
  const volume = (data.workoutSessions || [])
    .filter((s) => s.date >= start && s.date <= rvAddDays(start, 6))
    .reduce((n, s) => n + (typeof wkStats === "function" ? wkStats(s).volume : 0), 0);
  return {
    range: soDateBR(start) + " – " + soDateBR(rvAddDays(start, 6)),
    habitsPct: sum.habits.pct,
    workouts: sum.workouts,
    pages: sum.pages,
    waterDays: sum.waterDays,
    days: sum.days,
    volume,
    streak: c.streak,
  };
}

/* ---------- tela ---------- */
let soKind = "",
  soId = "",
  soStyle = "roxo";
function soPreview() {
  const host = document.getElementById("soStoryPrev"),
    p = soKind && soPayload(soKind, soId);
  if (!host || !p) return;
  const cv = soDraw(soKind, p, soStyle);
  cv.className = "bk-story-cv";
  host.innerHTML = "";
  host.appendChild(cv);
}
function soRender() {
  const box = document.getElementById("soStory");
  if (!box) return;
  if (!soKind) {
    box.classList.add("hidden");
    box.innerHTML = "";
    return;
  }
  const title = soKind === "streak" ? "Story da sequência" : soKind === "pr" ? "Story do recorde" : "Story da semana";
  box.innerHTML =
    `<div class="bk-notes-card"><div class="pv-card-head"><h3>${title}</h3><button type="button" class="small" data-on-click="soStoryClose()">✕ Fechar</button></div>` +
    `<div id="soStoryPrev" class="bk-story-prev"></div>` +
    `<label>Estilo</label><div class="st-chips">${SO_STYLES.map((x) => `<button type="button" class="small${x.id === soStyle ? " primary" : ""}" data-on-click="soStoryStyle('${x.id}')">${esc(x.name)}</button>`).join("")}</div>` +
    `<div class="actions"><button type="button" class="primary" data-on-click="soStoryShare()">📸 Compartilhar no Story</button><button type="button" class="small" data-on-click="soStorySave()">⬇ Salvar imagem</button><button type="button" class="small" data-on-click="soStoryCaption()">📋 Copiar legenda</button></div>` +
    `<small class="meta">Na tela de compartilhar, escolha «Instagram» (Stories).</small></div>`;
  box.classList.remove("hidden");
  soPreview();
}
window.soStoryOpen = (kind, id = "") => {
  const p = soPayload(kind, id);
  if (!p) return toast("Treino não encontrado.");
  if (kind === "pr" && !p.records.length) return toast("Esse treino não tem recorde de carga.");
  if (kind === "streak" && !p.streak) return toast("Você ainda não tem uma sequência. Cumpra seus hábitos de hoje!");
  soKind = kind;
  soId = id;
  soRender();
};
window.soStoryClose = () => {
  soKind = "";
  soId = "";
  soRender();
};
window.soStoryStyle = (id) => {
  if (!SO_STYLES.some((x) => x.id === id)) return;
  soStyle = id;
  soRender();
};
async function soBlob() {
  const p = soKind && soPayload(soKind, soId);
  if (!p) return null;
  const cv = soDraw(soKind, p, soStyle),
    blob = await new Promise((r) => cv.toBlob(r, "image/png"));
  return blob ? { blob, p } : null;
}
const soFileName = () => "nexum-" + soKind + "-" + today() + ".png";
window.soStoryShare = async () => {
  const r = await soBlob();
  if (!r) return toast("Não foi possível gerar a imagem.");
  const file = new File([r.blob], soFileName(), { type: "image/png" });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], text: soCaption(soKind, r.p) });
      return;
    }
  } catch (e) {
    if (e && e.name === "AbortError") return;
  }
  window.soStorySave();
};
window.soStorySave = async () => {
  const r = await soBlob();
  if (!r) return toast("Não foi possível gerar a imagem.");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(r.blob);
  a.download = soFileName();
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast("Imagem salva. Agora é só postar no Story.", "ok");
};
window.soStoryCaption = async () => {
  const p = soKind && soPayload(soKind, soId);
  if (!p) return;
  const text = soCaption(soKind, p);
  try {
    await navigator.clipboard.writeText(text);
    toast("Legenda copiada.", "ok");
  } catch {
    window.prompt("Copie a legenda:", text);
  }
};
// Depois de finalizar um treino com recorde, oferece o Story do recorde.
window.soPrAsk = async (id) => {
  const s = (data.workoutSessions || []).find((x) => x.id === id),
    recs = soRecords(s, data.workoutSessions);
  if (!recs.length) return false;
  const txt = recs.map((r) => `${r.name} ${soKg(r.load)}`).join(", ");
  if (
    await askConfirm(`🏆 Novo recorde: ${txt}! Quer montar o Story do recorde?`, {
      ok: "Montar Story",
      cancel: "Agora não",
    })
  )
    window.soStoryOpen("pr", id);
  return true;
};
