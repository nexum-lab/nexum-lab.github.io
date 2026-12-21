/* Games: diário de jogos com plataforma, horas, nota em meias estrelas, resenha, listas e Story.
   Dados em data.games = { items, lists }. Para amigos só vão os itens liberados em «Mostrar para amigos».
   Fila, pausados e abandonados nunca saem do aparelho. Servidor: docs/supabase/2026-12-30-jogos.sql. */
const GM_COVER_RE =
  /^https:\/\/media\.rawg\.io\/media\/(crop\/\d+\/\d+\/)?games\/[A-Za-z0-9_/.-]+\.(jpg|jpeg|png|webp)$/;
const GM_STATUS = [
  ["playing", "Jogando"],
  ["done", "Zerado"],
  ["platinum", "100% (platinado)"],
  ["queue", "Na fila"],
  ["paused", "Pausado"],
  ["dropped", "Abandonei"],
];
const GM_PLATFORMS = ["PC", "PS5", "PS4", "Xbox Series", "Xbox One", "Switch", "Celular", "Retrô", "Outra"];
const GM_GENRES = [
  "Ação",
  "Aventura",
  "RPG",
  "Tiro",
  "Estratégia",
  "Quebra-cabeça",
  "Plataforma",
  "Corrida",
  "Esportes",
  "Simulação",
  "Luta",
  "Arcade",
  "Indie",
  "Casual",
];
const GM_MAX_SHARED = 60;
function gmCoverOk(u) {
  return typeof u === "string" && u.length <= 240 && GM_COVER_RE.test(u);
}
function gmNormalizeItem(raw) {
  const x = raw && typeof raw === "object" ? raw : {},
    y = Math.round(Number(x.year)),
    h = Math.round(Number(x.hours));
  return {
    id: String(x.id || ""),
    title: String(x.title || "")
      .trim()
      .slice(0, 120),
    year: y >= 1950 && y <= 2100 ? y : null,
    cover: gmCoverOk(x.cover) ? x.cover : "",
    platform: String(x.platform || "")
      .trim()
      .slice(0, 30),
    status: GM_STATUS.some((s) => s[0] === x.status) ? x.status : "playing",
    hours: Number.isFinite(h) && h > 0 ? Math.min(99999, h) : 0,
    rating: Math.max(0, Math.min(10, Math.round(Number(x.rating) || 0))),
    review: String(x.review || "").slice(0, 280),
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(x.date || "")) ? String(x.date) : "",
    genres: (Array.isArray(x.genres) ? x.genres : [])
      .filter((g, k, a) => GM_GENRES.includes(g) && a.indexOf(g) === k)
      .slice(0, 3),
    replay: x.replay === true,
    lists: Array.isArray(x.lists) ? x.lists.filter((l) => typeof l === "string").slice(0, 20) : [],
  };
}
// Lista enxuta para o servidor: só jogando, zerado e 100%. Resenha só com gamereviews.
function gmPayload(items, share) {
  const sh = share || {};
  if (sh.games !== true) return [];
  const code = { playing: "g", done: "d", platinum: "p" };
  return (Array.isArray(items) ? items : [])
    .map(gmNormalizeItem)
    .filter((i) => i.title && code[i.status])
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")))
    .slice(0, GM_MAX_SHARED)
    .map((i) => {
      const o = { t: i.title, s: code[i.status] };
      if (i.year) o.y = i.year;
      if (i.platform) o.l = i.platform;
      if (i.rating) o.r = i.rating;
      if (i.cover) o.c = i.cover;
      if (i.hours) o.h = i.hours;
      if (i.date) o.d = i.date;
      if (sh.gamereviews === true && i.review.trim()) o.v = i.review.trim();
      return o;
    });
}
// Itens vindos do servidor (amigo): só forma segura.
function gmSafeShared(raw) {
  return (Array.isArray(raw) ? raw : [])
    .filter((b) => b && typeof b === "object" && b.t && ["g", "d", "p"].includes(b.s))
    .map((b) => ({
      title: String(b.t).slice(0, 120),
      year: Number.isFinite(Number(b.y)) ? Number(b.y) : null,
      platform: String(b.l || "").slice(0, 30),
      rating: Math.max(0, Math.min(10, Math.round(Number(b.r) || 0))),
      cover: gmCoverOk(b.c) ? b.c : "",
      hours: Math.max(0, Math.round(Number(b.h) || 0)),
      status: b.s,
      review: b.v ? String(b.v).slice(0, 280) : "",
    }));
}
// Resumo do ano: zerados, horas e jogo mais bem avaliado.
function gmYearSummary(items, year) {
  const list = (Array.isArray(items) ? items : [])
      .map(gmNormalizeItem)
      .filter((i) => i.title && (i.status === "done" || i.status === "platinum") && i.date.startsWith(String(year))),
    top = list.filter((i) => i.rating).sort((a, b) => b.rating - a.rating || b.hours - a.hours)[0] || null;
  return { finished: list.length, hours: list.reduce((n, i) => n + i.hours, 0), top: top ? top.title : "" };
}
function gmCaption(i) {
  const it = gmNormalizeItem(i),
    stars = tvStars(it.rating);
  return (
    `🎮 ${it.title}${it.year ? " (" + it.year + ")" : ""}${it.platform ? " · " + it.platform : ""}` +
    (it.hours ? `\n${it.hours} h jogadas` : "") +
    (stars ? `\n${stars}` : "") +
    (it.review.trim() ? `\n\n${it.review.trim()}` : "") +
    `\n\n#NexumLab #games #gamer`
  );
}

