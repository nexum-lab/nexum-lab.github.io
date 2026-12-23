/* Controle de acesso: contas novas ficam "pendentes" até a administradora aprovar (tabela caverna_access,
   docs/supabase/2026-12-22-aprovacao-cadastros.sql). O bloqueio de verdade é no servidor; aqui fica a tela de espera
   e a lista de cadastros da administradora. */
function acGateText(status) {
  if (status === "blocked")
    return {
      title: "Conta bloqueada",
      text: "Esta conta foi bloqueada por inatividade. Se você quer voltar a usar o Nexum Lab, fale com o administrador para reativar.",
    };
  if (status === "rejected")
    return {
      title: "Cadastro não aprovado",
      text: "Este cadastro não foi liberado. Se você acha que foi um engano, fale com quem te convidou para o Nexum Lab.",
    };
  return {
    title: "Aguardando aprovação",
    text: "Sua conta foi criada e está esperando a liberação do administrador. Assim que for aprovada, é só tocar em «Verificar de novo».",
  };
}
// Situação da conta: "approved", "pending", "rejected" ou "blocked". Se a tabela ainda não existe no servidor, não bloqueia.
async function acStatus(user) {
  const { data: row, error } = await sb.from("caverna_access").select("status").eq("user_id", user.id).maybeSingle();
  if (error) {
    if (/PGRST205|42P01|schema cache|does not exist/i.test(String(error.code) + " " + String(error.message)))
      return "approved";
    throw error;
  }
  return row && ["approved", "rejected", "blocked"].includes(row.status) ? row.status : "pending";
}
let acGateUser = null;
function acShowGate(status, user) {
  acGateUser = user;
  const t = acGateText(status),
    box = document.getElementById("acGate");
  if (!box) return;
  document.getElementById("authScreen").style.display = "none";
  document.getElementById("appShell").style.display = "none";
  if (status === "pending" && typeof sb !== "undefined" && sb.functions)
    sb.functions.invoke("caverna-push-reminders", { body: { action: "signup_request" } }).catch(() => {});
  box.querySelector("h2").textContent = t.title;
  box.querySelector("p").textContent = t.text;
  box.classList.remove("hidden");
}
function acHideGate() {
  acGateUser = null;
  document.getElementById("acGate")?.classList.add("hidden");
}
window.acRecheck = async () => {
  if (!acGateUser) return;
  try {
    if (await enterApp(acGateUser)) return;
    toast("Ainda aguardando a aprovação.");
  } catch {
    toast("Não consegui verificar agora. Tente de novo.");
  }
};
window.acLogout = async () => {
  acHideGate();
  const { error } = await sb.auth.signOut();
  if (error) toast(error.message);
};

/* ---------- inatividade (funções puras, testadas) ---------- */
const AC_INACTIVE_DAYS = 10,
  AC_WARN_DAYS = 3;
function acBaseMs(r) {
  const t = (v) => {
    const n = v ? Date.parse(v) : NaN;
    return Number.isFinite(n) ? n : 0;
  };
  return Math.max(t(r.last_seen_at), t(r.kept_at), t(r.decided_at), t(r.requested_at));
}
function acDaysSince(r, nowMs) {
  const b = acBaseMs(r);
  return b ? Math.max(0, Math.floor((nowMs - b) / 86400000)) : 0;
}
function acIsInactive(r, nowMs) {
  return r.status === "approved" && acDaysSince(r, nowMs) >= AC_INACTIVE_DAYS;
}
function acSeenLabel(r, nowMs) {
  const d = acDaysSince(r, nowMs);
  return d === 0 ? "ativa hoje" : d === 1 ? "último acesso há 1 dia" : "último acesso há " + d + " dias";
}
function acWarnDefault(days) {
  return (
    "Sua conta no Nexum Lab está sem uso há " +
    days +
    " dias. Se continuar inativa, ela será bloqueada em " +
    AC_WARN_DAYS +
    " dias. Abra o app e toque em «Continuar usando» para manter o acesso."
  );
}

