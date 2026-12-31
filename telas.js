/* Filmes e séries (diário estilo Letterboxd): nota em meias estrelas, resenha curta, listas e Story.
   Dados em data.screens = { items, lists }. Para amigos só vão os itens liberados em «Mostrar para amigos».
   Servidor: docs/supabase/2026-12-29-telas.sql. «Quero ver» e abandonados nunca saem do aparelho. */
const TV_POSTER_RE = /^https:\/\/image\.tmdb\.org\/t\/p\/(w\d{2,3}|original)\/[A-Za-z0-9_.-]+\.(jpg|png)$/;
const TV_STATUS = {
  m: [
    ["seen", "Já vi"],
    ["want", "Quero ver"],
  ],
  s: [
    ["watching", "Assistindo"],
    ["seen", "Concluída"],
    ["dropped", "Abandonei"],
    ["want", "Quero ver"],
  ],
};
const TV_MAX_SHARED = 60;
function tvPosterOk(u) {
  return typeof u === "string" && u.length <= 200 && TV_POSTER_RE.test(u);
}
// Nota guardada de 0 (sem nota) a 10 = de 0,5 a 5 estrelas.
function tvStars(r) {
  const n = Math.max(0, Math.min(10, Math.round(Number(r) || 0)));
  if (!n) return "";
  return "★".repeat(Math.floor(n / 2)) + (n % 2 ? "½" : "");
}
function tvNormalizeItem(raw) {
  const x = raw && typeof raw === "object" ? raw : {},
    type = x.type === "s" ? "s" : "m",
    st = TV_STATUS[type].some((s) => s[0] === x.status) ? x.status : type === "s" ? "watching" : "seen",
    y = Math.round(Number(x.year));
  return {
    id: String(x.id || ""),
    type,
    title: String(x.title || "")
      .trim()
      .slice(0, 120),
    year: y >= 1880 && y <= 2100 ? y : null,
    poster: tvPosterOk(x.poster) ? x.poster : "",
    rating: Math.max(0, Math.min(10, Math.round(Number(x.rating) || 0))),
    review: String(x.review || "").slice(0, 280),
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(x.date || "")) ? String(x.date) : "",
    season: Math.max(0, Math.min(99, Math.round(Number(x.season) || 0))),
    rewatch: x.rewatch === true,
    status: st,
    lists: Array.isArray(x.lists) ? x.lists.filter((l) => typeof l === "string").slice(0, 20) : [],
  };
}
// Lista enxuta para o servidor: só o que o dono liberou. Sem «quero ver» nem abandonados. Resenha só com screenreviews.
function tvPayload(items, share) {
  const sh = share || {};
  if (sh.screens !== true) return [];
  return (Array.isArray(items) ? items : [])
    .map(tvNormalizeItem)
    .filter((i) => i.title && (i.status === "seen" || (i.type === "s" && i.status === "watching")))
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")))
    .slice(0, TV_MAX_SHARED)
    .map((i) => {
      const o = { t: i.title, k: i.type, s: i.status === "seen" ? "s" : "g" };
      if (i.year) o.y = i.year;
      if (i.rating) o.r = i.rating;
      if (i.poster) o.p = i.poster;
      if (i.date) o.d = i.date;
      if (sh.screenreviews === true && i.review.trim()) o.v = i.review.trim();
      return o;
    });
}
// Itens vindos do servidor (amigo): só forma segura.
function tvSafeShared(raw) {
  return (Array.isArray(raw) ? raw : [])
    .filter((b) => b && typeof b === "object" && b.t && (b.k === "m" || b.k === "s"))
    .map((b) => ({
      title: String(b.t).slice(0, 120),
      year: Number.isFinite(Number(b.y)) ? Number(b.y) : null,
      type: b.k,
      rating: Math.max(0, Math.min(10, Math.round(Number(b.r) || 0))),
      poster: tvPosterOk(b.p) ? b.p : "",
      watching: b.s === "g",
      review: b.v ? String(b.v).slice(0, 280) : "",
    }));
}
function tvCaption(i) {
  const it = tvNormalizeItem(i),
    stars = tvStars(it.rating);
  return (
    `${it.type === "s" ? "📺" : "🎬"} ${it.title}${it.year ? " (" + it.year + ")" : ""}` +
    (stars ? `\n${stars}` : "") +
    (it.review.trim() ? `\n\n${it.review.trim()}` : "") +
    `\n\n#NexumLab #${it.type === "s" ? "series" : "filmes"}`
  );
}

