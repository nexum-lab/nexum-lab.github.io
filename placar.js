/* Placar semanal dos amigos (segunda a domingo). Só números da semana saem do aparelho e só os que o usuário liberou
   em Meu perfil. Servidor: docs/supabase/2026-12-25-placar.sql. Sem nota geral e sem ranking de "pior". */
const PL_TABS = [
  { k: "streak", label: "Sequência", icon: "🔥", field: "streak" },
  { k: "trainstreak", label: "Dias treinados", icon: "🏋️", field: "train_streak" },
  { k: "workouts", label: "Treinos", icon: "💪", field: "workouts" },
  { k: "study", label: "Estudo", icon: "📚", field: "study_min" },
  { k: "habits", label: "Hábitos", icon: "✅", field: "habit_pct" },
];
// Texto neutro e animador de cada número.
function plValueText(tab, v) {
  const n = Number(v) || 0;
  if (tab === "streak") return n + (n === 1 ? " dia seguido" : " dias seguidos");
  if (tab === "trainstreak") return n + (n === 1 ? " dia treinado seguido" : " dias treinados seguidos");
  if (tab === "workouts") return n + (n === 1 ? " treino" : " treinos");
  if (tab === "study") return typeof stFmtMin === "function" ? stFmtMin(n) : n + " min";
  return n + "% dos hábitos";
}
// Ordena do maior para o menor (empate = mesma posição). Só entra quem compartilhou esse item.
function plRank(rows, field) {
  const list = (rows || [])
    .filter((r) => r && r[field] !== null && r[field] !== undefined && Number.isFinite(Number(r[field])))
    .map((r) => ({ ...r, value: Number(r[field]) }))
    .sort((a, b) => b.value - a.value || String(a.user_id).localeCompare(String(b.user_id)));
  let pos = 0,
    prev = null;
  list.forEach((r, i) => {
    if (r.value !== prev) pos = i + 1;
    r.pos = pos;
    prev = r.value;
  });
  return list;
}
// Monta só o que o perfil libera. Item não liberado vai nulo e o servidor também descarta.
function plPayload(share, nums) {
  const s = share || {},
    n = nums || {},
    pick = (on, v) => (on === true && Number.isFinite(Number(v)) ? Math.max(0, Math.round(Number(v))) : null);
  return {
    streak: pick(s.streak, n.streak),
    workouts: pick(s.workouts, n.workouts),
    study_min: pick(s.study, n.study_min),
    habit_pct: pick(s.habits, Math.min(100, n.habit_pct)),
    train_streak: pick(s.trainstreak, n.train_streak),
  };
}
// Dias seguidos com treino registrado, até hoje (se hoje ainda não treinou, conta a partir de ontem).
function plTrainStreak(sessions, todayKey) {
  const days = new Set((sessions || []).map((x) => x && x.date).filter((d) => typeof d === "string")),
    step = (iso, n) => {
      const d = new Date(iso + "T12:00:00Z");
      d.setUTCDate(d.getUTCDate() + n);
      return d.toISOString().slice(0, 10);
    };
  let cur = days.has(todayKey) ? todayKey : step(todayKey, -1),
    n = 0;
  while (days.has(cur) && n < 3650) {
    n++;
    cur = step(cur, -1);
  }
  return n;
}
function plAnyShared(share) {
  return !!share && PL_TABS.some((x) => share[x.k] === true);
}
function plMedal(pos) {
  return pos === 1 ? "🥇" : pos === 2 ? "🥈" : pos === 3 ? "🥉" : pos + "º";
}

let plTab = "streak",
  plRows = null,
  plStatus = "idle", // idle | loading | ready | missing | error
  plLastPush = 0,
  plPushing = false;