/* ---------- a própria pessoa: registro de acesso e aviso ---------- */
let acWarn = null;
async function acTouch() {
  if (!sb || !currentUser) return;
  try {
    const { data: r, error } = await sb.rpc("caverna_touch");
    if (error) return;
    acWarn = r && r.warn_deadline ? r : null;
  } catch {
    acWarn = null;
  }
  acWarnRender();
}
function acWarnRender() {
  const box = document.getElementById("acWarn");
  if (!box) return;
  if (!acWarn) {
    box.innerHTML = "";
    return;
  }
  const until = new Date(acWarn.warn_deadline).toLocaleDateString("pt-BR");
  box.innerHTML = `<div class="card ac-banner ac-warn"><span>⚠️ <b>Aviso do administrador:</b> ${esc(acWarn.warn_message || "Sua conta está inativa.")} <small>Prazo: ${esc(until)}.</small></span><button type="button" class="small primary" data-on-click="acConfirmActive()">Continuar usando</button></div>`;
}
window.acConfirmActive = async () => {
  const { error } = await sb.rpc("caverna_confirm_active");
  if (error) return toast("Não consegui confirmar agora. Tente de novo.");
  acWarn = null;
  acWarnRender();
  toast("Conta mantida. Obrigado por confirmar!", "ok");
};

/* ---------- administradora: cadastros e contas ---------- */
let acRows = [],
  acWarnFor = "";
