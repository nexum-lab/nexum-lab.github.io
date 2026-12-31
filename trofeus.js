/* Troféus: nível e troféus da PlayStation (leitura não oficial, código NPSSO colado a cada importação e nunca guardado)
   e conquistas da Steam (API oficial). Dados em data.trophies. Nada daqui é compartilhado com amigos. */
const TR_TIERS = [
  ["p", "🏆", "Platina"],
  ["g", "🥇", "Ouro"],
  ["s", "🥈", "Prata"],
  ["b", "🥉", "Bronze"],
];
function trNum(v, max = 99999) {
  return Math.max(0, Math.min(max, Math.round(Number(v) || 0)));
}
function trTiers(t) {
  return { b: trNum(t && t.b), s: trNum(t && t.s), g: trNum(t && t.g), p: trNum(t && t.p) };
}
function trSum(t) {
  return t.b + t.s + t.g + t.p;
}
// Um jogo da lista: PlayStation (com troféus por tipo) ou Steam (só contagem de conquistas).
function trNormalizeGame(raw) {
  const x = raw && typeof raw === "object" ? raw : {},
    p = x.p === "steam" ? "steam" : "psn",
    def = trTiers(x.def),
    got = trTiers(x.got),
    total = p === "psn" ? trSum(def) : trNum(x.total),
    earned = p === "psn" ? trSum(got) : Math.min(trNum(x.earned), trNum(x.total)),
    pct = total ? Math.min(100, Math.round((earned / total) * 100)) : trNum(x.pct, 100);
  return {
    k: String(x.k || "").slice(0, 60),
    p,
    title: String(x.title || "")
      .trim()
      .slice(0, 120),
    def,
    got,
    total,
    earned,
    pct: p === "psn" && !total ? trNum(x.pct, 100) : pct,
    last: /^\d{4}-\d{2}-\d{2}$/.test(String(x.last || "")) ? x.last : "",
    plat: p === "psn" ? got.p > 0 : pct === 100 && total > 0,
    ...(Array.isArray(x.man) && p === "steam"
      ? {
          man: x.man
            .map((v) => String(v).slice(0, 80))
            .filter(Boolean)
            .slice(0, 300),
        }
      : {}),
    cover:
      typeof x.cover === "string" &&
      /^https:\/\/cdn\.cloudflare\.steamstatic\.com\/steam\/apps\/\d{1,9}\/header\.jpg$/.test(x.cover)
        ? x.cover
        : "",
  };
}
function trNormalize(raw) {
  const x = raw && typeof raw === "object" ? raw : {},
    ps = x.psn && typeof x.psn === "object" ? x.psn : null;
  return {
    psn: ps
      ? {
          level: trNum(ps.level, 999),
          progress: trNum(ps.progress, 100),
          tier: trNum(ps.tier, 20),
          earned: trTiers(ps.earned),
          at: /^\d{4}-\d{2}-\d{2}$/.test(String(ps.at || "")) ? ps.at : "",
        }
      : null,
    steamAt: /^\d{4}-\d{2}-\d{2}$/.test(String(x.steamAt || "")) ? x.steamAt : "",
    games: (Array.isArray(x.games) ? x.games : [])
      .map(trNormalizeGame)
      .filter((g) => g.k && g.title)
      .slice(0, 600),
  };
}
// Resposta da função caverna-psn: substitui todos os jogos da PlayStation (a Sony é a fonte) e mantém os da Steam.
function trMergePsn(cur, res, todayStr) {
  const base = trNormalize(cur),
    s = (res && res.summary) || {},
    games = (Array.isArray(res && res.titles) ? res.titles : []).map((t) =>
      trNormalizeGame({
        k: "psn:" + t.id,
        p: "psn",
        title: t.name,
        def: t.def,
        got: t.earned,
        pct: t.progress,
        last: t.last,
      }),
    );
  return {
    ...base,
    psn: {
      level: trNum(s.level, 999),
      progress: trNum(s.progress, 100),
      tier: trNum(s.tier, 20),
      earned: trTiers(s.earned),
      at: todayStr,
    },
    games: base.games.filter((g) => g.p !== "psn").concat(games.filter((g) => g.k && g.title)),
  };
}
// Conquistas da Steam: atualiza só os jogos devolvidos; `info` traz nome e capa por appid.
function trMergeSteam(cur, achievements, info, todayStr) {
  const base = trNormalize(cur),
    byKey = new Map(base.games.map((g) => [g.k, g]));
  for (const a of Array.isArray(achievements) ? achievements : []) {
    const i = (info && info[a.appid]) || {};
    if (!a || !Number.isInteger(a.appid) || !a.total || !i.name) continue;
    byKey.set(
      "steam:" + a.appid,
      trNormalizeGame({
        k: "steam:" + a.appid,
        p: "steam",
        title: i.name,
        total: a.total,
        earned: a.earned,
        last: a.last,
        cover: i.cover,
      }),
    );
  }
  return { ...base, steamAt: todayStr, games: [...byKey.values()] };
}
function trStats(games) {
  const list = (Array.isArray(games) ? games : []).map(trNormalizeGame),
    psn = list.filter((g) => g.p === "psn"),
    st = list.filter((g) => g.p === "steam");
  return {
    psnGames: psn.length,
    psnPlat: psn.filter((g) => g.plat).length,
    psnComplete: psn.filter((g) => g.pct === 100).length,
    steamGames: st.length,
    steamAch: st.reduce((n, g) => n + g.earned, 0),
    steamComplete: st.filter((g) => g.pct === 100).length,
    steamAvg: st.length ? Math.round(st.reduce((n, g) => n + g.pct, 0) / st.length) : 0,
  };
}
function trSort(list, tab) {
  return list
    .filter((g) => tab === "all" || g.p === tab)
    .sort((a, b) => String(b.last).localeCompare(String(a.last)) || b.pct - a.pct || a.title.localeCompare(b.title));
}