// Números da semana atual calculados no aparelho com os mesmos cálculos do resto do app.
function plLocalNumbers() {
  const t = today(),
    wk = rvMonday(t),
    sum = rvWeekSummary(data, wk, t),
    study = (data.study && data.study.sessions) || [];
  return {
    week: wk,
    streak: constancyStats().streak,
    workouts: sum.workouts,
    study_min: stWeekStats(study, t).minutes,
    habit_pct: sum.habits.pct,
    train_streak: plTrainStreak(data.workoutSessions, t),
  };
}
// Envia só o que está liberado. force ignora o limite de 1 envio por hora.
async function plPush(force) {
  if (!sb || !currentUser || plPushing) return;
  if (!force && Date.now() - plLastPush < 3600000) return;
  plPushing = true;
  try {
    if (pfStatus === "idle") await pfLoad();
  } finally {
    plPushing = false;
  }
  if (typeof pfProfile === "undefined" || !pfProfile) return;
  const share = pfProfile.share;
  if (!plAnyShared(share)) return;
  if (!force && Date.now() - plLastPush < 3600000) return;
  plPushing = true;
  try {
    const n = plLocalNumbers(),
      p = plPayload(share, n);
    const { error } = await sb.rpc("caverna_stats_put", { week: n.week, ...p });
    if (!error) plLastPush = Date.now();
  } catch {
    /* sem rede: tenta de novo na próxima abertura */
  }
  plPushing = false;
}
// Chamado ao salvar o perfil: se nada ficou liberado, apaga tudo do servidor; senão reenvia já.
async function plAfterProfileSave() {
  if (!sb || !currentUser || typeof pfProfile === "undefined" || !pfProfile) return;
  try {
    if (!plAnyShared(pfProfile.share) || pfProfile.visible === false) await sb.rpc("caverna_stats_clear");
    else await plPush(true);
  } catch {
    /* ignora */
  }
  plRows = null;
  if (plStatus !== "missing") plStatus = "idle";
}
async function plLoad() {
  if (!sb || !currentUser || plStatus === "loading") return;
  plStatus = "loading";
  try {
    await plPush(false);
    const { data: r, error } = await sb.rpc("caverna_board", { week: rvMonday(today()) });
    if (error)
      plStatus = /PGRST202|42883|schema cache|does not exist/i.test(error.code + " " + error.message)
        ? "missing"
        : "error";
    else {
      plRows = Array.isArray(r) ? r : [];
      plStatus = "ready";
    }
  } catch {
    plStatus = "error";
  }
  amRender();
}
function plWho(r) {
  if (currentUser && r.user_id === currentUser.id) return { name: "Você", me: true, p: pfProfile };
  const f = amList && amList.friends.find((x) => x.user_id === r.user_id);
  return f ? { name: f.display_name || "@" + f.username, me: false, p: f } : null;
}
function plCardHtml() {
  const hasProfile = typeof pfProfile !== "undefined" && !!pfProfile;
  let html = `<div class="card pl-card"><h3>🏆 Placar da semana</h3><p class="meta">Segunda a domingo. Só entra quem liberou o item em Configurações → Meu perfil.</p>`;
  if (!hasProfile) return html + `<p class="meta">Crie seu perfil para participar.</p></div>`;
  if (plStatus === "missing") return html + `<p class="meta">O placar ainda não está ativo no servidor.</p></div>`;
  if (plStatus === "error")
    return (
      html +
      `<p class="meta">Não consegui carregar o placar agora.</p><button type="button" class="small" data-on-click="plReload()">Tentar de novo</button></div>`
    );
  html += `<div class="st-chips">${PL_TABS.map(
    (t) =>
      `<button type="button" class="small${plTab === t.k ? " primary" : ""}" data-on-click="plPick('${t.k}')">${t.icon} ${t.label}</button>`,
  ).join("")}</div>`;
  if (plStatus !== "ready") return html + `<p class="meta">Carregando…</p></div>`;
  const tab = PL_TABS.find((t) => t.k === plTab) || PL_TABS[0],
    ranked = plRank(plRows, tab.field).filter((r) => plWho(r));
  const mine = !!pfProfile.share[tab.k] && pfProfile.visible !== false;
  if (!ranked.length) html += `<p class="meta">Ninguém liberou este item ainda.</p>`;
  else
    html += ranked
      .map((r) => {
        const w = plWho(r);
        return `<div class="listitem am-row pl-row${w.me ? " me" : ""}"><div class="row" style="align-items:center">${pfAvatarHtml(w.p, 36)}<span class="pl-pos">${plMedal(r.pos)}</span><div style="flex:1"><strong>${w.me ? esc(w.name) : `<button type="button" class="pl-link" data-on-click="fpOpen('${esc(r.user_id)}')">${esc(w.name)}</button>`}</strong></div><span class="pl-val">${esc(plValueText(tab.k, r.value))}</span></div></div>`;
      })
      .join("");
  if (!mine)
    html += `<p class="meta">Você ainda não está neste placar. Libere «${esc(PF_SHARE.find((x) => x.k === tab.k).label)}» em Configurações → Meu perfil (só o número da semana é enviado).</p><button type="button" class="small" data-on-click="showPage('settings')">Abrir Meu perfil</button>`;
  return html + `</div>`;
}
window.plPick = (k) => {
  if (PL_TABS.some((t) => t.k === k)) plTab = k;
  amRender();
};
window.plReload = () => {
  plStatus = "idle";
  amRender();
};
