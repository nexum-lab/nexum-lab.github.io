/* Perfil: @usuário, nome, frase, foto (ou avatar com emoji) e o que o usuário aceita compartilhar com amigos.
   Tabela caverna_profiles e bucket privado caverna-avatars (docs/supabase/2026-12-22-perfil.sql). */
// on = valor padrão para perfis NOVOS. mod = módulo onde o controle aparece (habits, training, study, books).
const PF_SHARE = [
  { k: "streak", mod: "habits", on: true, label: "Minha sequência de dias de hábitos" },
  { k: "habits", mod: "habits", on: true, label: "Meu % de hábitos cumpridos" },
  { k: "trainstreak", mod: "training", on: true, label: "Minha sequência de dias treinados" },
  { k: "workouts", mod: "training", on: true, label: "Meus treinos da semana" },
  { k: "study", mod: "study", on: true, label: "Meu tempo de estudo da semana" },
  { k: "books", mod: "books", on: true, label: "Livros que estou lendo (título, autor e capa)" },
  { k: "booksdone", mod: "books", on: true, label: "Livros que já li" },
  { k: "bookpct", mod: "books", on: true, label: "% lida dos livros que estou lendo" },
  { k: "screens", mod: "screens", on: true, label: "Filmes e séries que já vi (título, nota e pôster)" },
  { k: "screenreviews", mod: "screens", on: true, label: "Minhas resenhas de filmes e séries" },
  { k: "games", mod: "games", on: true, label: "Jogos que joguei ou zerei (título, nota, horas e capa)" },
  { k: "gamereviews", mod: "games", on: true, label: "Minhas resenhas de jogos" },
  { k: "trophies", mod: "trophies", on: true, label: "Meus troféus (nível, totais e platinas)" },
];
const PF_MODULES = {
  habits: ["Hábitos", "habits"],
  training: ["Treino", "training"],
  study: ["Estudo", "study"],
  books: ["Biblioteca", "books"],
  screens: ["Filmes e séries", "screens"],
  games: ["Games", "games"],
  trophies: ["Troféus", "trophies"],
};
// Padrão de compartilhamento de um perfil novo: tudo ligado (só amigos aceitos veem; nunca finanças, sonhos, notas, peso,
// humor, Mentor nem medicação). Perfis antigos não mudam.
function pfDefaultShare() {
  const o = {};
  for (const x of PF_SHARE) o[x.k] = x.on === true;
  return o;
}
const pfEmojis = () => ["🦁", "🐺", "🦅", "🐯", "🔥", "⚡", "🚀", "🌟", "🧠", "💪", "📚", "🎯"];
function pfColors() {
  return ["#7c3aed", "#059669", "#dc2626", "#2563eb", "#d97706", "#db2777"];
}
function pfReserved() {
  return ["admin", "administrador", "nexum", "nexumlab", "suporte", "support", "root", "mentor", "caverna"];
}
function pfCleanUsername(v) {
  return String(v || "")
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/[^a-z0-9_]/g, "")
    .slice(0, 20);
}
function pfUsernameError(u) {
  if (u.length < 3) return "O @ precisa ter pelo menos 3 caracteres (letras, números ou _).";
  if (pfReserved().includes(u)) return "Esse @ é reservado. Escolha outro.";
  return "";
}
function pfInitials(name) {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}
// Garante a forma do perfil vindo do banco (ou de um rascunho).
function pfNormalize(row) {
  const r = row && typeof row === "object" ? row : {},
    sh = r.share && typeof r.share === "object" ? r.share : {},
    share = {};
  for (const x of PF_SHARE) share[x.k] = sh[x.k] === true;
  return {
    username: pfCleanUsername(r.username),
    display_name: String(r.display_name || "").slice(0, 40),
    bio: String(r.bio || "").slice(0, 120),
    avatar_path: r.avatar_path ? String(r.avatar_path) : "",
    avatar_emoji: r.avatar_emoji ? String(r.avatar_emoji).slice(0, 8) : "",
    avatar_color: pfColors().includes(r.avatar_color) ? r.avatar_color : pfColors()[0],
    share,
    visible: r.visible !== false,
  };
}