/* ---------- estado e tela ---------- */
let gmTab = "p", // p jogando | z zerados | q fila | a todos | l listas
  gmDraft = null,
  gmSearchRes = null,
  gmSearchMsg = "",
  gmStoryId = "",
  gmStoryStyle = "roxo",
  gmLastPush = 0,
  gmLastKey = "",
  gmPushing = false;
function gmData() {
  if (!data.games || typeof data.games !== "object") data.games = { items: [], lists: [] };
  if (!Array.isArray(data.games.items)) data.games.items = [];
  if (!Array.isArray(data.games.lists)) data.games.lists = [];
  return data.games;
}
function gmCoverHtml(i) {
  const letter = esc((i.title || "?").trim().charAt(0).toUpperCase() || "?");
  let hue = 0;
  for (const ch of i.title || "") hue = (hue * 31 + ch.charCodeAt(0)) % 360;
  const img = gmCoverOk(i.cover)
    ? `<img src="${esc(i.cover)}" alt="Capa de ${esc(i.title)}" loading="lazy" referrerpolicy="no-referrer">`
    : "";
  return `<div class="tv-poster gm-cover" style="--bh:${hue}">${img}<span class="tv-ph" aria-hidden="true">${letter}</span></div>`;
}
function gmStatusLabel(s) {
  return (GM_STATUS.find((x) => x[0] === s) || ["", ""])[1];
}
function gmCardHtml(raw) {
  const i = gmNormalizeItem(raw);
  return (
    `<button type="button" class="tv-card" data-on-click="gmEdit('${esc(i.id)}')">${gmCoverHtml(i)}` +
    `<strong>${esc(i.title)}</strong><span class="meta">${esc(i.platform)}${i.hours ? (i.platform ? " · " : "") + i.hours + " h" : ""}${i.rating ? " · " + tvStars(i.rating) : ""}</span></button>`
  );
}
function gmSearchHtml() {
  return (
    `<label for="gmSearchQ">Buscar pelo título (com capa)</label><div class="row" style="flex-wrap:wrap"><input id="gmSearchQ" maxlength="80" placeholder="Ex.: Elden Ring" style="flex:1;min-width:180px"><button type="button" class="small primary" data-on-click="gmSearch()">Buscar</button></div>` +
    (gmSearchMsg ? `<p class="meta" role="status">${esc(gmSearchMsg)}</p>` : "") +
    (gmSearchRes && gmSearchRes.length
      ? `<div class="tv-grid">${gmSearchRes
          .map(
            (r, k) =>
              `<button type="button" class="tv-card" data-on-click="gmPick(${k})">${gmCoverHtml({ title: r.title, cover: r.cover })}<strong>${esc(r.title)}</strong><span class="meta">${r.year || ""}</span></button>`,
          )
          .join("")}</div>`
      : "")
  );
}
function gmFormHtml() {
  const d = gmDraft,
    lists = gmData().lists,
    stars = [["0", "Sem nota"]].concat(
      Array.from({ length: 10 }, (_, k) => [String(k + 1), tvStars(k + 1) + " (" + (k + 1) / 2 + ")"]),
    ),
    plats = GM_PLATFORMS.includes(d.platform) || !d.platform ? GM_PLATFORMS : GM_PLATFORMS.concat([d.platform]);
  return (
    `<div class="card tv-form"><h3>${d.id ? "Editar" : "Adicionar"} jogo</h3>` +
    gmSearchHtml() +
    `<label for="gmTitle">Título</label><input id="gmTitle" maxlength="120" value="${esc(d.title)}">` +
    `<div class="formgrid"><div><label for="gmYear">Ano</label><input id="gmYear" type="number" min="1950" max="2100" value="${d.year || ""}"></div>` +
    `<div><label for="gmPlatform">Plataforma</label><select id="gmPlatform"><option value="">—</option>${plats.map((p) => `<option${d.platform === p ? " selected" : ""}>${esc(p)}</option>`).join("")}</select></div></div>` +
    `<label for="gmGenre">Gênero principal <small class="meta">(usado só no seu recap)</small></label><select id="gmGenre"><option value="">—</option>${GM_GENRES.map((x) => `<option${(d.genres || [])[0] === x ? " selected" : ""}>${esc(x)}</option>`).join("")}</select>` +
    `<label for="gmStatus">Situação</label><select id="gmStatus">${GM_STATUS.map(([v, l]) => `<option value="${v}"${d.status === v ? " selected" : ""}>${l}</option>`).join("")}</select>` +
    `<div class="formgrid"><div><label for="gmHours">Horas jogadas</label><input id="gmHours" type="number" min="0" max="99999" value="${d.hours || ""}"></div>` +
    `<div><label for="gmDate">Quando zerou / jogou por último</label><input id="gmDate" type="date" value="${esc(d.date)}"></div></div>` +
    `<label for="gmRating">Nota</label><select id="gmRating">${stars.map(([v, l]) => `<option value="${v}"${String(d.rating) === v ? " selected" : ""}>${l}</option>`).join("")}</select>` +
    `<label for="gmReview">Resenha <small class="meta">(até 280 caracteres, opcional)</small></label><textarea id="gmReview" rows="3" maxlength="280">${esc(d.review)}</textarea>` +
    `<label class="as-check"><input type="checkbox" id="gmReplay" ${d.replay ? "checked" : ""}> Foi uma rejogada</label>` +
    (lists.length
      ? `<label>Listas</label><div class="st-chips">${lists.map((l) => `<label class="as-check"><input type="checkbox" data-gmlist="${esc(l.id)}" ${d.lists.includes(l.id) ? "checked" : ""}> ${esc(l.name)}</label>`).join("")}</div>`
      : "") +
    `<div class="actions" style="margin-top:10px"><button type="button" class="primary" data-on-click="gmSave()">Salvar</button><button type="button" class="small" data-on-click="gmCancel()">Cancelar</button>` +
    (d.id
      ? `<button type="button" class="small" data-on-click="gmStoryOpen('${esc(d.id)}')">📸 Story</button><button type="button" class="small danger" data-on-click="gmDelete('${esc(d.id)}')">Excluir</button>`
      : "") +
    `</div><small class="meta">Se não achar na busca, digite o título à mão: o cartão usa a inicial.</small></div>`
  );
}
function gmRender(force) {
  const box = document.getElementById("gmRoot");
  if (!box) return;
  const a = document.activeElement;
  if (!force && a && box.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
  const S = gmData(),
    items = S.items.map(gmNormalizeItem).filter((i) => i.title),
    tabs = [
      ["p", "🎮 Jogando"],
      ["z", "🏁 Zerados"],
      ["q", "⭐ Fila"],
      ["a", "📚 Todos"],
      ["l", "📋 Listas"],
    ],
    sum = gmYearSummary(items, new Date().getFullYear());
  let html =
    `<div class="card gm-sum"><strong>${new Date().getFullYear()}</strong> · ${sum.finished} ${sum.finished === 1 ? "jogo zerado" : "jogos zerados"} · ${sum.hours} h jogadas${sum.top ? " · melhor nota: " + esc(sum.top) : ""}${sum.finished ? ` <button type="button" class="small primary" data-on-click="rjOpen()">🎁 Meu recap</button>` : ""}</div>` +
    `<div class="row" style="justify-content:space-between;align-items:center;flex-wrap:wrap"><div class="st-chips">${tabs.map(([k, l]) => `<button type="button" class="small${gmTab === k ? " primary" : ""}" data-on-click="gmTabSet('${k}')">${l}</button>`).join("")}</div>` +
    `<button type="button" class="primary small" data-on-click="gmNew()">＋ Adicionar</button></div>`;
  if (gmDraft) html += gmFormHtml();
  if (gmTab === "l") {
    html +=
      `<div class="card"><h3>Listas</h3><div class="row" style="flex-wrap:wrap"><input id="gmListName" maxlength="40" placeholder="Ex.: Para zerar em 2027" style="flex:1;min-width:180px"><button type="button" class="small primary" data-on-click="gmListAdd()">Criar lista</button></div>` +
      (S.lists.length
        ? S.lists
            .map((l) => {
              const its = items.filter((i) => i.lists.includes(l.id));
              return `<div class="listitem"><div class="row" style="justify-content:space-between;align-items:center"><strong>${esc(l.name)}</strong><button type="button" class="small danger" data-on-click="gmListDelete('${esc(l.id)}')">Apagar lista</button></div>${lsToggleHtml("games", l)}${its.length ? `<div class="tv-grid">${its.map(gmCardHtml).join("")}</div>` : '<p class="meta">Lista vazia. Abra um jogo e marque esta lista.</p>'}</div>`;
            })
            .join("")
        : '<p class="meta">Crie listas como «Para zerar em 2027». Cada lista só aparece para amigos se você ligar «Mostrar para amigos».</p>') +
      `</div>`;
  } else {
    const shown = items.filter((i) =>
      gmTab === "p"
        ? i.status === "playing"
        : gmTab === "z"
          ? i.status === "done" || i.status === "platinum"
          : gmTab === "q"
            ? i.status === "queue"
            : true,
    );
    html += shown.length
      ? `<div class="tv-grid">${shown
          .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")))
          .map(gmCardHtml)
          .join("")}</div>`
      : `<div class="card"><h3>${gmTab === "q" ? "Fila vazia" : gmTab === "z" ? "Nenhum jogo zerado ainda" : "Seus games"}</h3><p class="meta">${gmTab === "q" ? "Guarde aqui o que você quer jogar depois." : "Registre o que você joga: plataforma, horas, nota de 0,5 a 5 estrelas e uma resenha curta."}</p><button type="button" class="primary small" data-on-click="gmNew()">＋ Adicionar o primeiro</button></div>`;
  }
  html += `<p class="meta gm-credit">Dados de jogos: <a href="https://rawg.io" target="_blank" rel="noopener noreferrer">RAWG</a></p>`;
  box.innerHTML = html;
  gmStoryRender();
}
window.gmTabSet = (k) => {
  if (["p", "z", "q", "a", "l"].includes(k)) gmTab = k;
  gmRender(true);
};
window.gmNew = () => {
  gmDraft = gmNormalizeItem({ status: gmTab === "q" ? "queue" : "playing", date: today() });
  gmRender(true);
};
window.gmEdit = (id) => {
  const i = gmData().items.find((x) => x.id === id);
  if (!i) return;
  gmDraft = gmNormalizeItem(i);
  gmRender(true);
  document.getElementById("gmRoot")?.querySelector(".tv-form")?.scrollIntoView({ block: "nearest" });
};
window.gmCancel = () => {
  gmDraft = null;
  gmSearchRes = null;
  gmSearchMsg = "";
  gmRender(true);
};
function gmReadForm() {
  const g = (id) => document.getElementById(id);
  if (!gmDraft || !g("gmTitle")) return;
  gmDraft.title = g("gmTitle").value;
  gmDraft.year = Number(g("gmYear").value) || null;
  gmDraft.platform = g("gmPlatform").value;
  gmDraft.status = g("gmStatus").value;
  gmDraft.hours = Number(g("gmHours").value) || 0;
  gmDraft.date = g("gmDate").value;
  gmDraft.rating = Number(g("gmRating").value) || 0;
  gmDraft.review = g("gmReview").value;
  const gv = g("gmGenre").value;
  if (gv !== ((gmDraft.genres || [])[0] || "")) gmDraft.genres = gv ? [gv] : [];
  gmDraft.replay = g("gmReplay").checked;
  gmDraft.lists = [...document.querySelectorAll("[data-gmlist]")].filter((c) => c.checked).map((c) => c.dataset.gmlist);
}
window.gmSearch = async () => {
  const q = String(document.getElementById("gmSearchQ")?.value || "").trim();
  if (q.length < 2) return toast("Digite pelo menos 2 letras do título.");
  gmReadForm();
  gmSearchRes = null;
  gmSearchMsg = "Buscando…";
  gmRender(true);
  let msg = "";
  try {
    const { data: r, error } = await sb.functions.invoke("caverna-game-search", { body: { q } });
    if (error || !r || !Array.isArray(r.results)) {
      msg =
        r && r.error === "not_configured"
          ? "A busca ainda não está ativada. Digite o título à mão."
          : "Não consegui buscar agora. Digite o título à mão ou tente de novo.";
    } else {
      gmSearchRes = r.results
        .filter((x) => x && x.title)
        .map((x) => ({
          title: String(x.title).slice(0, 120),
          year: Number(x.year) || null,
          cover: gmCoverOk(x.cover) ? x.cover : "",
          platform: String(x.platform || "").slice(0, 30),
          genres: Array.isArray(x.genres) ? x.genres.filter((n) => GM_GENRES.includes(n)).slice(0, 3) : [],
        }));
      msg = gmSearchRes.length ? "" : "Nada encontrado. Digite o título à mão.";
    }
  } catch {
    msg = "Sem conexão para buscar. Digite o título à mão.";
  }
  gmSearchMsg = msg;
  gmRender(true);
};
window.gmPick = (k) => {
  const r = gmSearchRes && gmSearchRes[Number(k)];
  if (!r || !gmDraft) return;
  gmReadForm();
  gmDraft.title = r.title;
  gmDraft.year = r.year;
  gmDraft.cover = r.cover;
  gmDraft.genres = r.genres || [];
  if (r.platform && !gmDraft.platform) gmDraft.platform = GM_PLATFORMS.includes(r.platform) ? r.platform : "";
  gmSearchRes = null;
  gmSearchMsg = "";
  gmRender(true);
};
window.gmSave = () => {
  gmReadForm();
  const it = gmNormalizeItem(gmDraft);
  if (!it.title) return toast("Escreva o título.");
  const S = gmData(),
    id = it.id || uid(),
    out = { ...it, id },
    k = S.items.findIndex((x) => x.id === id);
  if (k >= 0) S.items[k] = out;
  else S.items.push(out);
  gmDraft = null;
  gmSearchRes = null;
  gmSearchMsg = "";
  save();
  gmRender(true);
  toast("Salvo.", "ok");
  gmPush(true);
};
window.gmDelete = async (id) => {
  if (!(await askConfirm("Excluir este jogo dos seus games?", { ok: "Excluir", danger: true }))) return;
  const S = gmData();
  S.items = S.items.filter((x) => x.id !== id);
  gmDraft = null;
  save();
  gmRender(true);
  gmPush(true);
};
window.gmListAdd = () => {
  const el = document.getElementById("gmListName"),
    name = String((el && el.value) || "")
      .trim()
      .slice(0, 40);
  if (!name) return toast("Dê um nome para a lista.");
  const S = gmData();
  if (S.lists.length >= 30) return toast("Limite de 30 listas.");
  S.lists.push({ id: uid(), name });
  save();
  gmRender(true);
};
window.gmListDelete = async (id) => {
  if (!(await askConfirm("Apagar esta lista? Os jogos continuam nos games.", { ok: "Apagar", danger: true }))) return;
  const S = gmData();
  S.lists = S.lists.filter((l) => l.id !== id);
  S.items.forEach((i) => {
    if (Array.isArray(i.lists)) i.lists = i.lists.filter((x) => x !== id);
  });
  save();
  if (typeof lsPush === "function") lsPush(true);
  gmRender(true);
};

/* ---------- compartilhar com amigos ---------- */
async function gmPush(force) {
  if (!sb || !currentUser || gmPushing) return;
  if (!force && Date.now() - gmLastPush < 3600000) return;
  gmPushing = true;
  try {
    if (pfStatus === "idle") await pfLoad();
    if (typeof pfProfile === "undefined" || !pfProfile || pfProfile.share.games !== true) return;
    const list = gmPayload(gmData().items, pfProfile.share),
      key = JSON.stringify(list);
    if (!force && key === gmLastKey) return;
    const { error } = await sb.rpc("caverna_games_put", { items: list });
    if (!error) {
      gmLastPush = Date.now();
      gmLastKey = key;
    }
  } catch {
    /* sem rede: tenta na próxima abertura */
  } finally {
    gmPushing = false;
  }
}
async function gmAfterProfileSave() {
  if (!sb || !currentUser || typeof pfProfile === "undefined" || !pfProfile) return;
  try {
    if (pfProfile.share.games !== true || pfProfile.visible === false) {
      await sb.rpc("caverna_games_clear");
      gmLastKey = "";
    } else await gmPush(true);
  } catch {
    /* ignora */
  }
}
// Grade dos jogos de um amigo (perfil dele).
function gmSharedHtml(raw) {
  const list = gmSafeShared(raw);
  if (!list.length) return "";
  return `<div class="card"><h3>🎮 Jogos</h3><div class="tv-grid">${list
    .map(
      (i) =>
        `<div class="tv-card">${gmCoverHtml(i)}<strong>${esc(i.title)}</strong><span class="meta">${i.status === "g" ? "Jogando" : i.status === "p" ? "100%" : "Zerado"}${i.hours ? " · " + i.hours + " h" : ""}${i.rating ? " · " + tvStars(i.rating) : ""}</span>${i.review ? `<span class="meta tv-rev">${esc(i.review)}</span>` : ""}</div>`,
    )
    .join("")}</div></div>`;
}

/* ---------- Story do Instagram ---------- */
function gmStoryItem() {
  const i = gmStoryId && gmData().items.find((x) => x.id === gmStoryId);
  return i ? gmNormalizeItem(i) : null;
}
async function gmStoryCanvas(i) {
  const cover = await bkLoadCover(i.cover);
  return bkDrawStory(
    {
      title: i.title,
      author: [i.platform, i.hours ? i.hours + " h" : "", i.year || ""].filter(Boolean).join(" · "),
      cover: i.cover,
      rating: i.rating || null,
      review: i.review,
      storyStyle: gmStoryStyle,
      storyLabel:
        i.status === "playing" ? "JOGANDO AGORA" : i.status === "platinum" ? "PLATINEI UM JOGO" : "ZEREI UM JOGO",
      storyMax: 5,
    },
    cover,
  );
}
async function gmStoryRender() {
  const box = document.getElementById("gmStory");
  if (!box) return;
  const i = gmStoryItem();
  if (!i) {
    box.classList.add("hidden");
    box.innerHTML = "";
    return;
  }
  box.innerHTML =
    `<div class="bk-notes-card"><div class="pv-card-head"><h3>Story · ${esc(i.title)}</h3><button type="button" class="small" data-on-click="gmStoryClose()">✕ Fechar</button></div>` +
    `<div id="gmStoryPrev" class="bk-story-prev"><small class="meta">Montando a imagem…</small></div>` +
    `<label>Estilo</label><div class="st-chips">${BK_STORY_STYLES.map((s) => `<button type="button" class="small${s.id === gmStoryStyle ? " primary" : ""}" data-on-click="gmStoryStyleSet('${s.id}')">${esc(s.name)}</button>`).join("")}</div>` +
    `<div class="actions"><button type="button" class="primary" data-on-click="gmStoryShare()">📸 Compartilhar no Story</button><button type="button" class="small" data-on-click="gmStorySave()">⬇ Salvar imagem</button><button type="button" class="small" data-on-click="gmStoryCaption()">📋 Copiar legenda</button></div>` +
    `<small class="meta">No iPhone ou Android, escolha «Instagram» (Stories) na tela de compartilhar. O app não posta sozinho: o Instagram só permite isso por apps autorizados por ele.</small></div>`;
  box.classList.remove("hidden");
  const cv = await gmStoryCanvas(i),
    host = document.getElementById("gmStoryPrev");
  if (host) {
    cv.className = "bk-story-cv";
    host.innerHTML = "";
    host.appendChild(cv);
  }
}
async function gmStoryBlob() {
  const i = gmStoryItem();
  if (!i) return null;
  const cv = await gmStoryCanvas(i);
  try {
    const blob = await new Promise((r) => cv.toBlob(r, "image/png"));
    return blob ? { blob, i } : null;
  } catch {
    return null;
  }
}
const gmFileName = (i) => "jogo-" + (i.title || "titulo").slice(0, 20).replace(/\W+/g, "-").toLowerCase() + ".png";
window.gmStoryOpen = (id) => {
  gmStoryId = id;
  gmStoryRender();
};
window.gmStoryClose = () => {
  gmStoryId = "";
  gmStoryRender();
};
window.gmStoryStyleSet = (s) => {
  if (!BK_STORY_STYLES.some((x) => x.id === s)) return;
  gmStoryStyle = s;
  gmStoryRender();
};
window.gmStoryCaption = async () => {
  const i = gmStoryItem();
  if (!i) return;
  const text = gmCaption(i);
  try {
    await navigator.clipboard.writeText(text);
    toast("Legenda copiada.", "ok");
  } catch {
    window.prompt("Copie a legenda:", text);
  }
};
window.gmStoryShare = async () => {
  const r = await gmStoryBlob();
  if (!r) return toast("Não foi possível gerar a imagem.");
  const file = new File([r.blob], gmFileName(r.i), { type: "image/png" });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: r.i.title, text: gmCaption(r.i) });
      return;
    }
  } catch (e) {
    if (e && e.name === "AbortError") return;
  }
  window.gmStorySave();
};
window.gmStorySave = async () => {
  const r = await gmStoryBlob();
  if (!r) return toast("Não foi possível gerar a imagem.");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(r.blob);
  a.download = gmFileName(r.i);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast("Imagem salva. Agora é só postar no Story.", "ok");
};
