/* Resenha de livro para o Story do Instagram: nota, resenha e capa viram uma imagem 9:16 pronta para compartilhar. */
const BK_STORY_STYLES = [
  {
    id: "roxo",
    name: "Roxo",
    bg: ["#2a0a5e", "#7c3aed"],
    ink: "#ffffff",
    accent: "#ffd166",
    card: "rgba(255,255,255,0.14)",
  },
  {
    id: "noite",
    name: "Noite",
    bg: ["#05070f", "#16213e"],
    ink: "#f4f1ea",
    accent: "#4cc9f0",
    card: "rgba(255,255,255,0.09)",
  },
  {
    id: "papel",
    name: "Papel",
    bg: ["#f6efe3", "#e3d3b8"],
    ink: "#2b2118",
    accent: "#b5452a",
    card: "rgba(255,255,255,0.55)",
  },
];
function bkRatingLabel(n) {
  const v = Math.min(10, Math.max(0, Math.round((Number(n) || 0) * 2) / 2));
  return String(v).replace(".", ",");
}
// Quebra o texto em linhas que cabem em maxW (measure(texto) devolve a largura). Reticências se passar de maxLines.
function bkWrapText(measure, text, maxW, maxLines) {
  const out = [];
  const paragraphs = String(text || "")
    .replace(/\r/g, "")
    .split("\n");
  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) {
      if (out.length && out[out.length - 1] !== "") out.push("");
      continue;
    }
    let line = "";
    for (const w of words) {
      const t = line ? line + " " + w : w;
      if (measure(t) <= maxW || !line) line = t;
      else {
        out.push(line);
        line = w;
      }
    }
    if (line) out.push(line);
  }
  while (out.length && out[out.length - 1] === "") out.pop();
  if (out.length <= maxLines) return { lines: out, truncated: false };
  const cut = out.slice(0, maxLines);
  let last = cut[maxLines - 1];
  while (last && measure(last + "…") > maxW) last = last.slice(0, -1).trimEnd();
  cut[maxLines - 1] = last + "…";
  return { lines: cut, truncated: true };
}
// Escolhe o maior tamanho de fonte em que a resenha inteira cabe; no menor, corta com reticências.
function bkFitReview(makeMeasure, text, maxW, maxH) {
  const sizes = [46, 42, 38, 34, 30, 27];
  let res = null,
    size = sizes[sizes.length - 1];
  for (const s of sizes) {
    const lh = Math.round(s * 1.35),
      maxLines = Math.max(1, Math.floor(maxH / lh)),
      r = bkWrapText(makeMeasure(s), text, maxW, maxLines);
    res = r;
    size = s;
    if (!r.truncated) break;
  }
  return { size, lineHeight: Math.round(size * 1.35), lines: res ? res.lines : [] };
}
function bkStoryClean(b) {
  const r = Number(b && b.rating);
  return {
    rating: Number.isFinite(r) && r >= 0 && r <= 10 ? Math.round(r * 2) / 2 : null,
    review: String((b && b.review) || "").slice(0, 700),
    style: BK_STORY_STYLES.some((s) => s.id === (b && b.storyStyle)) ? b.storyStyle : "roxo",
  };
}

// Legenda pronta para colar no post.
function bkCaption(b) {
  const o = bkStoryClean(b),
    title = String((b && b.title) || "").trim(),
    author = String((b && b.author) || "").trim();
  return (
    `📚 Li ${title ? "“" + title + "”" : "um livro"}${author ? ", de " + author : ""}.` +
    (o.rating === null ? "" : `\n⭐ Nota: ${bkRatingLabel(o.rating)}/10`) +
    (o.review ? `\n\n${o.review}` : "") +
    `\n\n#NexumLab #leitura #livros`
  );
}