async function acAdminLoad() {
  const box = document.getElementById("acList");
  if (!box || !sb || !adminAuthorized) return;
  const { data: rows, error } = await sb.from("caverna_access").select("*").order("requested_at", { ascending: true });
  if (error) {
    acRows = [];
    box.innerHTML = '<p class="meta">A aprovação de cadastros ainda não está ativa no servidor.</p>';
    acBannerRender();
    return;
  }
  acRows = (rows || []).filter((r) => !currentUser || r.user_id !== currentUser.id);
  acAdminRender();
  acBannerRender();
}
function acAdminRender() {
  const box = document.getElementById("acList");
  if (!box) return;
  const when = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR") : "");
  const reqs = acRows.filter((r) => r.status === "pending" || r.status === "rejected");
  box.innerHTML = reqs.length
    ? reqs
        .map(
          (r) =>
            `<div class="listitem"><div class="row" style="flex-wrap:wrap"><div style="flex:1;min-width:200px"><strong>${esc(r.email || "E-mail não informado")}</strong><div class="meta">${r.status === "pending" ? "Aguardando" : "Recusado"} · pedido em ${esc(when(r.requested_at))}</div></div><div class="actions"><button type="button" class="small primary" data-on-click="acDecide('${esc(r.user_id)}','approved')">Aprovar</button>${r.status === "pending" ? `<button type="button" class="small danger" data-on-click="acDecide('${esc(r.user_id)}','rejected')">Recusar</button>` : ""}</div></div></div>`,
        )
        .join("")
    : '<p class="meta">Nenhum cadastro pendente.</p>';
  acAccountsRender();
}
function acAccountsRender() {
  const box = document.getElementById("acAccounts");
  if (!box) return;
  const now = Date.now();
  const list = acRows
    .filter((r) => r.status === "approved" || r.status === "blocked")
    .sort((a, b) => acDaysSince(b, now) - acDaysSince(a, now));
  if (!list.length) {
    box.innerHTML = '<p class="meta">Nenhuma outra conta ativa.</p>';
    return;
  }
  box.innerHTML = list
    .map((r) => {
      const id = esc(r.user_id),
        blocked = r.status === "blocked",
        inactive = acIsInactive(r, now),
        warned = !!r.warn_deadline;
      const state = blocked
        ? "🔒 Bloqueada"
        : warned
          ? "⚠️ Avisada · prazo " + new Date(r.warn_deadline).toLocaleDateString("pt-BR")
          : inactive
            ? "😴 Inativa"
            : "✅ Ativa";
      const actions = blocked
        ? `<button type="button" class="small primary" data-on-click="acDecide('${id}','approved')">Reativar</button>`
        : `<button type="button" class="small" data-on-click="acKeep('${id}')">Manter</button><button type="button" class="small" data-on-click="acWarnOpen('${id}')">Avisar</button><button type="button" class="small danger" data-on-click="acDecide('${id}','blocked')">Bloquear</button>`;
      const form =
        acWarnFor === r.user_id
          ? `<div class="ac-warn-form"><textarea id="acWarnMsg" rows="3" maxlength="500">${esc(acWarnDefault(acDaysSince(r, now)))}</textarea><div class="actions"><button type="button" class="small primary" data-on-click="acWarnSend('${id}')">Enviar aviso (prazo de ${AC_WARN_DAYS} dias)</button><button type="button" class="small" data-on-click="acWarnOpen('')">Cancelar</button></div></div>`
          : "";
      return `<div class="listitem"><div class="row" style="flex-wrap:wrap"><div style="flex:1;min-width:200px"><strong>${esc(r.email || "E-mail não informado")}</strong><div class="meta">${esc(state)} · ${esc(acSeenLabel(r, now))}</div></div><div class="actions">${actions}</div></div>${form}</div>`;
    })
    .join("");
}
function acBannerRender() {
  const box = document.getElementById("acBanner");
  if (!box) return;
  const now = Date.now();
  const n = adminAuthorized ? acRows.filter((r) => r.status === "pending").length : 0;
  const m = adminAuthorized ? acRows.filter((r) => acIsInactive(r, now) && !r.warn_deadline).length : 0;
  box.innerHTML =
    (n
      ? `<div class="card ac-banner"><span>🔔 <b>${n}</b> ${n === 1 ? "cadastro aguardando" : "cadastros aguardando"} sua aprovação</span><button type="button" class="small primary" data-on-click="showPage('admin')">Ver</button></div>`
      : "") +
    (m
      ? `<div class="card ac-banner"><span>😴 <b>${m}</b> ${m === 1 ? "conta inativa" : "contas inativas"} há ${AC_INACTIVE_DAYS}+ dias</span><button type="button" class="small primary" data-on-click="showPage('admin')">Ver</button></div>`
      : "");
}
window.acDecide = async (userId, decision) => {
  const r = acRows.find((x) => x.user_id === userId);
  if (!r || !["approved", "rejected", "blocked"].includes(decision)) return;
  const who = r.email || "esta conta";
  const text =
    decision === "blocked"
      ? `Bloquear ${who}? A pessoa perde o acesso até você reativar. Nada é apagado.`
      : decision === "approved"
        ? r.status === "blocked"
          ? `Reativar ${who}?`
          : `Aprovar o acesso de ${who}?`
        : `Recusar o cadastro de ${who}?`;
  const ok = await askConfirm(text, {
    ok:
      decision === "blocked"
        ? "Bloquear"
        : decision === "approved"
          ? r.status === "blocked"
            ? "Reativar"
            : "Aprovar"
          : "Recusar",
    danger: decision !== "approved",
  });
  if (!ok) return;
  const { error } = await sb.rpc("caverna_decide_access", { target: userId, decision });
  if (error) return toast("Não consegui salvar a decisão agora.");
  toast(
    decision === "approved" ? "Conta liberada." : decision === "blocked" ? "Conta bloqueada." : "Cadastro recusado.",
    "ok",
  );
  await acAdminLoad();
};
window.acKeep = async (userId) => {
  const { error } = await sb.rpc("caverna_keep_access", { target: userId });
  if (error) return toast("Não consegui salvar agora.");
  toast("Conta mantida. A contagem recomeçou.", "ok");
  await acAdminLoad();
};
window.acWarnOpen = (userId) => {
  acWarnFor = userId;
  acAccountsRender();
};
window.acWarnSend = async (userId) => {
  const msg = (document.getElementById("acWarnMsg")?.value || "").trim();
  if (!msg) return toast("Escreva a mensagem do aviso.");
  const { error } = await sb.rpc("caverna_warn_access", { target: userId, message: msg });
  if (error) return toast("Não consegui enviar o aviso agora.");
  acWarnFor = "";
  toast("Aviso enviado. Se a pessoa não confirmar em " + AC_WARN_DAYS + " dias, a conta é bloqueada.", "ok");
  await acAdminLoad();
};
