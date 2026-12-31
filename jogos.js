/* Games: diário de jogos com plataforma, horas, nota em meias estrelas, resenha, listas e Story.
   Dados em data.games = { items, lists }. Para amigos só vão os itens liberados em «Mostrar para amigos».
   Fila, pausados e abandonados nunca saem do aparelho. Servidor: docs/supabase/2026-12-30-jogos.sql. */
const GM_COVER_RE =
  /^https:\/\/media\.rawg\.io\/media\/(crop\/\d+\/\d+\/)?games\/[A-Za-z0-9_/.-]+\.(jpg|jpeg|png|webp)$/;
// Capa da Steam (importação): só o endereço de imagem da Steam, nunca enviada aos amigos.
const GM_STEAM_COVER_RE = /^https:\/\/cdn\.cloudflare\.steamstatic\.com\/steam\/apps\/\d{1,9}\/header\.jpg$/;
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
  return typeof u === "string" && u.length <= 240 && (GM_COVER_RE.test(u) || GM_STEAM_COVER_RE.test(u));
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
    steam: Number.isInteger(Number(x.steam)) && Number(x.steam) > 0 && Number(x.steam) < 1e10 ? Number(x.steam) : 0,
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
      if (i.cover && GM_COVER_RE.test(i.cover)) o.c = i.cover;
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

