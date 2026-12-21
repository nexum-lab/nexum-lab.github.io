/* Listas compartilhadas de filmes e séries e de games. Cada lista tem o próprio interruptor «Mostrar para amigos»
   (desligado por padrão). Só vão título, ano, capa e nota; resenhas, fila, pausados e abandonados nunca saem do
   aparelho. Servidor: docs/supabase/2027-01-01-listas.sql. Os amigos podem copiar um título para a própria fila. */
const LS_MAX_LISTS = 10;
const LS_MAX_ITEMS = 40;
// Itens de uma lista que podem ser vistos por amigos: os mesmos status que cada módulo já compartilha.
function lsEligible(kind, item) {
  if (kind === "screens") return item.status === "seen" || (item.type === "s" && item.status === "watching");
  return item.status === "playing" || item.status === "done" || item.status === "platinum";
}
// Lista enxuta para o servidor: só listas marcadas como compartilhadas e com ao menos um item liberado.
function lsPayload(kind, lists, items) {
  const norm = kind === "screens" ? tvNormalizeItem : gmNormalizeItem,
    all = (Array.isArray(items) ? items : []).map(norm).filter((i) => i.title && lsEligible(kind, i));
  return (Array.isArray(lists) ? lists : [])
    .filter((l) => l && l.shared === true && typeof l.id === "string" && String(l.name || "").trim())
    .slice(0, LS_MAX_LISTS)
    .map((l) => ({
      n: String(l.name).trim().slice(0, 40),
      i: all
        .filter((i) => i.lists.includes(l.id))
        .slice(0, LS_MAX_ITEMS)
        .map((i) => {
          const o = { t: i.title };
          if (i.year) o.y = i.year;
          if (i.rating) o.r = i.rating;
          if (kind === "screens") {
            o.k = i.type;
            if (i.poster) o.c = i.poster;
          } else {
            if (i.platform) o.l = i.platform;
            if (i.cover) o.c = i.cover;
          }
          return o;
        }),
    }))
    .filter((l) => l.i.length);
}
// Listas vindas do servidor (de um amigo): só forma segura.
function lsSafe(kind, raw) {
  const okCover = kind === "screens" ? tvPosterOk : gmCoverOk;
  return (Array.isArray(raw) ? raw : [])
    .filter((l) => l && typeof l === "object" && l.n && Array.isArray(l.i))
    .slice(0, LS_MAX_LISTS)
    .map((l) => ({
      name: String(l.n).slice(0, 40),
      items: l.i
        .filter((b) => b && typeof b === "object" && b.t)
        .slice(0, LS_MAX_ITEMS)
        .map((b) => ({
          title: String(b.t).slice(0, 120),
          year: Number.isFinite(Number(b.y)) ? Number(b.y) : null,
          rating: Math.max(0, Math.min(10, Math.round(Number(b.r) || 0))),
          cover: okCover(b.c) ? b.c : "",
          type: b.k === "s" ? "s" : "m",
          platform: String(b.l || "").slice(0, 30),
        })),
    }))
    .filter((l) => l.items.length);
}
// Já tenho este título (mesmo nome e ano) no meu diário?
function lsHasItem(items, title, year) {
  const t = String(title || "")
    .trim()
    .toLowerCase();
  return (Array.isArray(items) ? items : []).some(
    (i) =>
      i &&
      String(i.title || "")
        .trim()
        .toLowerCase() === t &&
      (!year || !i.year || Number(i.year) === Number(year)),
  );
}

/* ---------- interruptor por lista ---------- */
function lsToggleHtml(kind, list) {
  return (
    `<label class="as-check ls-share"><input type="checkbox" ${list.shared === true ? "checked" : ""} ` +
    `data-on-change="lsShare('${kind}','${esc(list.id)}',this.checked)"> Mostrar para amigos</label>` +
    `<small class="meta">${kind === "screens" ? "Vão só filmes e séries vistos ou em andamento, com ano, capa e nota." : "Vão só jogos jogando, zerados ou 100%, com ano, capa e nota."} Fila e resenhas ficam só com você.</small>`
  );
}
function lsListsOf(kind) {
  return kind === "screens" ? tvData().lists : gmData().lists;
}
window.lsShare = (kind, id, on) => {
  if (kind !== "screens" && kind !== "games") return;
  const l = lsListsOf(kind).find((x) => x.id === id);
  if (!l) return;
  l.shared = on === true;
  save();
  lsPush(true);
  toast(on === true ? "Lista visível para amigos." : "Lista escondida dos amigos.", "ok");
};