/* ---------- tela ---------- */
let trUi = { tab: "all", psnOpen: false, busy: "", msg: "", man: null };
function trData() {
  data.trophies = trNormalize(data.trophies);
  return data.trophies;
}
function trGameHtml(g) {
  const tiers =
    g.p === "psn"
      ? ` · ${TR_TIERS.filter(([k]) => g.def[k])
          .map(([k, ic]) => `${ic} ${g.got[k]}/${g.def[k]}`)
          .join(" ")}`
      : "";
  return (
    `<div class="tr-game${g.plat ? " tr-plat" : ""}"><div class="row" style="justify-content:space-between;align-items:center;gap:8px">` +
    `<strong>${esc(g.title)}</strong><span class="tr-badge">${g.p === "psn" ? "PlayStation" : "Steam"}${g.man ? " · à mão" : ""}${g.plat ? (g.p === "psn" ? " · 🏆 Platina" : " · ✅ 100%") : ""}</span></div>` +
    `<div class="tr-bar" role="progressbar" aria-valuenow="${g.pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${g.pct}%"></i></div>` +
    `<span class="meta">${g.earned}/${g.total || "?"} · ${g.pct}%${tiers}${g.last ? " · " + g.last.split("-").reverse().join("/") : ""}</span>${g.man ? `<div class="actions"><button type="button" class="small" data-on-click="trManOpen('${esc(g.k.slice(6))}')">Editar conquistas</button></div>` : ""}</div>`
  );
}
function trRender() {
  const box = document.getElementById("trRoot");
  if (!box) return;
  const a = document.activeElement;
  if (a && box.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
  const T = trData(),
    st = trStats(T.games),
    busy = !!trUi.busy;
  const psnCard = T.psn
    ? `<div class="card"><h3>PlayStation</h3><div class="tr-level"><b>Nível ${T.psn.level}</b><span class="meta">${T.psn.progress}% para o próximo nível</span></div>` +
      `<div class="tr-bar"><i style="width:${T.psn.progress}%"></i></div>` +
      `<div class="tr-tiers">${TR_TIERS.map(([k, ic, n]) => `<span title="${n}">${ic} <b>${T.psn.earned[k]}</b></span>`).join("")}</div>` +
      `<span class="meta">${st.psnGames} jogos · ${st.psnPlat} platinas · ${st.psnComplete} completos${T.psn.at ? " · lido em " + T.psn.at.split("-").reverse().join("/") : ""}</span></div>`
    : `<div class="card"><h3>PlayStation</h3><p class="meta">Importe seus troféus para ver o nível, os totais e o progresso de cada jogo.</p></div>`;
  const steamCard = T.steamAt
    ? `<div class="card"><h3>Steam</h3><div class="tr-tiers"><span>🎮 <b>${st.steamGames}</b> jogos</span><span>🏅 <b>${st.steamAch}</b> conquistas</span><span>✅ <b>${st.steamComplete}</b> a 100%</span></div><span class="meta">Média de ${st.steamAvg}% · atualizado em ${T.steamAt.split("-").reverse().join("/")}</span></div>`
    : `<div class="card"><h3>Steam</h3><p class="meta">Atualize para trazer as conquistas dos seus jogos mais jogados. Use o mesmo perfil da importação em Games.</p></div>`;
  const tabs = [
    ["all", "Todos"],
    ["psn", "PlayStation"],
    ["steam", "Steam"],
  ];
  const list = trSort(T.games, trUi.tab);
  let html =
    `<div class="row" style="gap:6px;flex-wrap:wrap"><button type="button" class="small primary" data-on-click="trPsnToggle()">🎮 Importar do PlayStation</button>` +
    `<button type="button" class="small" data-on-click="trSteamRefresh()"${busy ? " disabled" : ""}>🔄 Atualizar Steam</button>` +
    `<button type="button" class="small" data-on-click="trManOpen()">✍️ Marcar conquistas à mão</button></div>` +
    (trUi.msg ? `<p class="meta" role="status">${esc(trUi.msg)}</p>` : "");
  if (trUi.psnOpen)
    html +=
      `<div class="card"><h3>Importar do PlayStation</h3>` +
      `<p class="meta"><b>Leitura não oficial.</b> A Sony não oferece uma API pública: o Nexum usa o mesmo acesso do aplicativo da PlayStation, que pode parar de funcionar a qualquer momento e talvez não seja permitido pelos termos da Sony. Se preferir, não use.</p>` +
      `<p class="meta"><b>O código NPSSO é como uma senha da sua conta PSN.</b> Ele passa pelo nosso servidor só nesta importação, não é guardado em lugar nenhum e você precisa colar um novo a cada vez. Nunca envie esse código a ninguém.</p>` +
      `<ol class="meta"><li>Entre na sua conta em playstation.com, neste mesmo navegador.</li><li>Na mesma aba, abra <a href="https://ca.account.sony.com/api/v1/ssocookie" target="_blank" rel="noopener noreferrer">ca.account.sony.com/api/v1/ssocookie</a>.</li><li>Copie o código de 64 letras e números que aparece ao lado de «npsso» e cole abaixo.</li></ol>` +
      `<label for="trNpsso">Código NPSSO</label><input id="trNpsso" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="400" placeholder="64 letras e números">` +
      `<div class="actions"><button type="button" class="primary small" data-on-click="trPsnImport()"${busy ? " disabled" : ""}>Importar troféus</button><button type="button" class="small" data-on-click="trPsnToggle()">Cancelar</button></div></div>`;
  html += trManHtml();
  html += `<div class="tr-top">${psnCard}${steamCard}</div>`;
  html += `<div class="st-chips" style="margin:10px 0">${tabs.map(([k, l]) => `<button type="button" class="small${trUi.tab === k ? " primary" : ""}" data-on-click="trTab('${k}')">${l}</button>`).join("")}</div>`;
  html += list.length
    ? `<div class="tr-list">${list.map(trGameHtml).join("")}</div>`
    : `<div class="card"><h3>Nenhum troféu ainda</h3><p class="meta">Importe do PlayStation ou atualize a Steam para começar.</p></div>`;
  box.innerHTML = html;
}
/* ---------- marcar conquistas à mão (jogos que a Steam não devolve pela conta) ---------- */
// Aceita o número do jogo ou o link da loja (store.steampowered.com/app/1569580/...).
function trParseAppid(raw) {
  const s = String(raw || "").trim(),
    m = /\/app\/(\d{1,9})(?:[/?#]|$)/.exec(s) || /^(\d{1,9})$/.exec(s);
  return m ? Number(m[1]) : 0;
}
function trManHtml() {
  const m = trUi.man;
  if (!m) return "";
  if (!m.list)
    return (
      `<div class="card"><h3>Marcar conquistas à mão</h3>` +
      `<p class="meta">Para jogos que a Steam não devolve pela sua conta. Cole o <b>link da loja</b> do jogo (ou só o número dele) e marque as conquistas que você já tem.</p>` +
      `<label for="trManId">Link ou número do jogo</label><input id="trManId" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="200" placeholder="Ex.: store.steampowered.com/app/1569580">` +
      `<div class="actions"><button type="button" class="primary small" data-on-click="trManOpen()"${trUi.busy ? " disabled" : ""}>Buscar conquistas</button><button type="button" class="small" data-on-click="trManCancel()">Cancelar</button></div></div>`
    );
  return (
    `<div class="card"><h3>${esc(m.name)}</h3>` +
    `<p class="meta"><span id="trManCount">${m.got.size}</span> de ${m.list.length} conquistas marcadas</p>` +
    `<div class="tr-ach-list">${m.list
      .map(
        (a, i) =>
          `<label class="tr-ach"><input type="checkbox" data-on-change="trManTick(${i}, this.checked)"${m.got.has(a.id) ? " checked" : ""}><span><b>${esc(a.title)}</b>${a.desc ? `<span class="meta">${esc(a.desc)}</span>` : a.hidden ? `<span class="meta">Conquista oculta</span>` : ""}</span></label>`,
      )
      .join("")}</div>` +
    `<div class="actions"><button type="button" class="primary small" data-on-click="trManSave()">Salvar</button><button type="button" class="small" data-on-click="trManCancel()">Cancelar</button></div></div>`
  );
}
window.trManOpen = async (idArg) => {
  const el = document.getElementById("trManId"),
    appid = trParseAppid(idArg || (el && el.value));
  if (!idArg && !el) {
    trUi.man = { appid: 0, name: "", list: null, got: new Set() };
    trUi.msg = "";
    return trRender();
  }
  if (!appid) return toast("Não entendi o link. Use o endereço da página do jogo na loja da Steam.");
  trUi.busy = "man";
  trUi.msg = "Buscando as conquistas do jogo…";
  trRender();
  let msg = "";
  try {
    const r = await fnBody(await sb.functions.invoke("caverna-steam", { body: { action: "schema", appid } }));
    if (!r) msg = "Não consegui buscar agora. Tente de novo em instantes.";
    else if (r.error === "not_configured") msg = "A leitura da Steam ainda não está ativada.";
    else if (r.error === "no_achievements") msg = "Esse jogo não tem conquistas na Steam.";
    else if (r.error || !Array.isArray(r.achievements)) msg = "Não consegui buscar agora. Tente de novo em instantes.";
    else {
      const cur = trData().games.find((g) => g.k === "steam:" + appid);
      trUi.man = {
        appid,
        name: (cur && cur.title) || r.name || "Jogo " + appid,
        list: r.achievements,
        got: new Set(cur && cur.man ? cur.man : []),
      };
      msg = "";
    }
  } catch {
    msg = "Sem conexão para buscar.";
  }
  trUi.busy = "";
  trUi.msg = msg;
  trRender();
};
window.trManTick = (i, on) => {
  const m = trUi.man,
    a = m && m.list && m.list[Number(i)];
  if (!a) return;
  if (on) m.got.add(a.id);
  else m.got.delete(a.id);
  const c = document.getElementById("trManCount");
  if (c) c.textContent = String(m.got.size);
};
window.trManCancel = () => {
  trUi.man = null;
  trUi.msg = "";
  trRender();
};
window.trManSave = () => {
  const m = trUi.man;
  if (!m || !m.list) return;
  const T = trData(),
    ids = m.list.map((a) => a.id).filter((id) => m.got.has(id)),
    old = T.games.find((g) => g.k === "steam:" + m.appid),
    game = trNormalizeGame({
      k: "steam:" + m.appid,
      p: "steam",
      title: m.name,
      total: m.list.length,
      earned: ids.length,
      man: ids,
      last: !old || ids.length > old.earned ? today() : old.last,
      cover: `https://cdn.cloudflare.steamstatic.com/steam/apps/${m.appid}/header.jpg`,
    });
  data.trophies = { ...T, steamAt: T.steamAt || today(), games: [...T.games.filter((g) => g.k !== game.k), game] };
  save();
  trPush(true);
  trUi.man = null;
  trUi.msg = `Salvo: ${game.title}, ${game.earned} de ${game.total} conquistas.`;
  trRender();
};
window.trTab = (k) => {
  if (["all", "psn", "steam"].includes(k)) trUi.tab = k;
  trRender();
};
window.trPsnToggle = () => {
  trUi.psnOpen = !trUi.psnOpen;
  trUi.msg = "";
  trRender();
};
const trMsgPsn = {
  bad_npsso: "Esse código não parece certo. Ele tem 64 letras e números.",
  npsso_rejected: "A Sony recusou o código. Ele pode ter expirado: entre de novo na PlayStation e copie um novo.",
  token_failed: "A Sony não liberou o acesso agora. Tente de novo com um código novo.",
  no_summary: "Não consegui ler o resumo de troféus dessa conta.",
};
window.trPsnImport = async () => {
  const el = document.getElementById("trNpsso"),
    npsso = String((el && el.value) || "").trim();
  if (!npsso) return toast("Cole o código NPSSO.");
  trUi.busy = "psn";
  trUi.msg = "Lendo os troféus da PlayStation…";
  if (el) el.value = "";
  trRender();
  let msg = "";
  try {
    const r = await fnBody(await sb.functions.invoke("caverna-psn", { body: { npsso } }));
    if (!r) msg = "Não consegui buscar agora. Tente de novo em instantes.";
    else if (r.error)
      msg =
        trMsgPsn[r.error] ||
        "Não consegui ler a PlayStation agora. Isso pode acontecer porque a leitura não é oficial.";
    else if (!r.summary) msg = "A resposta da Sony veio vazia.";
    else {
      data.trophies = trMergePsn(data.trophies, r, today());
      save();
      trPush(true);
      msg = `Pronto: nível ${data.trophies.psn.level} e ${(r.titles || []).length} jogos.`;
      trUi.psnOpen = false;
    }
  } catch {
    msg = "Sem conexão para buscar.";
  }
  trUi.busy = "";
  trUi.msg = msg;
  trRender();
};
window.trSteamRefresh = async () => {
  const id = String((data.games && data.games.steam) || "").trim();
  if (!id) {
    trUi.msg = "Informe o seu perfil da Steam primeiro, em Games → Importar da Steam.";
    return trRender();
  }
  trUi.busy = "steam";
  trUi.msg = "Lendo as conquistas da Steam…";
  trRender();
  let msg = "";
  try {
    const owned = await fnBody(await sb.functions.invoke("caverna-steam", { body: { id } }));
    if (!owned) msg = "Não consegui buscar agora. Tente de novo em instantes.";
    else if (owned.error === "not_configured") msg = "A leitura da Steam ainda não está ativada.";
    else if (owned.error === "private_or_empty")
      msg = "Não vi jogos nesse perfil. Deixe «Detalhes dos jogos» público na Steam.";
    else if (owned.error || !Array.isArray(owned.games)) msg = "Não consegui buscar agora. Tente de novo em instantes.";
    else {
      const top = owned.games.filter((g) => g.hours > 0).slice(0, 40),
        info = Object.fromEntries(top.map((g) => [g.appid, { name: g.name, cover: g.cover }]));
      const ach = await fnBody(
        await sb.functions.invoke("caverna-steam", {
          body: { id, action: "achievements", appids: top.map((g) => g.appid) },
        }),
      );
      if (!ach || !Array.isArray(ach.achievements)) msg = "Não consegui ler as conquistas agora.";
      else {
        data.trophies = trMergeSteam(data.trophies, ach.achievements, info, today());
        save();
        trPush(true);
        msg = `Pronto: ${ach.achievements.length} jogos com conquistas, entre ${top.length} verificados.`;
      }
    }
  } catch {
    msg = "Sem conexão para buscar.";
  }
  trUi.busy = "";
  trUi.msg = msg;
  trRender();
};

/* ---------- compartilhar com amigos (opcional, ligado por padrão em perfis novos) ---------- */
// Só nível, totais e platinas. Nunca o código NPSSO nem a lista completa de jogos.
function trPayload(raw, share) {
  if (!share || share.trophies !== true) return null;
  const T = trNormalize(raw),
    st = trStats(T.games);
  if (!T.psn && !T.steamAt) return null;
  const plats = T.games
    .filter((g) => g.plat)
    .sort((a, b) => String(b.last).localeCompare(String(a.last)))
    .slice(0, 12)
    .map((g) => ({ t: g.title, p: g.p, c: g.pct, d: g.last }));
  return {
    psn: T.psn ? { level: T.psn.level, progress: T.psn.progress, tier: T.psn.tier, earned: T.psn.earned } : null,
    steam: T.steamAt ? { games: st.steamGames, ach: st.steamAch, complete: st.steamComplete } : null,
    plats,
  };
}
// Resposta do servidor (perfil do amigo): só a forma segura.
function trSafeShared(raw) {
  if (!raw || typeof raw !== "object") return null;
  const ps = raw.psn && typeof raw.psn === "object" ? raw.psn : null,
    sm = raw.steam && typeof raw.steam === "object" ? raw.steam : null;
  const out = {
    psn: ps
      ? {
          level: trNum(ps.level, 999),
          progress: trNum(ps.progress, 100),
          tier: trNum(ps.tier, 20),
          earned: trTiers(ps.earned),
        }
      : null,
    steam: sm ? { games: trNum(sm.games), ach: trNum(sm.ach), complete: trNum(sm.complete) } : null,
    plats: (Array.isArray(raw.plats) ? raw.plats : [])
      .filter((x) => x && x.t)
      .slice(0, 12)
      .map((x) => ({ title: String(x.t).slice(0, 120), p: x.p === "steam" ? "steam" : "psn", pct: trNum(x.c, 100) })),
  };
  return out.psn || out.steam ? out : null;
}
function trSharedHtml(raw) {
  const t = trSafeShared(raw);
  if (!t) return "";
  return (
    `<div class="card fp-media"><h3>🏆 Troféus</h3><div class="tr-top">` +
    (t.psn
      ? `<div class="tr-box"><div class="tr-level"><b>Nível ${t.psn.level}</b><span class="meta">PlayStation · ${t.psn.progress}% para o próximo</span></div><div class="tr-bar"><i style="width:${t.psn.progress}%"></i></div><div class="tr-tiers">${TR_TIERS.map(([k, ic, n]) => `<span title="${n}">${ic} <b>${t.psn.earned[k]}</b></span>`).join("")}</div></div>`
      : "") +
    (t.steam
      ? `<div class="tr-box"><b>Steam</b><div class="tr-tiers"><span>🎮 <b>${t.steam.games}</b> jogos</span><span>🏅 <b>${t.steam.ach}</b> conquistas</span><span>✅ <b>${t.steam.complete}</b> a 100%</span></div></div>`
      : "") +
    `</div>` +
    (t.plats.length
      ? `<div class="meta fp-lbl">Platinas e 100%</div><div class="tr-plats">${t.plats.map((x) => `<span class="tr-chip">${x.p === "psn" ? "🏆" : "✅"} ${esc(x.title)}</span>`).join("")}</div>`
      : "") +
    `</div>`
  );
}
let trLastPush = 0,
  trLastKey = "",
  trPushing = false;
async function trPush(force) {
  if (!sb || !currentUser || trPushing) return;
  if (!force && Date.now() - trLastPush < 3600000) return;
  trPushing = true;
  try {
    if (pfStatus === "idle") await pfLoad();
    if (typeof pfProfile === "undefined" || !pfProfile || pfProfile.share.trophies !== true) return;
    const payload = trPayload(data.trophies, pfProfile.share);
    if (!payload) return;
    const key = JSON.stringify(payload);
    if (!force && key === trLastKey) return;
    const { error } = await sb.rpc("caverna_trophies_put", { payload });
    if (!error) {
      trLastPush = Date.now();
      trLastKey = key;
    }
  } catch {
    /* sem rede: tenta na próxima abertura */
  } finally {
    trPushing = false;
  }
}
async function trAfterProfileSave() {
  if (!sb || !currentUser || typeof pfProfile === "undefined" || !pfProfile) return;
  try {
    if (pfProfile.share.trophies !== true || pfProfile.visible === false) {
      await sb.rpc("caverna_trophies_put", { payload: null });
      trLastKey = "";
    } else await trPush(true);
  } catch {
    /* ignora */
  }
}