// Importação da Steam: o que fazer com cada jogo trazido (novo, já existente por ID ou por título).
function gmSteamPlan(items, games) {
  const list = (Array.isArray(items) ? items : []).map(gmNormalizeItem),
    norm = (t) =>
      String(t || "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ""),
    out = [];
  for (const g of Array.isArray(games) ? games : []) {
    if (!g || !Number.isInteger(g.appid) || !g.name) continue;
    const have = list.find((i) => i.steam === g.appid) || list.find((i) => !i.steam && norm(i.title) === norm(g.name));
    out.push({
      appid: g.appid,
      name: String(g.name).slice(0, 120),
      hours: Math.max(0, Math.round(Number(g.hours) || 0)),
      recent: Math.max(0, Math.round(Number(g.recent) || 0)),
      last: /^\d{4}-\d{2}-\d{2}$/.test(String(g.last || "")) ? g.last : "",
      cover: String(g.cover || ""),
      existing: have ? have.id : "",
      newHours: have ? g.hours > have.hours : false,
    });
  }
  return out;
}
// Aplica os jogos escolhidos: novos entram (jogando se jogou nas últimas semanas, fila se nunca jogou, senão pausado);
// os que já existem só ganham o ID da Steam e, se for maior, as horas. Nada é apagado.
function gmSteamApply(items, picked, todayStr, newId) {
  const out = (Array.isArray(items) ? items : []).map((i) => ({ ...i }));
  let added = 0,
    updated = 0;
  for (const g of picked) {
    const k = g.existing ? out.findIndex((i) => i.id === g.existing) : -1;
    if (k >= 0) {
      const cur = gmNormalizeItem(out[k]);
      out[k] = { ...out[k], steam: g.appid, hours: Math.max(cur.hours, g.hours), cover: cur.cover || g.cover };
      updated++;
    } else {
      out.push(
        gmNormalizeItem({
          id: newId(),
          title: g.name,
          platform: "PC",
          status: g.recent > 0 ? "playing" : g.hours > 0 ? "paused" : "queue",
          hours: g.hours,
          date: g.last || todayStr,
          cover: g.cover,
          steam: g.appid,
        }),
      );
      added++;
    }
  }
  return { items: out, added, updated };
}

// Importação por arquivo JSON (ex.: lista montada a partir de prints de outro app). Formato:
// { "jogos": [ { "titulo": "Hades", "status": "zerado", "plataforma": "PC", "ano": 2020, "nota": 4.5, "horas": 30,
//   "data": "2026-01-31", "listas": ["Roguelikes"] } ] }. Só «titulo» é obrigatório (status padrão: fila).
const GM_FILE_MAX = 600;
function gmNorm(t) {
  return String(t || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "");
}
function gmFileStatus(s) {
  const t = gmNorm(s);
  if (/^(zerado|zerei|beaten|done|finished|completed|completo)$/.test(t)) return "done";
  if (/^(platinado|platina|100|100pct|platinum|completionist|perfeito)$/.test(t)) return "platinum";
  if (/^(jogando|playing|emandamento)$/.test(t)) return "playing";
  if (/^(pausado|paused|onhold)$/.test(t)) return "paused";
  if (/^(abandonado|abandonei|dropped|abandoned)$/.test(t)) return "dropped";
  return "queue";
}
// Lê o arquivo e diz o que vai acontecer com cada jogo (novo ou já existente por título).
function gmFilePlan(items, raw) {
  const list = (Array.isArray(items) ? items : []).map(gmNormalizeItem),
    src = Array.isArray(raw) ? raw : raw && Array.isArray(raw.jogos) ? raw.jogos : null;
  if (!src) return null;
  const seen = new Set(),
    entries = [];
  let ignored = 0;
  for (const g of src.slice(0, GM_FILE_MAX)) {
    const o = g && typeof g === "object" ? g : {},
      title = String(o.titulo || o.title || o.nome || "")
        .replace(/[\u0000-\u001f]/g, " ")
        .trim()
        .slice(0, 120),
      key = gmNorm(title);
    if (!key || seen.has(key)) {
      ignored++;
      continue;
    }
    seen.add(key);
    const have = list.find((i) => gmNorm(i.title) === key),
      nota = Number(o.nota ?? o.rating),
      lists = (Array.isArray(o.listas) ? o.listas : o.listas ? [o.listas] : [])
        .map((n) =>
          String(n || "")
            .trim()
            .slice(0, 40),
        )
        .filter((n, k, a) => n && a.findIndex((m) => gmNorm(m) === gmNorm(n)) === k)
        .slice(0, 10);
    entries.push({
      title,
      status: gmFileStatus(o.status),
      platform: String(o.plataforma || o.platform || "")
        .trim()
        .slice(0, 30),
      year: Math.round(Number(o.ano ?? o.year)) || null,
      rating: Number.isFinite(nota) && nota > 0 ? Math.min(10, Math.round(nota * 2)) : 0,
      hours: Math.max(0, Math.round(Number(o.horas ?? o.hours) || 0)),
      date: /^\d{4}-\d{2}-\d{2}$/.test(String(o.data || o.date || "")) ? String(o.data || o.date) : "",
      lists,
      existing: have ? have.id : "",
    });
  }
  return { entries, ignored: ignored + Math.max(0, src.length - GM_FILE_MAX) };
}
// Aplica: jogos novos entram; os que já existem só ganham as listas pedidas (nada é sobrescrito nem apagado).
function gmFileApply(items, lists, entries, newId) {
  const outItems = (Array.isArray(items) ? items : []).map((i) => ({ ...i })),
    outLists = (Array.isArray(lists) ? lists : []).map((l) => ({ ...l })),
    ids = [];
  let added = 0,
    updated = 0,
    listsAdded = 0;
  const listId = (name) => {
    let l = outLists.find((x) => gmNorm(x.name) === gmNorm(name));
    if (!l && outLists.length < 30) {
      l = { id: newId(), name };
      outLists.push(l);
      listsAdded++;
    }
    return l ? l.id : "";
  };
  for (const e of entries) {
    const lid = e.lists.map(listId).filter(Boolean),
      k = e.existing ? outItems.findIndex((i) => i.id === e.existing) : -1;
    if (k >= 0) {
      const cur = Array.isArray(outItems[k].lists) ? outItems[k].lists : [],
        merged = [...new Set([...cur, ...lid])].slice(0, 20);
      if (merged.length > cur.length) {
        outItems[k] = { ...outItems[k], lists: merged };
        updated++;
      }
    } else {
      const id = newId();
      outItems.push(
        gmNormalizeItem({
          id,
          title: e.title,
          status: e.status,
          platform: e.platform,
          year: e.year,
          rating: e.rating,
          hours: e.hours,
          date: e.date,
          lists: lid,
        }),
      );
      ids.push(id);
      added++;
    }
  }
  return { items: outItems, lists: outLists, added, updated, listsAdded, newIds: ids };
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
  gmPushing = false,
  gmSteam = null, // painel de importação da Steam: { open, busy, msg, games, sel:Set, all }
  gmFile = null; // painel de importação por arquivo: { open, busy, msg, plan }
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
    `<div class="row" style="gap:6px"><button type="button" class="small" data-on-click="gmSteamToggle()">🎮 Importar da Steam</button><button type="button" class="small" data-on-click="gmFileToggle()">📥 Importar arquivo</button><button type="button" class="primary small" data-on-click="gmNew()">＋ Adicionar</button></div></div>`;
  if (gmSteam && gmSteam.open) html += gmSteamHtml();
  if (gmFile && gmFile.open) html += gmFileHtml();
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
  html += `<p class="meta gm-credit">Dados de jogos: <a href="https://rawg.io" target="_blank" rel="noopener noreferrer">RAWG</a> e <a href="https://store.steampowered.com" target="_blank" rel="noopener noreferrer">Steam</a></p>`;
  box.innerHTML = html;
  gmStoryRender();
}
function gmFileHtml() {
  const f = gmFile,
    p = f.plan,
    n = (s) => (p ? p.entries.filter((e) => !e.existing && s.includes(e.status)).length : 0),
    news = p ? p.entries.filter((e) => !e.existing).length : 0,
    have = p ? p.entries.length - news : 0,
    names = p ? [...new Set(p.entries.flatMap((e) => e.lists))] : [];
  return (
    `<div class="card"><h3>📥 Importar arquivo</h3>` +
    `<p class="meta">Escolha um arquivo <b>.json</b> com a sua lista de jogos (por exemplo, o que o Claude montou a partir dos prints de outro app). O Nexum busca capa e ano de cada jogo e mostra o resumo antes de salvar. Jogos que você já tem não são alterados: só entram nas listas pedidas.</p>` +
    `<label class="st-upload">📂 Escolher arquivo<input type="file" accept=".json,application/json" data-on-change="gmFileLoad(this)"></label>` +
    (f.msg ? `<p class="meta" role="status">${esc(f.msg)}</p>` : "") +
    (p
      ? `<p><b>${p.entries.length}</b> ${p.entries.length === 1 ? "jogo" : "jogos"} no arquivo: <b>${news}</b> novos (${n(["done"])} zerados, ${n(["platinum"])} a 100%, ${n(["playing"])} jogando, ${n(["queue"])} na fila, ${n(["paused", "dropped"])} pausados/abandonados) e ${have} que você já tem${p.ignored ? `. ${p.ignored} linhas ignoradas` : ""}.${names.length ? `<br>Listas: ${names.map((x) => esc(x)).join(", ")}` : ""}</p>` +
        `<details><summary>Ver os títulos</summary><div class="gm-steam-list">${p.entries.map((e) => `<div class="meta">${esc(e.title)} · ${esc(gmStatusLabel(e.status))}${e.existing ? " · já existe" : ""}</div>`).join("")}</div></details>` +
        `<div class="actions"><button type="button" class="primary small" data-on-click="gmFileImport()"${f.busy || !p.entries.length ? " disabled" : ""}>Importar ${news} ${news === 1 ? "jogo" : "jogos"}</button><button type="button" class="small" data-on-click="gmFileToggle()">Cancelar</button></div>`
      : "") +
    `</div>`
  );
}
function gmSteamHtml() {
  const st = gmSteam,
    saved = String(gmData().steam || "");
  let list = "";
  if (st.games) {
    const shown = st.games.filter((g) => st.all || g.recent > 0 || st.sel.has(g.appid));
    list =
      `<label class="as-check"><input type="checkbox" ${st.all ? "checked" : ""} data-on-change="gmSteamAll(this.checked)"> Mostrar a biblioteca inteira (${st.games.length} jogos)</label>` +
      (shown.length
        ? `<div class="gm-steam-list">${shown
            .map(
              (g) =>
                `<label class="as-check gm-steam-row"><input type="checkbox" ${st.sel.has(g.appid) ? "checked" : ""} data-on-change="gmSteamSel(${g.appid},this.checked)"> <span><b>${esc(g.name)}</b><small class="meta">${g.hours} h${g.recent ? " · " + g.recent + " h nas últimas semanas" : ""}${g.existing ? (g.newHours ? " · já está nos seus games (atualiza as horas)" : " · já está nos seus games") : ""}</small></span></label>`,
            )
            .join(
              "",
            )}</div><div class="actions"><button type="button" class="primary small" data-on-click="gmSteamImport()"${st.sel.size ? "" : " disabled"}>Importar ${st.sel.size} ${st.sel.size === 1 ? "jogo" : "jogos"}</button></div>`
        : `<p class="meta">Nenhum jogo jogado nas últimas semanas. Marque «Mostrar a biblioteca inteira» para escolher.</p>`);
  }
  return (
    `<div class="card"><h3>🎮 Importar da Steam</h3>` +
    `<p class="meta">Traz os jogos e as horas jogadas. Seu perfil precisa estar com «Detalhes dos jogos» público (Steam → Perfil → Editar perfil → Privacidade). O app guarda só o ID público do perfil, nunca senha.</p><p class="meta">O nome de usuário é o final do endereço do seu perfil: steamcommunity.com/id/<b>nome</b>. Se o endereço terminar em /profiles/ e 17 números, digite esses números.</p>` +
    `<label for="gmSteamId">Seu nome de usuário da Steam (ou o link do perfil)</label><div class="row" style="flex-wrap:wrap"><input id="gmSteamId" maxlength="200" autocomplete="off" placeholder="Ex.: diego" value="${esc(saved)}" style="flex:1;min-width:180px"><button type="button" class="small primary" data-on-click="gmSteamFetch()"${st.busy ? " disabled" : ""}>Buscar jogos</button></div>` +
    (st.msg ? `<p class="meta" role="status">${esc(st.msg)}</p>` : "") +
    list +
    `</div>`
  );
}
window.gmSteamToggle = () => {
  gmSteam =
    gmSteam && gmSteam.open
      ? { ...gmSteam, open: false }
      : { open: true, busy: false, msg: "", games: null, sel: new Set(), all: false };
  gmRender(true);
};
window.gmSteamAll = (on) => {
  if (gmSteam) gmSteam.all = on === true;
  gmRender(true);
};
window.gmSteamSel = (appid, on) => {
  if (!gmSteam || !gmSteam.sel) return;
  if (on) gmSteam.sel.add(Number(appid));
  else gmSteam.sel.delete(Number(appid));
  gmRender(true);
};
window.gmSteamFetch = async () => {
  const id = String(document.getElementById("gmSteamId")?.value || "").trim();
  if (!gmSteam || !id) return toast("Informe o seu perfil da Steam.");
  gmSteam.busy = true;
  gmSteam.msg = "Buscando…";
  gmSteam.games = null;
  gmRender(true);
  let msg = "";
  try {
    const r = await fnBody(await sb.functions.invoke("caverna-steam", { body: { id } }));
    if (!r) msg = "Não consegui buscar agora. Tente de novo em instantes.";
    else if (r.error === "not_configured") msg = "A importação da Steam ainda não está ativada.";
    else if (r.error === "bad_id") msg = "Não entendi esse perfil. Cole o link do perfil ou o ID de 17 números.";
    else if (r.error === "not_found") msg = "Não achei esse perfil na Steam.";
    else if (r.error === "private_or_empty")
      msg = "Não vi jogos nesse perfil. Deixe «Detalhes dos jogos» público na Steam e tente de novo.";
    else if (r.error || !Array.isArray(r.games)) msg = "Não consegui buscar agora. Tente de novo em instantes.";
    else {
      gmData().steam = id.slice(0, 200);
      save();
      gmSteam.games = gmSteamPlan(gmData().items, r.games);
      gmSteam.sel = new Set(gmSteam.games.filter((g) => g.recent > 0).map((g) => g.appid));
      msg = gmSteam.games.length ? "" : "Nenhum jogo encontrado nesse perfil.";
    }
  } catch {
    msg = "Sem conexão para buscar.";
  }
  gmSteam.busy = false;
  gmSteam.msg = msg;
  gmRender(true);
};
window.gmSteamImport = () => {
  if (!gmSteam || !gmSteam.games) return;
  const picked = gmSteam.games.filter((g) => gmSteam.sel.has(g.appid));
  if (!picked.length) return;
  const S = gmData(),
    res = gmSteamApply(S.items, picked, today(), uid);
  S.items = res.items;
  save();
  gmSteam = { open: false, busy: false, msg: "", games: null, sel: new Set(), all: false };
  gmRender(true);
  toast(
    `${res.added} ${res.added === 1 ? "jogo importado" : "jogos importados"}${res.updated ? ` e ${res.updated} atualizado(s)` : ""}.`,
    "ok",
  );
  gmPush(true);
};
window.gmFileToggle = () => {
  gmFile = gmFile && gmFile.open ? null : { open: true, busy: false, msg: "", plan: null };
  gmRender(true);
};
window.gmFileLoad = async (input) => {
  const file = input && input.files && input.files[0];
  if (!file || !gmFile) return;
  let msg = "",
    plan = null;
  try {
    if (file.size > 2e6) msg = "Arquivo grande demais.";
    else {
      plan = gmFilePlan(gmData().items, JSON.parse(await file.text()));
      if (!plan || !plan.entries.length) {
        plan = null;
        msg = "Não achei jogos nesse arquivo. Ele precisa ter a lista «jogos» com o «titulo» de cada um.";
      }
    }
  } catch {
    msg = "Não consegui ler esse arquivo. Ele precisa ser um .json válido.";
  }
  gmFile = { ...gmFile, plan, msg };
  gmRender(true);
};
// Busca a capa de cada jogo novo; só aceita o resultado cujo título é igual, para não trocar por outra edição.
async function gmFileCovers(ids) {
  const S = gmData();
  let done = 0,
    withCover = 0,
    stop = false;
  const work = async () => {
    while (ids.length && !stop) {
      const id = ids.shift(),
        k = S.items.findIndex((x) => x.id === id);
      if (k < 0) continue;
      try {
        const r = await fnBody(await sb.functions.invoke("caverna-game-search", { body: { q: S.items[k].title } }));
        if (r && r.error === "not_configured") stop = true;
        const hit =
          r &&
          Array.isArray(r.results) &&
          r.results.find((x) => x && gmCoverOk(x.cover) && gmNorm(x.title) === gmNorm(S.items[k].title));
        const j = S.items.findIndex((x) => x.id === id);
        if (hit && j >= 0) {
          const cur = gmNormalizeItem(S.items[j]);
          S.items[j] = {
            ...S.items[j],
            cover: hit.cover,
            year: cur.year || Number(hit.year) || null,
            platform: cur.platform || (GM_PLATFORMS.includes(hit.platform) ? hit.platform : ""),
            genres: cur.genres.length
              ? cur.genres
              : (Array.isArray(hit.genres) ? hit.genres : []).filter((g) => GM_GENRES.includes(g)).slice(0, 3),
          };
          withCover++;
        }
      } catch {
        stop = true;
      }
      done++;
      if (gmFile && done % 8 === 0) {
        gmFile.msg = `Buscando capas… ${done}`;
        gmRender(true);
      }
    }
  };
  await Promise.all([work(), work(), work()]);
  save();
  gmPush(true);
  return { done, withCover, stop };
}
window.gmFileImport = async () => {
  if (!gmFile || !gmFile.plan || gmFile.busy) return;
  const S = gmData(),
    res = gmFileApply(S.items, S.lists, gmFile.plan.entries, uid);
  S.items = res.items;
  S.lists = res.lists;
  save();
  gmFile = { open: true, busy: true, msg: "Importado. Buscando capas…", plan: null };
  gmRender(true);
  const cv = await gmFileCovers(res.newIds.slice());
  gmFile = null;
  gmRender(true);
  toast(
    `${res.added} ${res.added === 1 ? "jogo importado" : "jogos importados"}${res.updated ? `, ${res.updated} em listas` : ""}` +
      `${res.newIds.length ? `; ${cv.withCover} com capa` : ""}${cv.stop && res.newIds.length ? " (a busca de capas parou antes do fim)" : ""}.`,
    "ok",
  );
};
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
    const r = await fnBody(await sb.functions.invoke("caverna-game-search", { body: { q } }));
    if (!r || !Array.isArray(r.results)) {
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
function gmItemHtml(i) {
  return `<div class="tv-card">${gmCoverHtml(i)}<strong>${esc(i.title)}</strong><span class="meta">${i.status === "g" ? "Jogando" : i.status === "p" ? "100%" : "Zerado"}${i.hours ? " · " + i.hours + " h" : ""}${i.rating ? " · " + tvStars(i.rating) : ""}</span>${i.review ? `<span class="meta tv-rev">${esc(i.review)}</span>` : ""}</div>`;
}
// Perfil do amigo: jogando agora em destaque (ou o último zerado), depois zerados e 100%. Vem do mais recente ao mais antigo.
function gmSharedHtml(raw) {
  const list = gmSafeShared(raw);
  if (!list.length) return "";
  const now = list.filter((i) => i.status === "g"),
    done = list.filter((i) => i.status !== "g"),
    hero = now[0] || done[0],
    rest = now[0] ? done : done.slice(1);
  return fpMediaCard({
    icon: "🎮",
    title: "Jogos",
    hero: { label: now[0] ? "Jogando agora" : "Último jogo que zerei", html: gmItemHtml(hero) },
    rows: [
      { label: "Jogando também", items: now.slice(1).map(gmItemHtml) },
      { label: "Zerados e 100%", items: rest.slice(0, 8).map(gmItemHtml) },
    ],
    all: { label: "Ver todos os jogos", items: rest.slice(8).map(gmItemHtml) },
  });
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
