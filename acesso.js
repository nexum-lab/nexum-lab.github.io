/* Controle de acesso: contas novas ficam "pendentes" até a administradora aprovar (tabela caverna_access,
   docs/supabase/2026-12-22-aprovacao-cadastros.sql). O bloqueio de verdade é no servidor; aqui fica a tela de espera
   e a lista de cadastros da administradora. */
function acGateText(status) {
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
// Situação da conta: "approved", "pending" ou "rejected". Se a tabela ainda não existe no servidor, não bloqueia.
async function acStatus(user) {
  const { data: row, error } = await sb.from("caverna_access").select("status").eq("user_id", user.id).maybeSingle();
  if (error) {
    if (/PGRST205|42P01|schema cache|does not exist/i.test(String(error.code) + " " + String(error.message)))
      return "approved";
    throw error;
  }
  return row && ["approved", "rejected"].includes(row.status) ? row.status : "pending";
}
let acGateUser = null;
function acShowGate(status, user) {
  acGateUser = user;
  const t = acGateText(status),
    box = document.getElementById("acGate");
  if (!box) return;
  document.getElementById("authScreen").style.display = "none";
  document.getElementById("appShell").style.display = "none";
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

/* ---------- administradora: cadastros ---------- */
let acRows = [];
async function acAdminLoad() {
  const box = document.getElementById("acList");
  if (!box || !sb || !adminAuthorized) return;
  const { data: rows, error } = await sb
    .from("caverna_access")
    .select("user_id,email,status,requested_at")
    .in("status", ["pending", "rejected"])
    .order("requested_at", { ascending: true });
  if (error) {
    acRows = [];
    box.innerHTML = '<p class="meta">A aprovação de cadastros ainda não está ativa no servidor.</p>';
    acBannerRender();
    return;
  }
  acRows = rows || [];
  acAdminRender();
  acBannerRender();
}
function acAdminRender() {
  const box = document.getElementById("acList");
  if (!box) return;
  const when = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR") : "");
  box.innerHTML = acRows.length
    ? acRows
        .map(
          (r) =>
            `<div class="listitem"><div class="row" style="flex-wrap:wrap"><div style="flex:1;min-width:200px"><strong>${esc(r.email || "E-mail não informado")}</strong><div class="meta">${r.status === "pending" ? "Aguardando" : "Recusado"} · pedido em ${esc(when(r.requested_at))}</div></div><div class="actions"><button type="button" class="small primary" data-on-click="acDecide('${esc(r.user_id)}','approved')">Aprovar</button>${r.status === "pending" ? `<button type="button" class="small danger" data-on-click="acDecide('${esc(r.user_id)}','rejected')">Recusar</button>` : ""}</div></div></div>`,
        )
        .join("")
    : '<p class="meta">Nenhum cadastro pendente.</p>';
}
function acBannerRender() {
  const box = document.getElementById("acBanner");
  if (!box) return;
  const n = adminAuthorized ? acRows.filter((r) => r.status === "pending").length : 0;
  box.innerHTML = n
    ? `<div class="card ac-banner"><span>🔔 <b>${n}</b> ${n === 1 ? "cadastro aguardando" : "cadastros aguardando"} sua aprovação</span><button type="button" class="small primary" data-on-click="showPage('admin')">Ver</button></div>`
    : "";
}
window.acDecide = async (userId, decision) => {
  const r = acRows.find((x) => x.user_id === userId);
  if (!r || !["approved", "rejected"].includes(decision)) return;
  const ok = await askConfirm(
    decision === "approved"
      ? `Aprovar o acesso de ${r.email || "esta conta"}?`
      : `Recusar o cadastro de ${r.email || "esta conta"}?`,
    { ok: decision === "approved" ? "Aprovar" : "Recusar", danger: decision !== "approved" },
  );
  if (!ok) return;
  const { error } = await sb.rpc("caverna_decide_access", { target: userId, decision });
  if (error) return toast("Não consegui salvar a decisão agora.");
  toast(decision === "approved" ? "Conta aprovada." : "Cadastro recusado.", "ok");
  await acAdminLoad();
};
