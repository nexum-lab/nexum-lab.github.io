/* Recap de jogos zerados (estilo "Wrapped"): cartas por mês ou por ano, com um perfil gamer divertido.
   Tudo é calculado no aparelho a partir do módulo Games (data.games). Nada vai para amigos nem para o servidor;
   só sai o que você escolher postar como imagem de Story. */
const RJ_PER_PAGE = 8;
function rjMonthName(ym, short) {
  const m = Number(String(ym).slice(5, 7)),
    names = [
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
  if (!(m >= 1 && m <= 12)) return String(ym);
  const n = names[m - 1];
  return short
    ? n.slice(0, 3).replace(/^./, (c) => c.toUpperCase()) + " " + ym.slice(0, 4)
    : n + " de " + ym.slice(0, 4);
}
// Períodos que têm jogo zerado com data: até 6 meses (mais recentes primeiro) e depois os anos.
function rjPeriods(items) {
  const months = new Set(),
    years = new Set();
  for (const raw of Array.isArray(items) ? items : []) {
    const i = gmNormalizeItem(raw);
    if (!i.title || !(i.status === "done" || i.status === "platinum") || !i.date) continue;
    months.add(i.date.slice(0, 7));
    years.add(i.date.slice(0, 4));
  }
  const m = [...months].sort().reverse().slice(0, 6),
    y = [...years].sort().reverse();
  return [
    ...m.map((k) => ({ key: "m:" + k, label: rjMonthName(k, true), full: rjMonthName(k, false), year: false })),
    ...y.map((k) => ({ key: "y:" + k, label: "Ano " + k, full: "o ano de " + k, year: true })),
  ];
}
// Números do período: «m:2026-12» (mês) ou «y:2026» (ano).
function rjStats(items, period) {
  const prefix = String(period || "").slice(2),
    list = (Array.isArray(items) ? items : [])
      .map(gmNormalizeItem)
      .filter(
        (i) => i.title && (i.status === "done" || i.status === "platinum") && i.date && i.date.startsWith(prefix),
      ),
    rated = list.filter((i) => i.rating),
    withHours = list.filter((i) => i.hours),
    years = list.filter((i) => i.year).map((i) => i.year),
    plats = {},
    gens = {};
  for (const i of list) {
    if (i.platform) plats[i.platform] = (plats[i.platform] || 0) + 1;
    for (const g of i.genres) gens[g] = (gens[g] || 0) + 1;
  }
  const topGen = Object.entries(gens).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0] || null,
    favPlat = Object.entries(plats).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0] || null,
    top = [...rated].sort((a, b) => b.rating - a.rating || b.hours - a.hours)[0] || null,
    longest = [...withHours].sort((a, b) => b.hours - a.hours)[0] || null;
  return {
    period: String(period || ""),
    isYear: String(period || "").startsWith("y:"),
    finished: list.length,
    platinum: list.filter((i) => i.status === "platinum").length,
    hours: list.reduce((n, i) => n + i.hours, 0),
    hoursGames: withHours.length,
    avgHours: withHours.length ? Math.round(withHours.reduce((n, i) => n + i.hours, 0) / withHours.length) : 0,
    ratedCount: rated.length,
    avgStars: rated.length ? Math.round((rated.reduce((n, i) => n + i.rating, 0) / rated.length / 2) * 10) / 10 : 0,
    avgYear: years.length ? Math.round(years.reduce((n, y) => n + y, 0) / years.length) : 0,
    platforms: Object.keys(plats).length,
    genresKnown: list.filter((i) => i.genres.length).length,
    genreCount: Object.keys(gens).length,
    topGenre: topGen ? { name: topGen[0], n: topGen[1] } : null,
    favPlat: favPlat ? { name: favPlat[0], n: favPlat[1] } : null,
    top,
    longest,
    // Todos os jogos do período (maior nota primeiro) para a carta-resumo.
    all: list
      .sort((a, b) => b.rating - a.rating || b.hours - a.hours || a.title.localeCompare(b.title))
      .slice(0, 80)
      .map((i) => ({ title: i.title, rating: i.rating, hours: i.hours, platinum: i.status === "platinum" })),
  };
}
function rjStar(n) {
  return String(n).replace(".", ",");
}
// Perfil gamer: pontua cada traço, fica com o mais forte e, se houver, cita o segundo.
function rjGenreTitle(g) {
  const t = {
    Ação: ["🥊", "Herói de Ação"],
    Aventura: ["🗺️", "Desbravador"],
    RPG: ["🎲", "Mestre de RPG"],
    Tiro: ["🎯", "Atirador de Elite"],
    Estratégia: ["♟️", "Estrategista de Plantão"],
    "Quebra-cabeça": ["🧩", "Mente Brilhante"],
    Plataforma: ["🦘", "Pulador Profissional"],
    Corrida: ["🏎️", "Piloto de Fuga"],
    Esportes: ["⚽", "Craque do Controle"],
    Simulação: ["🏗️", "Arquiteto de Mundos"],
    Luta: ["🥋", "Lutador de Arcade"],
    Arcade: ["👾", "Rei do Fliperama"],
    Indie: ["💎", "Garimpeiro de Indies"],
    Casual: ["☕", "Jogador de Pausa"],
  };
  return t[g] || ["🎮", "Fiel ao " + g];
}
function rjArchetype(st, refYear) {
  const diff = st.avgYear ? refYear - st.avgYear : 0,
    traits = [];
  if (st.platinum >= 1 && st.platinum / st.finished >= 0.34)
    traits.push({
      score: 0.6 + st.platinum / st.finished / 2,
      emoji: "🏆",
      title: "Caçador de Platinas",
      line: `${st.platinum} em 100%. Zerar é pouco: você quer tudo.`,
    });
  if (st.hoursGames >= 1 && st.avgHours >= 40)
    traits.push({
      score: Math.min(1, st.avgHours / 80),
      emoji: "🛋️",
      title: "Maratonista de Sofá",
      line: `Média de ${st.avgHours} h por jogo. Quem tem pressa?`,
    });
  if (st.hoursGames >= 2 && st.avgHours > 0 && st.avgHours <= 12)
    traits.push({
      score: 0.6,
      emoji: "⚡",
      title: "Velocista de Finais",
      line: `Média de ${st.avgHours} h por jogo. Termina e já pega o próximo.`,
    });
  if (diff >= 8)
    traits.push({
      score: Math.min(1, diff / 20),
      emoji: "🕹️",
      title: "Viajante do Tempo",
      line: `Seus jogos têm em média ${st.avgYear}. Clássico é clássico.`,
    });
  if (st.topGenre && st.topGenre.n >= 2 && st.topGenre.n / Math.max(1, st.genresKnown) >= 0.5) {
    const gt = rjGenreTitle(st.topGenre.name);
    traits.push({
      score: 0.55 + st.topGenre.n / Math.max(1, st.genresKnown) / 2,
      emoji: gt[0],
      title: gt[1],
      line: `${st.topGenre.n} jogos de ${st.topGenre.name}. Você sabe do que gosta.`,
    });
  }
  if (st.platforms >= 3)
    traits.push({
      score: 0.7,
      emoji: "🧭",
      title: "Explorador de Mundos",
      line: `${st.platforms} plataformas diferentes. Você joga onde der.`,
    });
  if (st.ratedCount >= 2 && st.avgStars <= 3)
    traits.push({
      score: 0.7,
      emoji: "🧐",
      title: "Crítico Implacável",
      line: `Nota média ${rjStar(st.avgStars)} de 5. Poucos jogos passam pelo seu crivo.`,
    });
  if (st.ratedCount >= 2 && st.avgStars >= 4.2)
    traits.push({
      score: 0.7,
      emoji: "💛",
      title: "Coração de Ouro",
      line: `Nota média ${rjStar(st.avgStars)} de 5. Você enxerga o melhor em cada jogo.`,
    });
  traits.sort((a, b) => b.score - a.score);
  if (!traits.length)
    return {
      emoji: "🎮",
      title: "Jogador de Carteirinha",
      line: "Sem exageros, sem pressa: você joga porque gosta.",
      extra: "",
    };
  return {
    emoji: traits[0].emoji,
    title: traits[0].title,
    line: traits[0].line,
    extra: traits[1] ? traits[1].title : "",
  };
}
function rjDaysLabel(h) {
  if (h < 24) return "";
  const d = Math.round((h / 24) * 10) / 10;
  return `≈ ${rjStar(d)} ${d === 1 ? "dia inteiro" : "dias inteiros"} de jogo`;
}
// Cartas do recap, na ordem em que aparecem.
function rjSlides(st, full, refYear) {
  const arch = rjArchetype(st, refYear),
    scope = st.isYear ? "do ano" : "do mês",
    out = [];
  if (!st.finished) return out;
  out.push({
    kind: "big",
    label: "SEU RECAP DE JOGOS",
    big: String(st.finished),
    sub: `${st.finished === 1 ? "jogo zerado" : "jogos zerados"} em ${full}`,
    note: st.platinum ? `${st.platinum} em 100% 🏆` : "",
  });
  if (st.hours)
    out.push({
      kind: "big",
      label: "TEMPO DE TELA",
      big: st.hours + " h",
      sub: "jogadas nos jogos que você zerou",
      note: rjDaysLabel(st.hours),
    });
  if (st.top)
    out.push({
      kind: "game",
      label: st.isYear ? "JOGO DO ANO" : "JOGO DO MÊS",
      title: st.top.title,
      meta: [st.top.platform, st.top.hours ? st.top.hours + " h" : "", st.top.year || ""].filter(Boolean).join(" · "),
      rating: st.top.rating,
      cover: st.top.cover,
      note: "O de maior nota " + scope,
    });
  if (st.longest && st.finished >= 2 && !(st.top && st.top.title === st.longest.title && st.finished < 3))
    out.push({
      kind: "game",
      label: "A MARATONA",
      title: st.longest.title,
      meta: [st.longest.platform, st.longest.year || ""].filter(Boolean).join(" · "),
      rating: 0,
      cover: st.longest.cover,
      note: st.longest.hours + " h: o que mais tomou seu tempo",
    });
  if (st.favPlat)
    out.push({
      kind: "big",
      label: "PLATAFORMA FAVORITA",
      big: st.favPlat.name,
      sub: `${st.favPlat.n} ${st.favPlat.n === 1 ? "jogo zerado" : "jogos zerados"} nela`,
      note: st.platforms > 1 ? `${st.platforms} plataformas ${scope}` : "",
    });
  if (st.topGenre)
    out.push({
      kind: "big",
      label: "GÊNERO FAVORITO",
      big: st.topGenre.name,
      sub: `${st.topGenre.n} ${st.topGenre.n === 1 ? "jogo zerado" : "jogos zerados"} desse gênero`,
      note: st.genreCount > 1 ? `${st.genreCount} gêneros ${scope}` : "",
    });
  out.push({
    kind: "text",
    label: "SEU PERFIL GAMER",
    emoji: arch.emoji,
    title: arch.title,
    sub: arch.line,
    note: arch.extra ? "com um toque de " + arch.extra : "",
  });
  // Resumo com todos os jogos, horas e notas: 8 por carta.
  const pages = Math.max(1, Math.ceil(st.all.length / RJ_PER_PAGE)),
    total = `${st.finished} ${st.finished === 1 ? "zerado" : "zerados"}${st.hours ? " · " + st.hours + " h" : ""}${st.avgStars ? " · nota média " + rjStar(st.avgStars) : ""}`;
  for (let k = 0; k < pages; k++)
    out.push({
      kind: "list",
      label: (st.isYear ? "MEU ANO EM JOGOS" : "MEU MÊS EM JOGOS") + (pages > 1 ? ` ${k + 1}/${pages}` : ""),
      title: arch.emoji + " " + arch.title,
      items: st.all.slice(k * RJ_PER_PAGE, (k + 1) * RJ_PER_PAGE),
      first: k * RJ_PER_PAGE,
      note: k === pages - 1 ? total : "continua na próxima carta →",
    });
  return out;
}
function rjCaptionText(st, full) {
  const arch = rjArchetype(st, new Date().getFullYear());
  return (
    `🎮 Meu recap de jogos: ${full}\n${st.finished} ${st.finished === 1 ? "zerado" : "zerados"}` +
    (st.hours ? ` · ${st.hours} h` : "") +
    `\nPerfil: ${arch.emoji} ${arch.title}\n\n#NexumLab #games #gamer #recap`
  );
}

