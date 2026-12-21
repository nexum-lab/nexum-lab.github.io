/* Estante de livros para amigos: «lendo agora» e «concluídos» (título, autor, capa e, se liberado, % lida).
   Nunca sai insight, nota, sessão de leitura, data nem a fila. Servidor: docs/supabase/2026-12-26-estantes.sql. */
const SH_MAX_READING = 10,
  SH_MAX_DONE = 30;
// Lista enxuta para enviar. Sem a permissão «books» não vai nada; a % só vai com «bookpct».
function shPayload(books, share) {
  const sh = share || {};
  if (sh.books !== true) return [];
  const list = Array.isArray(books)
      ? books.filter((b) => b && typeof b === "object" && String(b.title || "").trim())
      : [],
    shape = (b, s) => {
      const o = {
        t: String(b.title).trim().slice(0, 120),
        a: String(b.author || "")
          .trim()
          .slice(0, 80),
        s,
      };
      if (b.cover && typeof BOOK_COVER_RE !== "undefined" && BOOK_COVER_RE.test(b.cover)) o.c = b.cover;
      if (s === "r" && sh.bookpct === true && Number(b.total) > 0)
        o.p = Math.max(0, Math.min(100, Math.round((Number(b.current || 0) / Number(b.total)) * 100)));
      return o;
    };
  return [
    ...list
      .filter((b) => b.status === "reading")
      .slice(-SH_MAX_READING)
      .map((b) => shape(b, "r")),
    ...(sh.booksdone === true
      ? list
          .filter((b) => b.status === "finished")
          .slice(-SH_MAX_DONE)
          .reverse()
          .map((b) => shape(b, "f"))
      : []),
  ];
}
// Só aceita capa de endereços conhecidos ao mostrar o que veio do servidor.
function shSafeBooks(raw) {
  return (Array.isArray(raw) ? raw : [])
    .filter((b) => b && typeof b === "object" && b.t && (b.s === "r" || b.s === "f"))
    .map((b) => ({
      title: String(b.t).slice(0, 120),
      author: String(b.a || "").slice(0, 80),
      cover: typeof BOOK_COVER_RE !== "undefined" && BOOK_COVER_RE.test(b.c || "") ? b.c : "",
      status: b.s,
      pct:
        Number.isFinite(Number(b.p)) && b.p !== null && b.p !== undefined
          ? Math.max(0, Math.min(100, Number(b.p)))
          : null,
    }));
}
let shRows = null,
  shStatus = "idle", // idle | loading | ready | missing | error
  shLastPush = 0,
  shPushing = false,
  shLastKey = "";
async function shPush(force) {
  if (!sb || !currentUser || shPushing) return;
  if (!force && Date.now() - shLastPush < 3600000) return;
  shPushing = true;
  try {
    if (pfStatus === "idle") await pfLoad();
    if (typeof pfProfile === "undefined" || !pfProfile || pfProfile.share.books !== true) return;
    const list = shPayload(data.books, pfProfile.share),
      key = JSON.stringify(list);
    if (!force && key === shLastKey) return;
    const { error } = await sb.rpc("caverna_shelf_put", { books: list });
    if (!error) {
      shLastPush = Date.now();
      shLastKey = key;
    }
  } catch {
    /* sem rede: tenta na próxima abertura */
  } finally {
    shPushing = false;
  }
}
// Ao salvar o perfil: desligou «livros» (ou ficou invisível) = apaga do servidor; senão reenvia.
async function shAfterProfileSave() {
  if (!sb || !currentUser || typeof pfProfile === "undefined" || !pfProfile) return;
  try {
    if (pfProfile.share.books !== true || pfProfile.visible === false) {
      await sb.rpc("caverna_shelf_clear");
      shLastKey = "";
    } else await shPush(true);
  } catch {
    /* ignora */
  }
  shRows = null;
  if (shStatus !== "missing") shStatus = "idle";
}
async function shLoad() {
  if (!sb || !currentUser || shStatus === "loading") return;
  shStatus = "loading";
  try {
    await shPush(false);
    const { data: r, error } = await sb.rpc("caverna_shelves");
    if (error)
      shStatus = /PGRST202|42883|schema cache|does not exist/i.test(error.code + " " + error.message)
        ? "missing"
        : "error";
    else {
      shRows = Array.isArray(r) ? r : [];
      shStatus = "ready";
    }
  } catch {
    shStatus = "error";
  }
  amRender();
}
function shBookHtml(b) {
  return `<div class="sh-book">${bookCoverHtml({ title: b.title, cover: b.cover }, "sh-cover")}<div class="sh-meta"><strong>${esc(b.title)}</strong>${b.author ? `<div class="meta">${esc(b.author)}</div>` : ""}${b.pct !== null ? `<div class="meta">${b.pct}% lido</div>` : ""}</div></div>`;
}
function shCardHtml() {
  if (typeof pfProfile === "undefined" || !pfProfile || shStatus === "missing") return "";
  let html = `<div class="card sh-card"><h3>📚 Estantes</h3><p class="meta">Só título, autor e capa dos livros que seus amigos liberaram. Sem insights nem anotações.</p>`;
  if (shStatus === "error")
    return (
      html +
      `<p class="meta">Não consegui carregar as estantes agora.</p><button type="button" class="small" data-on-click="shReload()">Tentar de novo</button></div>`
    );
  if (shStatus !== "ready") return html + `<p class="meta">Carregando…</p></div>`;
  const people = (shRows || [])
    .map((r) => {
      const me = currentUser && r.user_id === currentUser.id,
        f = amList && amList.friends.find((x) => x.user_id === r.user_id);
      if (!me && !f) return null;
      return {
        name: me ? "Você" : f.display_name || "@" + f.username,
        p: me ? pfProfile : f,
        books: shSafeBooks(r.books),
      };
    })
    .filter((x) => x && x.books.length);
  if (!people.length) html += `<p class="meta">Ninguém liberou os livros ainda.</p>`;
  for (const x of people) {
    const rd = x.books.filter((b) => b.status === "r"),
      dn = x.books.filter((b) => b.status === "f");
    html += `<div class="sh-person"><div class="row" style="align-items:center">${pfAvatarHtml(x.p, 32)}<strong>${esc(x.name)}</strong></div>`;
    if (rd.length)
      html += `<div class="meta">Lendo agora</div><div class="sh-row">${rd.map(shBookHtml).join("")}</div>`;
    if (dn.length) html += `<div class="meta">Já leu</div><div class="sh-row">${dn.map(shBookHtml).join("")}</div>`;
    html += `</div>`;
  }
  if (!pfProfile.share.books)
    html += `<p class="meta">Para aparecer aqui, ligue «Meus livros» em Configurações → Meu perfil.</p><button type="button" class="small" data-on-click="showPage('settings')">Abrir Meu perfil</button>`;
  return html + `</div>`;
}
window.shReload = () => {
  shStatus = "idle";
  amRender();
};
