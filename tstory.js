/* Story do treino: a foto da academia ganha uma moldura Nexum Lab com duração, volume total e exercícios. */
const WK_STYLES = [
  { id: "roxo", name: "Roxo", a: "#a875f5", b: "#7c3aed" },
  { id: "verde", name: "Verde", a: "#34d399", b: "#059669" },
  { id: "fogo", name: "Fogo", a: "#fb923c", b: "#dc2626" },
];
const wkNum = (v) => {
  const n = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? n : null;
};
// Números de uma sessão: volume (carga × repetições das séries concluídas), séries e resumo por exercício.
function wkStats(session) {
  const s = session || {};
  let volume = 0,
    sets = 0;
  const exercises = (Array.isArray(s.exercises) ? s.exercises : []).map((ex) => {
    const done = (Array.isArray(ex.doneSets) ? ex.doneSets : []).map(Number),
      loads = ex.actualLoads && typeof ex.actualLoads === "object" ? ex.actualLoads : {},
      reps = ex.actualReps && typeof ex.actualReps === "object" ? ex.actualReps : {};
    let vol = 0,
      top = 0,
      repsSum = 0;
    for (const k of done) {
      const load = wkNum(loads[k] ?? ex.currentLoad ?? ex.load) ?? 0,
        r = wkNum(reps[k] ?? ex.repsMin) ?? 0;
      vol += load * r;
      repsSum += r;
      if (load > top) top = load;
    }
    volume += vol;
    sets += done.length;
    return { name: String(ex.name || "Exercício"), sets: done.length, reps: repsSum, top, volume: vol };
  });
  return {
    volume: Math.round(volume),
    sets,
    totalSets: Number(s.totalSets) || sets,
    duration: Math.max(0, Math.round(Number(s.duration) || 0)),
    effort: Math.min(10, Math.max(0, Math.round(Number(s.effort) || 0))),
    exercises: exercises.filter((e) => e.sets > 0),
  };
}
function wkFmtDuration(min) {
  const m = Math.max(0, Math.round(Number(min) || 0));
  return m >= 60 ? Math.floor(m / 60) + "h" + (m % 60 ? String(m % 60).padStart(2, "0") : "") : m + " min";
}
function wkFmtKg(n) {
  const v = Math.round(Number(n) || 0);
  return v.toLocaleString("pt-BR") + " kg";
}
function wkFmtDate(dateKey) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateKey || ""));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}
// Recorte "cover": escala a foto para cobrir o quadro sem distorcer, centralizada.
function wkCoverRect(iw, ih, w, h) {
  const k = Math.max(w / iw, h / ih),
    dw = iw * k,
    dh = ih * k;
  return { x: (w - dw) / 2, y: (h - dh) / 2, w: dw, h: dh };
}

// Legenda pronta para colar no post.
function wkCaption(session) {
  const st = wkStats(session),
    s = session || {},
    what = s.dayLabel || s.programName || "";
  return (
    `💪 Treino concluído${what ? ": " + what : ""}.\n` +
    `⏱ ${wkFmtDuration(st.duration)} · 🏋️ ${wkFmtKg(st.volume)} · ${st.sets} séries` +
    (st.effort ? ` · esforço ${st.effort}/10` : "") +
    `\n\n#NexumLab #treino #constância`
  );
}