/* ---------- estado e rede ---------- */
let pfProfile = null, // perfil salvo (normalizado) ou null se ainda não criou
  pfDraft = null,
  pfUserId = "",
  pfStatus = "idle"; // idle | loading | ready | missing | error
const pfUrls = new Map(); // caminho da foto -> URL local
const pfUrl = (path) => pfUrls.get(path) || "";
async function pfLoad() {
  if (!sb || !currentUser) return;
  if (pfUserId === currentUser.id && (pfStatus === "ready" || pfStatus === "missing")) return;
  pfUserId = currentUser.id;
  pfStatus = "loading";
  try {
    const { data: row, error } = await sb
      .from("caverna_profiles")
      .select("*")
      .eq("user_id", currentUser.id)
      .maybeSingle();
    if (error) {
      pfStatus = /PGRST205|42P01|schema cache|does not exist/i.test(error.code + " " + error.message)
        ? "missing"
        : "error";
    } else {
      pfProfile = row ? pfNormalize(row) : null;
      if (typeof nvChromeRender === "function") nvChromeRender();
      pfDraft = null;
      pfStatus = "ready";
    }
  } catch {
    pfStatus = "error";
  }
  if (pfStatus === "ready" && pfProfile && pfProfile.avatar_path) await pfFetchPhoto(pfProfile.avatar_path);
  pfRender();
  pfShareCardsRender();
  if (typeof amRender === "function" && !document.getElementById("page-friends")?.classList.contains("hidden"))
    amRender();
}
async function pfFetchPhoto(path) {
  if (!path || pfUrls.has(path) || !sb) return;
  try {
    const { data: blob, error } = await sb.storage.from("caverna-avatars").download(path);
    if (!error && blob) pfUrls.set(path, URL.createObjectURL(blob));
  } catch {
    /* sem foto: mostra o avatar de letra */
  }
}

/* ---------- avatar ---------- */
function pfAvatarHtml(p, size = 96) {
  const q = p || {},
    st = `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.46)}px`,
    url = q.avatar_path ? pfUrl(q.avatar_path) : "";
  if (url) return `<span class="pf-av" style="${st}"><img alt="Foto de perfil" src="${esc(url)}"></span>`;
  return `<span class="pf-av" style="${st};background:${esc(q.avatar_color || pfColors()[0])}">${
    q.avatar_emoji ? esc(q.avatar_emoji) : esc(pfInitials(q.display_name || q.username))
  }</span>`;
}
// Recorta a foto em quadrado 512×512 (JPEG) para ficar leve.
async function pfSquare(file) {
  let bmp = null;
  try {
    if (typeof createImageBitmap === "function")
      bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    bmp = null;
  }
  if (!bmp)
    bmp = await new Promise((resolve) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => resolve(null);
      im.src = URL.createObjectURL(file);
    });
  if (!bmp) return null;
  const side = Math.min(bmp.width, bmp.height),
    cv = document.createElement("canvas");
  cv.width = cv.height = 512;
  cv.getContext("2d").drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, 512, 512);
  return new Promise((r) => cv.toBlob(r, "image/jpeg", 0.85));
}

