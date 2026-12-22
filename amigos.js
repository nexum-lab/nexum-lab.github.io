/* Amigos (etapa 2 da rede): pedido por @ exato, aceite, remover, bloquear e link de convite.
   Servidor: docs/supabase/2026-12-24-amigos.sql. Amigos só enxergam o perfil (foto, nome, @, bio):
   finanças, sonhos, anotações, cargas, peso, humor e Mentor nunca entram aqui. */

/* ---------- funções puras (tests/amigos.test.mjs) ---------- */
// Extrai o @ de um link de convite (?amigo=@fulano ou ?amigo=fulano). "" se não houver ou for inválido.
function amParseInvite(search) {
  let v = "";
  try {
    v = new URLSearchParams(String(search || "")).get("amigo") || "";
  } catch {
    v = "";
  }
  const u = String(v)
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/[^a-z0-9_]/g, "")
    .slice(0, 20);
  return u.length >= 3 ? u : "";
}
function amInviteLink(username, origin) {
  const base = String(origin || "").replace(/[?#].*$/, "");
  return base + (base.endsWith("/") ? "" : "/") + "?amigo=" + encodeURIComponent(String(username || ""));
}
// Rótulo da relação devolvida pela busca.
function amRelationText(rel) {
  if (rel === "friend") return "Já são amigos.";
  if (rel === "pending_out") return "Pedido já enviado.";
  if (rel === "pending_in") return "Essa pessoa já pediu para ser sua amiga.";
  return "";
}
// Mensagem amigável para os erros do servidor (as funções levantam mensagens em português).
function amErrorText(err) {
  const m = String((err && err.message) || "");
  if (/PGRST202|42883|schema cache|does not exist/i.test(String(err && err.code) + " " + m))
    return "Amigos ainda não está ativo no servidor.";
  if (/perfil|amigos|pedidos|Limite|aprovada|si mesmo/i.test(m)) return m;
  return "Não consegui concluir agora. Tente de novo.";
}
// Garante a forma da lista vinda do servidor.
function amNormalizeList(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const arr = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object" && x.user_id) : []);
  return { friends: arr(r.friends), incoming: arr(r.incoming), outgoing: arr(r.outgoing), blocked: arr(r.blocked) };
}

/* ---------- estado e rede ---------- */
let amList = null, // lista normalizada ou null
  amStatus = "idle", // idle | loading | ready | missing | error
  amFound = null, // resultado da busca por @
  amFoundMsg = "",
  amUserId = "";
async function amLoad(force) {
  if (!sb || !currentUser) return;
  if (!force && amUserId === currentUser.id && (amStatus === "ready" || amStatus === "missing")) return;
  amUserId = currentUser.id;
  amStatus = "loading";
  try {
    const { data: r, error } = await sb.rpc("caverna_friends_list");
    if (error)
      amStatus = /PGRST202|42883|schema cache|does not exist/i.test(error.code + " " + error.message)
        ? "missing"
        : "error";
    else {
      amList = amNormalizeList(r);
      amStatus = "ready";
    }
  } catch {
    amStatus = "error";
  }
  if (amStatus === "ready" && typeof pfFetchPhoto === "function")
    await Promise.all(amList.friends.filter((f) => f.avatar_path).map((f) => pfFetchPhoto(f.avatar_path)));
  amRender();
  amBannerRender();
  if (amStatus === "ready" && typeof fpWallLoad === "function") fpWallLoad();
}

/* ---------- tela ---------- */
function amRow(p, actions) {
  return (
    `<div class="listitem am-row"><div class="row" style="flex-wrap:wrap;align-items:center">${pfAvatarHtml(p, 44)}` +
    `<div style="flex:1;min-width:160px"><strong>${esc(p.display_name || "@" + p.username)}</strong><div class="meta">@${esc(p.username)}${p.bio ? " · " + esc(p.bio) : ""}</div></div>` +
    `<div class="actions">${actions}</div></div></div>`
  );
}
function amRender() {
  const box = document.getElementById("amRoot");
  if (!box) return;
  if (box.contains(document.activeElement) && document.activeElement.tagName === "INPUT") return;
  if (amStatus === "idle" || amStatus === "loading") {
    box.innerHTML = '<p class="meta">Carregando…</p>';
    return amLoad();
  }
  if (amStatus === "missing") {
    box.innerHTML =
      '<div class="card"><p class="meta">Amigos ainda não está ativo no servidor. Volte em breve.</p></div>';
    return;
  }
  if (amStatus === "error") {
    box.innerHTML =
      '<div class="card"><p class="meta">Não consegui carregar seus amigos agora.</p><button type="button" class="small" data-on-click="amReload()">Tentar de novo</button></div>';
    return;
  }
  const hasProfile = typeof pfProfile !== "undefined" && !!pfProfile;
  let html = "";
  if (!hasProfile)
    html += `<div class="card"><h3>Primeiro, crie seu perfil</h3><p class="meta">Para adicionar amigos você precisa de um @, um nome e uma foto ou avatar. É rápido.</p><button type="button" class="primary small" data-on-click="showPage('settings')">Criar meu perfil</button></div>`;
  html +=
    `<div class="card"><h3>Adicionar amigo</h3><p class="meta">Digite o @ exato ou o e-mail completo da pessoa. Não há busca por nome nem por parte do e-mail: cada um só aparece se você souber o dado exato.</p>` +
    `<div class="row" style="flex-wrap:wrap"><input id="amHandle" placeholder="@usuário ou e-mail" autocapitalize="none" autocomplete="off" inputmode="email" maxlength="80" style="flex:1;min-width:180px"><button type="button" class="small primary" data-on-click="amFind()">Buscar</button></div>` +
    (amFoundMsg ? `<p class="meta" role="status">${esc(amFoundMsg)}</p>` : "") +
    (amFound
      ? amRow(
          amFound,
          amFound.relation === "none"
            ? `<button type="button" class="small primary" data-on-click="amSend('${esc(amFound.user_id)}')">Enviar pedido</button>`
            : amFound.relation === "pending_in"
              ? `<button type="button" class="small primary" data-on-click="amSend('${esc(amFound.user_id)}')">Aceitar pedido</button>`
              : `<span class="meta">${esc(amRelationText(amFound.relation))}</span>`,
        )
      : "") +
    (hasProfile
      ? `<div class="actions" style="margin-top:10px"><button type="button" class="small" data-on-click="amInvite()">🔗 Convidar por link</button><button type="button" class="small" data-on-click="fpOpen('${esc(currentUser.id)}')">💬 Meu mural e perfil</button><button type="button" class="small" data-on-click="fpOpen('${esc(currentUser.id)}', true)">👀 Como meus amigos me veem</button></div>`
      : "") +
    `</div>`;
  const L = amList || amNormalizeList(null);
  if (L.incoming.length)
    html +=
      `<div class="card"><h3>Pedidos recebidos <span class="pill">${L.incoming.length}</span></h3>` +
      L.incoming
        .map((p) =>
          amRow(
            p,
            `<button type="button" class="small primary" data-on-click="amRespond('${esc(p.id)}',true)">Aceitar</button><button type="button" class="small" data-on-click="amRespond('${esc(p.id)}',false)">Recusar</button><button type="button" class="small danger" data-on-click="amBlock('${esc(p.user_id)}')">Bloquear</button>`,
          ),
        )
        .join("") +
      `</div>`;
  if (typeof plCardHtml === "function") {
    if (plStatus === "idle") plLoad();
    html += plCardHtml();
  }
  if (typeof shCardHtml === "function") {
    if (shStatus === "idle") shLoad();
    html += shCardHtml();
  }
  html +=
    `<div class="card"><h3>Meus amigos <span class="pill">${L.friends.length}</span></h3>` +
    (L.friends.length
      ? L.friends
          .map((p) =>
            amRow(
              p,
              `<button type="button" class="small primary" data-on-click="fpOpen('${esc(p.user_id)}')">Ver perfil</button><button type="button" class="small" data-on-click="amRemove('${esc(p.user_id)}')">Remover</button><button type="button" class="small danger" data-on-click="amBlock('${esc(p.user_id)}')">Bloquear</button>`,
            ),
          )
          .join("")
      : '<p class="meta">Você ainda não tem amigos aqui. Convide alguém pelo @ ou pelo link.</p>') +
    `</div>`;
  if (L.outgoing.length)
    html +=
      `<div class="card"><h3>Pedidos enviados</h3>` +
      L.outgoing
        .map((p) =>
          amRow(
            p,
            `<button type="button" class="small" data-on-click="amRemove('${esc(p.user_id)}')">Cancelar</button>`,
          ),
        )
        .join("") +
      `</div>`;
  if (L.blocked.length)
    html +=
      `<div class="card"><h3>Bloqueados</h3>` +
      L.blocked
        .map((p) =>
          amRow(
            p,
            `<button type="button" class="small" data-on-click="amUnblock('${esc(p.user_id)}')">Desbloquear</button>`,
          ),
        )
        .join("") +
      `</div>`;
  html += `<p class="meta">Amigos veem seu perfil e só os números da semana que você liberar. Finanças, sonhos, anotações, cargas, peso, humor e Mentor nunca são compartilhados.</p>`;
  box.innerHTML = html;
}
function amBannerRender() {
  if (typeof nvChromeRender === "function") nvChromeRender();
  const box = document.getElementById("amBanner");
  if (!box) return;
  const n = amList ? amList.incoming.length : 0,
    w = typeof fpUnread === "function" ? fpUnread() : 0;
  box.innerHTML =
    (n
      ? `<div class="card ac-banner"><span>👥 <b>${n}</b> ${n === 1 ? "pedido de amizade" : "pedidos de amizade"}</span><button type="button" class="small primary" data-on-click="showPage('friends')">Ver</button></div>`
      : "") +
    (w && currentUser
      ? `<div class="card ac-banner"><span>💬 <b>${w}</b> ${w === 1 ? "mensagem nova" : "mensagens novas"} no seu mural</span><button type="button" class="small primary" data-on-click="fpOpen('${esc(currentUser.id)}')">Ler</button></div>`
      : "");
}
async function amCall(name, args, okMsg) {
  const { data: r, error } = await sb.rpc(name, args);
  if (error) {
    toast(amErrorText(error));
    return { ok: false };
  }
  if (okMsg) toast(okMsg, "ok");
  if (document.getElementById("page-friend") && !document.getElementById("page-friend").classList.contains("hidden"))
    showPage("friends");
  await amLoad(true);
  return { ok: true, data: r };
}
window.amReload = () => {
  amStatus = "idle";
  amRender();
};
// O que foi digitado: e-mail completo (busca exata) ou @usuário.
function amParseQuery(raw) {
  const t = String(raw || "").trim();
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(t) && t.length <= 254) return { kind: "email", value: t.toLowerCase() };
  return { kind: "handle", value: pfCleanUsername(t) };
}
window.amFind = async () => {
  const el = document.getElementById("amHandle");
  const q = amParseQuery(el ? el.value : ""),
    h = q.value;
  amFound = null;
  if (q.kind === "handle" && h.length < 3) {
    amFoundMsg = "Digite o @ completo (mínimo 3 caracteres) ou o e-mail inteiro da pessoa.";
    return amRender();
  }
  const { data: r, error } = await sb.rpc("caverna_find_profile", { handle: h });
  if (error) {
    amFoundMsg = amErrorText(error);
    return amRender();
  }
  if (!r)
    amFoundMsg =
      q.kind === "email"
        ? "Não encontrei ninguém com esse e-mail. A pessoa pode ter outro e-mail ou ter desligado essa busca. Tente pelo @."
        : "Não encontrei ninguém com o @" + h + ". Confira se digitou certo.";
  else {
    amFoundMsg = "";
    amFound = r;
  }
  amRender();
  const next = document.getElementById("amHandle");
  if (next) next.value = q.kind === "email" ? h : "@" + h;
};
window.amSend = async (userId) => {
  const r = await amCall("caverna_friend_request", { target: userId });
  if (!r.ok) return;
  const state = r.data;
  amFound = null;
  amFoundMsg =
    state === "friend" ? "Pronto, vocês agora são amigos! 🎉" : "Pedido enviado. Agora é esperar a pessoa aceitar.";
  amRender();
};
window.amRespond = async (id, accept) => {
  await amCall(
    "caverna_friend_respond",
    { fid: id, accept: accept === true },
    accept === true ? "Amizade aceita! 🎉" : "Pedido recusado.",
  );
};
window.amRemove = async (userId) => {
  if (
    !(await askConfirm("Remover esta pessoa dos seus amigos (ou cancelar o pedido)?", { ok: "Remover", danger: true }))
  )
    return;
  await amCall("caverna_friend_remove", { target: userId }, "Removido.");
};
window.amBlock = async (userId) => {
  if (
    !(await askConfirm(
      "Bloquear esta pessoa? Ela deixa de te encontrar e de poder te adicionar. Você pode desbloquear depois.",
      {
        ok: "Bloquear",
        danger: true,
      },
    ))
  )
    return;
  await amCall("caverna_friend_block", { target: userId }, "Pessoa bloqueada.");
};
window.amUnblock = async (userId) => {
  await amCall("caverna_friend_unblock", { target: userId }, "Desbloqueada.");
};
window.amInvite = async () => {
  if (!pfProfile) return toast("Crie seu perfil primeiro.");
  const link = amInviteLink(pfProfile.username, location.origin + location.pathname);
  const text = "Vem treinar comigo no Nexum Lab! Meu @ é @" + pfProfile.username + ". " + link;
  try {
    if (navigator.share) return void (await navigator.share({ text }));
  } catch {
    /* cancelou: cai no copiar */
  }
  try {
    await navigator.clipboard.writeText(text);
    toast("Convite copiado. Cole onde quiser.", "ok");
  } catch {
    toast(link);
  }
};

/* ---------- link de convite (?amigo=@fulano) ---------- */
// Guarda o convite assim que o app abre (sobrevive a login e aprovação) e limpa o endereço.
(function amInviteBoot() {
  const u = amParseInvite(location.search);
  if (!u) return;
  try {
    localStorage.setItem("nexumInvite", u);
    const p = new URLSearchParams(location.search);
    p.delete("amigo");
    history.replaceState(null, "", location.pathname + (p.toString() ? "?" + p : "") + location.hash);
  } catch {
    /* sem storage: ignora */
  }
})();
// Chamado ao entrar no app: abre a aba Amigos já buscando quem convidou.
window.amInviteOpen = async () => {
  let u = "";
  try {
    u = localStorage.getItem("nexumInvite") || "";
  } catch {
    u = "";
  }
  if (!u) return;
  try {
    localStorage.removeItem("nexumInvite");
  } catch {
    /* ok */
  }
  showPage("friends");
  await amLoad();
  const el = document.getElementById("amHandle");
  if (el) {
    el.value = "@" + u;
    window.amFind();
  }
};
