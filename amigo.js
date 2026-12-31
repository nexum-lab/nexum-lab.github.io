/* Perfil do amigo: o que ele liberou, atividades recentes com reações e o mural de mensagens motivadoras.
   Servidor: docs/supabase/2026-12-28-perfil-amigo.sql. Atividade guarda só tipo e dia; o texto é montado aqui. */
const FP_KINDS = {
  workout: ["💪", "Treinou"],
  book: ["📖", "Terminou um livro"],
  study: ["📚", "Estudou"],
  watch: ["🎬", "Assistiu algo"],
  play: ["🎮", "Zerou um jogo"],
  streak7: ["🔥", "Chegou a 7 dias de sequência"],
  streak14: ["🔥", "Chegou a 14 dias de sequência"],
  streak30: ["🔥", "Chegou a 30 dias de sequência"],
  streak60: ["🔥", "Chegou a 60 dias de sequência"],
  streak100: ["🔥", "Chegou a 100 dias de sequência"],
};
const FP_EMOJIS = ["🔥", "💪", "👏", "❤️"];
const FP_PRESETS = [
  "Bora! 💪",
  "Orgulho da sua sequência 🔥",
  "Você é uma máquina!",
  "Continua assim, tá voando 🚀",
  "Hoje tem, amanhã tem. Conta comigo!",
];
function fpDayText(day, todayKey) {
  const a = new Date(String(day) + "T12:00:00Z"),
    b = new Date(String(todayKey) + "T12:00:00Z"),
    n = Math.round((b - a) / 86400000);
  if (!Number.isFinite(n)) return "";
  return n <= 0 ? "hoje" : n === 1 ? "ontem" : "há " + n + " dias";
}
// Mensagem válida: 1 a 140 caracteres, sem link (o servidor confere de novo).
function fpMessageError(text) {
  const t = String(text || "").trim();
  if (!t) return "Escreva uma mensagem.";
  if (t.length > 140) return "No máximo 140 caracteres.";
  if (/(https?:\/\/|www\.|\.com\b|\.br\b)/i.test(t)) return "Links não são permitidos.";
  return "";
}
// Eventos que o app informa (só tipo e dia), dos últimos 14 dias. O servidor só guarda os que o dono liberou.
function fpBuildActivities(src, todayKey) {
  const s = src || {},
    out = [],
    seen = new Set(),
    min = new Date(todayKey + "T12:00:00Z");
  min.setUTCDate(min.getUTCDate() - 14);
  const from = min.toISOString().slice(0, 10),
    add = (kind, day) => {
      if (typeof day !== "string" || day < from || day > todayKey) return;
      const key = kind + day;
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ kind, day });
    };
  for (const w of s.workoutSessions || []) add("workout", w && w.date);
  for (const x of s.studySessions || []) add("study", x && x.date);
  for (const i of (s.screens && s.screens.items) || [])
    if (i && (i.status === "seen" || i.status === "watching")) add("watch", i.date);
  for (const i of (s.games && s.games.items) || [])
    if (i && (i.status === "done" || i.status === "platinum")) add("play", i.date);
  const finished = new Set((s.books || []).filter((b) => b && b.status === "finished").map((b) => b.id)),
    last = {};
  for (const r of s.readings || [])
    if (r && finished.has(r.bookId) && (!last[r.bookId] || r.date > last[r.bookId])) last[r.bookId] = r.date;
  for (const id in last) add("book", last[id]);
  const m = [100, 60, 30, 14, 7].find((n) => Number(s.streak) >= n);
  if (m) add("streak" + m, todayKey);
  return out.sort((a, b) => b.day.localeCompare(a.day)).slice(0, 40);
}
// Linhas do placar da semana de um amigo (só o que veio liberado).
function fpWeekLines(week) {
  const w = week && typeof week === "object" ? week : {},
    n = (v) => v !== null && v !== undefined && Number.isFinite(Number(v)),
    out = [];
  if (n(w.train_streak)) out.push(["🏋️", Number(w.train_streak) + " dias treinados seguidos"]);
  if (n(w.streak)) out.push(["🔥", Number(w.streak) + " dias de sequência de hábitos"]);
  if (n(w.workouts)) out.push(["💪", Number(w.workouts) + " treinos na semana"]);
  if (n(w.study_min)) out.push(["📚", plValueText("study", w.study_min) + " de estudo na semana"]);
  if (n(w.habit_pct)) out.push(["✅", Number(w.habit_pct) + "% dos hábitos cumpridos"]);
  return out;
}