/* ---------- tela ---------- */
function pfSyncDraft() {
  const g = (id) => document.getElementById(id);
  if (!pfDraft || !g("pfUser")) return;
  pfDraft.username = pfCleanUsername(g("pfUser").value);
  pfDraft.display_name = g("pfName").value.slice(0, 40);
  pfDraft.bio = g("pfBio").value.slice(0, 120);
  for (const x of PF_SHARE) if (g("pfSh_" + x.k)) pfDraft.share[x.k] = g("pfSh_" + x.k).checked;
  pfDraft.visible = !g("pfHide")?.checked;
}
function pfRender() {
  const box = document.getElementById("pfRoot");
  if (!box) return;
  if (!sb || !currentUser) {
    box.innerHTML = '<p class="meta">Entre na sua conta para criar o perfil.</p>';
    return;
  }
  if (pfStatus === "idle") pfLoad();
  if (pfStatus === "loading" || pfStatus === "idle") {
    box.innerHTML = '<p class="meta">Carregando perfil…</p>';
    return;
  }
  if (pfStatus === "missing" || pfStatus === "error") {
    box.innerHTML = `<p class="meta">${pfStatus === "missing" ? "O perfil ainda não está disponível nesta versão do servidor." : "Não consegui carregar o perfil agora. Tente de novo mais tarde."}</p>`;
    return;
  }
  if (!pfDraft)
    pfDraft = pfNormalize(
      pfProfile || { display_name: (data.panel && data.panel.name) || "", share: pfDefaultShare() },
    );
  const d = pfDraft;
  box.innerHTML =
    `<div class="pf-head">${pfAvatarHtml(d, 96)}<div class="pf-actions">` +
    `<label class="st-upload">📷 Tirar foto<input type="file" accept="image/*" capture="user" data-on-change="pfPhoto(this)"></label>` +
    `<label class="st-upload">🖼 Escolher da galeria<input type="file" accept="image/*" data-on-change="pfPhoto(this)"></label>` +
    `${d.avatar_path ? '<button type="button" class="small" data-on-click="pfRemovePhoto()">Remover foto</button>' : ""}</div></div>` +
    `<label>Ou use um avatar</label><div class="st-chips pf-emojis">${pfEmojis()
      .map(
        (e) =>
          `<button type="button" class="small${!d.avatar_path && d.avatar_emoji === e ? " primary" : ""}" data-on-click="pfPickEmoji('${e}')">${e}</button>`,
      )
      .join(
        "",
      )}<button type="button" class="small${!d.avatar_path && !d.avatar_emoji ? " primary" : ""}" data-on-click="pfPickEmoji('')">Letras</button></div>` +
    `<div class="pf-colors">${pfColors()
      .map(
        (c) =>
          `<button type="button" class="pf-color${d.avatar_color === c ? " on" : ""}" style="background:${c}" aria-label="Cor do avatar" data-on-click="pfPickColor('${c}')"></button>`,
      )
      .join("")}</div>` +
    `<label for="pfUser">@usuário</label><input id="pfUser" maxlength="20" autocomplete="off" autocapitalize="none" placeholder="seunome" value="${esc(d.username)}"><small class="meta">Seus amigos vão te encontrar por esse @. Letras minúsculas, números e _ (3 a 20).</small>` +
    `<label for="pfName">Nome de exibição</label><input id="pfName" maxlength="40" placeholder="Como você quer aparecer" value="${esc(d.display_name)}">` +
    `<label for="pfBio">Frase (opcional)</label><input id="pfBio" maxlength="120" placeholder="Uma frase curta sobre você" value="${esc(d.bio)}">` +
    `<h4 style="margin-top:14px">O que meus amigos poderão ver</h4>` +
    (pfProfile ? pfShareSummaryHtml() : pfShareCreateHtml(d)) +
    `<label class="as-check"><input type="checkbox" id="pfHide" ${d.visible ? "" : "checked"}> Modo invisível (pausa tudo, sem desfazer nada)</label>` +
    `<div class="actions" style="margin-top:12px"><button type="button" class="primary" data-on-click="pfSave()">${pfProfile ? "Salvar perfil" : "Criar perfil"}</button>${pfProfile ? '<button type="button" class="small danger" data-on-click="pfDelete()">Excluir perfil</button>' : ""}</div>` +
    `<small class="meta">${pfProfile ? "Perfil criado. As amizades chegam na próxima etapa." : "Seu perfil só fica visível para você por enquanto."}</small>`;
}
// Na criação do perfil: lista com o padrão já marcado, para a pessoa ver e desligar na hora.
function pfShareCreateHtml(d) {
  return (
    `<p class="meta">Só seus amigos aceitos veem, e só o número ou título. Já vem ligado: livros que estou lendo, % de hábitos e dias treinados. Desligue o que quiser agora; depois cada controle fica no módulo correspondente. Finanças, sonhos, anotações, cargas, peso, humor e Mentor nunca são compartilhados.</p>` +
    PF_SHARE.map(
      (x) =>
        `<label class="as-check"><input type="checkbox" id="pfSh_${x.k}" ${d.share[x.k] ? "checked" : ""}> ${esc(x.label)}</label>`,
    ).join("")
  );
}
// Depois de criado: só um resumo. Os controles ficam em cada módulo.
function pfShareSummaryHtml() {
  const on = PF_SHARE.filter((x) => pfProfile.share[x.k]);
  return (
    `<p class="meta">${on.length ? "Compartilhando com amigos aceitos:" : "Você não está compartilhando nada."}</p>` +
    (on.length
      ? `<ul class="pf-sum">${on.map((x) => `<li>${esc(x.label)} <span class="meta">(${esc(PF_MODULES[x.mod][0])})</span></li>`).join("")}</ul>`
      : "") +
    `<p class="meta">Para mudar, abra o módulo (Hábitos, Treino, Estudo ou Biblioteca) e use o cartão «Mostrar para amigos».</p>` +
    `<div class="st-chips">${Object.entries(PF_MODULES)
      .map(([, [n, pg]]) => `<button type="button" class="small" data-on-click="showPage('${pg}')">${n}</button>`)
      .join(
        "",
      )}${on.length < PF_SHARE.length ? '<button type="button" class="small" data-on-click="pfShareAll()">Compartilhar tudo</button>' : ""}${on.length ? '<button type="button" class="small danger" data-on-click="pfStopAll()">Parar de compartilhar tudo</button>' : ""}</div>`
  );
}
// Grava um novo conjunto de compartilhamento e avisa placar e estantes (que apagam o que foi desligado).
async function pfApplyShare(share) {
  if (!sb || !currentUser || !pfProfile) return false;
  const { error } = await sb
    .from("caverna_profiles")
    .update({ share, updated_at: new Date().toISOString() })
    .eq("user_id", currentUser.id);
  if (error) {
    toast("Não consegui salvar agora. Tente de novo.");
    return false;
  }
  pfProfile = { ...pfProfile, share };
  if (pfDraft) pfDraft.share = { ...share };
  if (typeof plAfterProfileSave === "function") plAfterProfileSave();
  if (typeof shAfterProfileSave === "function") shAfterProfileSave();
  if (typeof fpAfterProfileSave === "function") fpAfterProfileSave();
  if (typeof tvAfterProfileSave === "function") tvAfterProfileSave();
  if (typeof gmAfterProfileSave === "function") gmAfterProfileSave();
  if (typeof trAfterProfileSave === "function") trAfterProfileSave();
  if (typeof lsAfterProfileSave === "function") lsAfterProfileSave();
  pfShareCardsRender();
  pfRender();
  return true;
}
window.pfSetShare = async (k, on) => {
  if (!PF_SHARE.some((x) => x.k === k)) return;
  if (await pfApplyShare({ ...pfProfile.share, [k]: on === true }))
    toast(on === true ? "Compartilhando." : "Parei de compartilhar.", "ok");
};
window.pfShareAll = async () => {
  if (!pfProfile) return;
  const all = {};
  for (const x of PF_SHARE) all[x.k] = typeof moPageOn === "function" ? moPageOn(PF_MODULES[x.mod][1]) : true;
  if (await pfApplyShare(all)) toast("Compartilhando tudo com seus amigos aceitos.", "ok");
};
window.pfStopAll = async () => {
  if (!pfProfile) return;
  const off = {};
  for (const x of PF_SHARE) off[x.k] = false;
  if (await pfApplyShare(off)) toast("Você não compartilha mais nada.", "ok");
};
// Cartão «Mostrar para amigos» dentro de cada módulo (elementos com data-share-card="habits|training|study|books").
function pfShareCardsRender() {
  if (sb && currentUser && pfStatus === "idle") pfLoad();
  for (const el of document.querySelectorAll("[data-share-card]")) {
    const mod = el.dataset.shareCard,
      items = PF_SHARE.filter((x) => x.mod === mod);
    let html = "";
    if (!sb || !currentUser) html = "";
    else if (pfStatus === "idle" || pfStatus === "loading") html = "";
    else if (pfStatus !== "ready") html = "";
    else if (!pfProfile)
      html = `<h3>👥 Mostrar para amigos</h3><p class="meta">Crie seu perfil para escolher o que seus amigos veem.</p><button type="button" class="small" data-on-click="showPage('settings')">Criar perfil</button>`;
    else
      html =
        `<h3>👥 Mostrar para amigos</h3><p class="meta">Só amigos aceitos veem. Desligou, some na hora.</p>` +
        items
          .map(
            (x) =>
              `<label class="as-check"><input type="checkbox" ${pfProfile.share[x.k] ? "checked" : ""} data-on-change="pfSetShare('${x.k}', this.checked)"> ${esc(x.label)}</label>`,
          )
          .join("");
    if (el.dataset.rendered !== html) {
      el.dataset.rendered = html;
      el.innerHTML = html;
      el.classList.toggle("hidden", !html);
    }
  }
}
window.pfPickEmoji = (e) => {
  pfSyncDraft();
  pfDraft.avatar_emoji = e;
  pfDraft.avatar_path = "";
  pfRender();
};
window.pfPickColor = (c) => {
  pfSyncDraft();
  if (pfColors().includes(c)) pfDraft.avatar_color = c;
  pfRender();
};
window.pfRemovePhoto = () => {
  pfSyncDraft();
  pfDraft.avatar_path = "";
  pfRender();
};
window.pfPhoto = async (input) => {
  const file = input.files && input.files[0];
  input.value = "";
  if (!file) return;
  if (!/^image\//.test(file.type || "")) return toast("Escolha uma imagem.");
  if (!sb || !currentUser) return toast("Entre na sua conta para enviar a foto.");
  pfSyncDraft();
  const blob = await pfSquare(file);
  if (!blob) return toast("Não consegui abrir essa foto.");
  const path = `${currentUser.id}/avatar-${Date.now()}.jpg`,
    { error } = await sb.storage.from("caverna-avatars").upload(path, blob, { contentType: "image/jpeg" });
  if (error) return toast("Não consegui enviar a foto agora.");
  pfUrls.set(path, URL.createObjectURL(blob));
  pfDraft.avatar_path = path;
  pfDraft.avatar_emoji = "";
  pfRender();
  toast("Foto pronta. Toque em salvar perfil.", "ok");
};
window.pfSave = async () => {
  if (!sb || !currentUser) return;
  pfSyncDraft();
  const d = pfDraft,
    err = pfUsernameError(d.username);
  if (err) return toast(err);
  if (!d.display_name.trim()) return toast("Escreva o nome que vai aparecer para seus amigos.");
  const row = {
    ...d,
    display_name: d.display_name.trim(),
    user_id: currentUser.id,
    updated_at: new Date().toISOString(),
  };
  for (const k of ["avatar_path", "avatar_emoji"]) row[k] = row[k] || null;
  const { error } = await sb.from("caverna_profiles").upsert(row, { onConflict: "user_id" });
  if (error) {
    if (error.code === "23505") return toast("Esse @ já está em uso. Escolha outro.");
    return toast("Não consegui salvar o perfil agora.");
  }
  const old = pfProfile && pfProfile.avatar_path;
  pfProfile = pfNormalize(row);
  pfDraft = null;
  if (old && old !== pfProfile.avatar_path)
    sb.storage
      .from("caverna-avatars")
      .remove([old])
      .catch(() => {});
  toast("Perfil salvo.", "ok");
  pfRender();
  if (typeof plAfterProfileSave === "function") plAfterProfileSave();
  if (typeof shAfterProfileSave === "function") shAfterProfileSave();
  if (typeof fpAfterProfileSave === "function") fpAfterProfileSave();
  if (typeof tvAfterProfileSave === "function") tvAfterProfileSave();
  if (typeof gmAfterProfileSave === "function") gmAfterProfileSave();
  if (typeof trAfterProfileSave === "function") trAfterProfileSave();
  if (typeof lsAfterProfileSave === "function") lsAfterProfileSave();
};
window.pfDelete = async () => {
  if (!pfProfile || !sb || !currentUser) return;
  if (
    !(await askConfirm("Excluir seu perfil e a foto? Seus dados do app não são afetados.", {
      ok: "Excluir",
      cancel: "Voltar",
      danger: true,
    }))
  )
    return;
  const { error } = await sb.from("caverna_profiles").delete().eq("user_id", currentUser.id);
  if (error) return toast("Não consegui excluir agora.");
  if (pfProfile.avatar_path)
    sb.storage
      .from("caverna-avatars")
      .remove([pfProfile.avatar_path])
      .catch(() => {});
  pfProfile = null;
  pfDraft = null;
  if (sb)
    sb.rpc("caverna_stats_clear").then(
      () => {},
      () => {},
    );
  if (typeof lsClearAll === "function") lsClearAll();
  toast("Perfil excluído.", "ok");
  pfRender();
};