/* ---------- imagem ---------- */
function bkLoadCover(url) {
  return new Promise((resolve) => {
    if (!url || !/^https:\/\//.test(url)) return resolve(null);
    const im = new Image(),
      t = setTimeout(() => resolve(null), 7000);
    im.crossOrigin = "anonymous";
    im.referrerPolicy = "no-referrer";
    im.onload = () => {
      clearTimeout(t);
      resolve(im.naturalWidth >= 40 ? im : null);
    };
    im.onerror = () => {
      clearTimeout(t);
      resolve(null);
    };
    im.src = url;
  });
}
function bkRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function bkDrawStory(book, cover) {
  const o = bkStoryClean(book),
    st = BK_STORY_STYLES.find((s) => s.id === o.style) || BK_STORY_STYLES[0],
    F = "system-ui, -apple-system, 'Segoe UI', sans-serif",
    W = 1080,
    H = 1920,
    cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext("2d");
  const g = ctx.createLinearGradient(0, 0, W * 0.4, H);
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
  // A faixa de cima e a de baixo ficam livres: o Instagram cobre esses trechos com a interface.
  ctx.fillStyle = st.accent;
  ctx.font = "800 40px " + F;
  ctx.fillText(book.storyLabel || "LI UM LIVRO", W / 2, 270);
  // capa
  const cw = 360,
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
    for (const c of book.title || "") hue = (hue * 31 + c.charCodeAt(0)) % 360;
    const cg = ctx.createLinearGradient(cx, cy, cx + cw, cy + ch);
    cg.addColorStop(0, `hsl(${hue} 55% 38%)`);
    cg.addColorStop(1, `hsl(${(hue + 50) % 360} 60% 22%)`);
    ctx.fillStyle = cg;
    ctx.fillRect(cx, cy, cw, ch);
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.font = "800 190px " + F;
    ctx.fillText(((book.title || "?").trim().charAt(0) || "?").toUpperCase(), W / 2, cy + ch / 2 + 70);
  }
  ctx.restore();
  // título e autor
  ctx.fillStyle = st.ink;
  const tm = (s) => (t) => {
    ctx.font = "800 " + s + "px " + F;
    return ctx.measureText(t).width;
  };
  const title = bkWrapText(tm(60), book.title || "Livro", 900, 2);
  ctx.font = "800 60px " + F;
  title.lines.forEach((l, i) => ctx.fillText(l, W / 2, 960 + i * 72));
  let y = 960 + title.lines.length * 72 + 4;
  if (book.author) {
    ctx.globalAlpha = 0.8;
    ctx.font = "500 40px " + F;
    ctx.fillText(book.author, W / 2, y + 30);
    ctx.globalAlpha = 1;
    y += 62;
  }
  // nota
  if (o.rating !== null) {
    y += 70;
    ctx.fillStyle = st.accent;
    ctx.font = "900 150px " + F;
    ctx.textAlign = "right";
    const label = bkRatingLabel(book.storyMax === 5 ? o.rating / 2 : o.rating);
    ctx.fillText(label, W / 2 + 40, y + 80);
    ctx.textAlign = "left";
    ctx.fillStyle = st.ink;
    ctx.globalAlpha = 0.75;
    ctx.font = "700 56px " + F;
    ctx.fillText(book.storyMax === 5 ? "/5" : "/10", W / 2 + 56, y + 80);
    ctx.globalAlpha = 1;
    ctx.textAlign = "center";
    y += 120;
  } else y += 30;
  // resenha
  if (o.review.trim()) {
    const top = y + 20,
      bottom = 1660,
      pad = 52,
      boxH = bottom - top;
    ctx.fillStyle = st.card;
    bkRoundRect(ctx, 80, top, 920, boxH, 36);
    ctx.fill();
    const fit = bkFitReview((s) => tm(s), o.review, 920 - pad * 2, boxH - pad * 2);
    ctx.fillStyle = st.ink;
    ctx.font = "500 " + fit.size + "px " + F;
    ctx.textAlign = "left";
    const total = fit.lines.length * fit.lineHeight,
      startY = top + pad + Math.max(0, (boxH - pad * 2 - total) / 2) + fit.size;
    fit.lines.forEach((l, i) => ctx.fillText(l, 80 + pad, startY + i * fit.lineHeight));
    ctx.textAlign = "center";
  }
  // marca: "Nexum Lab" em letras grandes, itálico pesado, com degradê e brilho
  ctx.save();
  const mf = "italic 900 100px Impact, 'Arial Black', 'Trebuchet MS', system-ui, sans-serif",
    mg = ctx.createLinearGradient(W / 2 - 330, 0, W / 2 + 330, 0);
  mg.addColorStop(0, st.accent);
  mg.addColorStop(1, st.ink);
  ctx.font = mf;
  if ("letterSpacing" in ctx) ctx.letterSpacing = "6px";
  ctx.shadowColor = st.accent;
  ctx.shadowBlur = 36;
  ctx.fillStyle = mg;
  ctx.fillText("Nexum Lab", W / 2, 1780);
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = st.accent;
  ctx.fillRect(W / 2 - 150, 1806, 300, 6);
  ctx.restore();
  ctx.globalAlpha = 1;
  return cv;
}

/* ---------- tela ---------- */
let bkStoryId = "",
  bkStoryCover = null,
  bkStoryCoverFor = "";