/* ---------- estado e tela ---------- */
let tvSearchRes = null, // null | [] | resultados da busca
  tvSearchMsg = "",
  tvTab = "m", // m filmes | s séries | q quero ver | l listas
  tvDraft = null, // item em edição (ou novo)
  tvStoryId = "",
  tvStoryStyle = "roxo",
  tvLastPush = 0,
  tvLastKey = "",
  tvPushing = false;
function tvData() {
  if (!data.screens || typeof data.screens !== "object") data.screens = { items: [], lists: [] };
  if (!Array.isArray(data.screens.items)) data.screens.items = [];
  if (!Array.isArray(data.screens.lists)) data.screens.lists = [];
  return data.screens;
}
function tvPosterHtml(i, cls) {
  const letter = esc((i.title || "?").trim().charAt(0).toUpperCase() || "?");
  let hue = 0;
  for (const ch of i.title || "") hue = (hue * 31 + ch.charCodeAt(0)) % 360;
  const img = tvPosterOk(i.poster)
    ? `<img src="${esc(i.poster)}" alt="Pôster de ${esc(i.title)}" loading="lazy" referrerpolicy="no-referrer">`
    : "";
  return `<div class="tv-poster ${cls || ""}" style="--bh:${hue}">${img}<span class="tv-ph" aria-hidden="true">${letter}</span></div>`;
}
function tvCardHtml(raw) {
  const i = tvNormalizeItem(raw);
  return (
    `<button type="button" class="tv-card" data-on-click="tvEdit('${esc(i.id)}')">${tvPosterHtml(i)}` +
    `<strong>${esc(i.title)}</strong><span class="meta">${i.year || ""}${i.rating ? " · " + tvStars(i.rating) : ""}</span></button>`
  );
}
function tvSearchHtml() {
  return (
    `<label for="tvSearchQ">Buscar pelo título (com pôster)</label><div class="row" style="flex-wrap:wrap"><input id="tvSearchQ" maxlength="80" placeholder="Ex.: Duna" style="flex:1;min-width:180px"><button type="button" class="small primary" data-on-click="tvSearch()">Buscar</button></div>` +
    (tvSearchMsg ? `<p class="meta" role="status">${esc(tvSearchMsg)}</p>` : "") +
    (tvSearchRes && tvSearchRes.length
      ? `<div class="tv-grid">${tvSearchRes
          .map(
            (r, k) =>
              `<button type="button" class="tv-card" data-on-click="tvPick(${k})">${tvPosterHtml({ title: r.title, poster: r.poster })}<strong>${esc(r.title)}</strong><span class="meta">${r.year || ""}</span></button>`,
          )
          .join("")}</div>`
      : "")
  );
}
function tvFormHtml() {
  const d = tvDraft,
    lists = tvData().lists;
  const stars = [["0", "Sem nota"]].concat(
    Array.from({ length: 10 }, (_, k) => [String(k + 1), tvStars(k + 1) + " (" + (k + 1) / 2 + ")"]),
  );
  return (
    `<div class="card tv-form"><h3>${d.id ? "Editar" : "Adicionar"}</h3>` +
    `<label for="tvType">Tipo</label><select id="tvType" data-on-change="tvTypeChange(this.value)"><option value="m"${d.type === "m" ? " selected" : ""}>Filme</option><option value="s"${d.type === "s" ? " selected" : ""}>Série</option></select>` +
    tvSearchHtml() +
    `<label for="tvTitle">Título</label><input id="tvTitle" maxlength="120" value="${esc(d.title)}">` +
    `<div class="formgrid"><div><label for="tvYear">Ano</label><input id="tvYear" type="number" min="1880" max="2100" value="${d.year || ""}"></div>` +
    `<div><label for="tvDate">Quando viu</label><input id="tvDate" type="date" value="${esc(d.date)}"></div></div>` +
    `<label for="tvStatus">Situação</label><select id="tvStatus">${TV_STATUS[d.type].map(([v, l]) => `<option value="${v}"${d.status === v ? " selected" : ""}>${l}</option>`).join("")}</select>` +
    (d.type === "s"
      ? `<label for="tvSeason">Temporada atual</label><input id="tvSeason" type="number" min="0" max="99" value="${d.season || ""}">`
      : "") +
    `<label for="tvRating">Nota</label><select id="tvRating">${stars.map(([v, l]) => `<option value="${v}"${String(d.rating) === v ? " selected" : ""}>${l}</option>`).join("")}</select>` +
    `<label for="tvReview">Resenha <small class="meta">(até 280 caracteres, opcional)</small></label><textarea id="tvReview" rows="3" maxlength="280">${esc(d.review)}</textarea>` +
    `<label class="as-check"><input type="checkbox" id="tvRewatch" ${d.rewatch ? "checked" : ""}> Foi uma revisão</label>` +
    (lists.length
      ? `<label>Listas</label><div class="st-chips">${lists.map((l) => `<label class="as-check"><input type="checkbox" data-tvlist="${esc(l.id)}" ${d.lists.includes(l.id) ? "checked" : ""}> ${esc(l.name)}</label>`).join("")}</div>`
      : "") +
    `<div class="actions" style="margin-top:10px"><button type="button" class="primary" data-on-click="tvSave()">Salvar</button><button type="button" class="small" data-on-click="tvCancel()">Cancelar</button>` +
    (d.id
      ? `<button type="button" class="small" data-on-click="tvStoryOpen('${esc(d.id)}')">📸 Story</button><button type="button" class="small danger" data-on-click="tvDelete('${esc(d.id)}')">Excluir</button>`
      : "") +
    `</div><small class="meta">Se não achar na busca, digite o título à mão: o cartão usa a inicial.</small></div>`
  );
}
function tvRender(force) {
  const box = document.getElementById("tvRoot");
  if (!box) return;
  const a = document.activeElement;
  if (!force && a && box.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
  const S = tvData(),
    items = S.items.map(tvNormalizeItem).filter((i) => i.title);
  const tabs = [
    ["m", "🎬 Filmes"],
    ["s", "📺 Séries"],
    ["q", "⭐ Quero ver"],
    ["l", "📋 Listas"],
  ];
  let html =
    `<div class="row" style="justify-content:space-between;align-items:center;flex-wrap:wrap"><div class="st-chips">${tabs.map(([k, l]) => `<button type="button" class="small${tvTab === k ? " primary" : ""}" data-on-click="tvTabSet('${k}')">${l}</button>`).join("")}</div>` +
    `<button type="button" class="primary small" data-on-click="tvNew()">＋ Adicionar</button></div>`;
  if (tvDraft) html += tvFormHtml();
  if (tvTab === "l") {
    html +=
      `<div class="card"><h3>Listas</h3><div class="row" style="flex-wrap:wrap"><input id="tvListName" maxlength="40" placeholder="Ex.: Melhores de 2026" style="flex:1;min-width:180px"><button type="button" class="small primary" data-on-click="tvListAdd()">Criar lista</button></div>` +
      (S.lists.length
        ? S.lists
            .map((l) => {
              const its = items.filter((i) => i.lists.includes(l.id));
              return `<div class="listitem"><div class="row" style="justify-content:space-between;align-items:center"><strong>${esc(l.name)}</strong><button type="button" class="small danger" data-on-click="tvListDelete('${esc(l.id)}')">Apagar lista</button></div>${lsToggleHtml("screens", l)}${its.length ? `<div class="tv-grid">${its.map(tvCardHtml).join("")}</div>` : '<p class="meta">Lista vazia. Abra um filme ou série e marque esta lista.</p>'}</div>`;
            })
            .join("")
        : '<p class="meta">Crie listas como «Maratonar no fim de semana». Cada lista só aparece para amigos se você ligar «Mostrar para amigos».</p>') +
      `</div>`;
  } else {
    const shown =
      tvTab === "q"
        ? items.filter((i) => i.status === "want")
        : items.filter((i) => i.type === tvTab && i.status !== "want");
    html += shown.length
      ? `<div class="tv-grid">${shown
          .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")))
          .map(tvCardHtml)
          .join("")}</div>`
      : `<div class="card"><h3>${tvTab === "q" ? "Nada na fila ainda" : tvTab === "s" ? "Suas séries" : "Seus filmes"}</h3><p class="meta">${tvTab === "q" ? "Guarde aqui o que você quer ver depois." : "Registre o que você assistiu, dê uma nota de 0,5 a 5 estrelas e escreva uma resenha curta, como no Letterboxd."}</p><button type="button" class="primary small" data-on-click="tvNew()">＋ Adicionar o primeiro</button></div>`;
  }
  box.innerHTML = html;
  tvStoryRender();
}
window.tvSearch = async () => {
  const q = String(document.getElementById("tvSearchQ")?.value || "").trim();
  if (q.length < 2) return toast("Digite pelo menos 2 letras do título.");
  tvReadForm();
  tvSearchRes = null;
  tvSearchMsg = "Buscando…";
  tvRender(true);
  let msg = "";
  try {
    const r = await fnBody(
      await sb.functions.invoke("caverna-media-search", { body: { q, type: tvDraft ? tvDraft.type : "m" } }),
    );
    if (!r || !Array.isArray(r.results)) {
      msg =
        r && r.error === "not_configured"
          ? "A busca ainda não está ativada. Digite o título à mão."
          : "Não consegui buscar agora. Digite o título à mão ou tente de novo.";
    } else {
      tvSearchRes = r.results
        .filter((x) => x && x.title)
        .map((x) => ({
          title: String(x.title).slice(0, 120),
          year: Number(x.year) || null,
          poster: tvPosterOk(x.poster) ? x.poster : "",
        }));
      msg = tvSearchRes.length ? "" : "Nada encontrado. Digite o título à mão.";
    }
  } catch {
    msg = "Sem conexão para buscar. Digite o título à mão.";
  }
  tvSearchMsg = msg;
  tvRender(true);
};
window.tvPick = (k) => {
  const r = tvSearchRes && tvSearchRes[Number(k)];
  if (!r || !tvDraft) return;
  tvReadForm();
  tvDraft.title = r.title;
  tvDraft.year = r.year;
  tvDraft.poster = r.poster;
  tvSearchRes = null;
  tvSearchMsg = "";
  tvRender(true);
};
window.tvTabSet = (k) => {
  if (["m", "s", "q", "l"].includes(k)) tvTab = k;
  tvRender();
};
window.tvNew = () => {
  tvDraft = tvNormalizeItem({ type: tvTab === "s" ? "s" : "m", date: today() });
  tvRender();
};
window.tvEdit = (id) => {
  const i = tvData().items.find((x) => x.id === id);
  if (!i) return;
  tvDraft = tvNormalizeItem(i);
  tvRender();
  document.getElementById("tvRoot")?.querySelector(".tv-form")?.scrollIntoView({ block: "nearest" });
};
window.tvCancel = () => {
  tvDraft = null;
  tvSearchRes = null;
  tvSearchMsg = "";
  tvRender();
};
window.tvTypeChange = (v) => {
  tvReadForm();
  tvDraft.type = v === "s" ? "s" : "m";
  tvDraft.status = TV_STATUS[tvDraft.type][0][0];
  tvRender();
};
function tvReadForm() {
  const g = (id) => document.getElementById(id);
  if (!tvDraft || !g("tvTitle")) return;
  tvDraft.title = g("tvTitle").value;
  tvDraft.year = Number(g("tvYear").value) || null;
  tvDraft.date = g("tvDate").value;
  tvDraft.status = g("tvStatus").value;
  tvDraft.rating = Number(g("tvRating").value) || 0;
  tvDraft.review = g("tvReview").value;
  tvDraft.rewatch = g("tvRewatch").checked;
  if (g("tvSeason")) tvDraft.season = Number(g("tvSeason").value) || 0;
  tvDraft.lists = [...document.querySelectorAll("[data-tvlist]")].filter((c) => c.checked).map((c) => c.dataset.tvlist);
}
window.tvSave = () => {
  tvReadForm();
  const it = tvNormalizeItem(tvDraft);
  if (!it.title) return toast("Escreva o título.");
  const S = tvData(),
    id = it.id || uid(),
    out = { ...it, id },
    k = S.items.findIndex((x) => x.id === id);
  if (k >= 0) S.items[k] = out;
  else S.items.push(out);
  tvDraft = null;
  tvSearchRes = null;
  tvSearchMsg = "";
  save();
  tvRender();
  toast("Salvo.", "ok");
  tvPush(true);
};
window.tvDelete = async (id) => {
  if (!(await askConfirm("Excluir este item do seu diário?", { ok: "Excluir", danger: true }))) return;
  const S = tvData();
  S.items = S.items.filter((x) => x.id !== id);
  tvDraft = null;
  save();
  tvRender();
  tvPush(true);
};
window.tvListAdd = () => {
  const el = document.getElementById("tvListName"),
    name = String((el && el.value) || "")
      .trim()
      .slice(0, 40);
  if (!name) return toast("Dê um nome para a lista.");
  const S = tvData();
  if (S.lists.length >= 30) return toast("Limite de 30 listas.");
  S.lists.push({ id: uid(), name });
  save();
  tvRender();
};
window.tvListDelete = async (id) => {
  if (!(await askConfirm("Apagar esta lista? Os filmes e séries continuam no diário.", { ok: "Apagar", danger: true })))
    return;
  const S = tvData();
  S.lists = S.lists.filter((l) => l.id !== id);
  S.items.forEach((i) => {
    if (Array.isArray(i.lists)) i.lists = i.lists.filter((x) => x !== id);
  });
  save();
  if (typeof lsPush === "function") lsPush(true);
  tvRender();
};

/* ---------- compartilhar com amigos ---------- */
async function tvPush(force) {
  if (!sb || !currentUser || tvPushing) return;
  if (!force && Date.now() - tvLastPush < 3600000) return;
  tvPushing = true;
  try {
    if (pfStatus === "idle") await pfLoad();
    if (typeof pfProfile === "undefined" || !pfProfile || pfProfile.share.screens !== true) return;
    const list = tvPayload(tvData().items, pfProfile.share),
      key = JSON.stringify(list);
    if (!force && key === tvLastKey) return;
    const { error } = await sb.rpc("caverna_screens_put", { items: list });
    if (!error) {
      tvLastPush = Date.now();
      tvLastKey = key;
    }
  } catch {
    /* sem rede: tenta na próxima abertura */
  } finally {
    tvPushing = false;
  }
}
async function tvAfterProfileSave() {
  if (!sb || !currentUser || typeof pfProfile === "undefined" || !pfProfile) return;
  try {
    if (pfProfile.share.screens !== true || pfProfile.visible === false) {
      await sb.rpc("caverna_screens_clear");
      tvLastKey = "";
    } else await tvPush(true);
  } catch {
    /* ignora */
  }
}
// Grade dos itens de um amigo (perfil dele).
function tvItemHtml(i) {
  return `<div class="tv-card">${tvPosterHtml(i)}<strong>${esc(i.title)}</strong><span class="meta">${i.watching ? "Assistindo" : i.year || ""}${i.rating ? " · " + tvStars(i.rating) : ""}</span>${i.review ? `<span class="meta tv-rev">${esc(i.review)}</span>` : ""}</div>`;
}
// Perfil do amigo: filmes (último que assistiu em destaque) e séries (assistindo agora em destaque), um cartão cada.
// A lista chega do servidor da mais recente para a mais antiga.
function tvSharedHtml(raw) {
  const list = tvSafeShared(raw),
    movies = list.filter((i) => i.type === "m"),
    series = list.filter((i) => i.type === "s"),
    now = series.filter((i) => i.watching),
    seen = series.filter((i) => !i.watching),
    heroS = now[0] || seen[0] || null,
    restSeen = now[0] ? seen : seen.slice(1);
  let html = "";
  if (movies.length)
    html += fpMediaCard({
      icon: "🎬",
      title: "Filmes",
      hero: { label: "Último filme que assisti", html: tvItemHtml(movies[0]) },
      rows: [{ label: "Vistos recentemente", items: movies.slice(1, 9).map(tvItemHtml) }],
      all: { label: "Ver todos os filmes", items: movies.slice(9).map(tvItemHtml) },
    });
  if (series.length)
    html += fpMediaCard({
      icon: "📺",
      title: "Séries",
      hero: { label: now[0] ? "Assistindo agora" : "Última série que assisti", html: tvItemHtml(heroS) },
      rows: [
        { label: "Assistindo também", items: now.slice(1).map(tvItemHtml) },
        { label: "Já assisti", items: restSeen.slice(0, 8).map(tvItemHtml) },
      ],
      all: { label: "Ver todas as séries", items: restSeen.slice(8).map(tvItemHtml) },
    });
  return html;
}

/* ---------- Story do Instagram (imagem 9:16 pronta para compartilhar) ---------- */
function tvStoryItem() {
  const i = tvStoryId && tvData().items.find((x) => x.id === tvStoryId);
  return i ? tvNormalizeItem(i) : null;
}
async function tvStoryCanvas(i) {
  const cover = await bkLoadCover(i.poster);
  return bkDrawStory(
    {
      title: i.title,
      author: (i.type === "s" ? "Série" : "Filme") + (i.year ? " · " + i.year : ""),
      rating: i.rating || null,
      review: i.review,
      storyStyle: tvStoryStyle,
      storyLabel: i.type === "s" ? "ASSISTI UMA SÉRIE" : "ASSISTI UM FILME",
      storyMax: 5,
    },
    cover,
  );
}
async function tvStoryRender() {
  const box = document.getElementById("tvStory");
  if (!box) return;
  const i = tvStoryItem();
  if (!i) {
    box.classList.add("hidden");
    box.innerHTML = "";
    return;
  }
  box.innerHTML =
    `<div class="bk-notes-card"><div class="pv-card-head"><h3>Story · ${esc(i.title)}</h3><button type="button" class="small" data-on-click="tvStoryClose()">✕ Fechar</button></div>` +
    `<div id="tvStoryPrev" class="bk-story-prev"><small class="meta">Montando a imagem…</small></div>` +
    `<label>Estilo</label><div class="st-chips">${BK_STORY_STYLES.map((s) => `<button type="button" class="small${s.id === tvStoryStyle ? " primary" : ""}" data-on-click="tvStoryStyleSet('${s.id}')">${esc(s.name)}</button>`).join("")}</div>` +
    `<div class="actions"><button type="button" class="primary" data-on-click="tvStoryShare()">📸 Compartilhar no Story</button><button type="button" class="small" data-on-click="tvStorySave()">⬇ Salvar imagem</button><button type="button" class="small" data-on-click="tvStoryCaption()">📋 Copiar legenda</button></div>` +
    `<small class="meta">No iPhone ou Android, escolha «Instagram» (Stories) na tela de compartilhar. O app não posta sozinho: o Instagram só permite isso por apps autorizados por ele.</small></div>`;
  box.classList.remove("hidden");
  const cv = await tvStoryCanvas(i),
    host = document.getElementById("tvStoryPrev");
  if (host) {
    cv.className = "bk-story-cv";
    host.innerHTML = "";
    host.appendChild(cv);
  }
}
async function tvStoryBlob() {
  const i = tvStoryItem();
  if (!i) return null;
  const cv = await tvStoryCanvas(i);
  try {
    const blob = await new Promise((r) => cv.toBlob(r, "image/png"));
    return blob ? { blob, i } : null;
  } catch {
    return null;
  }
}
const tvFileName = (i) =>
  (i.type === "s" ? "serie-" : "filme-") +
  (i.title || "titulo").slice(0, 20).replace(/\W+/g, "-").toLowerCase() +
  ".png";
window.tvStoryOpen = (id) => {
  tvStoryId = id;
  tvStoryRender();
};
window.tvStoryClose = () => {
  tvStoryId = "";
  tvStoryRender();
};
window.tvStoryStyleSet = (s) => {
  if (!BK_STORY_STYLES.some((x) => x.id === s)) return;
  tvStoryStyle = s;
  tvStoryRender();
};
window.tvStoryCaption = async () => {
  const i = tvStoryItem();
  if (!i) return;
  const text = tvCaption(i);
  try {
    await navigator.clipboard.writeText(text);
    toast("Legenda copiada.", "ok");
  } catch {
    window.prompt("Copie a legenda:", text);
  }
};
window.tvStoryShare = async () => {
  const r = await tvStoryBlob();
  if (!r) return toast("Não foi possível gerar a imagem.");
  const file = new File([r.blob], tvFileName(r.i), { type: "image/png" });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: r.i.title, text: tvCaption(r.i) });
      return;
    }
  } catch (e) {
    if (e && e.name === "AbortError") return;
  }
  window.tvStorySave();
};
window.tvStorySave = async () => {
  const r = await tvStoryBlob();
  if (!r) return toast("Não foi possível gerar a imagem.");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(r.blob);
  a.download = tvFileName(r.i);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast("Imagem salva. Agora é só postar no Story.", "ok");
};
