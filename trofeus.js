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
let trUi = { tab: "all", psnOpen: false, busy: "", msg: "" };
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
    `<strong>${esc(g.title)}</strong><span class="tr-badge">${g.p === "psn" ? "PlayStation" : "Steam"}${g.plat ? (g.p === "psn" ? " · 🏆 Platina" : " · ✅ 100%") : ""}</span></div>` +
    `<div class="tr-bar" role="progressbar" aria-valuenow="${g.pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${g.pct}%"></i></div>` +
    `<span class="meta">${g.earned}/${g.total || "?"} · ${g.pct}%${tiers}${g.last ? " · " + g.last.split("-").reverse().join("/") : ""}</span></div>`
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
    `<button type="button" class="small" data-on-click="trSteamRefresh()"${busy ? " disabled" : ""}>🔄 Atualizar Steam</button></div>` +
    (trUi.msg ? `<p class="meta" role="status">${esc(trUi.msg)}</p>` : "");
  if (trUi.psnOpen)
    html +=
      `<div class="card"><h3>Importar do PlayStation</h3>` +
      `<p class="meta"><b>Leitura não oficial.</b> A Sony não oferece uma API pública: o Nexum usa o mesmo acesso do aplicativo da PlayStation, que pode parar de funcionar a qualquer momento e talvez não seja permitido pelos termos da Sony. Se preferir, não use.</p>` +
      `<p class="meta"><b>O código NPSSO é como uma senha da sua conta PSN.</b> Ele passa pelo nosso servidor só nesta importação, não é guardado em lugar nenhum e você precisa colar um novo a cada vez. Nunca envie esse código a ninguém.</p>` +
      `<ol class="meta"><li>Entre na sua conta em playstation.com, neste mesmo navegador.</li><li>Na mesma aba, abra <a href="https://ca.account.sony.com/api/v1/ssocookie" target="_blank" rel="noopener noreferrer">ca.account.sony.com/api/v1/ssocookie</a>.</li><li>Copie o código de 64 letras e números que aparece ao lado de «npsso» e cole abaixo.</li></ol>` +
      `<label for="trNpsso">Código NPSSO</label><input id="trNpsso" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="400" placeholder="64 letras e números">` +
      `<div class="actions"><button type="button" class="primary small" data-on-click="trPsnImport()"${busy ? " disabled" : ""}>Importar troféus</button><button type="button" class="small" data-on-click="trPsnToggle()">Cancelar</button></div></div>`;
  html += `<div class="tr-top">${psnCard}${steamCard}</div>`;
  html += `<div class="st-chips" style="margin:10px 0">${tabs.map(([k, l]) => `<button type="button" class="small${trUi.tab === k ? " primary" : ""}" data-on-click="trTab('${k}')">${l}</button>`).join("")}</div>`;
  html += list.length
    ? `<div class="tr-list">${list.map(trGameHtml).join("")}</div>`
    : `<div class="card"><h3>Nenhum troféu ainda</h3><p class="meta">Importe do PlayStation ou atualize a Steam para começar.</p></div>`;
  box.innerHTML = html;
}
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
    const { data: r, error } = await sb.functions.invoke("caverna-psn", { body: { npsso } });
    if (error || !r) msg = "Não consegui buscar agora. Tente de novo em instantes.";
    else if (r.error)
      msg =
        trMsgPsn[r.error] ||
        "Não consegui ler a PlayStation agora. Isso pode acontecer porque a leitura não é oficial.";
    else if (!r.summary) msg = "A resposta da Sony veio vazia.";
    else {
      data.trophies = trMergePsn(data.trophies, r, today());
      save();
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
    const { data: owned, error } = await sb.functions.invoke("caverna-steam", { body: { id } });
    if (error || !owned) msg = "Não consegui buscar agora. Tente de novo em instantes.";
    else if (owned.error === "not_configured") msg = "A leitura da Steam ainda não está ativada.";
    else if (owned.error === "private_or_empty")
      msg = "Não vi jogos nesse perfil. Deixe «Detalhes dos jogos» público na Steam.";
    else if (owned.error || !Array.isArray(owned.games)) msg = "Não consegui buscar agora. Tente de novo em instantes.";
    else {
      const top = owned.games.filter((g) => g.hours > 0).slice(0, 40),
        info = Object.fromEntries(top.map((g) => [g.appid, { name: g.name, cover: g.cover }]));
      const { data: ach, error: e2 } = await sb.functions.invoke("caverna-steam", {
        body: { id, action: "achievements", appids: top.map((g) => g.appid) },
      });
      if (e2 || !ach || !Array.isArray(ach.achievements)) msg = "Não consegui ler as conquistas agora.";
      else {
        data.trophies = trMergeSteam(data.trophies, ach.achievements, info, today());
        save();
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