/* ---------- imagem ---------- */
function wkRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function wkDraw(session, photo, styleId) {
  const st = WK_STYLES.find((s) => s.id === styleId) || WK_STYLES[0],
    stats = wkStats(session),
    F = "system-ui, -apple-system, 'Segoe UI', sans-serif",
    W = 1080,
    H = 1920,
    cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext("2d");
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#0b0614");
  bg.addColorStop(1, st.b);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  if (photo) {
    const r = wkCoverRect(photo.width, photo.height, W, H);
    ctx.drawImage(photo, r.x, r.y, r.w, r.h);
  }
  // escurece topo e base para o texto ficar legível sobre qualquer foto
  const top = ctx.createLinearGradient(0, 0, 0, 520);
  top.addColorStop(0, "rgba(0,0,0,0.65)");
  top.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, W, 520);
  const bot = ctx.createLinearGradient(0, 940, 0, H);
  bot.addColorStop(0, "rgba(0,0,0,0)");
  bot.addColorStop(0.45, "rgba(0,0,0,0.78)");
  bot.addColorStop(1, "rgba(0,0,0,0.92)");
  ctx.fillStyle = bot;
  ctx.fillRect(0, 940, W, H - 940);
  // moldura
  const fr = ctx.createLinearGradient(0, 0, W, H);
  fr.addColorStop(0, st.a);
  fr.addColorStop(1, st.b);
  ctx.strokeStyle = fr;
  ctx.lineWidth = 14;
  wkRoundRect(ctx, 30, 30, W - 60, H - 60, 56);
  ctx.stroke();
  ctx.textAlign = "left";
  // marca (fora da faixa que o Instagram cobre no topo)
  ctx.fillStyle = fr;
  wkRoundRect(ctx, 80, 270, 84, 84, 22);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.font = "800 54px " + F;
  ctx.textAlign = "center";
  ctx.fillText("⌁", 122, 330);
  ctx.textAlign = "left";
  ctx.font = "900 46px " + F;
  ctx.fillText("NEXUM LAB", 182, 326);
  // título: grupos musculares do dia (ex.: Peito, ombro e tríceps), ficha e data
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 40px " + F;
  ctx.fillText("TREINO CONCLUÍDO ✓", 80, 1010);
  const label = session.dayLabel ? String(session.dayLabel) : "",
    main = label || session.programName || "Treino",
    sub = [label ? session.programName : "", session.day ? "Dia " + session.day : "", wkFmtDate(session.date)]
      .filter(Boolean)
      .join(" · ");
  ctx.fillStyle = "#fff";
  let tf = 76;
  ctx.font = "900 " + tf + "px " + F;
  while (ctx.measureText(main).width > W - 160 && tf > 38) {
    tf -= 4;
    ctx.font = "900 " + tf + "px " + F;
  }
  ctx.fillText(main, 80, 1092);
  ctx.globalAlpha = 0.8;
  ctx.font = "500 38px " + F;
  ctx.fillText(sub.length > 40 ? sub.slice(0, 39) + "…" : sub, 80, 1148);
  ctx.globalAlpha = 1;
  // números
  const tiles = [
    ["DURAÇÃO", wkFmtDuration(stats.duration)],
    ["VOLUME TOTAL", wkFmtKg(stats.volume)],
    ["SÉRIES", String(stats.sets)],
  ];
  let tw = [290, 410, 180];
  if (stats.effort) {
    tiles.push(["ESFORÇO", stats.effort + "/10"]);
    tw = [230, 270, 150, 190];
  }
  const gap = 20;
  let x = 80;
  tiles.forEach(([lab, val], i) => {
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    wkRoundRect(ctx, x, 1190, tw[i], 190, 30);
    ctx.fill();
    ctx.fillStyle = st.a;
    ctx.font = "800 26px " + F;
    ctx.fillText(lab, x + 28, 1240);
    ctx.fillStyle = "#fff";
    let fs = 64;
    ctx.font = "900 " + fs + "px " + F;
    while (ctx.measureText(val).width > tw[i] - 50 && fs > 30) {
      fs -= 4;
      ctx.font = "900 " + fs + "px " + F;
    }
    ctx.fillText(val, x + 28, 1325);
    x += tw[i] + gap;
  });
  // marca: "Nexum Lab" em letras grandes, itálico pesado, com degradê e brilho
  ctx.save();
  ctx.textAlign = "center";
  const mg = ctx.createLinearGradient(W / 2 - 300, 0, W / 2 + 300, 0);
  mg.addColorStop(0, st.a);
  mg.addColorStop(1, "#ffffff");
  ctx.font = "italic 900 88px Impact, 'Arial Black', 'Trebuchet MS', system-ui, sans-serif";
  if ("letterSpacing" in ctx) ctx.letterSpacing = "6px";
  ctx.shadowColor = st.a;
  ctx.shadowBlur = 36;
  ctx.fillStyle = mg;
  ctx.fillText("Nexum Lab", W / 2, 1590);
  ctx.shadowBlur = 0;
  ctx.fillStyle = st.a;
  ctx.fillRect(W / 2 - 130, 1612, 260, 6);
  ctx.restore();
  return cv;
}