/* ---------- imagem (canvas 9:16) ---------- */
async function rjDrawSlide(sl, styleId, topN) {
  const st = BK_STORY_STYLES.find((s) => s.id === styleId) || BK_STORY_STYLES[0],
    F = "system-ui, -apple-system, 'Segoe UI', sans-serif",
    W = 1080,
    H = 1920,
    cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext("2d"),
    g = ctx.createLinearGradient(0, 0, W * 0.4, H);
  g.addColorStop(0, st.bg[0]);
  g.addColorStop(1, st.bg[1]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = st.accent;
  ctx.beginPath();
  ctx.arc(980, 230, 380, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(70, 1500, 300, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.textAlign = "center";
  ctx.fillStyle = st.accent;
  ctx.font = "800 40px " + F;
  ctx.fillText(sl.label, W / 2, 270);
  const meas = (px, w) => (t) => {
      ctx.font = (w || 800) + " " + px + "px " + F;
      return ctx.measureText(t).width;
    },
    wrap = (text, px, lines, w) => bkWrapText(meas(px, w), text, 900, lines).lines,
    note = (y) => {
      if (!sl.note) return;
      ctx.fillStyle = st.ink;
      ctx.globalAlpha = 0.8;
      ctx.font = "600 44px " + F;
      wrap(sl.note, 44, 2, 600).forEach((l, i) => ctx.fillText(l, W / 2, y + i * 56));
      ctx.globalAlpha = 1;
    };
  if (sl.kind === "big") {
    const px = sl.big.length > 5 ? 190 : sl.big.length > 3 ? 280 : 400;
    ctx.fillStyle = st.accent;
    ctx.font = "900 " + px + "px " + F;
    ctx.fillText(sl.big, W / 2, 930);
    ctx.fillStyle = st.ink;
    wrap(sl.sub, 62, 3).forEach((l, i) => {
      ctx.font = "700 62px " + F;
      ctx.fillText(l, W / 2, 1060 + i * 76);
    });
    note(1340);
  } else if (sl.kind === "game") {
    const cover = await bkLoadCover(sl.cover),
      cw = 360,
      ch = 540,
      cx = (W - cw) / 2,
      cy = 320;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.45)";
    ctx.shadowBlur = 50;
    ctx.shadowOffsetY = 24;
    bkRoundRect(ctx, cx, cy, cw, ch, 22);
    ctx.fillStyle = "#222";
    ctx.fill();
    ctx.restore();
    ctx.save();
    bkRoundRect(ctx, cx, cy, cw, ch, 22);
    ctx.clip();
    if (cover) ctx.drawImage(cover, cx, cy, cw, ch);
    else {
      let hue = 0;
      for (const c of sl.title || "") hue = (hue * 31 + c.charCodeAt(0)) % 360;
      const cg = ctx.createLinearGradient(cx, cy, cx + cw, cy + ch);
      cg.addColorStop(0, `hsl(${hue} 55% 38%)`);
      cg.addColorStop(1, `hsl(${(hue + 50) % 360} 60% 22%)`);
      ctx.fillStyle = cg;
      ctx.fillRect(cx, cy, cw, ch);
      ctx.fillStyle = "rgba(255,255,255,0.92)";
      ctx.font = "800 190px " + F;
      ctx.fillText(((sl.title || "?").trim().charAt(0) || "?").toUpperCase(), W / 2, cy + ch / 2 + 70);
    }
    ctx.restore();
    ctx.fillStyle = st.ink;
    const tl = wrap(sl.title, 62, 2);
    ctx.font = "800 62px " + F;
    tl.forEach((l, i) => ctx.fillText(l, W / 2, 970 + i * 74));
    let y = 970 + tl.length * 74;
    if (sl.meta) {
      ctx.globalAlpha = 0.8;
      ctx.font = "500 40px " + F;
      ctx.fillText(sl.meta, W / 2, y + 20);
      ctx.globalAlpha = 1;
      y += 56;
    }
    if (sl.rating) {
      y += 90;
      ctx.fillStyle = st.accent;
      ctx.font = "900 150px " + F;
      ctx.textAlign = "right";
      ctx.fillText(bkRatingLabel(sl.rating / 2), W / 2 + 40, y + 60);
      ctx.textAlign = "left";
      ctx.fillStyle = st.ink;
      ctx.globalAlpha = 0.75;
      ctx.font = "700 56px " + F;
      ctx.fillText("/5", W / 2 + 56, y + 60);
      ctx.globalAlpha = 1;
      ctx.textAlign = "center";
      y += 90;
    } else y += 30;
    note(y + 60);
  } else if (sl.kind === "text") {
    ctx.font = "260px " + F;
    ctx.fillText(sl.emoji, W / 2, 760);
    ctx.fillStyle = st.accent;
    wrap(sl.title, 100, 3, 900).forEach((l, i) => {
      ctx.font = "900 100px " + F;
      ctx.fillText(l, W / 2, 960 + i * 114);
    });
    const n = wrap(sl.title, 100, 3, 900).length;
    ctx.fillStyle = st.ink;
    wrap(sl.sub, 54, 4, 600).forEach((l, i) => {
      ctx.font = "600 54px " + F;
      ctx.fillText(l, W / 2, 960 + n * 114 + 30 + i * 68);
    });
    note(1560);
  } else if (sl.kind === "list") {
    ctx.fillStyle = st.ink;
    wrap(sl.title, 64, 2).forEach((l, i) => {
      ctx.font = "800 64px " + F;
      ctx.fillText(l, W / 2, 380 + i * 76);
    });
    const top = 500,
      rowH = 134,
      rows = sl.items;
    rows.forEach((it, i) => {
      const y = top + i * rowH;
      ctx.fillStyle = st.card;
      bkRoundRect(ctx, 70, y, 940, 114, 28);
      ctx.fill();
      ctx.fillStyle = st.accent;
      ctx.textAlign = "left";
      ctx.font = "900 46px " + F;
      ctx.fillText(String((sl.first || 0) + i + 1), 98, y + 74);
      const right = [it.hours ? it.hours + " h" : "", it.rating ? "★ " + bkRatingLabel(it.rating / 2) : ""]
        .filter(Boolean)
        .join("  ·  ");
      ctx.font = "800 38px " + F;
      const rw = right ? ctx.measureText(right).width : 0;
      ctx.fillStyle = st.ink;
      ctx.font = "700 42px " + F;
      const maxT = 940 - 150 - rw - (right ? 36 : 0),
        tt = bkWrapText(meas(42, 700), (it.platinum ? "🏆 " : "") + it.title, maxT, 1).lines[0] || "";
      ctx.fillText(tt, 168, y + 72);
      if (right) {
        ctx.textAlign = "right";
        ctx.fillStyle = st.accent;
        ctx.font = "800 38px " + F;
        ctx.fillText(right, 984, y + 72);
      }
      ctx.textAlign = "center";
    });
    ctx.fillStyle = st.ink;
    ctx.globalAlpha = 0.85;
    ctx.font = "600 46px " + F;
    ctx.fillText(sl.note || "", W / 2, Math.min(1650, top + rows.length * rowH + 50));
    ctx.globalAlpha = 1;
  }
  // marca
  ctx.save();
  const mg = ctx.createLinearGradient(W / 2 - 330, 0, W / 2 + 330, 0);
  mg.addColorStop(0, st.accent);
  mg.addColorStop(1, st.ink);
  ctx.font = "italic 900 100px Impact, 'Arial Black', 'Trebuchet MS', system-ui, sans-serif";
  if ("letterSpacing" in ctx) ctx.letterSpacing = "6px";
  ctx.shadowColor = st.accent;
  ctx.shadowBlur = 36;
  ctx.fillStyle = mg;
  ctx.textAlign = "center";
  ctx.fillText("Nexum Lab", W / 2, 1780);
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = st.accent;
  ctx.fillRect(W / 2 - 150, 1806, 300, 6);
  ctx.restore();
  return cv;
}

/* ---------- tela ---------- */
let rjOn = false,
  rjPeriod = "",
  rjIdx = 0,
  rjStyle = "roxo",
  rjToken = 0;
function rjCurrent() {
  const items = gmData().items,
    periods = rjPeriods(items);
  if (!periods.length) return { periods, st: null, slides: [], full: "" };
  if (!periods.some((p) => p.key === rjPeriod)) {
    const cur = "m:" + today().slice(0, 7);
    rjPeriod = (periods.find((p) => p.key === cur) || periods[0]).key;
  }
  const p = periods.find((x) => x.key === rjPeriod),
    st = rjStats(items, rjPeriod),
    slides = rjSlides(st, p.full, new Date().getFullYear());
  if (rjIdx >= slides.length) rjIdx = Math.max(0, slides.length - 1);
  return { periods, st, slides, full: p.full };
}
async function rjRender() {
  const box = document.getElementById("gmRecap");
  if (!box) return;
  if (!rjOn) {
    box.classList.add("hidden");
    box.innerHTML = "";
    return;
  }
  const c = rjCurrent(),
    tok = ++rjToken;
  let html = `<div class="bk-notes-card"><div class="pv-card-head"><h3>🎁 Seu recap de jogos</h3><button type="button" class="small" data-on-click="rjClose()">✕ Fechar</button></div>`;
  if (!c.periods.length)
    html += `<p class="meta">Quando você zerar um jogo (com a data preenchida), o recap do mês aparece aqui, com o seu perfil gamer.</p></div>`;
  else {
    html +=
      `<div class="st-chips">${c.periods.map((p) => `<button type="button" class="small${p.key === rjPeriod ? " primary" : ""}" data-on-click="rjPeriodSet('${p.key}')">${esc(p.label)}</button>`).join("")}</div>` +
      `<div id="rjPrev" class="bk-story-prev"><small class="meta">Montando a imagem…</small></div>` +
      `<div class="row rj-nav"><button type="button" class="small" data-on-click="rjPrev()" aria-label="Carta anterior">◀</button>` +
      `<span class="rj-dots">${c.slides.map((_, i) => `<button type="button" class="rj-dot${i === rjIdx ? " on" : ""}" data-on-click="rjGoTo(${i})" aria-label="Carta ${i + 1}"></button>`).join("")}</span>` +
      `<button type="button" class="small" data-on-click="rjNext()" aria-label="Próxima carta">▶</button></div>` +
      `<label>Estilo</label><div class="st-chips">${BK_STORY_STYLES.map((s) => `<button type="button" class="small${s.id === rjStyle ? " primary" : ""}" data-on-click="rjStyleSet('${s.id}')">${esc(s.name)}</button>`).join("")}</div>` +
      `<div class="actions"><button type="button" class="primary" data-on-click="rjShare()">📸 Compartilhar no Story</button><button type="button" class="small" data-on-click="rjSave()">⬇ Salvar imagem</button><button type="button" class="small" data-on-click="rjCopy()">📋 Copiar legenda</button></div>` +
      `<small class="meta">O recap é calculado no seu aparelho e só vai para fora se você postar a imagem.</small></div>`;
  }
  box.innerHTML = html;
  box.classList.remove("hidden");
  if (!c.slides.length) return;
  const cv = await rjDrawSlide(c.slides[rjIdx], rjStyle),
    host = document.getElementById("rjPrev");
  if (host && tok === rjToken) {
    cv.className = "bk-story-cv";
    host.innerHTML = "";
    host.appendChild(cv);
  }
}
function rjFileName() {
  return "recap-jogos-" + rjPeriod.slice(2) + "-" + (rjIdx + 1) + ".png";
}
async function rjBlob() {
  const c = rjCurrent();
  if (!c.slides.length) return null;
  const cv = await rjDrawSlide(c.slides[rjIdx], rjStyle);
  try {
    const blob = await new Promise((r) => cv.toBlob(r, "image/png"));
    return blob ? { blob, text: rjCaptionText(c.st, c.full) } : null;
  } catch {
    return null;
  }
}
window.rjOpen = () => {
  rjOn = true;
  rjIdx = 0;
  rjRender();
};
window.rjClose = () => {
  rjOn = false;
  rjRender();
};
window.rjPeriodSet = (k) => {
  if (!/^(m:\d{4}-\d{2}|y:\d{4})$/.test(String(k))) return;
  rjPeriod = k;
  rjIdx = 0;
  rjRender();
};
window.rjGoTo = (n) => {
  rjIdx = Math.max(0, Number(n) || 0);
  rjRender();
};
window.rjNext = () => {
  const c = rjCurrent();
  rjIdx = c.slides.length ? (rjIdx + 1) % c.slides.length : 0;
  rjRender();
};
window.rjPrev = () => {
  const c = rjCurrent();
  rjIdx = c.slides.length ? (rjIdx - 1 + c.slides.length) % c.slides.length : 0;
  rjRender();
};
window.rjStyleSet = (s) => {
  if (!BK_STORY_STYLES.some((x) => x.id === s)) return;
  rjStyle = s;
  rjRender();
};
window.rjCopy = async () => {
  const c = rjCurrent();
  if (!c.st) return;
  const text = rjCaptionText(c.st, c.full);
  try {
    await navigator.clipboard.writeText(text);
    toast("Legenda copiada.", "ok");
  } catch {
    window.prompt("Copie a legenda:", text);
  }
};
window.rjSave = async () => {
  const r = await rjBlob();
  if (!r) return toast("Não foi possível gerar a imagem.");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(r.blob);
  a.download = rjFileName();
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast("Imagem salva. Agora é só postar no Story.", "ok");
};
window.rjShare = async () => {
  const r = await rjBlob();
  if (!r) return toast("Não foi possível gerar a imagem.");
  const file = new File([r.blob], rjFileName(), { type: "image/png" });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: "Meu recap de jogos", text: r.text });
      return;
    }
  } catch (e) {
    if (e && e.name === "AbortError") return;
  }
  window.rjSave();
};