let fpProf = null,
  fpUserId = "",
  fpStatus = "idle", // idle | loading | ready | error
  fpWall = [],
  fpWallStatus = "idle",
  fpSent = [],
  fpWallPushOn = true,
  fpEmailFind = true,
  fpPreview = false,
  fpLastPush = 0,
  fpLastKey = "",
  fpPushing = false,
  fpMsgDraft = "";
function fpUnread() {
  return fpWall.filter((m) => !m.read).length;
}
async function fpWallLoad() {
  if (!sb || !currentUser) return;
  try {
    const { data: r, error } = await sb.rpc("caverna_wall_list");
    if (!error && Array.isArray(r)) {
      fpWall = r;
      fpWallStatus = "ready";
    } else if (error) fpWallStatus = "missing";
  } catch {
    fpWallStatus = "error";
  }
  if (typeof amBannerRender === "function") amBannerRender();
}
async function fpOpen(userId, preview) {
  if (!sb || !currentUser) return;
  fpUserId = String(userId || "");
  fpPreview = preview === true && fpUserId === String(currentUser.id);
  fpProf = null;
  fpStatus = "loading";
  showPage("friend");
  fpRender();
  try {
    const { data: r, error } = await sb.rpc("caverna_friend_profile", { target: fpUserId });
    if (error || !r) fpStatus = "error";
    else {
      fpProf = r;
      fpStatus = "ready";
      if (r.avatar_path && typeof pfFetchPhoto === "function") await pfFetchPhoto(r.avatar_path);
      fpSent = [];
      if (!r.me && !fpPreview) {
        try {
          const { data: sv } = await sb.rpc("caverna_wall_sent", { target: fpUserId });
          if (Array.isArray(sv)) fpSent = sv;
        } catch {
          /* sem recados enviados */
        }
      }
      if (r.me) {
        await fpWallLoad();
        sb.rpc("caverna_wall_push_get").then(
          ({ data: v }) => {
            if (typeof v === "boolean") {
              fpWallPushOn = v;
              if (typeof fpRender === "function") fpRender();
            }
          },
          () => {},
        );
        sb.rpc("caverna_email_find_get").then(
          ({ data: v }) => {
            if (typeof v === "boolean") {
              fpEmailFind = v;
              if (typeof fpRender === "function") fpRender();
            }
          },
          () => {},
        );
        sb.rpc("caverna_wall_read").then(
          () => {
            fpWall = fpWall.map((m) => ({ ...m, read: true }));
            if (typeof amBannerRender === "function") amBannerRender();
          },
          () => {},
        );
      }
    }
  } catch {
    fpStatus = "error";
  }
  fpRender();
}
async function fpActPush(force) {
  if (!sb || !currentUser || fpPushing) return;
  if (!force && Date.now() - fpLastPush < 3600000) return;
  fpPushing = true;
  try {
    if (pfStatus === "idle") await pfLoad();
    if (typeof pfProfile === "undefined" || !pfProfile) return;
    const t = today(),
      items = fpBuildActivities(
        {
          workoutSessions: data.workoutSessions,
          studySessions: data.study && data.study.sessions,
          books: data.books,
          readings: data.readings,
          screens: data.screens,
          games: data.games,
          streak: constancyStats().streak,
        },
        t,
      ),
      key = JSON.stringify([items, pfProfile.share, pfProfile.visible]);
    if (!force && key === fpLastKey) return;
    const { error } = await sb.rpc("caverna_activity_put", { items });
    if (!error) {
      fpLastPush = Date.now();
      fpLastKey = key;
    }
  } catch {
    /* sem rede: tenta na próxima abertura */
  } finally {
    fpPushing = false;
  }
}
function fpAfterProfileSave() {
  fpLastKey = "";
  return fpActPush(true);
}
function fpHeadHtml(p) {
  return (
    `<div class="fp-head">${pfAvatarHtml(p, 84)}<div><h2>${esc(p.display_name || "@" + p.username)}${p.me ? ' <span class="pill">você</span>' : ""}</h2>` +
    `<div class="meta">@${esc(p.username)}</div>${p.bio ? `<p>${esc(p.bio)}</p>` : ""}</div></div>`
  );
}
function fpActivityHtml(a, canReact) {
  const k = FP_KINDS[a.kind];
  if (!k) return "";
  const counts = a.counts && typeof a.counts === "object" ? a.counts : {};
  return (
    `<div class="listitem fp-act"><div class="row" style="align-items:center;flex-wrap:wrap"><span class="fp-ico" aria-hidden="true">${k[0]}</span>` +
    `<div style="flex:1;min-width:150px"><strong>${esc(k[1])}</strong><div class="meta">${esc(fpDayText(a.day, today()))}</div></div>` +
    `<div class="fp-react">${FP_EMOJIS.map((e) => {
      const n = Number(counts[e]) || 0,
        mine = a.mine === e;
      return canReact
        ? `<button type="button" class="small${mine ? " primary" : ""}" aria-label="Reagir com ${e}" data-on-click="fpReact('${esc(a.id)}','${e}')">${e}${n ? " " + n : ""}</button>`
        : n
          ? `<span class="pill">${e} ${n}</span>`
          : "";
    }).join("")}</div></div></div>`
  );
}
function fpComposeHtml(p) {
  if (p.wall_off)
    return `<div class="card"><p class="meta">${esc(p.display_name || "@" + p.username)} não está recebendo mensagens agora.</p></div>`;
  const sent = fpSent.length
    ? `<div class="meta" style="margin-top:10px">Seus últimos recados</div>` +
      fpSent
        .map(
          (m) =>
            `<div class="listitem fp-sent"><span>${esc(m.body)}</span>${m.reaction ? ` <span class="pill" title="Reação de ${esc(p.display_name || "@" + p.username)}">${m.reaction}</span>` : ""}</div>`,
        )
        .join("")
    : "";
  return (
    `<div class="card"><h3>💬 Deixar uma mensagem</h3><p class="meta">Só ${esc(p.display_name || "@" + p.username)} lê. Até 140 caracteres, sem links.</p>` +
    `<div class="st-chips">${FP_PRESETS.map((t, i) => `<button type="button" class="small" data-on-click="fpSendPreset(${i})">${esc(t)}</button>`).join("")}</div>` +
    `<label for="fpMsg">Ou escreva a sua</label><textarea id="fpMsg" maxlength="140" rows="2" placeholder="Uma mensagem motivadora…">${esc(fpMsgDraft)}</textarea>` +
    `<div class="actions" style="margin-top:8px"><button type="button" class="primary small" data-on-click="fpSendText()">Enviar</button></div>${sent}</div>`
  );
}
function fpWallHtml(p) {
  return (
    `<div class="card"><h3>💬 Meu mural</h3>` +
    (fpWall.length
      ? fpWall
          .map(
            (m) =>
              `<div class="listitem fp-msg"><div class="row" style="align-items:center;flex-wrap:wrap">${pfAvatarHtml({ avatar_emoji: m.avatar_emoji, avatar_color: m.avatar_color, avatar_path: m.avatar_path, username: m.username, display_name: m.display_name }, 36)}` +
              `<div style="flex:1;min-width:160px"><strong>${esc(m.display_name || "@" + m.username)}</strong><div>${esc(m.body)}</div><div class="fp-react">${FP_EMOJIS.map((e) => `<button type="button" class="small${m.reaction === e ? " primary" : ""}" aria-label="Reagir com ${e}" data-on-click="fpWallReact('${esc(m.id)}','${e}')">${e}</button>`).join("")}</div></div>` +
              `<button type="button" class="small" data-on-click="fpWallDelete('${esc(m.id)}')">Apagar</button></div></div>`,
          )
          .join("")
      : '<p class="meta">Ainda não há mensagens. Quando um amigo deixar uma, ela aparece aqui.</p>') +
    `<label class="as-check"><input type="checkbox" ${p.wall_off ? "checked" : ""} data-on-change="fpWallOff(this.checked)"> Não receber mensagens</label>` +
    `<label class="as-check"><input type="checkbox" ${fpWallPushOn ? "checked" : ""} data-on-change="fpWallPush(this.checked)"> Avisar por notificação quando chegar um recado</label>` +
    `<label class="as-check"><input type="checkbox" ${fpEmailFind ? "checked" : ""} data-on-change="fpEmailFindSet(this.checked)"> Permitir que me encontrem pelo e-mail (só quem digitar o e-mail completo; ele nunca aparece)</label></div>`
  );
}
// Cartão de mídia do perfil: destaque (o que está em andamento ou o último), fileiras recentes e «Ver todos».
// o = { icon, title, hero: {label, html}|null, rows: [{label, items: [html]}], all: {label, items: [html]}|null, grid: bool }
function fpMediaCard(o) {
  const rows = (o.rows || []).filter((r) => r.items.length);
  const wrap = (items) => `<div class="${o.grid === false ? "sh-row" : "fp-row"}">${items.join("")}</div>`;
  return (
    `<div class="card fp-media"><h3>${o.icon} ${esc(o.title)}</h3>` +
    (o.hero ? `<div class="fp-hero"><div class="meta fp-lbl">${esc(o.hero.label)}</div>${o.hero.html}</div>` : "") +
    rows.map((r) => `<div class="meta fp-lbl">${esc(r.label)}</div>${wrap(r.items)}`).join("") +
    (o.all && o.all.items.length
      ? `<details class="fp-all"><summary>${esc(o.all.label)} (${o.all.items.length})</summary><div class="tv-grid">${o.all.items.join("")}</div></details>`
      : "") +
    `</div>`
  );
}
// Livros do amigo: lendo agora em destaque, depois os últimos lidos e o resto da estante.
function fpBooksHtml(shelf) {
  const rd = shelf.filter((b) => b.status === "r"),
    dn = shelf.filter((b) => b.status === "f");
  if (!rd.length && !dn.length) return "";
  const hero = rd[0] ? { label: "Lendo agora", html: shBookHtml(rd[0]) } : null;
  return fpMediaCard({
    icon: "📚",
    title: "Livros",
    grid: false,
    hero: hero || (dn[0] ? { label: "Último livro que li", html: shBookHtml(dn[0]) } : null),
    rows: [
      { label: "Lendo também", items: rd.slice(1).map(shBookHtml) },
      { label: "Já li", items: (hero ? dn : dn.slice(1)).slice(0, 8).map(shBookHtml) },
    ],
    all: { label: "Ver o resto da biblioteca", items: (hero ? dn : dn.slice(1)).slice(8).map(shBookHtml) },
  });
}
function fpRender() {
  const box = document.getElementById("fpRoot");
  if (!box) return;
  if (document.activeElement && document.activeElement.id === "fpMsg") return;
  const back = `<button type="button" class="small" data-on-click="showPage('friends')">← Amigos</button>`;
  if (fpStatus === "loading" || fpStatus === "idle") {
    box.innerHTML = back + '<p class="meta">Carregando…</p>';
    return;
  }
  if (fpStatus !== "ready" || !fpProf) {
    box.innerHTML =
      back +
      '<div class="card"><p class="meta">Não consegui abrir este perfil agora. Ele pode estar indisponível.</p></div>';
    return;
  }
  const p = fpProf,
    lines = fpWeekLines(p.week),
    shelf = typeof shSafeBooks === "function" ? shSafeBooks(p.shelf) : [],
    acts = Array.isArray(p.activities) ? p.activities : [];
  let html = back + `<div class="card fp-card">${fpHeadHtml(p)}`;
  const prev = p.me && fpPreview;
  html += prev
    ? `<p class="meta"><b>👀 Prévia:</b> é assim que seus amigos aceitos veem o seu perfil. Para mudar, use o cartão «Mostrar para amigos» de cada módulo.</p><div class="actions"><button type="button" class="small primary" data-on-click="fpPreviewSet(false)">← Voltar ao meu mural</button></div>`
    : p.me
      ? `<p class="meta">Aqui estão o seu mural e o seu perfil.</p><div class="actions"><button type="button" class="small primary" data-on-click="fpPreviewSet(true)">👀 Ver como meus amigos veem</button></div>`
      : `<div class="actions"><button type="button" class="small" data-on-click="amRemove('${esc(p.user_id)}')">Remover amigo</button><button type="button" class="small danger" data-on-click="amBlock('${esc(p.user_id)}')">Bloquear</button></div>`;
  html += `</div>`;
  if (lines.length)
    html += `<div class="card"><h3>🏆 Semana</h3>${lines.map(([i, t]) => `<div class="listitem"><span class="fp-ico" aria-hidden="true">${i}</span> ${esc(t)}</div>`).join("")}</div>`;
  if (shelf.length) {
    html += fpBooksHtml(shelf);
  }
  if (typeof tvSharedHtml === "function") html += tvSharedHtml(p.screens);
  if (typeof gmSharedHtml === "function") html += gmSharedHtml(p.games);
  if (typeof trSharedHtml === "function") html += trSharedHtml(p.trophies);
  if (typeof lsSharedHtml === "function") html += lsSharedHtml(p.lists, !p.me);
  if (acts.length)
    html += `<div class="card"><h3>⚡ Atividades recentes</h3>${acts.map((a) => fpActivityHtml(a, !p.me)).join("")}</div>`;
  if (
    !lines.length &&
    !shelf.length &&
    !acts.length &&
    !(Array.isArray(p.screens) && p.screens.length) &&
    !(Array.isArray(p.games) && p.games.length) &&
    !(p.trophies && typeof p.trophies === "object") &&
    !(typeof lsHas === "function" && lsHas(p.lists))
  )
    html += `<div class="card"><p class="meta">${p.me ? "Você ainda não está compartilhando nada." : "Esta pessoa ainda não liberou nada para amigos."}</p></div>`;
  if (prev && typeof pfProfile !== "undefined" && pfProfile && pfProfile.visible === false)
    html += `<div class="card"><p class="meta">⚠️ Seu perfil está em modo invisível: seus amigos não conseguem abrir esta página. Para aparecer, desmarque «Modo invisível» no seu perfil.</p></div>`;
  html += prev
    ? `<div class="fp-preview-lock" inert>${fpComposeHtml(p)}</div>`
    : p.me
      ? fpWallHtml(p)
      : fpComposeHtml(p);
  box.innerHTML = html;
}
async function fpSend(text) {
  const err = fpMessageError(text);
  if (err) return toast(err);
  if (!fpProf || fpProf.me) return;
  const { data: r, error } = await sb.rpc("caverna_wall_send", { target: fpProf.user_id, body: String(text).trim() });
  if (error) return toast("Não consegui enviar agora. Tente de novo.");
  if (r === "ok") {
    fpMsgDraft = "";
    toast("Mensagem enviada! 💬", "ok");
    // Aviso por notificação para quem recebe; se falhar, o recado já foi enviado e nada muda para você.
    sb.functions
      .invoke("caverna-push-reminders", { body: { action: "wall_message", to: fpProf.user_id } })
      .catch(() => {});
    const el = document.getElementById("fpMsg");
    if (el) el.value = "";
    sb.rpc("caverna_wall_sent", { target: fpProf.user_id }).then(
      ({ data: sv }) => {
        if (Array.isArray(sv)) {
          fpSent = sv;
          fpRender();
        }
      },
      () => {},
    );
  } else toast(String(r || "Não foi possível enviar."));
}
window.fpOpen = fpOpen;
window.fpSendPreset = (i) => FP_PRESETS[Number(i)] && fpSend(FP_PRESETS[Number(i)]);
window.fpSendText = () => {
  const el = document.getElementById("fpMsg");
  fpMsgDraft = el ? el.value : "";
  return fpSend(fpMsgDraft);
};
window.fpReact = async (id, emoji) => {
  if (!fpProf || !FP_EMOJIS.includes(emoji)) return;
  const a = (fpProf.activities || []).find((x) => x.id === id);
  if (!a) return;
  const next = a.mine === emoji ? "" : emoji,
    { data: ok, error } = await sb.rpc("caverna_react", { activity: id, emoji: next });
  if (error || ok === false) return toast("Não consegui reagir agora.");
  const counts = { ...(a.counts || {}) };
  if (a.mine) counts[a.mine] = Math.max(0, (Number(counts[a.mine]) || 0) - 1);
  if (next) counts[next] = (Number(counts[next]) || 0) + 1;
  a.counts = counts;
  a.mine = next || null;
  fpRender();
};
window.fpWallReact = async (id, emoji) => {
  const m = fpWall.find((x) => x.id === id);
  if (!m || !FP_EMOJIS.includes(emoji)) return;
  const next = m.reaction === emoji ? "" : emoji,
    { data: ok, error } = await sb.rpc("caverna_wall_react", { msg: id, emoji: next });
  if (error || ok === false) return toast("Não consegui reagir agora.");
  m.reaction = next || null;
  fpRender();
};
window.fpWallDelete = async (id) => {
  if (!(await askConfirm("Apagar esta mensagem?", { ok: "Apagar", danger: true }))) return;
  const { error } = await sb.rpc("caverna_wall_delete", { msg: id });
  if (error) return toast("Não consegui apagar agora.");
  fpWall = fpWall.filter((m) => m.id !== id);
  fpRender();
};
window.fpPreviewSet = (on) => {
  fpPreview = on === true;
  fpRender();
  window.scrollTo(0, 0);
};
window.fpEmailFindSet = async (on) => {
  const { error } = await sb.rpc("caverna_email_find_setting", { on_: on === true });
  if (error) return toast("Não consegui salvar agora.");
  fpEmailFind = on === true;
  toast(on === true ? "Amigos podem te achar pelo e-mail." : "Ninguém mais te acha pelo e-mail.", "ok");
};
window.fpWallPush = async (on) => {
  const { error } = await sb.rpc("caverna_wall_push_setting", { on_: on === true });
  if (error) return toast("Não consegui salvar agora.");
  fpWallPushOn = on === true;
  toast(on === true ? "Você será avisado dos recados." : "Avisos de recado desligados.", "ok");
};
window.fpWallOff = async (off) => {
  const { error } = await sb.rpc("caverna_wall_setting", { off: off === true });
  if (error) return toast("Não consegui salvar agora.");
  if (fpProf) fpProf.wall_off = off === true;
  toast(off === true ? "Você não recebe mais mensagens." : "Mensagens ligadas.", "ok");
};