/* ---------- tela ---------- */
let wkId = "",
  wkPhoto = null,
  wkStyle = "roxo",
  wkTimer = 0;
const wkSession = (id) => (data.workoutSessions || []).find((s) => s.id === id);
async function wkLoadPhoto(file) {
  try {
    if (typeof createImageBitmap === "function")
      return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    /* tenta o método clássico */
  }
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file),
      im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => resolve(null);
    im.src = url;
  });
}
function wkPreview() {
  const s = wkSession(wkId),
    host = document.getElementById("wkStoryPrev");
  if (!s || !host) return;
  const cv = wkDraw(s, wkPhoto, wkStyle);
  cv.className = "bk-story-cv";
  host.innerHTML = "";
  host.appendChild(cv);
}
function wkRender() {
  const box = document.getElementById("wkStory");
  if (!box) return;
  if (wkPicking) return wkRenderPick(box);
  const s = wkId && wkSession(wkId);
  if (!s) {
    box.classList.add("hidden");
    box.innerHTML = "";
    return;
  }
  const st = wkStats(s);
  box.innerHTML =
    `<div class="bk-notes-card"><div class="pv-card-head"><h3>Story do treino</h3><button type="button" class="small" data-on-click="wkStoryClose()">✕ Fechar</button></div>` +
    `<div id="wkStoryPrev" class="bk-story-prev"></div>` +
    `<p class="meta">${esc(wkFmtDuration(st.duration))} · ${esc(wkFmtKg(st.volume))} levantados · ${st.sets} séries${s.dayLabel ? " · " + esc(s.dayLabel) : ""}${st.effort ? " · esforço " + st.effort + "/10" : ""}</p>` +
    `<div class="st-uprow"><label class="st-upload">📷 Tirar foto<input type="file" accept="image/*" capture="environment" data-on-change="wkStoryPhoto(this)"></label>` +
    `<label class="st-upload">🖼 Escolher da galeria<input type="file" accept="image/*" data-on-change="wkStoryPhoto(this)"></label></div>` +
    (typeof soRecords === "function" && soRecords(s, data.workoutSessions).length
      ? `<div class="actions"><button type="button" class="small" data-on-click="soStoryOpen('pr','${esc(s.id)}')">🏆 Story do recorde</button></div>`
      : "") +
    `<label>Nível de esforço</label><div class="st-chips">${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `<button type="button" class="small${n === st.effort ? " primary" : ""}" data-on-click="wkStoryEffort(${n})">${n || "—"}</button>`).join("")}</div>` +
    `<label>Moldura</label><div class="st-chips">${WK_STYLES.map((x) => `<button type="button" class="small${x.id === wkStyle ? " primary" : ""}" data-on-click="wkStoryStyle('${x.id}')">${esc(x.name)}</button>`).join("")}</div>` +
    `<div class="actions"><button type="button" class="primary" data-on-click="wkStoryShare()">📸 Compartilhar no Story</button><button type="button" class="small" data-on-click="wkStorySave()">⬇ Salvar imagem</button><button type="button" class="small" data-on-click="wkStoryCaption()">📋 Copiar legenda</button></div>` +
    `<small class="meta">A foto não é guardada no app: ela só entra na imagem. Na tela de compartilhar, escolha «Instagram» (Stories).</small></div>`;
  box.classList.remove("hidden");
  wkPreview();
}
let wkPicking = false;
function wkRenderPick(box) {
  const list = (data.workoutSessions || [])
    .slice()
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""))
    .slice(0, 20);
  box.innerHTML =
    `<div class="bk-notes-card"><div class="pv-card-head"><h3>Story de um treino</h3><button type="button" class="small" data-on-click="wkStoryClose()">✕ Fechar</button></div>` +
    (list.length
      ? `<p class="meta">Escolha o treino que você quer postar.</p>` +
        list
          .map((s) => {
            const st = wkStats(s);
            return `<div class="workout-day-session"><div class="row"><strong>${esc(s.dayLabel || s.programName || "Treino")}</strong><span class="meta">${esc(wkFmtDate(s.date))}</span></div><div class="workout-day-session-meta">${esc(wkFmtKg(st.volume))} · ${st.sets} séries · ${esc(wkFmtDuration(st.duration))}${st.effort ? " · esforço " + st.effort + "/10" : ""}</div><div class="actions"><button type="button" class="small primary" data-on-click="wkStoryOpen('${esc(s.id)}')">📸 Montar Story</button></div></div>`;
          })
          .join("")
      : `<div class="empty">Você ainda não finalizou nenhum treino pela ficha.</div>`) +
    `</div>`;
  box.classList.remove("hidden");
}
window.wkStoryPick = () => {
  wkId = "";
  wkPicking = true;
  wkRender();
};
window.wkStoryEffort = (n) => {
  const s = wkSession(wkId);
  if (!s) return;
  s.effort = Math.min(10, Math.max(0, Number(n) || 0));
  save();
  wkRender();
};
window.wkStoryOpen = (id) => {
  if (!wkSession(id)) return toast("Treino não encontrado.");
  wkPicking = false;
  wkId = id;
  wkPhoto = null;
  wkRender();
};
window.wkStoryClose = () => {
  wkPicking = false;
  wkId = "";
  wkPhoto = null;
  wkRender();
};
window.wkStoryStyle = (id) => {
  if (!WK_STYLES.some((x) => x.id === id)) return;
  wkStyle = id;
  wkRender();
};
window.wkStoryPhoto = async (input) => {
  const file = input.files && input.files[0];
  input.value = "";
  if (!file) return;
  if (!/^image\//.test(file.type || "")) return toast("Escolha uma imagem.");
  const img = await wkLoadPhoto(file);
  if (!img) return toast("Não consegui abrir essa foto.");
  wkPhoto = img;
  wkPreview();
};
// Ao finalizar um treino, oferece montar o Story.
window.wkStoryAsk = async (id) => {
  if (typeof soPrAsk === "function" && (await soPrAsk(id))) return;
  if (
    await askConfirm("Treino salvo! Quer montar o Story com a sua foto da academia?", {
      ok: "Montar Story",
      cancel: "Agora não",
    })
  )
    window.wkStoryOpen(id);
};
async function wkBlob() {
  const s = wkSession(wkId);
  if (!s) return null;
  const cv = wkDraw(s, wkPhoto, wkStyle);
  const blob = await new Promise((r) => cv.toBlob(r, "image/png"));
  return blob ? { blob, s } : null;
}
const wkFileName = (s) => "treino-" + (s.date || today()) + ".png";
window.wkStoryCaption = async () => {
  const s = wkSession(wkId);
  if (!s) return;
  const text = wkCaption(s);
  try {
    await navigator.clipboard.writeText(text);
    toast("Legenda copiada.", "ok");
  } catch {
    window.prompt("Copie a legenda:", text);
  }
};
window.wkStoryShare = async () => {
  const r = await wkBlob();
  if (!r) return toast("Não foi possível gerar a imagem.");
  const file = new File([r.blob], wkFileName(r.s), { type: "image/png" });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: "Treino concluído", text: wkCaption(r.s) });
      return;
    }
  } catch (e) {
    if (e && e.name === "AbortError") return;
  }
  window.wkStorySave();
};
window.wkStorySave = async () => {
  const r = await wkBlob();
  if (!r) return toast("Não foi possível gerar a imagem.");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(r.blob);
  a.download = wkFileName(r.s);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast("Imagem salva. Agora é só postar no Story.", "ok");
};