async function bkStoryCanvas(b) {
  if (bkStoryCoverFor !== b.id) {
    bkStoryCover = await bkLoadCover(b.cover);
    bkStoryCoverFor = b.id;
  }
  return bkDrawStory(b, bkStoryCover);
}
async function bkStoryPreview() {
  const b = bkStoryId && (data.books || []).find((x) => x.id === bkStoryId),
    host = document.getElementById("bkStoryPrev");
  if (!b || !host) return;
  const cv = await bkStoryCanvas(b);
  cv.className = "bk-story-cv";
  host.innerHTML = "";
  host.appendChild(cv);
}
function bkStoryRender() {
  const box = document.getElementById("bkStory");
  if (!box) return;
  const b = bkStoryId && (data.books || []).find((x) => x.id === bkStoryId);
  if (!b) {
    box.classList.add("hidden");
    box.innerHTML = "";
    return;
  }
  const o = bkStoryClean(b);
  box.innerHTML =
    `<div class="bk-notes-card"><div class="pv-card-head"><h3>Resenha para o Story</h3><button type="button" class="small" data-on-click="bkStoryClose()">✕ Fechar</button></div>` +
    `<div id="bkStoryPrev" class="bk-story-prev"><small class="meta">Montando a imagem…</small></div>` +
    `<label>Nota: <b id="bkStoryRatingLbl">${o.rating === null ? "—" : bkRatingLabel(o.rating)}</b> / 10</label>` +
    `<input id="bkStoryRating" type="range" min="0" max="10" step="0.5" value="${o.rating === null ? 8 : o.rating}">` +
    `<label class="as-check"><input type="checkbox" id="bkStoryNoRating" ${o.rating === null ? "checked" : ""}> Não mostrar nota</label>` +
    `<label>Resenha <small class="meta">(<span id="bkStoryCount">${o.review.length}</span>/700)</small></label>` +
    `<textarea id="bkStoryReview" rows="6" maxlength="700" placeholder="O que você achou? Quem deve ler? Qual a frase ou ideia que ficou?">${esc(o.review)}</textarea>` +
    `<label>Estilo</label><div class="st-chips">${BK_STORY_STYLES.map((s) => `<button type="button" class="small${s.id === o.style ? " primary" : ""}" data-on-click="bkStoryStyle('${s.id}')">${esc(s.name)}</button>`).join("")}</div>` +
    `<div class="actions"><button type="button" class="primary" data-on-click="bkStoryShare()">📸 Compartilhar no Story</button><button type="button" class="small" data-on-click="bkStorySave()">⬇ Salvar imagem</button><button type="button" class="small" data-on-click="bkStoryCaption()">📋 Copiar legenda</button></div>` +
    `<small class="meta">No iPhone ou Android, escolha «Instagram» (Stories) na tela de compartilhar. O app não posta sozinho: o Instagram só permite isso por apps autorizados por ele.</small></div>`;
  box.classList.remove("hidden");
  bkStoryPreview();
}
window.bkStoryOpen = (id) => {
  bkStoryId = id;
  bkStoryRender();
};
window.bkStoryClose = () => {
  bkStoryId = "";
  bkStoryRender();
};
window.bkStoryStyle = (s) => {
  const b = (data.books || []).find((x) => x.id === bkStoryId);
  if (!b || !BK_STORY_STYLES.some((x) => x.id === s)) return;
  b.storyStyle = s;
  save();
  bkStoryRender();
};
// Atualiza a prévia a cada tecla (sem redesenhar o formulário, para não perder o foco).
document.addEventListener("input", (e) => {
  const t = e.target;
  if (!t || !bkStoryId || !t.closest || !t.closest("#bkStory")) return;
  const b = (data.books || []).find((x) => x.id === bkStoryId);
  if (!b) return;
  if (t.id === "bkStoryReview") {
    b.review = t.value.slice(0, 700);
    const c = document.getElementById("bkStoryCount");
    if (c) c.textContent = b.review.length;
  } else if (t.id === "bkStoryRating" || t.id === "bkStoryNoRating") {
    const noR = document.getElementById("bkStoryNoRating").checked,
      v = Number(document.getElementById("bkStoryRating").value);
    b.rating = noR ? null : v;
    const l = document.getElementById("bkStoryRatingLbl");
    if (l) l.textContent = noR ? "—" : bkRatingLabel(v);
  } else return;
  clearTimeout(bkStoryTimer);
  bkStoryTimer = setTimeout(() => {
    save();
    bkStoryPreview();
  }, 250);
});
let bkStoryTimer = 0;
async function bkStoryBlob() {
  const b = (data.books || []).find((x) => x.id === bkStoryId);
  if (!b) return null;
  const cv = await bkStoryCanvas(b);
  try {
    const blob = await new Promise((r) => cv.toBlob(r, "image/png"));
    return blob ? { blob, b } : null;
  } catch {
    return null;
  }
}
window.bkStoryCaption = async () => {
  const b = (data.books || []).find((x) => x.id === bkStoryId);
  if (!b) return;
  const text = bkCaption(b);
  try {
    await navigator.clipboard.writeText(text);
    toast("Legenda copiada.", "ok");
  } catch {
    window.prompt("Copie a legenda:", text);
  }
};
window.bkStoryShare = async () => {
  const r = await bkStoryBlob();
  if (!r) return toast("Não foi possível gerar a imagem.");
  const file = new File(
    [r.blob],
    "resenha-" + (r.b.title || "livro").slice(0, 20).replace(/\W+/g, "-").toLowerCase() + ".png",
    {
      type: "image/png",
    },
  );
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: "Resenha · " + r.b.title, text: bkCaption(r.b) });
      return;
    }
  } catch (e) {
    if (e && e.name === "AbortError") return;
  }
  window.bkStorySave();
};
window.bkStorySave = async () => {
  const r = await bkStoryBlob();
  if (!r) return toast("Não foi possível gerar a imagem.");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(r.blob);
  a.download = "resenha-" + (r.b.title || "livro").slice(0, 20).replace(/\W+/g, "-").toLowerCase() + ".png";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast("Imagem salva. Agora é só postar no Story.", "ok");
};