/* ---------- envio ao servidor ---------- */
let lsLastPush = 0,
  lsLastKey = "",
  lsPushing = false;
async function lsPush(force) {
  if (!sb || !currentUser || lsPushing) return;
  if (!force && Date.now() - lsLastPush < 3600000) return;
  lsPushing = true;
  try {
    if (pfStatus === "idle") await pfLoad();
    if (typeof pfProfile === "undefined" || !pfProfile) return;
    const visible = pfProfile.visible !== false,
      pay = {
        screens: visible ? lsPayload("screens", tvData().lists, tvData().items) : [],
        games: visible ? lsPayload("games", gmData().lists, gmData().items) : [],
      },
      key = JSON.stringify(pay);
    if (!force && key === lsLastKey) return;
    let ok = true;
    for (const kind of ["screens", "games"]) {
      const { error } = await sb.rpc("caverna_lists_put", { kind, lists: pay[kind] });
      if (error) ok = false;
    }
    if (ok) {
      lsLastPush = Date.now();
      lsLastKey = key;
    }
  } catch {
    /* sem rede: tenta na próxima abertura */
  } finally {
    lsPushing = false;
  }
}
function lsAfterProfileSave() {
  lsLastKey = "";
  return lsPush(true);
}
function lsClearAll() {
  if (!sb || !currentUser) return;
  sb.rpc("caverna_lists_clear", { kind: null }).then(
    () => {
      lsLastKey = "";
    },
    () => {},
  );
}

/* ---------- perfil do amigo ---------- */
let lsFriend = { screens: [], games: [] };
function lsHas(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  return lsSafe("screens", r.screens).length + lsSafe("games", r.games).length > 0;
}
function lsSharedHtml(raw, canAdd) {
  const r = raw && typeof raw === "object" ? raw : {};
  lsFriend = { screens: lsSafe("screens", r.screens), games: lsSafe("games", r.games) };
  const block = (kind, icon, noun) =>
    lsFriend[kind]
      .map(
        (l, li) =>
          `<div class="card"><h3>${icon} ${esc(l.name)}</h3><div class="tv-grid">${l.items
            .map((i, ii) => {
              const mine = lsHasItem(kind === "screens" ? tvData().items : gmData().items, i.title, i.year),
                cov =
                  kind === "screens"
                    ? tvPosterHtml({ title: i.title, poster: i.cover })
                    : gmCoverHtml({ title: i.title, cover: i.cover }),
                sub = [kind === "games" ? i.platform : "", i.year || ""].filter(Boolean).join(" · ");
              return (
                `<div class="tv-card">${cov}<strong>${esc(i.title)}</strong><span class="meta">${esc(sub)}${i.rating ? (sub ? " · " : "") + tvStars(i.rating) : ""}</span>` +
                (canAdd
                  ? mine
                    ? `<span class="meta">✓ Já está nos seus ${noun}</span>`
                    : `<button type="button" class="small" data-on-click="lsAdd('${kind}',${li},${ii})">＋ ${kind === "screens" ? "Para ver" : "Para jogar"}</button>`
                  : "") +
                `</div>`
              );
            })
            .join("")}</div></div>`,
      )
      .join("");
  return block("screens", "🎬", "filmes e séries") + block("games", "🎮", "games");
}
window.lsAdd = (kind, li, ii) => {
  const it = lsFriend[kind] && lsFriend[kind][Number(li)] && lsFriend[kind][Number(li)].items[Number(ii)];
  if (!it) return;
  if (kind === "screens") {
    const S = tvData();
    if (lsHasItem(S.items, it.title, it.year)) return toast("Já está nos seus filmes e séries.");
    S.items.push(
      tvNormalizeItem({ id: uid(), type: it.type, title: it.title, year: it.year, poster: it.cover, status: "want" }),
    );
  } else {
    const S = gmData();
    if (lsHasItem(S.items, it.title, it.year)) return toast("Já está nos seus games.");
    S.items.push(
      gmNormalizeItem({
        id: uid(),
        title: it.title,
        year: it.year,
        cover: it.cover,
        platform: it.platform,
        status: "queue",
        date: today(),
      }),
    );
  }
  save();
  toast(kind === "screens" ? "Adicionado em «Quero ver». 🎬" : "Adicionado à sua fila de games. 🎮", "ok");
  if (typeof fpRender === "function") fpRender();
};
