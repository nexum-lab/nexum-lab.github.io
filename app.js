/* ===== Ações declarativas (substitui onclick/onchange/onsubmit inline; compatível com CSP sem 'unsafe-inline') =====
   Elementos usam atributos data-on-click, data-on-change e data-on-submit com uma chamada do tipo nome(arg, ...).
   Os argumentos aceitos são literais ('texto', 123, true/false/null) e os atalhos event, this.value, this.checked.
   Nada é avaliado como código: apenas funções globais já existentes são chamadas pelo nome. */
(function () {
  const CALL = /^\s*([A-Za-z_$][\w$]*)\s*\(([\s\S]*)\)\s*;?\s*$/;
  function splitArgs(src) {
    const out = [];
    let cur = "",
      q = null;
    for (let i = 0; i < src.length; i++) {
      const c = src[i];
      if (q) {
        cur += c;
        if (c === "\\") {
          cur += src[++i] || "";
        } else if (c === q) q = null;
        continue;
      }
      if (c === "'" || c === '"') {
        q = c;
        cur += c;
        continue;
      }
      if (c === ",") {
        out.push(cur.trim());
        cur = "";
        continue;
      }
      cur += c;
    }
    if (cur.trim() !== "" || out.length) out.push(cur.trim());
    return out;
  }
  function parseArg(a, el, ev) {
    if (a === "event") return ev;
    if (a === "this") return el;
    if (a === "this.value") return el.value;
    if (a === "this.checked") return el.checked;
    if (a === "true") return true;
    if (a === "false") return false;
    if (a === "null") return null;
    if (/^-?\d+(\.\d+)?$/.test(a)) return Number(a);
    const m = /^(['"])([\s\S]*)\1$/.exec(a);
    if (m) return m[2].replace(/\\(.)/g, "$1");
    throw new Error("Argumento não suportado em ação: " + a);
  }
  function run(el, expr, ev) {
    const m = CALL.exec(expr);
    if (!m) throw new Error("Ação inválida: " + expr);
    const fn = window[m[1]];
    if (typeof fn !== "function") throw new Error("Ação desconhecida: " + m[1]);
    return fn.apply(
      el,
      splitArgs(m[2]).map((a) => parseArg(a, el, ev)),
    );
  }
  function dispatch(type) {
    const attr = "data-on-" + type;
    document.addEventListener(type, (ev) => {
      for (let el = ev.target instanceof Element ? ev.target : null; el; el = el.parentElement) {
        const expr = el.getAttribute(attr);
        if (expr === null) continue;
        try {
          const r = run(el, expr, ev);
          if (r && typeof r.catch === "function") r.catch((e) => console.error(e));
        } catch (e) {
          console.error(e);
        }
        if (ev.cancelBubble) break;
      }
    });
  }
  ["click", "change", "submit"].forEach(dispatch);
})();

// Edge Function com resposta 4xx/5xx: o supabase-js devolve só `error`, e o corpo ({ error: "not_configured" }…) fica em error.context.
async function fnBody(res) {
  if (res && res.data) return res.data;
  try {
    const c = res && res.error && res.error.context;
    if (c && typeof c.json === "function") {
      const j = await c.json();
      return j && typeof j === "object" ? j : null;
    }
  } catch {}
  return null;
}
function toast(msg, type) {
  let box = document.getElementById("toastBox");
  if (!box) {
    box = document.createElement("div");
    box.id = "toastBox";
    box.setAttribute("role", "status");
    box.setAttribute("aria-live", "polite");
    document.body.appendChild(box);
  }
  const t = document.createElement("div");
  t.className = "toast" + (type ? " " + type : "");
  t.textContent = String(msg);
  box.appendChild(t);
  requestAnimationFrame(() => t.classList.add("in"));
  setTimeout(
    () => {
      t.classList.remove("in");
      setTimeout(() => t.remove(), 260);
    },
    Math.min(7000, Math.max(3200, String(msg).length * 55)),
  );
}
function askConfirm(msg, o = {}) {
  return new Promise((res) => {
    const d = document.createElement("dialog");
    d.className = "ex-dialog cf-dialog";
    d.innerHTML =
      '<div class="cf-body"><p class="cf-msg"></p><div class="ex-actions"><button type="button" data-r="0"></button><button type="button" data-r="1"></button></div></div>';
    const [bn, by] = d.querySelectorAll("button");
    d.querySelector(".cf-msg").textContent = msg;
    bn.textContent = o.cancel || "Cancelar";
    by.textContent = o.ok || "Confirmar";
    by.className = o.danger ? "danger" : "primary";
    let r = false;
    d.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-r]");
      if (b) {
        r = b.dataset.r === "1";
        d.close();
      } else if (e.target === d && !o.strict) d.close();
    });
    d.addEventListener("cancel", (e) => {
      if (o.strict) e.preventDefault();
    });
    d.addEventListener("close", () => {
      d.remove();
      res(r);
    });
    document.body.appendChild(d);
    d.showModal();
    (o.danger || o.strict ? bn : by).focus();
  });
}

const $ = (id) => document.getElementById(id);

const SUPABASE_URL = "https://vxqufrxtkeszqvhggbgh.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_Bii_xKIKGoyyBt7U73uRmg_cBAs_CLB";
// Configure com a chave pública VAPID gerada para o backend antes de ativar push.
const VAPID_PUBLIC_KEY = "BCbJHEibHvI5VWVO40TPQguGmUF6eDrnL7lpgTJ-B0RZqX8-jGTvGX2hjfPBIHGsKLKoSAT364PC0fEtTdLci3M";
let cavernaSWRegistration = null;
const supabaseConfigured =
  SUPABASE_URL.startsWith("https://") &&
  !SUPABASE_URL.includes("COLE_AQUI") &&
  !SUPABASE_ANON_KEY.includes("COLE_AQUI");
const sb = supabaseConfigured ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;
let currentUser = null,
  saveTimer = null;

/* ===== Sincronização segura (status, nova tentativa, conflito entre dispositivos) ===== */
const SYNC = {
  dirty: "cavernaDirty",
  dirtyUser: "cavernaDirtyUser",
  syncedAt: "cavernaSyncedAt",
  owner: "cavernaOwner",
};
let syncRev = 0,
  syncBusy = false,
  syncAgain = false,
  syncRetryTimer = null,
  syncRetryCount = 0;
const sameTime = (a, b) => new Date(a).getTime() === new Date(b).getTime();
// Cópia local dos dados, marcada com o dono: outra conta no mesmo aparelho nunca pode herdá-la.
function setLocalData() {
  localStorage.setItem("cavernaData", JSON.stringify(data));
  if (currentUser) localStorage.setItem(SYNC.owner, currentUser.id);
}
const isLocalOwner = (userId) => localStorage.getItem(SYNC.owner) === userId;
function readLocalData() {
  try {
    return JSON.parse(localStorage.getItem("cavernaData") || "null");
  } catch (_) {
    return null;
  }
}
function setSyncStatus(state, detail) {
  const el = $("syncStatus");
  if (!el) return;
  const map = {
    saved: ["✓ Salvo", "ok"],
    pending: ["● Salvando…", "warn"],
    error: ["⚠ Não sincronizado", "err"],
    offline: ["⚠ Sem conexão", "err"],
  };
  const [txt, cls] = map[state] || map.saved;
  el.textContent = txt;
  el.className = "sync-badge " + cls;
  el.title = detail || (state === "saved" ? "Tudo sincronizado com a sua conta." : "");
}
function markDirty() {
  syncRev++;
  try {
    localStorage.setItem(SYNC.dirty, "1");
    localStorage.setItem(SYNC.dirtyUser, currentUser.id);
  } catch (e) {
    console.warn(e);
  }
  setSyncStatus("pending", "Salvando na sua conta…");
}
function isDirtyFor(userId) {
  return !!userId && localStorage.getItem(SYNC.dirty) === "1" && localStorage.getItem(SYNC.dirtyUser) === userId;
}
function clearDirty() {
  localStorage.removeItem(SYNC.dirty);
  localStorage.removeItem(SYNC.dirtyUser);
}
function downloadJSON(obj, name) {
  try {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" }),
      a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  } catch (e) {
    console.warn("Backup não pôde ser baixado", e);
  }
}
function scheduleSyncRetry() {
  clearTimeout(syncRetryTimer);
  const delays = [3000, 10000, 30000, 60000],
    d = delays[Math.min(syncRetryCount, delays.length - 1)];
  syncRetryCount++;
  syncRetryTimer = setTimeout(() => {
    if (currentUser && isDirtyFor(currentUser.id)) persistUserData();
  }, d);
}
async function pushPayload(userId, payload) {
  const stamp = new Date().toISOString();
  const { data: saved, error } = await sb
    .from("caverna_data")
    .upsert({ user_id: userId, payload, updated_at: stamp })
    .select("updated_at")
    .maybeSingle();
  if (error) throw error;
  return saved?.updated_at || stamp;
}
/* Outro dispositivo salvou depois da última sincronização deste: o usuário escolhe, e a versão descartada é baixada como backup. */
async function resolveConflict() {
  const { data: row, error } = await sb
    .from("caverna_data")
    .select("payload,updated_at")
    .eq("user_id", currentUser.id)
    .maybeSingle();
  if (error || !row?.payload) return "local";
  const useAccount = await askConfirm(
    "Sua conta recebeu alterações mais novas, salvas em outro dispositivo.\n\nUsar a CONTA descarta as alterações ainda não enviadas deste aparelho. Manter ESTE aparelho substitui a versão da conta.\n\nBaixaremos uma cópia da versão que for descartada.",
    { ok: "Usar a conta", cancel: "Manter este aparelho", strict: true },
  );
  if (useAccount) {
    downloadJSON(data, "caverna-backup-deste-aparelho-" + today() + ".json");
    data = normalizeData(row.payload);
    setLocalData();
    localStorage.setItem(SYNC.syncedAt, row.updated_at);
    clearDirty();
    setSyncStatus("saved");
    renderAll();
    return "remote";
  }
  downloadJSON(row.payload, "caverna-backup-da-conta-" + today() + ".json");
  localStorage.setItem(SYNC.syncedAt, row.updated_at);
  return "local";
}
async function persistUserData() {
  if (!currentUser || !sb) return true;
  if (syncBusy) {
    syncAgain = true;
    return false;
  }
  if (!navigator.onLine) {
    setSyncStatus(
      "offline",
      "Sem internet. Suas alterações estão salvas neste aparelho e serão enviadas quando a conexão voltar.",
    );
    scheduleSyncRetry();
    return false;
  }
  syncBusy = true;
  try {
    const synced = localStorage.getItem(SYNC.syncedAt);
    if (synced) {
      const { data: remote, error: re } = await sb
        .from("caverna_data")
        .select("updated_at")
        .eq("user_id", currentUser.id)
        .maybeSingle();
      if (re) throw re;
      if (remote?.updated_at && !sameTime(remote.updated_at, synced)) {
        if ((await resolveConflict()) === "remote") return true;
      }
    }
    const rev = syncRev;
    const at = await pushPayload(currentUser.id, JSON.parse(JSON.stringify(data)));
    localStorage.setItem(SYNC.syncedAt, at);
    if (rev === syncRev) {
      clearDirty();
      syncRetryCount = 0;
      clearTimeout(syncRetryTimer);
      setSyncStatus("saved");
    }
    return rev === syncRev;
  } catch (e) {
    console.error("Erro ao sincronizar:", e);
    setSyncStatus(
      "error",
      "Não foi possível enviar agora. Suas alterações estão salvas neste aparelho e vamos tentar de novo automaticamente. Toque para tentar já.",
    );
    scheduleSyncRetry();
    return false;
  } finally {
    syncBusy = false;
    if (syncAgain) {
      syncAgain = false;
      persistUserData();
    }
  }
}
/* Ao voltar para o app, traz alterações feitas em outro dispositivo (só se não houver nada pendente aqui). */
async function pullIfRemoteNewer() {
  if (!currentUser || !sb || syncBusy || !navigator.onLine || isDirtyFor(currentUser.id)) return;
  if (typeof activeTraining !== "undefined" && activeTraining) return;
  try {
    const { data: row, error } = await sb
      .from("caverna_data")
      .select("payload,updated_at")
      .eq("user_id", currentUser.id)
      .maybeSingle();
    if (error || !row?.payload) return;
    const synced = localStorage.getItem(SYNC.syncedAt);
    if (!synced) {
      localStorage.setItem(SYNC.syncedAt, row.updated_at);
      return;
    }
    if (sameTime(row.updated_at, synced) || isDirtyFor(currentUser.id)) return;
    data = normalizeData(row.payload);
    setLocalData();
    localStorage.setItem(SYNC.syncedAt, row.updated_at);
    setSyncStatus("saved");
    renderAll();
  } catch (e) {
    console.warn("Não foi possível verificar atualizações", e);
  }
}
window.addEventListener("online", () => {
  if (!currentUser) return;
  if (isDirtyFor(currentUser.id)) persistUserData();
  else {
    setSyncStatus("saved");
    pullIfRemoteNewer();
  }
});
window.addEventListener("offline", () => {
  if (currentUser) setSyncStatus("offline", "Sem internet. Suas alterações ficam salvas neste aparelho.");
});
document.addEventListener("visibilitychange", () => {
  if (!currentUser) return;
  if (document.visibilityState === "hidden") {
    if (isDirtyFor(currentUser.id)) {
      clearTimeout(saveTimer);
      persistUserData();
    }
  } else {
    if (isDirtyFor(currentUser.id)) persistUserData();
    else pullIfRemoteNewer();
  }
});
window.addEventListener("pagehide", () => {
  if (currentUser && isDirtyFor(currentUser.id)) {
    clearTimeout(saveTimer);
    persistUserData();
  }
});
document.addEventListener("click", (e) => {
  if (e.target.closest && e.target.closest("#syncStatus") && currentUser) persistUserData();
});

/* ===== Sanitização dos dados carregados (ids e números vindos de importação/nuvem) ===== */
const NUM_KEYS = new Set(["sets", "repsMin", "repsMax", "rest", "current", "total", "pages", "load"]);
function sanitizeData(v, depth = 0) {
  if (depth > 12 || v === null || typeof v !== "object") return v;
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length; i++) v[i] = sanitizeData(v[i], depth + 1);
    return v;
  }
  for (const k of Object.keys(v)) {
    const val = v[k];
    if ((k === "id" || /Id$/.test(k)) && typeof val === "string") {
      const c = val.replace(/[^\w.:-]/g, "");
      if (c !== val) v[k] = c;
    } else if (NUM_KEYS.has(k) && typeof val === "string") {
      if (val.trim() !== "" && !/^-?\d+([.,]\d+)?$/.test(val.trim())) v[k] = k === "load" ? "" : 0;
    } else if (val && typeof val === "object") v[k] = sanitizeData(val, depth + 1);
  }
  return v;
}
function authMsg(m) {
  $("authMessage").textContent = m || "";
}
async function registerCavernaSW() {
  if (!("serviceWorker" in navigator)) return null;
  try {
    cavernaSWRegistration = await navigator.serviceWorker.register("./service-worker.js");
    return cavernaSWRegistration;
  } catch (e) {
    console.warn("Service worker não registrado", e);
    return null;
  }
}
function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}
async function enablePushReminders() {
  const status = $("notifyStatus");
  if (!currentUser) {
    status.textContent = "Entre na sua conta antes de ativar.";
    return;
  }
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    status.textContent = "Este navegador não oferece suporte a push.";
    return;
  }
  if (!VAPID_PUBLIC_KEY || VAPID_PUBLIC_KEY.startsWith("COLE_AQUI")) {
    status.textContent = "Falta configurar a chave pública VAPID no index.html e o backend no Supabase.";
    return;
  }
  try {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      status.textContent = "Permissão de notificações não concedida.";
      return;
    }
    const reg = cavernaSWRegistration || (await registerCavernaSW());
    if (!reg) {
      status.textContent = "Não foi possível registrar o service worker.";
      return;
    }
    let sub = await reg.pushManager.getSubscription();
    if (!sub)
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      });
    const { error } = await sb.from("caverna_push_subscriptions").upsert(
      {
        user_id: currentUser.id,
        endpoint: sub.endpoint,
        subscription: sub.toJSON(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "endpoint" },
    );
    if (error) throw error;
    status.textContent =
      "Push ativado neste dispositivo. Os lembretes de refeições serão programados enquanto o app estiver aberto.";
    scheduleMealNotifications();
  } catch (e) {
    console.error(e);
    status.textContent = "Não foi possível ativar: " + (e.message || "verifique as configurações do Supabase");
  }
}
$("pushSubscribe").onclick = enablePushReminders;
function showAuth(mode = "login") {
  $("authScreen").style.display = "grid";
  $("appShell").style.display = "none";
  $("authTitle").textContent =
    mode === "signup"
      ? "CRIAR ACESSO."
      : mode === "reset"
        ? "RECUPERAR ACESSO."
        : mode === "newpass"
          ? "NOVA SENHA."
          : "ENTRE NA SUA DIMENSÃO.";
  $("authSubtitle").textContent =
    mode === "signup"
      ? "Crie sua conta para guardar sua evolução. O acesso é liberado após a aprovação do administrador."
      : mode === "reset"
        ? "Enviaremos um link para redefinir sua senha."
        : mode === "newpass"
          ? "Escolha uma nova senha (mínimo de 6 caracteres)."
          : "Um espaço paralelo para experimentar, construir e evoluir.";
  $("authPassword").classList.toggle("hidden", mode === "reset");
  $("authPassword").required = mode !== "reset";
  $("authPassword").autocomplete = mode === "newpass" || mode === "signup" ? "new-password" : "current-password";
  $("authEmail").classList.toggle("hidden", mode === "newpass");
  $("authEmail").required = mode !== "newpass";
  $("authSubmit").textContent =
    mode === "signup"
      ? "Criar conta"
      : mode === "reset"
        ? "Enviar link"
        : mode === "newpass"
          ? "Salvar nova senha"
          : "Entrar";
  $("authSignup").classList.toggle("hidden", mode === "signup" || mode === "newpass");
  $("authReset").classList.toggle("hidden", mode === "reset" || mode === "newpass");
  $("authForm").dataset.mode = mode;
  authMsg("");
}
function showApp(user) {
  currentUser = user;
  $("authScreen").style.display = "none";
  $("appShell").style.display = "block";
  $("userEmail").textContent = user.email || "Conta conectada";
  checkAdminAccess(user);
  if (typeof pfLoad === "function") pfLoad();
  if (typeof obMaybeStart === "function") obMaybeStart();
  if (typeof acTouch === "function") acTouch();
  if (typeof plPush === "function") plPush(false);
  if (typeof shPush === "function") shPush(false);
  if (typeof fpActPush === "function") fpActPush(false);
  if (typeof tvPush === "function") tvPush(false);
  if (typeof gmPush === "function") gmPush(false);
  if (typeof trPush === "function") trPush(false);
  if (typeof lsPush === "function") lsPush(false);
  if (typeof amLoad === "function") amLoad().then(() => typeof amInviteOpen === "function" && amInviteOpen());
}
function freshData() {
  return {
    profile: { bodyGender: "" },
    water: { goalMl: 3000, daily: {} },
    habits: [],
    checks: {},
    body: [],
    workouts: [],
    workoutPrograms: [],
    workoutSessions: [],
    books: [],
    readings: [],
    gratitude: [],
    failures: [],
    checkins: {},
    reviews: {},
    goals: [],
    areaScores: {},
    plans: {},
    closings: {},
    minDone: {},
    nudgePrefs: {},
    assistant: {},
    study: {},
    exec: {},
    panel: { name: "", cards: null },
    dreams: {},
  };
}
function migrateWorkoutPrograms(list) {
  const items = Array.isArray(list) ? list : [],
    modern = items.filter((p) => Array.isArray(p.days)),
    legacy = items.filter((p) => !Array.isArray(p.days));
  const grouped = new Map();
  for (const p of legacy) {
    const name = (p.name || "Treino").trim();
    if (!grouped.has(name)) grouped.set(name, { id: p.id || uid(), name, createdAt: p.createdAt, days: [] });
    const group = grouped.get(name);
    const key = p.day || "A";
    let day = group.days.find((d) => d.key === key);
    if (!day) {
      day = { key, label: p.dayLabel || "", exercises: [] };
      group.days.push(day);
    }
    day.exercises.push(...(Array.isArray(p.exercises) ? p.exercises : []));
  }
  return [...modern, ...grouped.values()];
}
function normalizeData(d) {
  const out = normalizeDataRaw(d);
  sanitizeData(out);
  for (const p of out.workoutPrograms)
    for (const dy of p.days || []) if (typeof dy.key === "string") dy.key = dy.key.replace(/[^\w.:-]/g, "");
  for (const ss of out.workoutSessions) if (typeof ss.day === "string") ss.day = ss.day.replace(/[^\w.:-]/g, "");
  return out;
}
const plainObject = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
function normalizeDataRaw(d) {
  let b = freshData();
  return {
    ...b,
    ...(d || {}),
    profile: { ...(d?.profile || {}), bodyGender: d?.profile?.bodyGender || "" },
    water: {
      goalMl: Number(d?.water?.goalMl) || 3000,
      daily: d?.water?.daily && typeof d.water.daily === "object" ? d.water.daily : {},
    },
    habits: Array.isArray(d?.habits) ? d.habits : b.habits,
    checks: d?.checks || {},
    body: d?.body || [],
    workouts: d?.workouts || [],
    workoutPrograms: migrateWorkoutPrograms(d?.workoutPrograms),
    workoutSessions: Array.isArray(d?.workoutSessions) ? d.workoutSessions : [],
    books: d?.books || [],
    readings: d?.readings || [],
    gratitude: d?.gratitude || [],
    nutritionMeals: Array.isArray(d?.nutritionMeals) ? d.nutritionMeals : [],
    nutritionChecks: d?.nutritionChecks || {},
    failures: d?.failures || [],
    checkins: plainObject(d?.checkins),
    reviews: plainObject(d?.reviews),
    goals: Array.isArray(d?.goals) ? d.goals : [],
    areaScores: plainObject(d?.areaScores),
    plans: plainObject(d?.plans),
    closings: plainObject(d?.closings),
    minDone: plainObject(d?.minDone),
    nudgePrefs: plainObject(d?.nudgePrefs),
    assistant: plainObject(d?.assistant),
    study: plainObject(d?.study),
    exec: plainObject(d?.exec),
    panel: plainObject(d?.panel),
    dreams: plainObject(d?.dreams),
    onboarding: plainObject(d?.onboarding),
  };
}
async function loadUserData(user) {
  currentUser = user;
  const { data: row, error } = await sb
    .from("caverna_data")
    .select("payload,updated_at")
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) throw error;
  const localRaw = readLocalData();
  if (localStorage.getItem(SYNC.dirty) === "1" && localStorage.getItem(SYNC.dirtyUser) !== user.id) clearDirty();
  const dirty = isDirtyFor(user.id) && !!localRaw;
  if (row?.payload) {
    const synced = localStorage.getItem(SYNC.syncedAt);
    let useLocal = false;
    if (dirty) {
      const remoteChanged = !synced || !sameTime(row.updated_at, synced);
      if (!remoteChanged) useLocal = true;
      else {
        useLocal = await askConfirm(
          "Este aparelho tem alterações ainda não enviadas, e a sua conta recebeu alterações de outro dispositivo.\n\nManter ESTE aparelho substitui a versão da conta. Usar a CONTA descarta as alterações deste aparelho.\n\nBaixaremos uma cópia da versão que for descartada.",
          { ok: "Manter este aparelho", cancel: "Usar a conta", strict: true },
        );
        if (useLocal) downloadJSON(row.payload, "caverna-backup-da-conta-" + today() + ".json");
        else downloadJSON(localRaw, "caverna-backup-deste-aparelho-" + today() + ".json");
      }
    }
    if (useLocal) {
      data = normalizeData(localRaw);
      setLocalData();
      localStorage.setItem(SYNC.syncedAt, row.updated_at);
      syncRev++;
      await persistUserData();
    } else {
      data = normalizeData(row.payload);
      setLocalData();
      localStorage.setItem(SYNC.syncedAt, row.updated_at);
      clearDirty();
    }
  } else {
    // Conta sem dados no servidor: só aproveita a cópia deste aparelho se ela for DESTA conta.
    data = normalizeData((isLocalOwner(user.id) || isDirtyFor(user.id)) && localRaw ? localRaw : freshData());
    setLocalData();
    const at = await pushPayload(user.id, JSON.parse(JSON.stringify(data)));
    localStorage.setItem(SYNC.syncedAt, at);
    clearDirty();
  }
  setSyncStatus(isDirtyFor(user.id) ? "pending" : "saved");
  renderAll();
}
function cachedAuthUser() {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (/^sb-.+-auth-token$/.test(k)) {
        const v = JSON.parse(localStorage.getItem(k));
        const u = v?.user || v?.currentSession?.user;
        if (u?.id) return u;
      }
    }
  } catch (_) {}
  return null;
}
function bootOffline(user) {
  const owner = localStorage.getItem(SYNC.owner);
  data = normalizeData(owner && owner !== user.id ? null : readLocalData());
  currentUser = user;
  renderAll();
  showApp(user);
  setSyncStatus(
    "offline",
    "Modo offline: usando os dados salvos neste aparelho. Eles serão enviados quando a conexão voltar.",
  );
}
// Entra no app só se a conta estiver aprovada; senão mostra a tela de espera.
async function enterApp(user) {
  // Os demais scripts (acesso.js) carregam depois deste: espera a página terminar de carregar antes de decidir.
  if (document.readyState !== "complete") await new Promise((r) => window.addEventListener("load", r, { once: true }));
  const st = typeof acStatus === "function" ? await acStatus(user) : "approved";
  if (st !== "approved") {
    acShowGate(st, user);
    return false;
  }
  if (typeof acHideGate === "function") acHideGate();
  await loadUserData(user);
  showApp(user);
  return true;
}
async function bootAuth() {
  if (!supabaseConfigured) {
    showAuth();
    authMsg("Configuração pendente: preencha SUPABASE_URL e SUPABASE_ANON_KEY no index.html.");
    $("authSubmit").disabled = true;
    $("authSignup").disabled = true;
    $("authReset").disabled = true;
    return;
  }
  // Link de recuperação de senha: o Supabase abre a página com #...type=recovery e já cria uma sessão temporária.
  const recovering = /type=recovery/.test(location.hash);
  showAuth();
  let session = null;
  try {
    const r = await sb.auth.getSession();
    session = r?.data?.session || null;
  } catch (e) {
    console.warn("Sessão indisponível", e);
  }
  const offlineUser = !session ? cachedAuthUser() : null;
  if (recovering && session?.user) {
    showAuth("newpass");
  } else if (!session && !navigator.onLine && offlineUser && readLocalData()) {
    bootOffline(offlineUser);
  } else if (session?.user) {
    try {
      await enterApp(session.user);
    } catch (e) {
      if ((!navigator.onLine || /fetch|network|failed to/i.test(String(e?.message || e))) && readLocalData()) {
        bootOffline(session.user);
      } else {
        authMsg("Erro ao carregar dados. Confira a tabela e as políticas RLS.");
        console.error(e);
      }
    }
  }
  sb.auth.onAuthStateChange((event) => {
    if (event === "PASSWORD_RECOVERY") showAuth("newpass");
    if (event === "SIGNED_OUT") {
      clearTimeout(syncRetryTimer);
      const pending = localStorage.getItem(SYNC.dirty) === "1";
      currentUser = null;
      if (typeof acHideGate === "function") acHideGate();
      if (!pending) {
        localStorage.removeItem("cavernaData");
        localStorage.removeItem(SYNC.syncedAt);
        localStorage.removeItem(SYNC.owner);
      }
      showAuth();
    }
  });
}
$("authSignup").onclick = () => showAuth("signup");
$("authReset").onclick = () => showAuth("reset");
$("authForm").onsubmit = async (e) => {
  e.preventDefault();
  if (!sb) {
    authMsg("Configure o Supabase primeiro.");
    return;
  }
  let mode = e.target.dataset.mode,
    email = $("authEmail").value.trim(),
    password = $("authPassword").value;
  $("authSubmit").disabled = true;
  authMsg("Processando...");
  try {
    if (mode === "signup") {
      let { data, error } = await sb.auth.signUp({ email, password });
      if (error) throw error;
      if (data.session && data.user) {
        await enterApp(data.user);
      } else {
        showAuth("login");
        authMsg(
          "Conta criada. Confira seu e-mail para confirmar o cadastro e depois entre. O acesso é liberado após a aprovação do administrador.",
        );
      }
    } else if (mode === "newpass") {
      if (password.length < 6) throw new Error("A senha precisa ter pelo menos 6 caracteres.");
      const { data, error } = await sb.auth.updateUser({ password });
      if (error) throw error;
      history.replaceState(null, "", location.pathname + location.search);
      await enterApp(data.user);
      toast("Senha atualizada.", "ok");
    } else if (mode === "reset") {
      let { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
      if (error) throw error;
      authMsg("Se esse e-mail estiver cadastrado, você receberá um link para redefinir a senha.");
    } else {
      let { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw error;
      await enterApp(data.user);
    }
  } catch (err) {
    authMsg(err.message || "Não foi possível concluir. Tente novamente.");
  } finally {
    $("authSubmit").disabled = false;
  }
};
$("logoutBtn").onclick = async () => {
  clearTimeout(saveTimer);
  for (let i = 0; i < 20 && syncBusy; i++) await new Promise((r) => setTimeout(r, 250));
  await persistUserData();
  if (
    currentUser &&
    isDirtyFor(currentUser.id) &&
    !(await askConfirm(
      "Ainda há alterações que não foram enviadas para a sua conta. Se você sair agora, elas serão perdidas.\n\nSair mesmo assim?",
      { ok: "Sair mesmo assim", cancel: "Voltar", danger: true },
    ))
  )
    return;
  clearDirty();
  let { error } = await sb.auth.signOut();
  if (error) toast(error.message);
};

const today = () => new Date().toLocaleDateString("en-CA");
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
let data = normalizeData(readLocalData());
let saveFailWarned = false;
function save() {
  try {
    setLocalData();
  } catch (e) {
    console.error("Falha ao salvar localmente", e);
    if (!saveFailWarned) {
      saveFailWarned = true;
      toast(
        "Não foi possível salvar neste aparelho (armazenamento cheio?). Exporte um backup em Configurações.",
        "err",
      );
    }
  }
  renderAll();
  if (typeof plPush === "function" && currentUser) plPush(false);
  if (typeof shPush === "function" && currentUser) shPush(false);
  if (typeof fpActPush === "function" && currentUser) fpActPush(false);
  if (typeof tvPush === "function" && currentUser) tvPush(false);
  if (typeof gmPush === "function" && currentUser) gmPush(false);
  if (typeof trPush === "function" && currentUser) trPush(false);
  if (typeof lsPush === "function" && currentUser) lsPush(false);
  if (currentUser) {
    markDirty();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => persistUserData(), 500);
  }
}
function esc(s) {
  return String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
}
function showPage(p) {
  if (p === "mentor" && typeof adminAuthorized !== "undefined" && !adminAuthorized) p = "today";
  if (typeof moPageOn === "function" && !moPageOn(p)) p = "today"; // módulo oculto em «Personalizar o app»
  document.querySelectorAll('main > section[id^="page-"]').forEach((s) => s.classList.add("hidden"));
  const page = $("page-" + p);
  if (!page) {
    console.warn("Página não encontrada:", p);
    return;
  }
  page.classList.remove("hidden");
  if (p === "training") setTimeout(checkTrainingDraft, 0);
  document
    .querySelectorAll("nav button, .nexum-subnav button")
    .forEach((b) => b.classList.toggle("active", b.dataset.page === p));
  const area = ["training", "physical", "nutrition"].includes(p)
    ? "body"
    : p === "today"
      ? "today"
      : p === "friends" || p === "friend"
        ? "friends"
        : p === "you" || p === "settings" || p === "admin"
          ? "you"
          : "explore";
  setNexumArea(area);
  renderAll();
  if (p === "nutrition") renderNutrition();
  if (p === "mentor") loadMentorHistory();
}
window.showPage = showPage;
setNexumArea("today");
function setNexumArea(area) {
  const tab = area === "body" ? "explore" : area;
  document.querySelectorAll(".area-tab").forEach((b) => b.classList.toggle("active", b.dataset.area === tab));
  $("nexumSubnavMind").classList.toggle("hidden", area !== "mind");
  $("nexumSubnavBody").classList.toggle("hidden", area !== "body");
  document.querySelectorAll("#nav button[data-page]:not([data-page=admin])").forEach((b) => {
    const pg = b.dataset.page;
    b.classList.toggle("hidden", ["books", "gratitude", "habits", "training", "physical", "nutrition"].includes(pg));
  });
}
document.getElementById("nexumAreas").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-area]");
  if (!b) return;
  if (b.dataset.area === "quick") return window.nvQuickOpen && window.nvQuickOpen();
  const target = { today: "today", explore: "explore", friends: "friends", you: "you" }[b.dataset.area];
  showPage(target);
});
document.getElementById("nexumSubnavMind").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-page]");
  if (b) showPage(b.dataset.page);
});
document.getElementById("nexumSubnavBody").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-page]");
  if (b) showPage(b.dataset.page);
});
function renderNutrition() {
  const list = $("nutritionMealList");
  if (list) {
    const meals = (data.nutritionMeals || []).slice().sort((a, b) => (a.time || "").localeCompare(b.time || ""));
    $("mealCount").textContent = meals.length + " refeição" + (meals.length === 1 ? "" : "s");
    list.innerHTML = meals.length
      ? meals
          .map((m) => {
            const done = !!data.nutritionChecks[today() + "_" + m.id];
            return `<div class="meal-row ${done ? "done" : ""}"><div class="row"><div><span class="nutrition-title">${esc(m.time)}</span><h4>${esc(m.name)}</h4><div class="meal-meta">${esc(m.description || "Sem descrição")}</div></div><span class="pill">${m.push ? "🔔 Lembrete" : ""}</span></div><div class="meal-actions"><button type="button" class="small" data-on-click="toggleMealDone('${m.id}')">${done ? "Desmarcar" : "Marcar realizada"}</button><button type="button" class="small danger" data-on-click="deleteMeal('${m.id}')">Excluir</button></div></div>`;
          })
          .join("")
      : `<div class="empty">Sua rotina alimentar ainda não foi planejada.</div>`;
  }
  nutritionRenderDiary();
  if (typeof clRender === "function" && !document.activeElement?.closest?.("#clCard")) clRender();
}

function toggleMealDone(id) {
  data.nutritionChecks[today() + "_" + id] = !data.nutritionChecks[today() + "_" + id];
  save();
  renderNutrition();
}
function deleteMeal(id) {
  data.nutritionMeals = data.nutritionMeals.filter((m) => m.id !== id);
  save();
  renderNutrition();
}
// Nexum Lab · Diário alimentar integrado à TACO
let tacoFoodIndex = null;
let tacoFoodCache = {};
let nutritionSelectedFood = null;
function nutritionDateKey() {
  return $("nutritionDate")?.value || today();
}
function nutritionLogs() {
  data.nutritionLog = data.nutritionLog || {};
  return data.nutritionLog[nutritionDateKey()] || (data.nutritionLog[nutritionDateKey()] = []);
}
function nutritionGoToday() {
  if ($("nutritionDate")) $("nutritionDate").value = today();
  nutritionRenderDiary();
}
function nutritionEditGoals() {
  data.nutritionGoals = data.nutritionGoals || { kcal: 2200, protein: 160, carbs: 220, fat: 70 };
  const f = $("nutritionGoalForm");
  f.classList.toggle("hidden");
  if (!f.classList.contains("hidden")) {
    ["Kcal", "Protein", "Carbs", "Fat"].forEach(
      (k, i) => ($("nutritionGoal" + k).value = data.nutritionGoals[["kcal", "protein", "carbs", "fat"][i]] || 0),
    );
  }
}
function nutritionSaveGoals() {
  data.nutritionGoals = {
    kcal: +$("nutritionGoalKcal").value || 0,
    protein: +$("nutritionGoalProtein").value || 0,
    carbs: +$("nutritionGoalCarbs").value || 0,
    fat: +$("nutritionGoalFat").value || 0,
  };
  save();
  $("nutritionGoalForm").classList.add("hidden");
  nutritionRenderDiary();
}
async function nutritionSearchFoods() {
  const q = $("nutritionFoodSearch").value.trim();
  const box = $("nutritionFoodResults");
  if ($("nutritionOffResults")) $("nutritionOffResults").innerHTML = "";
  const local = typeof fdLocalHtml === "function" ? fdLocalHtml(q) : "";
  const offBtn = typeof fdOffButtonHtml === "function" ? fdOffButtonHtml(q) : "";
  if (!q) {
    box.innerHTML = local || '<p class="meta">Digite o nome do alimento para pesquisar.</p>';
    return;
  }
  box.innerHTML = local + '<p class="meta">Consultando base TACO…</p>';
  try {
    if (!tacoFoodIndex) {
      const r = await fetch("https://brolesi.github.io/taco/foods.json");
      if (!r.ok) throw new Error("HTTP " + r.status);
      const j = await r.json();
      tacoFoodIndex = j.foods || j;
    }
    const norm = (x) =>
      String(x || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();
    const found = tacoFoodIndex.filter((f) => norm(f.description || f.name).includes(norm(q))).slice(0, 35);
    box.innerHTML =
      local +
      (found.length
        ? '<h4 style="margin:10px 0 6px">🌾 Base TACO</h4>' +
          found
            .map(
              (f) =>
                `<div class="meal-row"><div><strong>${esc(f.description || f.name)}</strong><div class="meal-meta">${esc(f.category || "TACO")}</div></div><button class="small" type="button" data-on-click="nutritionChooseFood(${Number(f.id)})">Selecionar</button></div>`,
            )
            .join("")
        : local
          ? ""
          : '<p class="meta">Nenhum alimento encontrado. Busque em produtos industrializados ou cadastre manualmente.</p>') +
      offBtn;
    $("nutritionFoodStatus").textContent = "Base TACO · 597 alimentos + catálogo brasileiro";
  } catch (e) {
    box.innerHTML =
      local +
      '<p class="meta">Não foi possível carregar a base TACO agora. Use os resultados acima, busque produtos ou cadastre manualmente.</p>' +
      offBtn;
    $("nutritionFoodStatus").textContent = "Falha de conexão com a base TACO";
  }
}
async function nutritionChooseFood(id) {
  try {
    let f = tacoFoodCache[id];
    if (!f) {
      const r = await fetch("https://brolesi.github.io/taco/foods/" + id + ".json");
      if (!r.ok) throw new Error();
      f = await r.json();
      tacoFoodCache[id] = f;
    }
    nutritionSelectedFood = f;
    const name = f.description || f.name || "Alimento";
    const kcal = f.energy_kcal ?? f.energy ?? 0,
      protein = f.protein_g ?? f.protein ?? 0,
      carbs = f.carbohydrate_g ?? f.carbs ?? 0,
      fat = f.lipids_g ?? f.fat ?? 0;
    nutritionAskPortion(name, +kcal, (g, meal) =>
      nutritionAddEntry(
        {
          name,
          grams: g,
          kcal: (+kcal * g) / 100,
          protein: (+protein * g) / 100,
          carbs: (+carbs * g) / 100,
          fat: (+fat * g) / 100,
          source: "TACO",
        },
        meal,
      ),
    );
  } catch (e) {
    toast("Não foi possível abrir os dados nutricionais desse alimento.");
  }
}
// Leitor de código de barras (câmera) + consulta ao Open Food Facts
let nutritionScanStream = null,
  nutritionScanTimer = 0,
  nutritionScanBusy = false;
function nutritionScanStatus(t) {
  if ($("nutritionScanStatus")) $("nutritionScanStatus").textContent = t || "";
}
function nutritionScanStop() {
  clearTimeout(nutritionScanTimer);
  nutritionScanTimer = 0;
  if (nutritionScanStream) nutritionScanStream.getTracks().forEach((t) => t.stop());
  nutritionScanStream = null;
  const v = $("nutritionScanVideo");
  if (v) v.srcObject = null;
  $("nutritionScanner")?.classList.add("hidden");
}
function loadZXing() {
  if (window.ZXing) return Promise.resolve(window.ZXing);
  return new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = "./vendor/zxing-library-0.21.3.min.js";
    s.onload = () => res(window.ZXing);
    s.onerror = () => rej(new Error("zxing"));
    document.head.appendChild(s);
  });
}
// Leitor de código de barras: usa o BarcodeDetector nativo e, sem ele, o ZXing (vendor/). formats: "ean_13", "upc_a"…
async function barcodeDetector(video, formats) {
  if ("BarcodeDetector" in window) {
    const det = new BarcodeDetector({ formats });
    return async () => (await det.detect(video))[0]?.rawValue || "";
  }
  const Z = await loadZXing();
  const hints = new Map();
  hints.set(
    Z.DecodeHintType.POSSIBLE_FORMATS,
    formats.map((f) => Z.BarcodeFormat[f.toUpperCase()]),
  );
  hints.set(Z.DecodeHintType.TRY_HARDER, true);
  const reader = new Z.MultiFormatReader();
  reader.setHints(hints);
  const canvas = document.createElement("canvas");
  return async () => {
    if (!video.videoWidth) return "";
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(video, 0, 0);
    try {
      const bmp = new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(canvas)));
      return reader.decode(bmp).getText();
    } catch (_) {
      return "";
    }
  };
}
async function nutritionScanStart() {
  $("nutritionScanner").classList.remove("hidden");
  if (!navigator.mediaDevices?.getUserMedia) {
    nutritionScanStatus("Câmera indisponível neste navegador (é preciso HTTPS). Digite o código abaixo.");
    return;
  }
  try {
    nutritionScanStatus("Abrindo a câmera…");
    nutritionScanStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false,
    });
    const video = $("nutritionScanVideo");
    video.srcObject = nutritionScanStream;
    await video.play();
    const detect = await barcodeDetector(video, ["ean_13", "ean_8", "upc_a", "upc_e"]);
    nutritionScanStatus("Aponte para o código de barras do produto.");
    const tick = async () => {
      if (!nutritionScanStream) return;
      let code = "";
      try {
        code = await detect();
      } catch (_) {}
      if (code && !nutritionScanBusy) {
        nutritionScanBusy = true;
        try {
          await nutritionBarcodeLookup(code);
        } finally {
          nutritionScanBusy = false;
        }
        return;
      }
      nutritionScanTimer = setTimeout(tick, 250);
    };
    tick();
  } catch (e) {
    nutritionScanStop();
    $("nutritionScanner").classList.remove("hidden");
    nutritionScanStatus(
      e && e.name === "NotAllowedError"
        ? "Permissão da câmera negada. Libere nas configurações do navegador ou digite o código."
        : "Não foi possível usar a câmera. Digite o código abaixo.",
    );
  }
}
function offNum(v) {
  const n = parseFloat(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
function nutritionScannedFoods() {
  if (!data.scannedFoods || typeof data.scannedFoods !== "object" || Array.isArray(data.scannedFoods))
    data.scannedFoods = {};
  return data.scannedFoods;
}
function nutritionSaveScanned(code, p) {
  const all = nutritionScannedFoods();
  all[code] = { ...p, used: Date.now() };
  const codes = Object.keys(all);
  if (codes.length > 300) {
    codes.sort((x, y) => (all[x].used || 0) - (all[y].used || 0));
    codes.slice(0, codes.length - 300).forEach((c) => delete all[c]);
  }
  save();
  nutritionRenderScanned();
}
function nutritionRenderScanned() {
  const box = $("nutritionScannedList");
  if (!box) return;
  const all = nutritionScannedFoods();
  const codes = Object.keys(all)
    .sort((x, y) => (all[y].used || 0) - (all[x].used || 0))
    .slice(0, 8);
  box.innerHTML = codes.length
    ? '<h4 style="margin:14px 0 6px">Produtos salvos</h4>' +
      codes
        .map((c) => {
          const f = all[c];
          return `<div class="meal-row"><div><strong>${esc(f.name || "Produto " + c)}</strong><div class="meal-meta">${Math.round(Number(f.kcal) || 0)} kcal/100g · P ${(+f.protein || 0).toFixed(1)} · C ${(+f.carbs || 0).toFixed(1)} · G ${(+f.fat || 0).toFixed(1)}</div></div><button class="small" type="button" data-on-click="nutritionScannedUse('${c}')">Adicionar</button><button class="small danger" type="button" aria-label="Remover produto salvo" data-on-click="nutritionScannedRemove('${c}')">✕</button></div>`;
        })
        .join("")
    : "";
}
function nutritionScannedRemove(code) {
  delete nutritionScannedFoods()[String(code).replace(/\D/g, "")];
  save();
  nutritionRenderScanned();
}
function nutritionScannedUse(code) {
  code = String(code).replace(/\D/g, "");
  const p = nutritionScannedFoods()[code];
  if (p) nutritionAskScanned(code, p);
}
function nutritionAskScanned(code, p) {
  const name = p.name || "Produto " + code;
  const kcal = p.kcal ?? (p.protein || 0) * 4 + (p.carbs || 0) * 4 + (p.fat || 0) * 9;
  nutritionAskPortion(
    name,
    kcal,
    (g, meal) => {
      nutritionAddEntry(
        {
          name,
          grams: g,
          kcal: (kcal * g) / 100,
          protein: ((p.protein || 0) * g) / 100,
          carbs: ((p.carbs || 0) * g) / 100,
          fat: ((p.fat || 0) * g) / 100,
          source: "Open Food Facts",
        },
        meal,
      );
      nutritionSaveScanned(code, p);
    },
    p.serving,
  );
}
async function nutritionBarcodeLookup(raw) {
  const code = String(raw ?? $("nutritionBarcodeInput").value).replace(/\D/g, "");
  if (code.length < 8 || code.length > 14) {
    nutritionScanStatus("Código inválido: use de 8 a 14 dígitos.");
    return;
  }
  $("nutritionBarcodeInput").value = code;
  const saved = nutritionScannedFoods()[code];
  if (saved) {
    nutritionScanStop();
    nutritionAskScanned(code, saved);
    return;
  }
  nutritionScanStatus("Buscando " + code + "…");
  try {
    const r = await fetch(
      "https://world.openfoodfacts.org/api/v2/product/" +
        code +
        ".json?fields=product_name,brands,serving_quantity,nutriments",
    );
    if (!r.ok && r.status !== 404) throw new Error("HTTP " + r.status);
    const j = await r.json();
    if (j.status !== 1 || !j.product) {
      nutritionScanStop();
      $("nutritionCustomForm").classList.remove("hidden");
      $("customFoodName").focus();
      toast("Produto " + code + " não encontrado. Cadastre manualmente.");
      return;
    }
    const n = j.product.nutriments || {};
    let kcal = offNum(n["energy-kcal_100g"]);
    if (kcal === null && offNum(n["energy_100g"]) !== null) kcal = offNum(n["energy_100g"]) / 4.184;
    const protein = offNum(n["proteins_100g"]),
      carbs = offNum(n["carbohydrates_100g"]),
      fat = offNum(n["fat_100g"]);
    const p = {
      name: [j.product.product_name, j.product.brands && j.product.brands.split(",")[0].trim()]
        .filter(Boolean)
        .join(" · "),
      kcal,
      protein,
      carbs,
      fat,
      serving: offNum(j.product.serving_quantity) || 0,
    };
    if (kcal === null && protein === null && carbs === null && fat === null) {
      nutritionScanStop();
      $("customFoodName").value = p.name;
      $("nutritionCustomForm").classList.remove("hidden");
      toast("Produto sem informação nutricional. Preencha manualmente.");
      return;
    }
    nutritionScanStop();
    nutritionSaveScanned(code, p);
    nutritionAskScanned(code, p);
  } catch (e) {
    nutritionScanStatus("Falha de conexão com o Open Food Facts. Tente de novo.");
  }
}
document.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target && e.target.id === "nutritionBarcodeInput") {
    e.preventDefault();
    nutritionBarcodeLookup();
  }
});
window.addEventListener("pagehide", nutritionScanStop);
function nutritionAddEntry(item, meal) {
  meal = meal || "Outros";
  nutritionLogs().push({ ...item, meal, id: crypto.randomUUID(), at: Date.now() });
  save();
  nutritionRenderDiary();
  $("nutritionFoodResults").innerHTML = "";
  if ($("nutritionOffResults")) $("nutritionOffResults").innerHTML = "";
}
function nutritionShowCustom() {
  const f = $("nutritionCustomForm");
  f.classList.toggle("hidden");
}
let nutritionPortionCb = null,
  nutritionPortionKcal = 0,
  nutritionPortionMeal = "Almoço";
function nutritionAskPortion(name, kcal100, cb, defaultGrams) {
  let dlg = $("nutritionPortionDialog");
  if (!dlg) {
    dlg = document.createElement("dialog");
    dlg.id = "nutritionPortionDialog";
    dlg.className = "ex-dialog";
    dlg.innerHTML = `<form id="npForm" novalidate><h3 id="npTitle"></h3><label>Quantidade (g)<input id="npGrams" type="number" inputmode="decimal" min="0" step="any"></label><p class="np-kcal" id="npKcal"></p><div class="np-group"><span class="np-lbl">Refeição</span><div class="meal-chips" id="npMeals">${["Café da manhã", "Almoço", "Lanche", "Jantar", "Ceia", "Outros"].map((m) => `<button type="button" data-meal="${m}">${m}</button>`).join("")}</div></div><p class="ex-err" id="npErr" role="alert"></p><div class="ex-actions"><button type="button" id="npCancel">Cancelar</button><button type="submit" class="primary">Adicionar</button></div></form>`;
    document.body.appendChild(dlg);
    dlg.addEventListener("click", (e) => {
      if (e.target === dlg) dlg.close();
    });
    $("npCancel").onclick = () => dlg.close();
    $("npGrams").addEventListener("input", () => {
      const g = Number($("npGrams").value) || 0;
      $("npKcal").textContent =
        g > 0 && nutritionPortionKcal > 0 ? "≈ " + Math.round((nutritionPortionKcal * g) / 100) + " kcal" : "";
    });
    $("npMeals").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-meal]");
      if (!b) return;
      nutritionPortionMeal = b.dataset.meal;
      [...$("npMeals").children].forEach((x) => x.classList.toggle("on", x === b));
    });
    $("npForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const g = Number($("npGrams").value) || 0;
      if (g <= 0) {
        $("npErr").textContent = "Informe a quantidade em gramas.";
        $("npGrams").focus();
        return;
      }
      const done = nutritionPortionCb;
      dlg.close();
      if (done) done(g, nutritionPortionMeal);
    });
  }
  nutritionPortionCb = cb;
  nutritionPortionKcal = Number(kcal100) || 0;
  const h = new Date().getHours();
  nutritionPortionMeal = h < 10 ? "Café da manhã" : h < 15 ? "Almoço" : h < 18 ? "Lanche" : h < 22 ? "Jantar" : "Ceia";
  [...$("npMeals").children].forEach((x) => x.classList.toggle("on", x.dataset.meal === nutritionPortionMeal));
  $("npTitle").textContent = name;
  $("npGrams").value = String(defaultGrams > 0 ? defaultGrams : 100);
  $("npErr").textContent = "";
  $("npGrams").dispatchEvent(new Event("input"));
  dlg.showModal();
  $("npGrams").select();
}
function nutritionAddCustomFood() {
  const name = $("customFoodName").value.trim();
  if (!name) return toast("Informe o nome do alimento.");
  const base = {
    kcal: +$("customFoodKcal").value || 0,
    protein: +$("customFoodProtein").value || 0,
    carbs: +$("customFoodCarbs").value || 0,
    fat: +$("customFoodFat").value || 0,
  };
  if (typeof fdSaveCustom === "function") fdSaveCustom({ name, ...base });
  nutritionAskPortion(name, base.kcal, (g, meal) => {
    nutritionAddEntry(
      {
        name,
        grams: g,
        kcal: (base.kcal * g) / 100,
        protein: (base.protein * g) / 100,
        carbs: (base.carbs * g) / 100,
        fat: (base.fat * g) / 100,
        source: "Personalizado",
      },
      meal,
    );
    $("nutritionCustomForm").classList.add("hidden");
  });
}
function nutritionRemoveEntry(id) {
  const arr = nutritionLogs();
  data.nutritionLog[nutritionDateKey()] = arr.filter((x) => x.id !== id);
  save();
  nutritionRenderDiary();
}
function nutritionRenderDiary() {
  if (!$("nutritionDiary")) return;
  nutritionRenderScanned();
  const logs = nutritionLogs();
  const sum = (k) => logs.reduce((a, x) => a + (Number(x[k]) || 0), 0);
  const goals = data.nutritionGoals || { kcal: 2200, protein: 160, carbs: 220, fat: 70 };
  const items = [
    ["Calorias", "kcal", goals.kcal, "kcal"],
    ["Proteína", "protein", goals.protein, "g"],
    ["Carboidratos", "carbs", goals.carbs, "g"],
    ["Gorduras", "fat", goals.fat, "g"],
  ];
  $("nutritionSummary").innerHTML = items
    .map(([label, key, goal, unit]) => {
      const val = sum(key),
        pct = goal ? Math.min(100, (val / goal) * 100) : 0;
      return `<div class="card span3"><div class="meal-meta">${label}</div><h3>${Math.round(val * 10) / 10} <small>${unit}</small></h3><div class="water-track"><i style="width:${pct}%;background:linear-gradient(90deg,var(--c1),var(--c2))"></i></div><div class="meal-meta macro-left">Faltam ${goal ? Math.max(0, Math.round((goal - val) * 10) / 10) : 0} ${unit}</div><div class="meal-meta">Meta ${goal || 0} ${unit}</div></div>`;
    })
    .join("");
  $("nutritionLoggedCount").textContent = logs.length + " item" + (logs.length === 1 ? "" : "s");
  const grouped = {};
  logs.forEach((x) => (grouped[x.meal || "Outros"] || (grouped[x.meal || "Outros"] = [])).push(x));
  $("nutritionDiary").innerHTML = logs.length
    ? Object.entries(grouped)
        .map(
          ([meal, items]) =>
            `<div class="meal-row"><h4>${esc(meal)}</h4>${items.map((x) => `<div class="row" style="gap:8px;flex-wrap:wrap"><div style="flex:1"><strong>${esc(x.name)}</strong><div class="meal-meta">${x.grams} g · ${Math.round(x.kcal)} kcal · P ${(+x.protein).toFixed(1)}g · C ${(+x.carbs).toFixed(1)}g · G ${(+x.fat).toFixed(1)}g</div></div><button type="button" class="small danger" data-on-click="nutritionRemoveEntry('${x.id}')">Excluir</button></div>`).join("")}</div>`,
        )
        .join("")
    : '<div class="empty">Ainda não registrou alimentos neste dia.</div>';
}
if ($("nutritionDate")) {
  $("nutritionDate").value = today();
  $("nutritionDate").addEventListener("change", nutritionRenderDiary);
}
$("nutritionMealForm").addEventListener("submit", (e) => {
  e.preventDefault();
  data.nutritionMeals.push({
    id: crypto.randomUUID(),
    name: $("mealName").value.trim(),
    time: $("mealTime").value,
    description: $("mealDescription").value.trim(),
    push: $("mealPushEnabled").checked,
  });
  save();
  e.target.reset();
  $("mealPushEnabled").checked = true;
  renderNutrition();
  scheduleMealNotifications();
});
function scheduleMealNotifications() {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const meals = data.nutritionMeals.filter((m) => m.push);
  const now = new Date();
  meals.forEach((m) => {
    const [h, min] = m.time.split(":").map(Number);
    const next = new Date();
    next.setHours(h, min, 0, 0);
    if (next <= now) return;
    const delay = next - now;
    if (delay < 24 * 60 * 60 * 1000)
      setTimeout(() => {
        if (Notification.permission === "granted")
          new Notification("Nexum Lab · Hora da refeição", {
            body: m.name + (m.description ? " — " + m.description : ""),
            icon: "./icon-192.png",
          });
      }, delay);
  });
}

$("nav").addEventListener("click", (e) => {
  let b = e.target.closest("button[data-page]");
  if (b) showPage(b.dataset.page);
});
$("todayDate").textContent = new Date().toLocaleDateString("pt-BR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});
function scheduled(h) {
  let d = new Date().getDay();
  return h.active !== false && (h.frequency !== "weekly" || (h.days || []).includes(d));
}
function checkKey(id, date = today()) {
  return date + "_" + id;
}
function waterTodayTotal() {
  return Math.max(0, Number(data.water?.daily?.[today()]) || 0);
}
function formatWaterMl(value) {
  const n = Math.max(0, Math.round(Number(value) || 0));
  return n >= 1000
    ? n % 1000 === 0
      ? (n / 1000).toLocaleString("pt-BR") + " L"
      : (n / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + " L"
    : n.toLocaleString("pt-BR") + " ml";
}
// Hábito de água: pelo nome ("Beber a meta de água", "Hidratação"...). Ativo e previsto para hoje, via `scheduled`.
function isWaterHabit(h) {
  return !!h && h.active !== false && /(^|[^a-záéíóúâêôãõç])(água|agua|hidrat)/i.test(String(h.name || ""));
}
// Ao bater a meta de água do dia, marca sozinho o(s) hábito(s) de água ainda pendentes. Nunca desmarca.
function waterAutoCheck() {
  const goal = Math.max(250, Number(data.water?.goalMl) || 3000);
  if (waterTodayTotal() < goal) return;
  const pending = data.habits.filter((h) => isWaterHabit(h) && scheduled(h) && !data.checks[checkKey(h.id)]);
  if (!pending.length) return;
  pending.forEach((h) => window.toggleHabit(h.id, true));
  toast(`Meta de ${formatWaterMl(goal)} batida: hábito "${pending[0].name}" marcado como concluído. 💧`, "ok");
}
function renderWaterCard() {
  const consumed = waterTodayTotal(),
    goal = Math.max(250, Number(data.water?.goalMl) || 3000),
    remaining = Math.max(0, goal - consumed),
    percent = Math.round((consumed / goal) * 100);
  const total = $("waterConsumed");
  if (!total) return;
  total.textContent = formatWaterMl(consumed);
  $("waterGoalLabel").textContent = "de " + formatWaterMl(goal);
  $("waterProgressBar").style.width = Math.min(100, percent) + "%";
  $("waterPercent").textContent = percent + "% da meta";
  $("waterRemaining").textContent = remaining ? "Faltam " + formatWaterMl(remaining) : "Meta diária alcançada! 🎉";
  $("waterGoalInput").value = (goal / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
  $("waterStatus").textContent =
    consumed >= goal
      ? "Meta de hidratação concluída. Excelente!"
      : consumed === 0
        ? "Cada copo conta. Bora hidratar!"
        : "Mais " + formatWaterMl(remaining) + " para alcançar sua meta.";
}
window.addWater = (amount) => {
  const ml = Math.round(Number(amount) || 0);
  if (!Number.isFinite(ml) || ml <= 0 || ml > 5000) {
    toast("Informe uma quantidade entre 1 e 5.000 ml.");
    return;
  }
  data.water = data.water || { goalMl: 3000, daily: {} };
  data.water.daily = data.water.daily || {};
  data.water.daily[today()] = (Number(data.water.daily[today()]) || 0) + ml;
  save();
  waterAutoCheck();
};
$("waterCustomForm").onsubmit = (e) => {
  e.preventDefault();
  const input = $("waterCustomAmount"),
    amount = Number(input.value);
  if (!amount) {
    toast("Informe a quantidade de água em ml.");
    return;
  }
  addWater(amount);
  input.value = "";
};
$("waterGoalForm").onsubmit = (e) => {
  e.preventDefault();
  const liters = Number($("waterGoalInput").value.replace(",", "."));
  if (!Number.isFinite(liters) || liters < 0.25 || liters > 10) {
    toast("A meta deve ficar entre 0,25 e 10 litros.");
    return;
  }
  data.water = data.water || { daily: {} };
  data.water.goalMl = Math.round(liters * 1000);
  save();
  waterAutoCheck();
  $("waterGoalForm").closest("details").open = false;
};
function renderToday() {
  let hs = data.habits.filter(scheduled),
    done = hs.filter((h) => data.checks[checkKey(h.id)]).length;
  $("doneCount").textContent = done;
  $("totalCount").textContent = hs.length;
  $("percentCount").textContent = hs.length ? Math.round((done / hs.length) * 100) + "%" : "—";
  {
    const pct = hs.length ? Math.round((done / hs.length) * 100) : 0,
      pb = $("dayProgressBar");
    if (pb) pb.style.width = pct + "%";
    $("dayProgress").setAttribute("aria-valuenow", pct);
  }
  $("todayHabits").innerHTML = hs.length
    ? hs
        .map(
          (h) =>
            `<div class="habit ${data.checks[checkKey(h.id)] ? "done" : ""}"><input type="checkbox" ${data.checks[checkKey(h.id)] ? "checked" : ""} data-on-change="toggleHabit('${h.id}',this.checked)"><div class="name"><div>${esc(h.name)}</div><div class="meta">${esc(h.target || h.category)} ${h.time ? "· " + esc(h.time) : ""}</div></div><span class="pill">${esc(h.category)}</span></div>`,
        )
        .join("")
    : '<div class="empty">Nenhum hábito programado para hoje.<br>Crie seu primeiro em <button type="button" class="linklike" data-on-click="showPage(\'habits\')">Hábitos</button>.</div>';
  renderWaterCard();
  renderConstancy();
  if (typeof gmRender === "function") gmRender();
  if (typeof asRender === "function") asRender();
  if (typeof exTodayRender === "function") exTodayRender();
  if (typeof stTodayRender === "function") stTodayRender();
  if (typeof vsTodayRender === "function") vsTodayRender();
  if (typeof mdTodayRender === "function") mdTodayRender();
  if (typeof dpRender === "function") dpRender();
  if (typeof drTodayRender === "function") drTodayRender();
}
window.toggleHabit = async (id, v) => {
  const key = checkKey(id);
  data.checks[key] = v;
  if (data.minDone) delete data.minDone[key];
  save();
  // Ao concluir, sincroniza primeiro o estado e depois solicita o parabéns via push.
  if (v && currentUser && sb) {
    try {
      await persistUserData();
      const { error } = await sb.functions.invoke("caverna-push-reminders", {
        body: { action: "habit_completed", habit_id: String(id), date: today() },
      });
      if (error) console.warn("Não foi possível enviar o parabéns por push:", error);
    } catch (e) {
      console.warn("Falha ao solicitar parabéns por push:", e);
    }
  }
};
function renderHabits() {
  $("habitCount").textContent = data.habits.length + " hábitos";
  $("habitList").innerHTML = data.habits.length
    ? data.habits
        .map(
          (h) =>
            `<div class="listitem"><div class="row"><div><strong>${esc(h.name)}</strong><div class="meta">${esc(h.category)} · ${h.frequency === "daily" ? "Diário" : (h.days || []).map((d) => ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"][d]).join(", ")} ${h.time ? "· " + esc(h.time) : ""}</div></div><details class="row-menu"><summary aria-label="Ações do hábito">⋯</summary><div class="row-menu-pop"><button class="small" data-on-click="editHabit('${h.id}')">Editar</button><button class="small" data-on-click="toggleActive('${h.id}')">${h.active === false ? "Ativar" : "Pausar"}</button><button class="small danger" data-on-click="deleteHabit('${h.id}')">Excluir</button></div></details></div></div>`,
        )
        .join("")
    : '<div class="empty">Nenhum hábito cadastrado.</div>';
}
window.editHabit = (id) => {
  let h = data.habits.find((x) => x.id === id);
  if (!h) return;
  $("habitFold").open = true;
  $("habitId").value = h.id;
  $("habitName").value = h.name;
  $("habitCategory").value = h.category;
  $("habitFrequency").value = h.frequency;
  $("habitTime").value = h.time || "";
  $("habitTarget").value = h.target || "";
  $("habitMinimal").value = h.minimal || "";
  document.querySelectorAll("#weekdays input").forEach((i) => (i.checked = (h.days || []).includes(+i.value)));
  $("weekdayBox").classList.toggle("hidden", h.frequency !== "weekly");
  $("habitFormTitle").textContent = "Editar hábito";
  $("cancelHabit").classList.remove("hidden");
  showPage("habits");
};
window.toggleActive = (id) => {
  let h = data.habits.find((x) => x.id === id);
  h.active = h.active === false;
  save();
};
window.deleteHabit = async (id) => {
  if (await askConfirm("Excluir este hábito e seus registros?", { ok: "Excluir", danger: true })) {
    data.habits = data.habits.filter((h) => h.id !== id);
    save();
  }
};
const dayNames = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
$("weekdays").innerHTML = dayNames
  .map(
    (d, i) =>
      `<label style="display:flex;align-items:center;gap:5px;color:var(--text)"><input type="checkbox" value="${i}" style="width:auto">${d}</label>`,
  )
  .join("");
$("habitFrequency").onchange = () => $("weekdayBox").classList.toggle("hidden", $("habitFrequency").value !== "weekly");
$("habitForm").onsubmit = (e) => {
  e.preventDefault();
  let id = $("habitId").value,
    old = data.habits.find((h) => h.id === id);
  let h = {
    id: id || uid(),
    name: $("habitName").value.trim(),
    category: $("habitCategory").value,
    frequency: $("habitFrequency").value,
    days: [...document.querySelectorAll("#weekdays input:checked")].map((i) => +i.value),
    time: $("habitTime").value,
    target: $("habitTarget").value.trim(),
    minimal: $("habitMinimal").value.trim().slice(0, 80),
    active: old ? old.active : true,
    createdAt: old ? old.createdAt : today(),
  };
  if (h.frequency === "weekly" && !h.days.length) {
    toast("Selecione pelo menos um dia da semana.");
    return;
  }
  if (old) Object.assign(old, h);
  else data.habits.push(h);
  resetHabitForm();
  save();
};
function resetHabitForm() {
  $("habitForm").reset();
  $("habitId").value = "";
  $("weekdayBox").classList.add("hidden");
  $("habitFormTitle").textContent = "Novo hábito";
  $("cancelHabit").classList.add("hidden");
}
$("cancelHabit").onclick = resetHabitForm;
function renderWorkoutTemplateOptions() {
  const programSelect = $("workoutTemplateProgram"),
    daySelect = $("workoutTemplateDay");
  if (!programSelect || !daySelect) return;
  const previousProgram = programSelect.value,
    previousDay = daySelect.value;
  const programs = (data.workoutPrograms || []).map(normalizeProgram);
  programSelect.innerHTML =
    '<option value="">Selecionar ficha...</option>' +
    programs.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("");
  if (programs.some((p) => p.id === previousProgram)) programSelect.value = previousProgram;
  const selected = programs.find((p) => p.id === programSelect.value);
  daySelect.innerHTML = selected
    ? '<option value="">Selecionar dia...</option>' +
      selected.days
        .map((d) => `<option value="${esc(d.key)}">Dia ${esc(d.key)}${d.label ? " — " + esc(d.label) : ""}</option>`)
        .join("")
    : '<option value="">Selecione primeiro uma ficha</option>';
  daySelect.disabled = !selected;
  if (selected && selected.days.some((d) => d.key === previousDay)) daySelect.value = previousDay;
}
$("workoutTemplateProgram").addEventListener("change", () => {
  renderWorkoutTemplateOptions();
  window.workoutTemplateLoaded = null;
  $("workoutTemplateStatus").textContent = "";
});
$("workoutTemplateDay").addEventListener("change", () => {
  window.workoutTemplateLoaded = null;
  $("workoutTemplateStatus").textContent = "";
});
$("loadWorkoutTemplate").addEventListener("click", () => {
  const program = (data.workoutPrograms || [])
    .map(normalizeProgram)
    .find((p) => p.id === $("workoutTemplateProgram").value);
  const day = program?.days.find((d) => d.key === $("workoutTemplateDay").value);
  if (!program || !day) {
    $("workoutTemplateStatus").textContent = "Selecione uma ficha e um dia válido.";
    return;
  }
  if (!day.exercises.length) {
    $("workoutTemplateStatus").textContent = "Este dia não tem exercícios cadastrados.";
    return;
  }
  $("workoutName").value = `${program.name} — Dia ${day.key}${day.label ? " · " + day.label : ""}`;
  $("workoutExercises").innerHTML = "";
  day.exercises.forEach((ex) =>
    addWorkoutExercise({
      name: ex.name,
      load: ex.load ?? "",
      sets: ex.sets ?? "",
      reps:
        ex.repsMin != null && ex.repsMax != null
          ? ex.repsMin === ex.repsMax
            ? String(ex.repsMin)
            : `${ex.repsMin}–${ex.repsMax}`
          : (ex.reps ?? ""),
    }),
  );
  window.workoutTemplateLoaded = {
    programId: program.id,
    programName: program.name,
    day: day.key,
    dayLabel: day.label || "",
  };
  $("workoutTemplateStatus").textContent =
    `Carregados ${day.exercises.length} exercício(s). Confira os dados e salve o treino.`;
});
function renderBodyFigure(gender) {
  const figure = $("bodyFigure");
  if (!figure) return;
  const female = gender === "feminino";
  const src = female ? "./assets/body-female.webp" : "./assets/body-male.webp";
  const label = female ? "feminino" : "masculino";
  figure.innerHTML = `<div class="real-human-model"><img src="${src}" alt="Modelo corporal humano ${label}" loading="eager"><span class="real-model-caption">VISTA FRONTAL</span></div>`;
}
const BODY_MEASURES = [
  ["bodyFat", "Gordura corporal", "%"],
  ["bodyNeck", "Pescoço", "cm"],
  ["bodyChest", "Tórax / peito", "cm"],
  ["bodyShoulders", "Ombros", "cm"],
  ["bodyWaist", "Cintura", "cm"],
  ["bodyAbdomen", "Abdômen", "cm"],
  ["bodyHips", "Quadril", "cm"],
  ["bodyBicepsRight", "Bíceps direito", "cm"],
  ["bodyBicepsLeft", "Bíceps esquerdo", "cm"],
  ["bodyForearmRight", "Antebraço direito", "cm"],
  ["bodyForearmLeft", "Antebraço esquerdo", "cm"],
  ["bodyThighRight", "Coxa direita", "cm"],
  ["bodyThighLeft", "Coxa esquerda", "cm"],
  ["bodyCalfRight", "Panturrilha direita", "cm"],
  ["bodyCalfLeft", "Panturrilha esquerda", "cm"],
];
function renderPhysical() {
  const measureFields = BODY_MEASURES;
  const gender = data.profile?.bodyGender || "";
  const genderSelect = $("bodyGender");
  if (genderSelect && genderSelect.value !== gender) genderSelect.value = gender;
  renderBodyFigure(gender);
  renderBodyEvolution(measureFields);
}
let bodyChartMetric = "bodyWeight";
const BODY_NUM = (x, key) => {
  const raw = key === "bodyWeight" ? (x.bodyWeight ?? x.weight) : x[key];
  if (raw === undefined || raw === null || raw === "") return NaN;
  const n = Number(String(raw).replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
};
const bodyFmt = (n) => (Math.round(n * 10) / 10).toString().replace(".", ",");
const bodyDate = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso || "") ? iso.split("-").reverse().join("/") : iso || "");
function bodyDelta(delta, unit) {
  if (!Number.isFinite(delta) || Math.abs(delta) < 0.05) return '<span class="pv-delta flat">= estável</span>';
  const up = delta > 0;
  return `<span class="pv-delta ${up ? "up" : "down"}">${up ? "▲" : "▼"} ${bodyFmt(Math.abs(delta))} ${unit}</span>`;
}
window.setBodyMetric = (key) => {
  bodyChartMetric = key;
  renderBodyChart();
};
function bodyMetricList(measureFields) {
  return [["bodyWeight", "Peso", "kg"], ...measureFields];
}
function renderBodyEvolution(measureFields) {
  const metrics = bodyMetricList(measureFields);
  const asc = data.body.slice().sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  const desc = asc.slice().reverse();
  const latest = desc[0];
  $("physicalLatestLabel").textContent = latest
    ? `Última avaliação: ${bodyDate(latest.date)}`
    : "Avaliações e histórico";
  $("bodyRecordCount").textContent = data.body.length + (data.body.length === 1 ? " avaliação" : " avaliações");

  // Resumo: último valor, variação desde a avaliação anterior e desde a primeira
  const cards = [
    ["bodyWeight", "Peso", "kg"],
    ["bodyFat", "Gordura corporal", "%"],
    ["bodyWaist", "Cintura", "cm"],
  ];
  $("bodySummary").innerHTML = cards
    .map(([key, label, unit]) => {
      const vals = asc.map((x) => BODY_NUM(x, key)).filter(Number.isFinite);
      if (!vals.length)
        return `<div class="pv-stat empty"><span class="pv-stat-label">${label}</span><strong>—</strong><small>Sem registros</small></div>`;
      const last = vals[vals.length - 1];
      const prev = vals.length > 1 ? vals[vals.length - 2] : NaN;
      const first = vals[0];
      return `<div class="pv-stat"><span class="pv-stat-label">${label}</span><strong>${bodyFmt(last)}<small>${unit}</small></strong>${
        vals.length > 1
          ? `<div class="pv-stat-deltas">${bodyDelta(last - prev, unit)}<em>vs. anterior</em></div>${
              vals.length > 2
                ? `<div class="pv-stat-deltas">${bodyDelta(last - first, unit)}<em>desde o início</em></div>`
                : ""
            }`
          : "<small>Primeira avaliação</small>"
      }</div>`;
    })
    .join("");

  // Seletor do gráfico: só medidas que têm pelo menos um registro
  const available = metrics.filter(([key]) => asc.some((x) => Number.isFinite(BODY_NUM(x, key))));
  const sel = $("bodyChartMetric");
  if (!available.some(([key]) => key === bodyChartMetric)) bodyChartMetric = available[0]?.[0] || "bodyWeight";
  sel.innerHTML = (available.length ? available : [["bodyWeight", "Peso", "kg"]])
    .map(([key, label]) => `<option value="${key}"${key === bodyChartMetric ? " selected" : ""}>${esc(label)}</option>`)
    .join("");
  renderBodyChart();

  // Histórico: mais recente primeiro, com variação em relação à avaliação anterior
  $("bodyHistory").innerHTML =
    desc
      .map((x, i) => {
        const older = desc.slice(i + 1);
        const prevOf = (key) => older.map((o) => BODY_NUM(o, key)).find(Number.isFinite);
        const w = BODY_NUM(x, "bodyWeight");
        const dw = Number.isFinite(w) ? w - prevOf("bodyWeight") : NaN;
        const chips = metrics
          .filter(([key]) => key !== "bodyWeight" && Number.isFinite(BODY_NUM(x, key)))
          .map(([key, label, unit]) => {
            const v = BODY_NUM(x, key),
              d = v - prevOf(key);
            return `<span class="pv-chip"><b>${esc(label)}</b> ${bodyFmt(v)} ${unit}${Number.isFinite(d) && Math.abs(d) >= 0.05 ? ` <i class="${d > 0 ? "up" : "down"}">${d > 0 ? "▲" : "▼"}${bodyFmt(Math.abs(d))}</i>` : ""}</span>`;
          });
        return `<article class="pv-entry"><div class="pv-entry-top"><div><strong>${esc(bodyDate(x.date))}</strong>${i === 0 ? '<span class="pv-badge">mais recente</span>' : ""}</div>${
          Number.isFinite(w)
            ? `<div class="pv-entry-weight"><strong>${bodyFmt(w)} <small>kg</small></strong>${Number.isFinite(dw) ? bodyDelta(dw, "kg") : ""}</div>`
            : ""
        }</div>${chips.length ? `<div class="pv-chips">${chips.join("")}</div>` : ""}${x.note ? `<p class="pv-note">${esc(x.note)}</p>` : ""}</article>`;
      })
      .join("") || '<div class="empty">Suas avaliações aparecerão aqui depois do primeiro registro.</div>';
}
function renderBodyChart() {
  const box = $("bodyChart");
  if (!box) return;
  const metrics = bodyMetricList(BODY_MEASURES);
  const meta = metrics.find(([k]) => k === bodyChartMetric) || metrics[0];
  const pts = data.body
    .slice()
    .sort((a, b) => (a.date || "").localeCompare(b.date || ""))
    .map((x) => ({ date: x.date, v: BODY_NUM(x, meta[0]) }))
    .filter((p) => Number.isFinite(p.v));
  if (!pts.length) {
    box.innerHTML = '<div class="empty">Registre uma avaliação para ver o gráfico.</div>';
    return;
  }
  if (pts.length === 1) {
    box.innerHTML = `<div class="empty">Só há um registro (${bodyFmt(pts[0].v)} ${meta[2]}). Registre outra avaliação para ver a evolução.</div>`;
    return;
  }
  const W = 640,
    H = 220,
    L = 44,
    R = 16,
    T = 16,
    B = 30;
  const vs = pts.map((p) => p.v);
  let lo = Math.min(...vs),
    hi = Math.max(...vs);
  const pad = Math.max((hi - lo) * 0.25, 0.5);
  lo -= pad;
  hi += pad;
  const t0 = new Date(pts[0].date).getTime(),
    t1 = new Date(pts[pts.length - 1].date).getTime();
  const span = t1 - t0 || 1;
  const X = (p, i) =>
    L +
    (Number.isFinite(t0) && t1 !== t0 ? (new Date(p.date).getTime() - t0) / span : i / (pts.length - 1)) * (W - L - R);
  const Y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${X(p, i).toFixed(1)} ${Y(p.v).toFixed(1)}`).join(" ");
  const area = `${line} L${X(pts[pts.length - 1], pts.length - 1).toFixed(1)} ${H - B} L${X(pts[0], 0).toFixed(1)} ${H - B} Z`;
  const ticks = [lo + pad, (lo + hi) / 2, hi - pad];
  const grid = ticks
    .map(
      (v) =>
        `<line x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="pv-grid"/><text x="${L - 8}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end" class="pv-axis">${bodyFmt(v)}</text>`,
    )
    .join("");
  const dots = pts
    .map(
      (p, i) =>
        `<circle cx="${X(p, i).toFixed(1)}" cy="${Y(p.v).toFixed(1)}" r="${i === pts.length - 1 ? 5.5 : 4}" class="pv-dot${i === pts.length - 1 ? " last" : ""}"><title>${esc(bodyDate(p.date))}: ${bodyFmt(p.v)} ${meta[2]}</title></circle>`,
    )
    .join("");
  const diff = pts[pts.length - 1].v - pts[0].v;
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(meta[1])}: de ${bodyFmt(pts[0].v)} a ${bodyFmt(pts[pts.length - 1].v)} ${meta[2]} entre ${esc(bodyDate(pts[0].date))} e ${esc(bodyDate(pts[pts.length - 1].date))}"><defs><linearGradient id="pvArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--c1)" stop-opacity=".35"/><stop offset="1" style="stop-color:var(--c1)" stop-opacity="0"/></linearGradient></defs>${grid}<path d="${area}" fill="url(#pvArea)"/><path d="${line}" class="pv-line"/>${dots}<text x="${L}" y="${H - 8}" class="pv-axis">${esc(bodyDate(pts[0].date))}</text><text x="${W - R}" y="${H - 8}" text-anchor="end" class="pv-axis">${esc(bodyDate(pts[pts.length - 1].date))}</text></svg><p class="pv-chart-foot">${esc(meta[1])} · ${bodyFmt(pts[0].v)} → <b>${bodyFmt(pts[pts.length - 1].v)} ${meta[2]}</b> ${bodyDelta(diff, meta[2])}</p>`;
}
$("bodyDate").value = today();
$("workoutDate").value = today();
$("bodyGender").onchange = () => {
  data.profile = data.profile || {};
  data.profile.bodyGender = $("bodyGender").value;
  renderBodyFigure(data.profile.bodyGender);
  save();
};
$("bodyForm").onsubmit = (e) => {
  e.preventDefault();
  const fields = [
    "bodyWeight",
    "bodyFat",
    "bodyNeck",
    "bodyChest",
    "bodyShoulders",
    "bodyWaist",
    "bodyAbdomen",
    "bodyHips",
    "bodyBicepsRight",
    "bodyBicepsLeft",
    "bodyForearmRight",
    "bodyForearmLeft",
    "bodyThighRight",
    "bodyThighLeft",
    "bodyCalfRight",
    "bodyCalfLeft",
  ];
  const record = {
    id: uid(),
    date: $("bodyDate").value,
    gender: $("bodyGender").value,
    note: $("bodyNote").value.trim(),
  };
  fields.forEach((id) => (record[id] = $(id).value));
  if (!fields.some((id) => record[id] !== "")) {
    toast("Preencha pelo menos uma medida ou o peso antes de salvar.");
    return;
  }
  data.body.push(record);
  e.target.reset();
  $("bodyDate").value = today();
  $("bodyGender").value = data.profile?.bodyGender || "";
  save();
};
function addWorkoutExercise(values = {}) {
  let wrap = document.createElement("div");
  wrap.className = "exercise-entry";
  wrap.innerHTML = `<div class="exercise-fields"><div class="exercise-name-field"><label>Exercício</label><input class="ex-name" required placeholder="Ex.: Supino reto"></div><div><label>Carga (kg)</label><input class="ex-load" type="number" step=".5" min="0" placeholder="40"></div><div><label>Séries</label><input class="ex-sets" type="number" min="1" step="1" placeholder="3"></div><div><label>Repetições</label><input class="ex-reps" type="text" placeholder="Ex.: 12 ou 8–12"></div></div><button type="button" class="small danger remove-exercise">Remover exercício</button>`;
  wrap.querySelector(".ex-name").value = values.name || "";
  wrap.querySelector(".ex-load").value = values.load ?? "";
  wrap.querySelector(".ex-sets").value = values.sets ?? "";
  wrap.querySelector(".ex-reps").value = values.reps ?? "";
  wrap.querySelector(".remove-exercise").onclick = () => {
    wrap.remove();
    if (!$("workoutExercises").children.length) addWorkoutExercise();
  };
  $("workoutExercises").appendChild(wrap);
}
$("addExerciseBtn").onclick = () => addWorkoutExercise();
addWorkoutExercise();
$("workoutForm").onsubmit = (e) => {
  e.preventDefault();
  let exercises = [...$("workoutExercises").querySelectorAll(".exercise-entry")]
    .map((w) => ({
      name: w.querySelector(".ex-name").value.trim(),
      load: w.querySelector(".ex-load").value,
      sets: w.querySelector(".ex-sets").value,
      reps: w.querySelector(".ex-reps").value,
    }))
    .filter((x) => x.name);
  if (!exercises.length) {
    toast("Adicione pelo menos um exercício.");
    return;
  }
  const source = window.workoutTemplateLoaded || null;
  data.workouts.push({
    id: uid(),
    date: $("workoutDate").value,
    name: $("workoutName").value.trim(),
    ...(source
      ? {
          programId: source.programId,
          programName: source.programName,
          programDay: source.day,
          programDayLabel: source.dayLabel,
        }
      : {}),
    exercises,
  });
  window.workoutTemplateLoaded = null;
  e.target.reset();
  $("workoutExercises").innerHTML = "";
  addWorkoutExercise();
  $("workoutDate").value = today();
  $("workoutTemplateStatus").textContent = "";
  save();
};
const BOOK_STATUS = { reading: "Lendo agora", queue: "Na fila", finished: "Concluído" };
const BOOK_COVER_RE =
  /^https:\/\/(covers\.openlibrary\.org\/b\/(id\/\d+|isbn\/[\dX]+)-[SML]\.jpg(\?default=false)?|books\.google\.com\/books\/(content|publisher\/content)\?[\w=&%.\-]+)$/;
function bookCoverHtml(b, cls) {
  const letter = esc((b.title || "?").trim().charAt(0).toUpperCase() || "?");
  let hue = 0;
  for (const ch of b.title || "") hue = (hue * 31 + ch.charCodeAt(0)) % 360;
  const img =
    b.cover && BOOK_COVER_RE.test(b.cover)
      ? `<img src="${esc(b.cover)}" alt="Capa de ${esc(b.title)}" loading="lazy" referrerpolicy="no-referrer" data-book-cover>`
      : "";
  return `<div class="book-cover ${cls || ""}" style="--bh:${hue}">${img}<span class="book-cover-ph" aria-hidden="true">${letter}</span></div>`;
}
document.addEventListener(
  "error",
  (e) => {
    if (e.target && e.target.matches && e.target.matches("img[data-book-cover]")) e.target.remove();
  },
  true,
);
function bookPct(b) {
  return b.total ? Math.min(100, Math.round(((b.current || 0) / b.total) * 100)) : 0;
}
function bookNotesLabel(b) {
  return "📝 Insights" + (b.insights || (b.maps && b.maps.length) ? " ●" : "");
}
function bookCard(b) {
  const pct = bookPct(b);
  return `<article class="book-card">${bookCoverHtml(b)}<div class="book-info"><strong class="book-title">${esc(b.title)}</strong><div class="meta">${esc(b.author || "Autor não informado")}</div>${b.total ? `<div class="progress"><i style="width:${pct}%"></i></div><div class="meta">${b.current || 0}/${b.total} págs · ${pct}%</div>` : ""}<div class="book-actions"><button class="small" data-on-click="bkOpenNotes('${b.id}')">${bookNotesLabel(b)}</button><button class="small" data-on-click="bkStoryOpen('${b.id}')">📸 Story</button><button class="small" data-on-click="editBook('${b.id}')">Editar</button><button class="small danger" data-on-click="deleteBook('${b.id}')">Excluir</button></div></div></article>`;
}
// Confere se a imagem realmente carrega (CSP, 404, capa "indisponível" de 1px) antes de aceitá-la.
function bookImgOk(url) {
  return new Promise((resolve) => {
    const im = new Image();
    const t = setTimeout(() => resolve(false), 8000);
    im.onload = () => {
      clearTimeout(t);
      resolve(im.naturalWidth >= 40 && im.naturalHeight >= 40);
    };
    im.onerror = () => {
      clearTimeout(t);
      resolve(false);
    };
    im.referrerPolicy = "no-referrer";
    im.src = url;
  });
}
let bookDiag = [];
document.addEventListener("securitypolicyviolation", (e) => {
  if (/books|openlibrary|archive|google/.test(e.blockedURI)) bookDiag.push("bloqueado pela CSP: " + e.blockedURI);
});
async function bookFirstLoadable(cands, label) {
  const seen = new Set();
  const uniq = cands.filter((c) => BOOK_COVER_RE.test(c.cover) && !seen.has(c.cover) && seen.add(c.cover));
  for (const c of uniq) if (await bookImgOk(c.cover)) return c;
  bookDiag.push(`${label}: ${cands.length} com imagem, 0 carregaram`);
  return null;
}
async function bookFromGoogle(title, author) {
  const queries = [];
  if (author) queries.push('intitle:"' + title + '" inauthor:' + author.split(/\s+/)[0]);
  queries.push('intitle:"' + title + '"');
  queries.push(title + (author ? " " + author : ""));
  for (const qs of queries) {
    const r = await fetch(
      "https://www.googleapis.com/books/v1/volumes?maxResults=10&printType=books&q=" + encodeURIComponent(qs),
    );
    if (!r.ok) throw new Error("Google HTTP " + r.status);
    const items = (await r.json()).items || [];
    const cands = [];
    for (const it of items) {
      const l = it.volumeInfo && it.volumeInfo.imageLinks;
      const u = l && (l.thumbnail || l.smallThumbnail);
      if (u)
        cands.push({
          cover: u.replace(/^http:/, "https:").replace("&edge=curl", ""),
          pages: it.volumeInfo.pageCount || 0,
        });
    }
    if (!items.length) bookDiag.push("Google: 0 resultados");
    const ok = await bookFirstLoadable(cands, "Google");
    if (ok) return ok;
  }
  return bookFirstLoadable(cands);
}
async function bookFromOpenLibrary(title, author) {
  for (const q of [new URLSearchParams({ q: title + (author ? " " + author : "") }), new URLSearchParams({ title })]) {
    q.set("limit", "8");
    q.set("fields", "cover_i,number_of_pages_median");
    const r = await fetch("https://openlibrary.org/search.json?" + q);
    if (!r.ok) throw new Error("OpenLibrary HTTP " + r.status);
    const docs = (await r.json()).docs || [];
    const cands = docs
      .filter((d) => d.cover_i)
      .map((d) => ({
        cover: `https://covers.openlibrary.org/b/id/${Number(d.cover_i)}-M.jpg?default=false`,
        pages: d.number_of_pages_median || 0,
      }));
    if (!docs.length) bookDiag.push("OpenLibrary: 0 resultados");
    const ok = await bookFirstLoadable(cands, "OpenLibrary");
    if (ok) return ok;
  }
  return null;
}
// Tenta o Google Books (melhor para títulos em português) e depois a Open Library.
// Lança erro só se todas as fontes falharem por rede/HTTP.
async function bookFindCover(title, author) {
  let failed = 0;
  bookDiag = [];
  for (const src of [bookFromGoogle, bookFromOpenLibrary]) {
    try {
      const f = await src(title, author);
      if (f) return f;
    } catch (err) {
      failed++;
      bookDiag.push(String(err.message || err));
      console.warn("Busca de capa:", err.message || err);
    }
  }
  if (failed === 2) throw new Error("Nenhuma fonte de capas respondeu");
  return null;
}
function bookPreview(cover) {
  $("bookCoverPreview").outerHTML = bookCoverHtml({ title: $("bookTitle").value, cover }, "").replace(
    'class="book-cover ',
    'id="bookCoverPreview" class="book-cover ',
  );
}
async function bookAutoCover(id) {
  const b = data.books.find((x) => x.id === id);
  if (!b || b.cover || b.coverTried === 2) return;
  try {
    let f = null;
    if (b.isbn) {
      const i = await bookFromIsbn(b.isbn).catch(() => null);
      if (i && i.cover) f = { cover: i.cover, pages: i.pages };
    }
    if (!f) f = await bookFindCover(b.title, b.author);
    b.coverTried = 2;
    if (f) {
      b.cover = f.cover;
      if (!b.total && f.pages) b.total = f.pages;
    }
    save();
  } catch (err) {
    /* offline: tenta de novo na próxima vez */
  }
}
function bookIsbnNorm(s) {
  return String(s || "")
    .replace(/[^0-9Xx]/g, "")
    .toUpperCase();
}
function bookIsbnOk(s) {
  if (/^97[89]\d{10}$/.test(s)) {
    let sum = 0;
    for (let i = 0; i < 13; i++) sum += +s[i] * (i % 2 ? 3 : 1);
    return sum % 10 === 0;
  }
  if (/^\d{9}[\dX]$/.test(s)) {
    let sum = 0;
    for (let i = 0; i < 10; i++) sum += (10 - i) * (s[i] === "X" ? 10 : +s[i]);
    return sum % 11 === 0;
  }
  return false;
}
// Busca título, autor, páginas e capa pelo ISBN (Google Books, depois Open Library).
async function bookFromIsbn(isbn) {
  let info = null,
    failed = 0;
  try {
    const r = await fetch("https://www.googleapis.com/books/v1/volumes?maxResults=3&q=isbn:" + isbn);
    if (!r.ok) throw new Error("Google HTTP " + r.status);
    const v = (((await r.json()).items || [])[0] || {}).volumeInfo;
    if (v && v.title) {
      const u = v.imageLinks && (v.imageLinks.thumbnail || v.imageLinks.smallThumbnail);
      info = {
        title: v.title,
        author: (v.authors || []).join(", "),
        pages: v.pageCount || 0,
        cover: u ? u.replace(/^http:/, "https:").replace("&edge=curl", "") : "",
      };
    }
  } catch (e) {
    failed++;
    console.warn("ISBN (Google):", e.message || e);
  }
  if (!info) {
    try {
      const r = await fetch("https://openlibrary.org/api/books?format=json&jscmd=data&bibkeys=ISBN:" + isbn);
      if (!r.ok) throw new Error("OpenLibrary HTTP " + r.status);
      const v = (await r.json())["ISBN:" + isbn];
      if (v && v.title)
        info = {
          title: v.title,
          author: (v.authors || []).map((x) => x.name).join(", "),
          pages: v.number_of_pages || 0,
          cover: (v.cover && v.cover.medium) || "",
        };
    } catch (e) {
      failed++;
      console.warn("ISBN (OpenLibrary):", e.message || e);
    }
  }
  if (!info) {
    if (failed === 2) throw new Error("Nenhuma fonte respondeu");
    return null;
  }
  const c = await bookFirstLoadable(
    [{ cover: info.cover }, { cover: `https://covers.openlibrary.org/b/isbn/${isbn}-M.jpg?default=false` }],
    "ISBN",
  );
  info.cover = c ? c.cover : "";
  return info;
}
function bookScanStatus(t) {
  $("bookScanStatus").textContent = t || "";
}
let bookScanStream = null,
  bookScanTimer = 0,
  bookScanBusy = false;
function bookScanStop() {
  clearTimeout(bookScanTimer);
  bookScanTimer = 0;
  if (bookScanStream) bookScanStream.getTracks().forEach((t) => t.stop());
  bookScanStream = null;
  $("bookScanVideo").srcObject = null;
  $("bookScanner").classList.add("hidden");
}
window.bookScanStop = bookScanStop;
window.bookScanStart = async () => {
  $("bookScanner").classList.remove("hidden");
  if (!navigator.mediaDevices?.getUserMedia) {
    bookScanStatus("Câmera indisponível neste navegador (é preciso HTTPS). Digite o ISBN.");
    return;
  }
  try {
    bookScanStatus("Abrindo a câmera…");
    bookScanStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false,
    });
    const video = $("bookScanVideo");
    video.srcObject = bookScanStream;
    await video.play();
    const detect = await barcodeDetector(video, ["ean_13"]);
    bookScanStatus("Aponte para o código de barras do verso do livro (começa com 978).");
    const tick = async () => {
      if (!bookScanStream) return;
      let code = "";
      try {
        code = bookIsbnNorm(await detect());
      } catch (_) {}
      if (code && bookIsbnOk(code) && !bookScanBusy) {
        bookScanBusy = true;
        bookScanStop();
        try {
          await window.bookIsbnLookup(code);
        } finally {
          bookScanBusy = false;
        }
        return;
      }
      bookScanTimer = setTimeout(tick, 250);
    };
    tick();
  } catch (e) {
    bookScanStop();
    $("bookScanner").classList.remove("hidden");
    bookScanStatus(
      e && e.name === "NotAllowedError"
        ? "Permissão da câmera negada. Libere nas configurações ou digite o ISBN."
        : "Não foi possível usar a câmera. Digite o ISBN.",
    );
  }
};
window.bookIsbnLookup = async (code) => {
  const isbn = bookIsbnNorm(code || $("bookIsbn").value);
  if (!bookIsbnOk(isbn)) {
    $("bookCoverStatus").textContent = "ISBN inválido. Confira os 10 ou 13 dígitos.";
    return;
  }
  $("bookIsbn").value = isbn;
  $("bookCoverStatus").textContent = "Buscando ISBN " + isbn + "…";
  try {
    const f = await bookFromIsbn(isbn);
    if (!f) {
      $("bookCoverStatus").textContent = "ISBN não encontrado. Preencha manualmente.";
      return;
    }
    $("bookTitle").value = f.title;
    $("bookAuthor").value = f.author;
    if (f.pages) $("bookTotal").value = f.pages;
    $("bookCover").value = f.cover;
    bookPreview(f.cover);
    $("bookCoverStatus").textContent = "Encontrado: " + f.title + (f.cover ? "" : " (sem capa disponível)");
  } catch (e) {
    $("bookCoverStatus").textContent = "Não foi possível buscar agora (sem conexão ou serviço indisponível).";
  }
};
function renderBooks() {
  if (!readTimer) {
    readTimer = readTimerLoad();
    readEnsureTick();
  }
  const list = data.books;
  const reading = list.filter((b) => b.status === "reading");
  const queue = list.filter((b) => b.status === "queue");
  const done = list.filter((b) => b.status === "finished");
  const pages = data.readings.reduce((s, r) => s + (+r.pages || 0), 0);
  $("bookStats").innerHTML = [
    [reading.length, "Lendo"],
    [queue.length, "Na fila"],
    [done.length, "Concluídos"],
    [pages, "Páginas lidas"],
    [bookFmtMin(data.readings.reduce((s, r) => s + (+r.minutes || 0), 0)), "Tempo lido"],
  ]
    .map(([n, l]) => `<div class="book-stat"><strong>${n}</strong><span>${l}</span></div>`)
    .join("");
  $("bookReadingNow").innerHTML = reading.length
    ? `<div class="book-hero-wrap">${reading
        .map((b) => {
          const pct = bookPct(b);
          return `<div class="book-hero">${bookCoverHtml(b, "book-cover-lg")}<div class="book-hero-body"><span class="training-eyebrow">LENDO AGORA</span><h3>${esc(b.title)}</h3><div class="meta">${esc(b.author || "Autor não informado")}</div>${b.total ? `<div class="progress"><i style="width:${pct}%"></i></div><div class="meta">${b.current || 0}/${b.total} páginas · ${pct}%</div>` : ""}<div class="book-actions"><button class="small primary" data-on-click="bookReadStart('${b.id}')">▶ Ler agora</button><button class="small" data-on-click="bookQuickRead('${b.id}')">Registrar leitura</button><button class="small" data-on-click="bkOpenNotes('${b.id}')">${bookNotesLabel(b)}</button><button class="small" data-on-click="bkStoryOpen('${b.id}')">📸 Story</button><button class="small" data-on-click="editBook('${b.id}')">Editar</button></div></div></div>`;
        })
        .join("")}</div>`
    : "";
  bookRenderBanner();
  const section = (t, arr) =>
    arr.length
      ? `<h4 class="book-group">${t} · ${arr.length}</h4><div class="book-grid">${arr.map(bookCard).join("")}</div>`
      : "";
  $("bookList").innerHTML =
    section("Na fila", queue) + section("Concluídos", done) ||
    (reading.length
      ? '<div class="empty">Nenhum outro livro na biblioteca.</div>'
      : '<div class="empty">Sua biblioteca está vazia.</div>');
  const missing = list.find((b) => !b.cover && b.coverTried !== 2);
  if (missing) bookAutoCover(missing.id);
  $("readingBook").innerHTML =
    '<option value="">Selecione um livro</option>' +
    data.books
      .filter((b) => b.status !== "finished")
      .map((b) => `<option value="${b.id}">${esc(b.title)}</option>`)
      .join("");
  $("readingHistory").innerHTML =
    data.readings
      .slice()
      .reverse()
      .map((r) => {
        let b = data.books.find((x) => x.id === r.bookId);
        return `<div class="listitem book-read-item">${b ? bookCoverHtml(b, "book-cover-sm") : ""}<div><div class="row"><strong>${esc(r.date)} · ${esc(b?.title || "Livro removido")}</strong><span>${r.pages} páginas${r.minutes ? ` · ${r.minutes} min` : ""}</span></div><div class="meta">${esc(r.note || "")}</div></div></div>`;
      })
      .join("") || '<div class="empty">Nenhuma sessão registrada.</div>';
}
window.bookQuickRead = (id) => {
  $("readingBook").value = id;
  $("readingPages").focus();
  $("readingForm").scrollIntoView({ behavior: "smooth", block: "center" });
};
$("bookCoverSearch").onclick = async () => {
  const title = $("bookTitle").value.trim();
  if (!title) return toast("Digite o título primeiro.");
  $("bookCoverStatus").textContent = "Buscando…";
  try {
    const f = await bookFindCover(title, $("bookAuthor").value.trim());
    if (!f) {
      $("bookCoverStatus").textContent = "Nenhuma capa carregável encontrada. " + [...new Set(bookDiag)].join(" · ");
      return;
    }
    $("bookCover").value = f.cover;
    if (!$("bookTotal").value && f.pages) $("bookTotal").value = f.pages;
    bookPreview(f.cover);
    $("bookCoverStatus").textContent = "Capa encontrada.";
  } catch (err) {
    $("bookCoverStatus").textContent = "Não foi possível buscar: " + [...new Set(bookDiag)].join(" · ");
  }
};
$("bookForm").onsubmit = (e) => {
  e.preventDefault();
  let id = $("bookId").value;
  let b = {
    id: id || uid(),
    title: $("bookTitle").value.trim(),
    author: $("bookAuthor").value.trim(),
    total: +$("bookTotal").value || 0,
    current: +$("bookCurrent").value || 0,
    status: $("bookStatus").value,
    cover: $("bookCover").value,
    isbn: bookIsbnNorm($("bookIsbn").value),
  };
  if (b.total && b.current > b.total) {
    toast("A página atual não pode superar o total.");
    return;
  }
  if (id) {
    let old = data.books.find((x) => x.id === id);
    if (old.title !== b.title || old.author !== b.author) delete old.coverTried;
    Object.assign(old, b);
  } else data.books.push(b);
  e.target.reset();
  $("bookId").value = "";
  $("bookCover").value = "";
  bookPreview("");
  $("bookCoverStatus").textContent = "A capa é buscada automaticamente ao salvar.";
  save();
  bookAutoCover(b.id);
};
window.editBook = (id) => {
  let b = data.books.find((x) => x.id === id);
  $("bookFold").open = true;
  $("bookId").value = b.id;
  $("bookTitle").value = b.title;
  $("bookAuthor").value = b.author;
  $("bookTotal").value = b.total;
  $("bookCurrent").value = b.current;
  $("bookStatus").value = b.status;
  $("bookCover").value = b.cover || "";
  $("bookIsbn").value = b.isbn || "";
  bookPreview(b.cover || "");
  showPage("books");
};
window.deleteBook = async (id) => {
  if (await askConfirm("Excluir livro?", { ok: "Excluir", danger: true })) {
    const gone = data.books.find((b) => b.id === id);
    if (gone && gone.maps && typeof stRemoveFiles === "function") stRemoveFiles(gone.maps.map((m) => m.path));
    data.books = data.books.filter((b) => b.id !== id);
    save();
  }
};
$("readingDate").value = today();
$("readingForm").onsubmit = (e) => {
  e.preventDefault();
  let book = data.books.find((b) => b.id === $("readingBook").value),
    pages = +$("readingPages").value;
  if (!book || pages < 1) return;
  bookLogReading(book, $("readingDate").value, pages, $("readingNote").value, 0);
  e.target.reset();
  $("readingDate").value = today();
};

/* ===== Biblioteca: timer de leitura com modo foco ===== */
const READ_TIMER_KEY = "nexumReadTimer";
let readTimer = null,
  readTick = null,
  readWake = null;
function bookFmtMin(min) {
  return min >= 60 ? Math.floor(min / 60) + "h" + String(min % 60).padStart(2, "0") : min + "min";
}
function bookLogReading(book, date, pages, note, minutes) {
  const r = { id: uid(), bookId: book.id, date, pages, note };
  if (minutes) r.minutes = minutes;
  data.readings.push(r);
  if (book.total) book.current = Math.min(book.total, (book.current || 0) + pages);
  if (book.total && book.current >= book.total) book.status = "finished";
  save();
}
function readTimerLoad() {
  try {
    const t = JSON.parse(localStorage.getItem(READ_TIMER_KEY));
    if (t && typeof t.bookId === "string" && isFinite(t.accMs) && data.books.some((b) => b.id === t.bookId)) return t;
  } catch (e) {
    /* sem storage: o timer vive só na memória */
  }
  return null;
}
function readTimerStore() {
  try {
    if (readTimer) localStorage.setItem(READ_TIMER_KEY, JSON.stringify(readTimer));
    else localStorage.removeItem(READ_TIMER_KEY);
  } catch (e) {
    /* ignora */
  }
}
function readMs() {
  return readTimer ? readTimer.accMs + (readTimer.running ? Date.now() - readTimer.startedAt : 0) : 0;
}
function readClock(ms) {
  const s = Math.floor(ms / 1000),
    h = Math.floor(s / 3600),
    m = String(Math.floor((s % 3600) / 60)).padStart(2, "0"),
    ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${m}:${ss}` : `${m}:${ss}`;
}
function readPaint() {
  const t = readClock(readMs());
  document.querySelectorAll("[data-read-clock]").forEach((el) => (el.textContent = t));
  const tg = $("readFocusToggle");
  if (tg && readTimer) tg.textContent = readTimer.running ? "Pausar" : "Retomar";
}
async function readWakeLock(on) {
  try {
    if (on) {
      if (!("wakeLock" in navigator) || readWake || document.visibilityState !== "visible") return;
      readWake = await navigator.wakeLock.request("screen");
      readWake.addEventListener("release", () => {
        readWake = null;
      });
    } else if (readWake) {
      const w = readWake;
      readWake = null;
      await w.release();
    }
  } catch (e) {
    readWake = null;
  }
}
function readEnsureTick() {
  if (readTimer && !readTick) readTick = setInterval(readPaint, 1000);
  if (!readTimer && readTick) {
    clearInterval(readTick);
    readTick = null;
  }
}
function readOpen() {
  const b = data.books.find((x) => x.id === readTimer.bookId);
  if (!b) return;
  $("readFocusCover").innerHTML = bookCoverHtml(b, "book-cover-lg");
  $("readFocusTitle").textContent = b.title;
  $("readFocusAuthor").textContent = b.author || "";
  $("readFocusRun").classList.remove("hidden");
  $("readFocusForm").classList.add("hidden");
  $("readFocus").classList.remove("hidden");
  document.body.classList.add("read-focus-on");
  readPaint();
  readWakeLock(true);
  $("readFocusToggle").focus();
}
function readClose() {
  $("readFocus").classList.add("hidden");
  document.body.classList.remove("read-focus-on");
  bookRenderBanner();
}
function bookRenderBanner() {
  const b = readTimer && data.books.find((x) => x.id === readTimer.bookId);
  $("bookReadBanner").innerHTML = b
    ? `<div class="book-read-banner"><span>${readTimer.running ? "Lendo" : "Leitura pausada"}: <strong>${esc(b.title)}</strong> · <b data-read-clock>${readClock(readMs())}</b></span><button class="small primary" data-on-click="bookReadResume()">Abrir</button></div>`
    : "";
}
window.bookReadStart = (id) => {
  if (readTimer && readTimer.bookId !== id) {
    toast("Finalize a leitura em andamento primeiro.");
    return window.bookReadResume();
  }
  if (!readTimer) {
    readTimer = { bookId: id, startedAt: Date.now(), accMs: 0, running: true };
    readTimerStore();
  }
  readEnsureTick();
  readOpen();
};
window.bookReadResume = () => {
  if (!readTimer) return;
  readEnsureTick();
  readOpen();
};
window.bookReadToggle = () => {
  if (!readTimer) return;
  if (readTimer.running) {
    readTimer.accMs += Date.now() - readTimer.startedAt;
    readTimer.running = false;
  } else {
    readTimer.startedAt = Date.now();
    readTimer.running = true;
  }
  readTimerStore();
  readPaint();
};
window.bookReadMinimize = () => {
  readWakeLock(false);
  readClose();
};
window.bookReadFinish = () => {
  if (!readTimer) return;
  if (readTimer.running) window.bookReadToggle();
  const min = Math.max(1, Math.round(readMs() / 60000));
  $("readFocusSummary").textContent = "Tempo de leitura: " + min + " min";
  $("readFocusRun").classList.add("hidden");
  $("readFocusForm").classList.remove("hidden");
  $("readFocusPages").value = "";
  $("readFocusPages").focus();
};
window.bookReadBack = () => {
  $("readFocusForm").classList.add("hidden");
  $("readFocusRun").classList.remove("hidden");
};
function readEnd() {
  readTimer = null;
  readTimerStore();
  readEnsureTick();
  readWakeLock(false);
  readClose();
}
window.bookReadDiscard = async () => {
  if (await askConfirm("Descartar esta sessão de leitura?", { ok: "Descartar", danger: true })) readEnd();
};
$("readFocusForm").onsubmit = (e) => {
  e.preventDefault();
  const book = readTimer && data.books.find((b) => b.id === readTimer.bookId),
    pages = +$("readFocusPages").value;
  if (!book) return readEnd();
  if (!(pages >= 1)) return toast("Informe as páginas lidas ou descarte a sessão.");
  const min = Math.max(1, Math.round(readMs() / 60000));
  bookLogReading(book, today(), pages, $("readFocusNote").value, min);
  readEnd();
  toast(`Sessão registrada: ${pages} páginas em ${min} min.`);
};
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && readTimer && !$("readFocus").classList.contains("hidden")) {
    readPaint();
    readWakeLock(true);
  }
});
document.addEventListener("keydown", (e) => {
  if (
    e.key === "Escape" &&
    !$("readFocus").classList.contains("hidden") &&
    $("readFocusForm").classList.contains("hidden")
  )
    window.bookReadMinimize();
});
readTimer = readTimerLoad();
readEnsureTick();
function renderGratitude() {
  $("gratitudeHistory").innerHTML =
    data.gratitude
      .slice()
      .reverse()
      .map(
        (g, i) =>
          `<article class="gratitude-paper gratitude-entry"><div class="gratitude-entry-date">${esc(g.date)}</div><div class="gratitude-entry-text">${esc(g.text)}</div><div class="gratitude-entry-footer"><span>✦ Nexum · lembrança ${data.gratitude.length - i}</span><button class="small danger" data-on-click="deleteGratitude('${g.id}')">Excluir</button></div></article>`,
      )
      .join("") ||
    '<div class="gratitude-paper gratitude-empty"><div class="gratitude-paper-title">Seu diário ainda está em branco</div><p>Comece registrando uma pequena coisa pela qual você é grato hoje.</p></div>';
}
window.deleteGratitude = (id) => {
  data.gratitude = data.gratitude.filter((g) => g.id !== id);
  save();
};
function addGratitude(date, text) {
  if (data.gratitude.some((g) => g.date === date)) {
    toast("Já existe uma gratidão registrada para essa data. Edite ou exclua o registro no caderno.");
    return false;
  }
  data.gratitude.push({ id: uid(), date, text });
  return true;
}
$("gratitudeDate").value = today();
$("gratitudeForm").onsubmit = (e) => {
  e.preventDefault();
  if (addGratitude($("gratitudeDate").value, $("gratitudeText").value.trim())) {
    e.target.reset();
    $("gratitudeDate").value = today();
    save();
  }
};
$("saveQuickGratitude").onclick = () => {
  let t = $("quickGratitude").value.trim();
  if (!t) return;
  if (addGratitude(today(), t)) {
    $("quickGratitude").value = "";
    $("gratitudeStatus").textContent = "Gratidão registrada.";
    save();
  }
};
function renderFailures() {
  $("failureHistory").innerHTML =
    data.failures
      .slice()
      .reverse()
      .map(
        (f) =>
          `<div class="listitem"><div class="row"><strong>${esc(f.date)} · ${esc(f.area)}</strong><span class="pill">${esc(f.status || "Pendente")}</span></div><p>${esc(f.what)}</p><div class="meta"><strong>Causa:</strong> ${esc(f.why || "Não registrada")}</div><div class="meta"><strong>Correção:</strong> ${esc(f.fix || "Não definida")}</div><div class="actions" style="margin-top:8px"><button class="small" data-on-click="resolveFailure('${f.id}')">Marcar resolvida</button><button class="small danger" data-on-click="deleteFailure('${f.id}')">Excluir</button></div></div>`,
      )
      .join("") || '<div class="empty">Nenhuma falha registrada.</div>';
}
window.resolveFailure = (id) => {
  let f = data.failures.find((x) => x.id === id);
  f.status = "Resolvida";
  save();
};
window.deleteFailure = async (id) => {
  if (await askConfirm("Excluir registro de falha?", { ok: "Excluir", danger: true })) {
    data.failures = data.failures.filter((x) => x.id !== id);
    save();
  }
};
$("failureDate").value = today();
$("failureForm").onsubmit = (e) => {
  e.preventDefault();
  data.failures.push({
    id: uid(),
    date: $("failureDate").value,
    what: $("failureWhat").value,
    area: $("failureArea").value,
    why: $("failureWhy").value,
    fix: $("failureFix").value,
    status: "Pendente",
  });
  e.target.reset();
  $("failureDate").value = today();
  save();
};
let adminAuthorized = false,
  adminUsersCache = [];
async function checkAdminAccess(user) {
  adminAuthorized = false;
  document.body.classList.add("no-mentor");
  $("adminNavBtn").classList.add("hidden");
  try {
    const { data, error } = await sb.from("caverna_admins").select("user_id").eq("user_id", user.id).maybeSingle();
    if (error) throw error;
    adminAuthorized = !!data;
    $("adminNavBtn").classList.toggle("hidden", !adminAuthorized);
    // O Mentor é exclusivo da conta administradora (o backend também recusa as demais).
    document.body.classList.toggle("no-mentor", !adminAuthorized);
    if (!adminAuthorized && !$("page-admin").classList.contains("hidden")) showPage("today");
    if (!adminAuthorized && !$("page-mentor").classList.contains("hidden")) showPage("today");
    if (typeof dpRender === "function") dpRender();
    if (typeof nvRender === "function") nvRender();
    if (adminAuthorized && typeof acAdminLoad === "function") acAdminLoad();
  } catch (e) {
    console.warn("Falha ao verificar admin", e);
  }
}
function adminStatus(m) {
  $("adminStatus").textContent = m || "";
}
function renderAdminUsers() {
  const term = ($("adminSearch").value || "").trim().toLowerCase();
  const users = adminUsersCache.filter((u) => (u.email || "").toLowerCase().includes(term));
  if (!users.length) {
    $("adminUsers").innerHTML = '<div class="empty">Nenhuma conta encontrada.</div>';
    return;
  }
  $("adminUsers").innerHTML = users
    .map((u) => {
      const banned = !!u.banned_until && new Date(u.banned_until) > new Date();
      const created = u.created_at ? new Date(u.created_at).toLocaleDateString("pt-BR") : "—";
      const last = u.last_sign_in_at ? new Date(u.last_sign_in_at).toLocaleString("pt-BR") : "Nunca";
      const self = currentUser && u.id === currentUser.id;
      return `<div class="listitem"><div class="row" style="align-items:flex-start;flex-wrap:wrap"><div style="flex:1;min-width:220px"><strong>${esc(u.email || "E-mail não informado")}</strong><div class="meta">Criada: ${esc(created)} · Último acesso: ${esc(last)}</div><div class="meta">Status: ${banned ? "Bloqueada" : "Ativa"}</div></div><div class="actions">${self ? '<span class="pill">Sua conta</span>' : `<button class="small" data-admin-action="${banned ? "unban" : "ban"}" data-user-id="${esc(u.id)}">${banned ? "Desbloquear" : "Bloquear"}</button><button class="small danger" data-admin-action="delete" data-user-id="${esc(u.id)}">Excluir</button>`}</div></div></div>`;
    })
    .join("");
}
async function adminRequest(action, user_id) {
  if (!adminAuthorized || !currentUser) throw new Error("Acesso administrativo não autorizado.");
  const { data, error } = await sb.functions.invoke("caverna_admins", {
    body: { action, ...(user_id ? { user_id } : {}) },
  });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
}
async function loadAdminUsers() {
  if (!adminAuthorized) {
    adminStatus("Acesso negado.");
    return;
  }
  $("adminRefresh").disabled = true;
  adminStatus("Carregando contas...");
  if (typeof acAdminLoad === "function") acAdminLoad();
  try {
    const result = await adminRequest("list");
    adminUsersCache = result.users || [];
    renderAdminUsers();
    adminStatus(`${adminUsersCache.length} conta(s) carregada(s).`);
  } catch (e) {
    console.error(e);
    adminStatus("Não foi possível carregar: " + (e.message || "erro desconhecido"));
  } finally {
    $("adminRefresh").disabled = false;
  }
}
$("adminRefresh").addEventListener("click", loadAdminUsers);
$("adminSearch").addEventListener("input", renderAdminUsers);
$("adminUsers").addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-admin-action]");
  if (!button) return;
  const action = button.dataset.adminAction,
    userId = button.dataset.userId,
    user = adminUsersCache.find((u) => u.id === userId);
  if (!user) return;
  const promptText =
    action === "delete"
      ? `Excluir permanentemente a conta ${user.email || ""}? Essa ação não pode ser desfeita.`
      : action === "ban"
        ? `Bloquear a conta ${user.email || ""}?`
        : `Desbloquear a conta ${user.email || ""}?`;
  if (!(await askConfirm(promptText, { ok: "Confirmar", danger: true }))) return;
  button.disabled = true;
  adminStatus("Aplicando alteração...");
  try {
    await adminRequest(action, userId);
    adminStatus("Alteração concluída.");
    await loadAdminUsers();
  } catch (e) {
    console.error(e);
    adminStatus("Falha: " + (e.message || "erro desconhecido"));
    button.disabled = false;
  }
});

// Biblioteca de fichas completas: um programa contém vários dias, cada um com nome opcional e exercícios.
let programDraftDays = {},
  currentDraftDay = "A",
  editingProgramId = null,
  selectedProgramDay = null,
  activeTraining = null,
  restInterval = null,
  restRemaining = 0,
  restPaused = false,
  lastBeepSecond = null;
const trainingDayKeys = ["A", "B", "C", "D", "E", "F"];
function ensureDraftDay(key) {
  if (!programDraftDays[key]) programDraftDays[key] = { label: "", exercises: [] };
  return programDraftDays[key];
}
function selectDraftDay(key) {
  currentDraftDay = key;
  const d = ensureDraftDay(key);
  $("programDayName").value = d.label || "";
  document
    .querySelectorAll("#programDayTabs button")
    .forEach((b) => b.classList.toggle("active", b.dataset.day === key));
  renderDraftExercises();
}
function renderDayTabs() {
  const box = $("programDayTabs");
  if (!box) return;
  box.innerHTML = trainingDayKeys
    .map((k) => {
      const d = ensureDraftDay(k);
      const count = d.exercises.length;
      return `<button type="button" class="${k === currentDraftDay ? "active" : ""}" data-day="${k}">${k}${d.label ? " · " + esc(d.label) : ""}${count ? ` (${count})` : ""}</button>`;
    })
    .join("");
  box.querySelectorAll("button").forEach(
    (b) =>
      (b.onclick = () => {
        programDraftDays[currentDraftDay].label = $("programDayName").value.trim();
        selectDraftDay(b.dataset.day);
        renderDayTabs();
      }),
  );
}
$("programDayName").addEventListener("input", () => {
  ensureDraftDay(currentDraftDay).label = $("programDayName").value.trim();
  renderDayTabs();
});
function addDraftExercise() {
  const name = $("programExerciseName").value.trim();
  if (!name) {
    toast("Informe o nome do exercício antes de adicionar.");
    $("programExerciseName").focus();
    return;
  }
  const sets = Math.max(1, Math.min(20, Number($("programSets").value) || 4));
  const min = Math.max(1, Number($("programRepsMin").value) || 8),
    max = Math.max(min, Number($("programRepsMax").value) || 12);
  ensureDraftDay(currentDraftDay).exercises.push({
    id: uid(),
    name,
    sets,
    repsMin: min,
    repsMax: max,
    load: $("programLoad").value === "" ? "" : Number($("programLoad").value),
    rest: Math.max(0, Math.min(900, Number($("programRest").value) || 0)),
  });
  $("programExerciseName").value = "";
  renderDraftExercises();
  renderDayTabs();
  $("programExerciseName").focus();
}
function renderDraftExercises() {
  const box = $("programDraftList");
  if (!box) return;
  const d = ensureDraftDay(currentDraftDay);
  box.innerHTML =
    `<div class="row" style="margin-top:14px"><h3 style="margin:0">Dia ${currentDraftDay}${d.label ? " · " + esc(d.label) : ""}</h3><span class="pill">${d.exercises.length} exercício(s)</span></div>` +
    (d.exercises.length
      ? d.exercises
          .map(
            (x, i) =>
              `<div class="listitem"><div class="row"><div><strong>${i + 1}. ${esc(x.name)}</strong><div class="meta">${x.sets} séries · ${x.repsMin}–${x.repsMax} reps · ${x.load !== "" ? esc(x.load) + " kg" : "carga não definida"} · descanso ${x.rest}s</div></div><button type="button" class="small danger" data-on-click="removeDraftExercise('${x.id}')">Remover</button></div></div>`,
          )
          .join("")
      : '<p class="meta">Nenhum exercício neste dia ainda. Se não for usar este dia, deixe-o vazio.</p>');
}
window.removeDraftExercise = (id) => {
  const d = ensureDraftDay(currentDraftDay);
  d.exercises = d.exercises.filter((x) => x.id !== id);
  renderDraftExercises();
  renderDayTabs();
};
$("addProgramExercise").onclick = addDraftExercise;
function resetProgramForm() {
  editingProgramId = null;
  programDraftDays = {};
  trainingDayKeys.forEach(ensureDraftDay);
  currentDraftDay = "A";
  $("trainingProgramForm").reset();
  $("programSets").value = 4;
  $("programRepsMin").value = 8;
  $("programRepsMax").value = 12;
  $("programRest").value = 90;
  $("programFormHeading").textContent = "Nova ficha completa";
  $("trainingProgramForm").querySelector('button[type="submit"]').textContent = "Salvar ficha completa";
  selectDraftDay("A");
  renderDayTabs();
}
$("resetProgramForm").onclick = async () => {
  if (await askConfirm("Limpar a ficha que está sendo montada?", { ok: "Limpar", danger: true })) resetProgramForm();
};
$("trainingProgramForm").onsubmit = (e) => {
  e.preventDefault();
  programDraftDays[currentDraftDay].label = $("programDayName").value.trim();
  const name = $("programName").value.trim();
  const days = trainingDayKeys
    .map((key) => {
      const d = ensureDraftDay(key);
      return { key, label: (d.label || "").trim(), exercises: d.exercises.map((x) => ({ ...x })) };
    })
    .filter((d) => d.exercises.length > 0);
  if (!days.length) {
    toast("Adicione pelo menos um exercício em algum dia antes de salvar.");
    return;
  }
  const record = { id: editingProgramId || uid(), name, days, createdAt: new Date().toISOString() };
  data.workoutPrograms = data.workoutPrograms || [];
  if (editingProgramId) {
    const idx = data.workoutPrograms.findIndex((p) => p.id === editingProgramId);
    if (idx >= 0) data.workoutPrograms[idx] = record;
    else data.workoutPrograms.push(record);
  } else data.workoutPrograms.push(record);
  resetProgramForm();
  save();
  showTrainingHome();
};
function normalizeProgram(p) {
  if (Array.isArray(p.days))
    return {
      ...p,
      days: p.days.map((d, i) => ({
        key: d.key || d.day || trainingDayKeys[i] || "A",
        label: d.label || d.dayName || "",
        exercises: Array.isArray(d.exercises) ? d.exercises : [],
      })),
    };
  return {
    id: p.id,
    name: p.name || "Treino",
    createdAt: p.createdAt,
    days: [{ key: p.day || "A", label: p.dayName || "", exercises: Array.isArray(p.exercises) ? p.exercises : [] }],
  };
}
// Importa uma ficha de treino de um JSON (ex.: { "treinos": [{ nome, foco, exercicios: [{ nome, series, reps, carga }] }] }).
// Também aceita { nome, dias|days } e uma lista direta de treinos. Retorna { program } ou { error }.
function parseRepsRange(v) {
  const nums = String(v ?? "").match(/\d+/g);
  if (!nums) return [8, 12];
  const min = Math.max(1, Math.min(999, Number(nums[0])));
  const max = Math.max(min, Math.min(999, Number(nums[1] ?? nums[0])));
  return [min, max];
}
function parseProgramImport(raw, fallbackName = "Ficha importada") {
  const pick = (o, ...keys) => {
    for (const k of keys) if (o && o[k] != null && o[k] !== "") return o[k];
    return undefined;
  };
  const root = Array.isArray(raw) ? { treinos: raw } : raw;
  if (!root || typeof root !== "object") return { error: "Arquivo inválido." };
  const dayList = pick(root, "treinos", "dias", "days", "workouts");
  if (!Array.isArray(dayList) || !dayList.length)
    return { error: 'Não encontrei a lista de treinos (campo "treinos").' };
  const used = new Set(),
    days = [];
  dayList.slice(0, trainingDayKeys.length).forEach((d, i) => {
    const exList = pick(d, "exercicios", "exercícios", "exercises");
    if (!Array.isArray(exList)) return;
    const title = String(pick(d, "nome", "name", "label") ?? "").trim();
    let key = (/\b([A-F])\s*$/i.exec(title) || [])[1]?.toUpperCase();
    if (!key || used.has(key)) key = trainingDayKeys.find((k) => !used.has(k)) || trainingDayKeys[i];
    used.add(key);
    const exercises = exList
      .map((x) => {
        const name = String(pick(x, "nome", "name") ?? "").trim();
        if (!name) return null;
        const [repsMin, repsMax] = Array.isArray(x.reps)
          ? [x.reps[0], x.reps[1] ?? x.reps[0]]
          : parseRepsRange(pick(x, "reps", "repeticoes", "repetições"));
        const load = pick(x, "carga", "load", "peso");
        return {
          id: uid(),
          name: name.slice(0, 80),
          sets: Math.max(1, Math.min(20, Math.round(Number(pick(x, "series", "séries", "sets"))) || 3)),
          repsMin: Number(repsMin) || 8,
          repsMax: Number(repsMax) || Number(repsMin) || 12,
          load: load != null && load !== "" && Number.isFinite(Number(load)) ? Number(load) : "",
          rest: Math.max(0, Math.min(900, Math.round(Number(pick(x, "descanso", "rest"))) || 90)),
        };
      })
      .filter(Boolean);
    // "Treino A" vira só a letra; o foco ("Peito / Ombro") é o nome do dia.
    const focus = String(pick(d, "foco", "focus") ?? "").trim();
    const label = focus || (title && !/^treino\s+[A-F]$/i.test(title) && title !== key ? title : "");
    if (exercises.length) days.push({ key, label: label.slice(0, 40), exercises });
  });
  if (!days.length) return { error: "Nenhum exercício válido encontrado no arquivo." };
  days.sort((a, b) => a.key.localeCompare(b.key));
  const name = String(pick(root, "nome", "name", "ficha", "titulo", "título") ?? "").trim() || fallbackName;
  return { program: { id: uid(), name: name.slice(0, 80), days, createdAt: new Date().toISOString() } };
}
$("importProgramBtn").onclick = () => $("importProgramFile").click();
$("importProgramFile").onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f) return;
  let res;
  try {
    res = parseProgramImport(
      JSON.parse(await f.text()),
      f.name.replace(/\.json$/i, "").replace(/^[0-9a-f]{8}-/i, "") || undefined,
    );
  } catch {
    res = { error: "O arquivo não é um JSON válido." };
  }
  if (res.error) return toast(res.error);
  const p = res.program,
    count = p.days.reduce((n, d) => n + d.exercises.length, 0);
  data.workoutPrograms = data.workoutPrograms || [];
  data.workoutPrograms.push(p);
  window.selectedTrainingProgramId = p.id;
  save();
  renderTraining();
  toast(`Ficha "${p.name}" importada: ${p.days.length} dias, ${count} exercícios.`);
};
function exerciseProgressionMarkup(programId, programName, exerciseName) {
  // A progressão pertence ao exercício: considera sessões anteriores pelo nome,
  // inclusive registros antigos sem programId ou com outra ficha.
  const rows = [];
  const sessions = (data.workoutSessions || []).slice().sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  sessions.forEach((s) =>
    (s.exercises || []).forEach((ex) => {
      if ((ex.name || "").trim().toLocaleLowerCase("pt-BR") !== (exerciseName || "").trim().toLocaleLowerCase("pt-BR"))
        return;
      const loads = [];
      if (ex.actualLoads && typeof ex.actualLoads === "object")
        Object.keys(ex.actualLoads)
          .sort((a, b) => Number(a) - Number(b))
          .forEach((k) => {
            const v = Number(ex.actualLoads[k]);
            const done = Array.isArray(ex.doneSets) ? ex.doneSets.map(Number).includes(Number(k)) : false;
            if (done && Number.isFinite(v) && v >= 0) loads.push(v);
          });
      if (
        !loads.length &&
        Array.isArray(ex.doneSets) &&
        ex.doneSets.length &&
        ex.currentLoad !== "" &&
        ex.currentLoad != null &&
        Number.isFinite(Number(ex.currentLoad))
      )
        loads.push(Number(ex.currentLoad));
      if (loads.length)
        rows.push({
          date: s.date || "—",
          loads,
          top: Math.max(...loads),
          programName: s.programName || programName || "Treino",
        });
    }),
  );
  if (!rows.length)
    return `<div class="exercise-progression exercise-progression-empty"><div class="exercise-progression-label"><span>↗ Progressão de carga</span><small>Sem histórico registrado</small></div><p>Conclua e finalize uma sessão para começar a acompanhar este exercício.</p></div>`;
  const values = rows.map((r) => r.top),
    min = Math.min(...values),
    max = Math.max(...values),
    range = max - min || 1,
    W = 420,
    H = 88,
    pad = 10;
  const pts = values
    .map(
      (v, i) =>
        `${pad + (values.length === 1 ? (W - 2 * pad) / 2 : (i * (W - 2 * pad)) / (values.length - 1))},${H - pad - ((v - min) / range) * (H - 2 * pad)}`,
    )
    .join(" ");
  const circles = values
    .map((v, i) => {
      const x = pad + (values.length === 1 ? (W - 2 * pad) / 2 : (i * (W - 2 * pad)) / (values.length - 1)),
        y = H - pad - ((v - min) / range) * (H - 2 * pad);
      return `<circle cx="${x}" cy="${y}" r="3.8" class="progression-point"/><text x="${x}" y="${Math.max(10, y - 9)}" text-anchor="middle" class="progression-value">${v.toLocaleString("pt-BR")}</text>`;
    })
    .join("");
  const prev = rows.length > 1 ? rows[rows.length - 2] : null,
    last = rows[rows.length - 1],
    diff = prev ? last.top - prev.top : null;
  const delta =
    diff === null
      ? "Primeiro registro"
      : diff > 0
        ? `+${diff.toLocaleString("pt-BR")} kg`
        : diff < 0
          ? `${diff.toLocaleString("pt-BR")} kg`
          : "Sem alteração";
  const cls = diff === null ? "neutral" : diff > 0 ? "up" : diff < 0 ? "down" : "neutral";
  return `<details class="exercise-progression"><summary><span class="exercise-progression-label"><span>↗ Progressão de carga</span><small>${rows.length} sessão(ões) · última maior carga: ${last.top.toLocaleString("pt-BR")} kg</small></span><span class="exercise-progress-current">${last.top.toLocaleString("pt-BR")} kg</span></summary>
  <div class="exercise-progress-content"><div class="exercise-progress-stats"><strong>${last.top.toLocaleString("pt-BR")} kg</strong><span class="progression-change ${cls}">${delta}${prev ? " vs. sessão anterior" : ""}</span><small>${rows.length} sessão(ões) registradas</small></div>
  <svg class="progression-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Progressão de carga de ${esc(exerciseName)}"><line x1="${pad}" y1="${H / 2}" x2="${W - pad}" y2="${H / 2}" class="progression-gridline"/><polyline points="${pts}" class="progression-line"/>${circles}</svg>
  <div class="exercise-progress-history">${rows
    .slice()
    .reverse()
    .map(
      (r) =>
        `<div><span>${esc(r.date)}</span><b>${r.loads.map((v) => v.toLocaleString("pt-BR") + " kg").join(" · ")}</b></div>`,
    )
    .join("")}</div></div></details>`;
}

window.selectedTrainingProgramId = window.selectedTrainingProgramId || null;
window.toggleTrainingProgram = (id) => {
  window.selectedTrainingProgramId = window.selectedTrainingProgramId === id ? null : id;
  renderTraining();
};
let workoutCalendarMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let selectedWorkoutCalendarDate = null;
function workoutDateKey(value) {
  if (!value) return "";
  const raw = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const br = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return "";
  return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, "0")}-${String(parsed.getDate()).padStart(2, "0")}`;
}
function workoutHistoryRecords() {
  const records = (data.workouts || []).map((x) => ({ ...x }));
  const mirrored = new Set(records.map((x) => x.sessionId).filter(Boolean));
  (data.workoutSessions || []).forEach((s) => {
    if (mirrored.has(s.id)) return;
    records.push({
      id: s.id,
      sessionId: s.id,
      date: s.date,
      name: `${s.programName || "Treino"} — Dia ${s.day || "A"}${s.dayLabel ? " · " + s.dayLabel : ""}`,
      programName: s.programName,
      programDay: s.day,
      programDayLabel: s.dayLabel,
      duration: s.duration,
      completedSets: s.completedSets,
      totalSets: s.totalSets,
      exercises: (s.exercises || []).map((ex) => ({
        name: ex.name,
        load: ex.currentLoad ?? ex.load ?? "",
        sets: (ex.doneSets || []).length || ex.sets,
        reps:
          ex.repsMin != null && ex.repsMax != null
            ? ex.repsMin === ex.repsMax
              ? String(ex.repsMin)
              : `${ex.repsMin}–${ex.repsMax}`
            : "",
        actualLoads: ex.actualLoads || {},
        doneSets: ex.doneSets || [],
      })),
    });
  });
  return records
    .map((x) => ({ ...x, _dateKey: workoutDateKey(x.date) }))
    .filter((x) => x._dateKey)
    .sort((a, b) => a._dateKey.localeCompare(b._dateKey));
}
function formatWorkoutCalendarDate(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}
function renderWorkoutDayDetails(records) {
  const box = $("workoutDayDetails");
  if (!box) return;
  if (!selectedWorkoutCalendarDate) {
    box.innerHTML = '<div class="empty">Selecione um dia no calendário para consultar o treino.</div>';
    return;
  }
  const dayRecords = records.filter((x) => x._dateKey === selectedWorkoutCalendarDate);
  if (!dayRecords.length) {
    box.innerHTML = `<div class="row"><h4>${esc(formatWorkoutCalendarDate(selectedWorkoutCalendarDate))}</h4><span class="pill">Descanso</span></div><p class="meta" style="margin-top:8px">Nenhum treino foi registrado neste dia.</p>`;
    return;
  }
  box.innerHTML =
    `<div class="row"><h4>${esc(formatWorkoutCalendarDate(selectedWorkoutCalendarDate))}</h4><span class="pill">${dayRecords.length} treino(s)</span></div>` +
    dayRecords
      .map((x) => {
        const exercises = Array.isArray(x.exercises)
          ? x.exercises
          : x.exercise
            ? [{ name: x.exercise, load: x.load, sets: x.sets, reps: x.reps }]
            : [];
        const exerciseMarkup = exercises.length
          ? exercises
              .map((ex, i) => {
                const loads =
                  ex.actualLoads && typeof ex.actualLoads === "object"
                    ? Object.keys(ex.actualLoads)
                        .sort((a, b) => Number(a) - Number(b))
                        .map((k) => `${ex.actualLoads[k]} kg`)
                    : [];
                const fallback = ex.load !== "" && ex.load != null ? `${ex.load} kg` : "carga não informada";
                return `<div class="workout-day-exercise">${i + 1}. <strong>${esc(ex.name || "Exercício")}</strong><br>${loads.length ? `Cargas: ${loads.map(esc).join(" · ")}` : esc(fallback)}${ex.sets ? ` · ${esc(ex.sets)} séries` : ""}${ex.reps ? ` × ${esc(ex.reps)} reps` : ""}</div>`;
              })
              .join("")
          : '<div class="meta">Este registro não contém detalhes dos exercícios.</div>';
        return `<div class="workout-day-session"><div class="row"><strong>${esc(x.name || x.programName || "Treino")}</strong>${x.duration ? `<span class="meta">${esc(x.duration)} min</span>` : ""}</div>${(data.workoutSessions || []).some((s) => s.id === (x.sessionId || x.id)) ? `<div class="actions"><button type="button" class="small" data-on-click="wkStoryOpen('${esc(x.sessionId || x.id)}')">📸 Story do treino</button></div>` : ""}${x.programName && x.programDay ? `<div class="workout-day-session-meta">Ficha: ${esc(x.programName)} · Dia ${esc(x.programDay)}${x.programDayLabel ? " — " + esc(x.programDayLabel) : ""}</div>` : ""}${x.completedSets != null ? `<div class="workout-day-session-meta">${esc(x.completedSets)}/${esc(x.totalSets || 0)} séries concluídas</div>` : ""}${exerciseMarkup}</div>`;
      })
      .join("");
}
function renderWorkoutHistory() {
  const target = $("workoutCalendar");
  if (!target) return;
  const records = workoutHistoryRecords();
  const year = workoutCalendarMonth.getFullYear(),
    month = workoutCalendarMonth.getMonth();
  const firstDay = new Date(year, month, 1),
    lastDay = new Date(year, month + 1, 0);
  const mondayOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = lastDay.getDate();
  const cells = Math.ceil((mondayOffset + daysInMonth) / 7) * 7;
  const trainedCounts = {};
  records.forEach((x) => {
    trainedCounts[x._dateKey] = (trainedCounts[x._dateKey] || 0) + 1;
  });
  const todayKey = workoutDateKey(today());
  const monthLabel = firstDay.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  const weekdays = ["SEG", "TER", "QUA", "QUI", "SEX", "SÁB", "DOM"];
  let days = "";
  for (let i = 0; i < cells; i++) {
    const dayNumber = i - mondayOffset + 1;
    const date = new Date(year, month, dayNumber);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    const inMonth = date.getMonth() === month;
    const count = trainedCounts[key] || 0;
    const classes = [
      "workout-calendar-day",
      !inMonth ? "outside-month" : "",
      count ? "is-trained" : "",
      key === selectedWorkoutCalendarDate ? "is-selected" : "",
      key === todayKey ? "is-today" : "",
    ]
      .filter(Boolean)
      .join(" ");
    days += `<button type="button" class="${classes}" data-workout-date="${key}" aria-label="${esc(formatWorkoutCalendarDate(key))}${count ? `, ${count} treino(s)` : `, sem treino registrado`}" ${!inMonth ? 'tabindex="-1"' : ""}><span class="day-number">${date.getDate()}</span><i class="day-dot"></i></button>`;
  }
  target.innerHTML = `<div class="workout-calendar-head"><div><div class="meta">SEU RITMO, DIA APÓS DIA</div><div class="workout-calendar-month">${esc(monthLabel)}</div></div><div class="workout-calendar-nav"><button type="button" id="workoutCalendarPrev" aria-label="Mês anterior">‹</button><button type="button" id="workoutCalendarNext" aria-label="Próximo mês">›</button></div></div><div class="workout-calendar-grid">${weekdays.map((d) => `<div class="workout-calendar-weekday">${d}</div>`).join("")}${days}</div><div class="workout-calendar-legend"><span><i class="trained"></i> Treino realizado</span><span><i></i> Sem treino</span></div>`;
  $("workoutCalendarPrev").onclick = () => {
    workoutCalendarMonth = new Date(year, month - 1, 1);
    renderWorkoutHistory();
  };
  $("workoutCalendarNext").onclick = () => {
    workoutCalendarMonth = new Date(year, month + 1, 1);
    renderWorkoutHistory();
  };
  target.querySelectorAll("[data-workout-date]").forEach(
    (button) =>
      (button.onclick = () => {
        selectedWorkoutCalendarDate = button.dataset.workoutDate;
        if (new Date(selectedWorkoutCalendarDate + "T12:00:00").getMonth() !== month) {
          const [y, m] = selectedWorkoutCalendarDate.split("-").map(Number);
          workoutCalendarMonth = new Date(y, m - 1, 1);
        }
        renderWorkoutHistory();
      }),
  );
  renderWorkoutDayDetails(records);
}
function trainingNavigate(screen) {
  const map = {
    hub: "trainingHubScreen",
    library: "trainingLibraryScreen",
    create: "trainingCreateScreen",
    free: "trainingFreeScreen",
    history: "trainingHistoryScreen",
    progress: "trainingProgressScreen",
  };
  Object.values(map).forEach((id) => $(id)?.classList.add("hidden"));
  $(map[screen] || map.hub)?.classList.remove("hidden");
  if (screen === "library") renderTraining();
  if (screen === "history") renderWorkoutHistory();
  if (screen === "free") renderWorkoutTemplateOptions();
  if (screen === "progress") renderTrainingProgressScreen();
  if (screen === "create") {
    if (!editingProgramId) resetProgramForm();
    renderDayTabs();
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
  checkTrainingDraft();
}
function renderTrainingProgressScreen() {
  const target = $("trainingProgressContent");
  if (!target) return;
  const sessions = data.workouts || [];
  const names = [
    ...new Set(
      sessions
        .flatMap((w) => w.exercises || [])
        .map((e) => e.name)
        .filter(Boolean),
    ),
  ];
  if (!names.length) {
    target.innerHTML = '<div class="empty">Ainda não há registros suficientes para mostrar progressão.</div>';
    return;
  }
  target.innerHTML = names
    .map((name) => {
      const rows = sessions
        .flatMap((w) =>
          (w.exercises || []).filter((e) => e.name === name).map((e) => ({ date: w.date, load: Number(e.load) || 0 })),
        )
        .filter((r) => r.load > 0)
        .sort((a, b) => a.date.localeCompare(b.date));
      return `<div class="training-day"><strong>${esc(name)}</strong><div class="meta">${rows.length} registro(s) · ${rows.length ? esc(rows[rows.length - 1].load) + " kg mais recente" : "sem carga registrada"}</div>${rows
        .slice(-8)
        .map((r) => `<div class="meta">${esc(r.date)} · ${esc(r.load)} kg</div>`)
        .join("")}</div>`;
    })
    .join("");
}
function renderTraining() {
  const list = $("trainingProgramList");
  if (!list) return;
  renderWorkoutTemplateOptions();
  renderWorkoutHistory();
  const programs = (data.workoutPrograms || []).map(normalizeProgram);
  if (window.selectedTrainingProgramId && !programs.some((p) => p.id === window.selectedTrainingProgramId))
    window.selectedTrainingProgramId = null;
  $("programCount").textContent = programs.length + " ficha(s)";
  list.innerHTML = programs.length
    ? programs
        .map((p) => {
          const selected = window.selectedTrainingProgramId === p.id;
          const exerciseCount = p.days.reduce((n, d) => n + d.exercises.length, 0);
          const dayButtons = p.days
            .map(
              (d) =>
                `<button type="button" class="small primary" data-on-click="startProgramDay('${p.id}','${d.key}')">Abrir ${esc(d.label || "Dia " + d.key)} · ${d.exercises.length} exercícios</button>`,
            )
            .join("");
          const details = selected
            ? `<div class="program-detail">
    <div class="program-detail-head"><div><span class="program-eyebrow">FICHA SELECIONADA</span><h4>${esc(p.name)}</h4><p>${p.days.length} dias · ${exerciseCount} exercícios</p></div><span class="program-selected-mark">✓ Selecionado</span></div>
    <div class="program-days">${p.days.map((d) => `<div class="program-day-detail"><div class="program-day-title"><strong>${esc(d.label || "Treino " + d.key)}</strong><span>${d.exercises.length} exercício(s)</span></div><button type="button" class="program-start-day" ${d.exercises.length ? "" : "disabled"} data-on-click="startProgramDay('${p.id}','${d.key}')">Iniciar ${esc(d.label || "Treino " + d.key)} <span aria-hidden="true">→</span></button>${d.exercises.length ? `<details class="program-exercises-preview"><summary>Ver exercícios e cargas planejadas</summary><div class="program-exercises">${d.exercises.map((x, i) => `<div class="program-exercise-line"><span>${i + 1}. ${esc(x.name)}</span><small>${x.sets} × ${x.repsMin}–${x.repsMax}${x.load !== "" && x.load != null ? " · " + esc(x.load) + " kg" : ""}</small></div>`).join("")}</div></details>` : '<p class="meta">Nenhum exercício cadastrado neste dia.</p>'}</div>`).join("")}</div>
   </div>`
            : "";
          return `<article class="program-card ${selected ? "is-selected" : ""}">
   <div class="program-card-main">
    <div class="program-icon">▤</div>
    <div class="program-card-info"><strong>${esc(p.name)}</strong><div class="meta">${p.days.length} dias de treino · ${exerciseCount} exercícios</div></div>
    <div class="program-card-actions"><button type="button" class="small" data-on-click="editProgram('${p.id}')">Editar</button><button type="button" class="small danger" data-on-click="deleteProgram('${p.id}')">Excluir</button></div>
   </div>
   <button type="button" class="program-select-btn ${selected ? "selected" : ""}" data-on-click="toggleTrainingProgram('${p.id}')">${selected ? "Recolher ficha" : "Selecionar treino"} <span>${selected ? "⌃" : "⌄"}</span></button>
   ${details}
  </article>`;
        })
        .join("")
    : '<div class="empty">Sua biblioteca está vazia. Crie sua primeira ficha — por exemplo, Shape of Hate — e organize os dias e exercícios dentro dela.</div>';
  renderActiveTraining();
}

window.editProgram = (id) => {
  const raw = (data.workoutPrograms || []).find((p) => p.id === id);
  if (!raw) return;
  const p = normalizeProgram(raw);
  resetProgramForm();
  editingProgramId = id;
  $("programName").value = p.name;
  programDraftDays = {};
  trainingDayKeys.forEach(ensureDraftDay);
  p.days.forEach((d) => {
    if (!trainingDayKeys.includes(d.key)) return;
    programDraftDays[d.key] = {
      label: d.label || "",
      exercises: d.exercises.map((x) => ({ ...x, id: x.id || uid() })),
    };
  });
  $("programFormHeading").textContent = "Editar ficha completa";
  $("trainingProgramForm").querySelector('button[type="submit"]').textContent = "Salvar alterações";
  selectDraftDay("A");
  renderDayTabs();
  trainingNavigate("create");
  window.scrollTo({ top: 0, behavior: "smooth" });
};
window.deleteProgram = async (id) => {
  if (
    await askConfirm("Excluir esta ficha completa? O histórico de sessões será preservado.", {
      ok: "Excluir",
      danger: true,
    })
  ) {
    data.workoutPrograms = (data.workoutPrograms || []).filter((p) => p.id !== id);
    save();
  }
};
function showTrainingHome() {
  $("trainingHome").classList.remove("hidden");
  $("trainingDayView").classList.add("hidden");
  selectedProgramDay = null;
  trainingNavigate("library");
}
async function openProgramDay(id, key) {
  const raw = (data.workoutPrograms || []).find((p) => p.id === id);
  if (!raw) return;
  const p = normalizeProgram(raw),
    d = p.days.find((x) => x.key === key);
  if (!d) return;
  selectedProgramDay = {
    programId: p.id,
    programName: p.name,
    day: d.key,
    dayLabel: d.label || "",
    exercises: d.exercises.map((x) => ({ ...x })),
  };
  if (
    activeTraining &&
    activeTraining.programId !== p.id &&
    !(await askConfirm(
      "Há um treino em andamento. Abrir outro dia vai descartar o progresso ainda não salvo. Continuar?",
      { ok: "Continuar", danger: true },
    ))
  )
    return;
  if (activeTraining && activeTraining.programId !== p.id) {
    activeTraining = null;
    stopRestTimer();
    clearTrainingDraft();
  }
  $("trainingHome").classList.add("hidden");
  $("trainingDayView").classList.remove("hidden");
  $("selectedDayTitle").textContent = p.name + " · Dia " + d.key + (d.label ? " — " + d.label : "");
  $("selectedDaySubtitle").textContent =
    d.exercises.length + " exercício(s). Esta tela mostra somente o dia selecionado.";
  $("selectedDayExercises").innerHTML = d.exercises
    .map(
      (x, i) =>
        `<div class="training-day"><strong>${i + 1}. ${esc(x.name)}</strong><div class="meta">${x.sets} séries · ${x.repsMin}–${x.repsMax} repetições · ${x.load !== "" && x.load != null ? esc(x.load) + " kg planejados" : "carga não definida"} · descanso ${x.rest || 0}s</div>${exerciseProgressionMarkup(p.id, p.name, x.name)}</div>`,
    )
    .join("");
  $("startSelectedDay").classList.toggle("hidden", !d.exercises.length);
  $("activeTrainingPanel").classList.add("hidden");
  renderActiveTraining();
  showPage("training");
}
async function startProgramDay(id, key) {
  await openProgramDay(id, key);
  if (selectedProgramDay && selectedProgramDay.programId === id && selectedProgramDay.day === key) {
    $("startSelectedDay").click();
  }
}
$("backToTrainingLibrary").onclick = async () => {
  if (
    activeTraining &&
    !(await askConfirm("Voltar à biblioteca? O progresso desta sessão será descartado.", {
      ok: "Voltar",
      cancel: "Ficar",
      danger: true,
    }))
  )
    return;
  if (activeTraining) {
    activeTraining = null;
    stopRestTimer();
    restRemaining = 0;
    clearTrainingDraft();
  }
  showTrainingHome();
  renderTraining();
};
$("startSelectedDay").onclick = async () => {
  if (!selectedProgramDay) return;
  if (
    activeTraining &&
    !(await askConfirm("Substituir o treino em andamento? O progresso não salvo será perdido.", {
      ok: "Substituir",
      danger: true,
    }))
  )
    return;
  stopRestTimer();
  const d = selectedProgramDay;
  activeTraining = {
    programId: d.programId,
    programName: d.programName,
    day: d.day,
    dayLabel: d.dayLabel,
    date: today(),
    startedAt: Date.now(),
    exercises: d.exercises.map((x) => ({
      ...x,
      currentLoad: x.load ?? "",
      doneSets: [],
      actualLoads: {},
      actualReps: {},
    })),
  };
  persistTrainingDraft();
  $("activeTrainingPanel").classList.remove("hidden");
  renderActiveTraining();
  $("activeTrainingPanel").scrollIntoView({ behavior: "smooth", block: "start" });
  markTrainingHabitsDone();
};
// Ao iniciar um treino, conclui automaticamente o(s) hábito(s) de treino programados para hoje.
function markTrainingHabitsDone() {
  const re = /trein|academia|muscula|workout/i;
  const pending = (data.habits || []).filter(
    (h) => re.test(h.name || "") && scheduled(h) && !data.checks[checkKey(h.id)],
  );
  if (!pending.length) return;
  pending.forEach((h) => window.toggleHabit(h.id, true));
  toast(`Hábito "${pending[0].name}" marcado como concluído.`, "ok");
}
function renderActiveTraining() {
  {
    const dv = $("trainingDayView");
    if (dv) dv.classList.toggle("is-live", !!activeTraining);
  }
  const box = $("activeTraining"),
    finish = $("finishTrainingBtn"),
    timer = $("trainingTimer");
  if (!box) return;
  const openExerciseIndexes = [...box.querySelectorAll(".exercise-accordion")]
    .map((el, i) => (el.open ? i : null))
    .filter((i) => i !== null);
  if (!activeTraining) {
    box.innerHTML = '<div class="empty">Inicie a sessão quando estiver pronto.</div>';
    finish.classList.add("hidden");
    if (!restInterval) timer.classList.add("hidden");
    return;
  }
  finish.classList.remove("hidden");
  box.innerHTML =
    `<div class="row"><div><h3 style="margin-bottom:3px">${esc(activeTraining.programName)} · Dia ${esc(activeTraining.day)}${activeTraining.dayLabel ? " — " + esc(activeTraining.dayLabel) : ""}</h3><div class="meta">Iniciado em ${esc(activeTraining.date)} · ajuste cada série individualmente</div></div><span class="pill">${activeTraining.exercises.reduce((n, x) => n + x.doneSets.length, 0)} / ${activeTraining.exercises.reduce((n, x) => n + (Number(x.sets) || 0), 0)} séries</span></div><div class="progress tr-progress" role="progressbar" aria-label="Progresso do treino"><i style="width:${Math.round(
      (100 * activeTraining.exercises.reduce((n, x) => n + x.doneSets.length, 0)) /
        Math.max(
          1,
          activeTraining.exercises.reduce((n, x) => n + (Number(x.sets) || 0), 0),
        ),
    )}%"></i></div><div class="actions" style="margin:10px 0"><button type="button" class="small" data-on-click="addActiveTrainingExercise()">＋ Adicionar exercício</button></div>` +
    activeTraining.exercises
      .map(
        (x, ei) =>
          `<details class="training-day exercise-accordion" data-exercise-index="${ei}" ${(openExerciseIndexes.length ? openExerciseIndexes.includes(ei) : ei === 0) ? "open" : ""}><summary><strong>${ei + 1}. ${esc(x.name)}</strong><div class="meta">${x.sets} séries · ${x.repsMin}–${x.repsMax} reps · ${x.doneSets.length} concluídas</div></summary><div class="exercise-set-content"><div class="meta">Carga planejada: ${x.load !== "" && x.load != null ? esc(x.load) + " kg" : "não definida"}</div>${exerciseProgressionMarkup(activeTraining.programId, activeTraining.programName, x.name)}${Array.from(
            { length: Number(x.sets) || 1 },
            (_, si) => {
              const done = x.doneSets.includes(si),
                load = x.actualLoads[si] ?? x.currentLoad ?? x.load ?? "",
                reps = x.actualReps?.[si] ?? x.repsMin ?? "";
              return `<div class="set-row set-edit-row${done ? " is-done" : ""}"><div class="set-number"><strong>Série ${si + 1}</strong><span class="meta">${done ? "Concluída" : "Pendente"}</span></div><label>Kg<input type="number" min="0" step="0.5" inputmode="decimal" value="${esc(load)}" data-on-change="updateSetField(${ei},${si},'load',this.value)" placeholder="Peso"></label><label>Reps<input type="number" min="0" step="1" inputmode="numeric" value="${esc(reps)}" data-on-change="updateSetField(${ei},${si},'reps',this.value)" placeholder="Reps"></label><button type="button" class="small ${done ? "" : "primary"}" ${done ? "disabled" : ""} data-on-click="completeTrainingSet(${ei},${si})">${done ? "✓" : "Concluir"}</button></div>`;
            },
          ).join(
            "",
          )}<div class="actions series-actions"><button type="button" class="small" data-on-click="addTrainingSet(${ei})">＋ Adicionar série</button><button type="button" class="small" ${Number(x.sets) <= 1 ? "disabled" : ""} data-on-click="removeTrainingSet(${ei})">− Remover série</button></div></div></details>`,
      )
      .join("");
  if (restInterval || restRemaining > 0) timer.classList.remove("hidden");
}

let restAudioCtx = null;
// Um único AudioContext, criado/retomado dentro de um gesto do usuário (exigência do iOS) e reaproveitado.
function restAudio() {
  try {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    if (!restAudioCtx || restAudioCtx.state === "closed") restAudioCtx = new C();
    if (restAudioCtx.state === "suspended") restAudioCtx.resume();
    return restAudioCtx;
  } catch (e) {
    return null;
  }
}
function playRestBeep(freq = 880, dur = 0.16, vol = 0.08) {
  try {
    const ctx = restAudio();
    if (!ctx) return;
    const t = ctx.currentTime,
      osc = ctx.createOscillator(),
      gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  } catch (e) {
    console.warn("Áudio indisponível", e);
  }
}
// Alarme de fim do descanso: 3 rajadas de 3 bipes (~3 s) + vibração onde houver suporte.
function playRestFinishedSignal() {
  [0, 1100, 2200].forEach((base) =>
    [0, 220, 440].forEach((d) => setTimeout(() => playRestBeep(1320, 0.18, 0.25), base + d)),
  );
  try {
    if (navigator.vibrate) navigator.vibrate([300, 120, 300, 120, 600]);
  } catch (e) {
    /* sem vibração */
  }
}
window.addActiveTrainingExercise = () => {
  if (!activeTraining) return;
  let dlg = $("addExerciseDialog");
  if (!dlg) {
    dlg = document.createElement("dialog");
    dlg.id = "addExerciseDialog";
    dlg.className = "ex-dialog";
    dlg.innerHTML = `<form id="addExerciseForm" novalidate><h3>Adicionar exercício</h3><label>Nome do exercício<input id="aeName" type="text" autocomplete="off" placeholder="Ex.: Supino reto"></label><div class="ex-grid"><label>Séries<input id="aeSets" type="number" inputmode="numeric" min="1"></label><label>Repetições<input id="aeReps" type="text" placeholder="10 ou 8-12"></label><label>Carga (kg)<input id="aeLoad" type="text" inputmode="decimal" placeholder="Opcional"></label><label>Descanso (s)<input id="aeRest" type="number" inputmode="numeric" min="0"></label></div><p class="ex-err" id="aeErr" role="alert"></p><div class="ex-actions"><button type="button" id="aeCancel">Cancelar</button><button type="submit" class="primary">Adicionar</button></div></form>`;
    document.body.appendChild(dlg);
    dlg.addEventListener("click", (e) => {
      if (e.target === dlg) dlg.close();
    });
    $("aeCancel").onclick = () => dlg.close();
    $("addExerciseForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const err = (m) => {
        $("aeErr").textContent = m;
      };
      if (!activeTraining) {
        dlg.close();
        return;
      }
      const name = $("aeName").value.trim();
      if (!name) {
        err("Informe o nome do exercício.");
        $("aeName").focus();
        return;
      }
      const repText = $("aeReps").value.trim();
      let min = 10,
        max = 10;
      if (repText.includes("-")) {
        const parts = repText.split("-").map((v) => Number(v.trim()));
        if (parts.length === 2 && parts.every(Number.isFinite)) {
          min = parts[0];
          max = parts[1];
        } else {
          err("Informe repetições como 10 ou 8-12.");
          return;
        }
      } else if (repText !== "" && Number.isFinite(Number(repText))) {
        min = max = Number(repText);
      } else {
        err("Informe repetições como 10 ou 8-12.");
        return;
      }
      const load = $("aeLoad").value.trim();
      const ex = {
        id: uid(),
        name,
        sets: Math.max(1, Number($("aeSets").value) || 3),
        repsMin: min,
        repsMax: max,
        load,
        rest: Math.max(0, Number($("aeRest").value) || 0),
        currentLoad: load,
        doneSets: [],
        actualLoads: {},
        actualReps: {},
      };
      activeTraining.exercises.push(ex);
      persistTrainingDraft();
      renderActiveTraining();
      const details = [...$("activeTraining").querySelectorAll(".exercise-accordion")];
      details.forEach((el, i) => (el.open = i === details.length - 1));
      dlg.close();
    });
  }
  $("aeName").value = "";
  $("aeSets").value = "3";
  $("aeReps").value = "10";
  $("aeLoad").value = "";
  $("aeRest").value = "90";
  $("aeErr").textContent = "";
  dlg.showModal();
  $("aeName").focus();
};
window.updateTrainingLoad = (ei, value) => {
  if (!activeTraining) return;
  const ex = activeTraining.exercises[ei];
  if (!ex) return;
  ex.currentLoad = value;
  persistTrainingDraft();
};
window.updateSetField = (ei, si, field, value) => {
  if (!activeTraining) return;
  const ex = activeTraining.exercises[ei];
  if (!ex) return;
  if (field === "load") {
    ex.actualLoads[si] = value;
    ex.currentLoad = value;
  } else if (field === "reps") {
    ex.actualReps = ex.actualReps || {};
    ex.actualReps[si] = value;
  }
  persistTrainingDraft();
};
window.addTrainingSet = (ei) => {
  if (!activeTraining) return;
  const ex = activeTraining.exercises[ei];
  if (!ex) return;
  ex.sets = (Number(ex.sets) || 0) + 1;
  persistTrainingDraft();
  renderActiveTraining();
};
window.removeTrainingSet = (ei) => {
  if (!activeTraining) return;
  const ex = activeTraining.exercises[ei];
  if (!ex || Number(ex.sets) <= 1) return;
  const last = Number(ex.sets) - 1;
  ex.sets = last;
  ex.doneSets = (ex.doneSets || []).filter((i) => Number(i) < last);
  if (ex.actualLoads) delete ex.actualLoads[last];
  if (ex.actualReps) delete ex.actualReps[last];
  persistTrainingDraft();
  renderActiveTraining();
};
window.completeTrainingSet = (ei, si) => {
  if (!activeTraining) return;
  const ex = activeTraining.exercises[ei];
  if (!ex || ex.doneSets.includes(si)) return;
  ex.actualLoads[si] =
    ex.actualLoads[si] !== undefined
      ? ex.actualLoads[si]
      : ex.currentLoad !== undefined && ex.currentLoad !== ""
        ? ex.currentLoad
        : (ex.load ?? "");
  ex.doneSets.push(si);
  persistTrainingDraft();
  renderActiveTraining();
  const rest = Number(ex.rest) || 0;
  if (rest > 0) {
    startRestTimer(rest, ex.name, si + 1);
    playRestBeep(660);
  }
};
async function notifyRestTimerFinished(exerciseName) {
  try {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    const title = "Nexum Lab · Descanso encerrado";
    const body = (exerciseName ? exerciseName + " — " : "") + "Hora de voltar para a próxima série!";
    const reg =
      cavernaSWRegistration || ("serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : null);
    if (reg && reg.showNotification) {
      await reg.showNotification(title, { body, icon: "./icon-192.png", tag: "nexum-rest-timer", renotify: true });
    } else new Notification(title, { body });
  } catch (e) {
    console.warn("Não foi possível exibir a notificação de descanso", e);
  }
}
/* ===== Treino: rascunho persistente, timer por horário final e Wake Lock ===== */
const TRAIN_DRAFT = "cavernaActiveTraining";
let restEndAt = 0,
  restExerciseName = "",
  restSetNumber = 0,
  restWake = null;
async function trainingWakeLock(on) {
  try {
    if (on) {
      if (!("wakeLock" in navigator) || restWake || document.visibilityState !== "visible") return;
      restWake = await navigator.wakeLock.request("screen");
      restWake.addEventListener("release", () => {
        restWake = null;
      });
    } else if (restWake) {
      const w = restWake;
      restWake = null;
      await w.release();
    }
  } catch (e) {
    restWake = null;
  }
}
function persistTrainingDraft() {
  if (!activeTraining) return;
  try {
    localStorage.setItem(
      TRAIN_DRAFT,
      JSON.stringify({
        uid: currentUser ? currentUser.id : null,
        savedAt: Date.now(),
        t: activeTraining,
        rest: restInterval && !restPaused ? { endAt: restEndAt, name: restExerciseName, set: restSetNumber } : null,
      }),
    );
  } catch (e) {
    console.warn("Não foi possível salvar o rascunho do treino", e);
  }
  trainingWakeLock(true);
}
function clearTrainingDraft() {
  try {
    localStorage.removeItem(TRAIN_DRAFT);
  } catch (_) {}
  trainingWakeLock(false);
}
function readTrainingDraft() {
  try {
    const r = JSON.parse(localStorage.getItem(TRAIN_DRAFT) || "null");
    if (!r || !r.t || !Array.isArray(r.t.exercises) || !currentUser || r.uid !== currentUser.id) return null;
    if (Date.now() - r.savedAt > 36 * 3600 * 1000) {
      clearTrainingDraft();
      return null;
    }
    return r;
  } catch (e) {
    return null;
  }
}
function restSecondsLeft() {
  return restPaused ? restRemaining : Math.max(0, Math.ceil((restEndAt - Date.now()) / 1000));
}
/* Ponte para o app nativo (Capacitor): agenda uma notificação local para o fim do descanso, que toca com a tela
   bloqueada. Na web (sem Capacitor) não faz nada. */
const REST_NOTIF_ID = 4242;
function restNative() {
  return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.LocalNotifications) || null;
}
async function restNativeSchedule(endAt, name) {
  const ln = restNative();
  if (!ln) return;
  try {
    await ln.cancel({ notifications: [{ id: REST_NOTIF_ID }] });
    let p = await ln.checkPermissions();
    if (p.display !== "granted") p = await ln.requestPermissions();
    if (p.display !== "granted") return;
    await ln.schedule({
      notifications: [
        {
          id: REST_NOTIF_ID,
          title: "Nexum Lab · Descanso encerrado",
          body: (name ? name + " — " : "") + "Hora de voltar para a próxima série!",
          schedule: { at: new Date(endAt) },
        },
      ],
    });
  } catch (e) {
    console.warn("Notificação nativa indisponível", e);
  }
}
async function restNativeCancel() {
  const ln = restNative();
  if (!ln) return;
  try {
    await ln.cancel({ notifications: [{ id: REST_NOTIF_ID }] });
  } catch (e) {
    /* ignora */
  }
}
window.restAdjust = (sec) => {
  if (!restInterval) return;
  if (restPaused) restRemaining = Math.max(1, restRemaining + sec);
  else {
    restEndAt = Math.max(Date.now() + 1000, restEndAt + sec * 1000);
    restRemaining = restSecondsLeft();
    restNativeSchedule(restEndAt, restExerciseName);
  }
  lastBeepSecond = null;
  updateTimerDisplay();
  persistTrainingDraft();
};
function startRestTimer(seconds, exerciseName, setNumber, endAt) {
  stopRestTimer();
  restPaused = false;
  lastBeepSecond = null;
  restExerciseName = exerciseName;
  restSetNumber = setNumber;
  restEndAt = endAt || Date.now() + seconds * 1000;
  restRemaining = restSecondsLeft();
  restAudio();
  restNativeSchedule(restEndAt, exerciseName);
  $("trainingTimer").classList.remove("rest-done");
  $("timerCaption").textContent = "Descanso · " + exerciseName;
  $("timerMessage").textContent = "Série " + setNumber + " concluída. Respire e prepare-se para a próxima.";
  $("timerPauseBtn").textContent = "Pausar";
  $("trainingTimer").classList.remove("hidden");
  updateTimerDisplay();
  restInterval = setInterval(restTick, 250);
  persistTrainingDraft();
}
function restTick() {
  if (!restInterval || restPaused) return;
  const prev = restRemaining;
  restRemaining = restSecondsLeft();
  if (restRemaining !== prev) {
    if (restRemaining <= 3 && restRemaining > 0 && lastBeepSecond !== restRemaining) {
      lastBeepSecond = restRemaining;
      playRestBeep(restRemaining === 1 ? 1100 : restRemaining === 2 ? 950 : 820);
    }
    updateTimerDisplay();
  }
  if (restRemaining <= 0) {
    const name = restExerciseName;
    stopRestTimer();
    $("timerMessage").textContent = "Descanso encerrado. Vamos para a próxima série.";
    $("trainingTimer").classList.remove("hidden");
    $("trainingTimer").classList.add("rest-done");
    playRestFinishedSignal();
    notifyRestTimerFinished(name);
    persistTrainingDraft();
  }
}
function updateTimerDisplay() {
  const n = $("timerNumber");
  if (!n) return;
  const m = Math.floor(restRemaining / 60),
    s = restRemaining % 60;
  n.textContent = String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
}
function stopRestTimer() {
  if (restInterval) {
    clearInterval(restInterval);
    restInterval = null;
  }
  restPaused = false;
  restNativeCancel();
  if ($("trainingTimer") && restRemaining <= 0) $("trainingTimer").classList.add("hidden");
}
$("timerPauseBtn").onclick = () => {
  if (!restInterval) return;
  restPaused = !restPaused;
  if (restPaused) restRemaining = Math.max(0, Math.ceil((restEndAt - Date.now()) / 1000));
  else restEndAt = Date.now() + restRemaining * 1000;
  if (restPaused) restNativeCancel();
  else restNativeSchedule(restEndAt, restExerciseName);
  $("timerPauseBtn").textContent = restPaused ? "Continuar" : "Pausar";
  $("timerMessage").textContent = restPaused ? "Descanso pausado." : "Descanso em andamento.";
  persistTrainingDraft();
};
$("timerSkipBtn").onclick = () => {
  stopRestTimer();
  restRemaining = 0;
  $("timerMessage").textContent = "Descanso pulado. Pode continuar.";
  $("trainingTimer").classList.remove("rest-done");
  $("trainingTimer").classList.add("hidden");
  playRestBeep(1100);
  persistTrainingDraft();
};
function resumeTrainingDraft() {
  const r = readTrainingDraft();
  if (!r) return;
  sanitizeData(r.t);
  activeTraining = r.t;
  selectedProgramDay = {
    programId: r.t.programId,
    programName: r.t.programName,
    day: r.t.day,
    dayLabel: r.t.dayLabel || "",
    exercises: r.t.exercises.map((x) => ({ ...x })),
  };
  $("trainingHome").classList.add("hidden");
  $("trainingDayView").classList.remove("hidden");
  $("selectedDayTitle").textContent =
    r.t.programName + " · Dia " + r.t.day + (r.t.dayLabel ? " — " + r.t.dayLabel : "");
  $("selectedDaySubtitle").textContent = "Treino retomado.";
  $("selectedDayExercises").innerHTML = r.t.exercises
    .map((x, i) => `<div class="training-day"><strong>${i + 1}. ${esc(x.name)}</strong></div>`)
    .join("");
  $("activeTrainingPanel").classList.remove("hidden");
  renderActiveTraining();
  const rs = r.rest;
  if (rs && rs.endAt > Date.now()) startRestTimer(0, rs.name, rs.set, rs.endAt);
  persistTrainingDraft();
  const b = $("trainingResume");
  if (b) b.remove();
}
function checkTrainingDraft() {
  const host = $("trainingHome");
  if (!host) return;
  let b = $("trainingResume");
  const r = activeTraining ? null : readTrainingDraft();
  if (!r) {
    if (b) b.remove();
    return;
  }
  const t = r.t,
    total = t.exercises.reduce((n, x) => n + (Number(x.sets) || 0), 0),
    done = t.exercises.reduce((n, x) => n + (Array.isArray(x.doneSets) ? x.doneSets.length : 0), 0),
    mins = Math.max(1, Math.round((Date.now() - r.savedAt) / 60000));
  if (!b) {
    b = document.createElement("div");
    b.id = "trainingResume";
    b.className = "training-resume card";
    host.prepend(b);
  }
  b.innerHTML = `<div><span class="training-eyebrow">TREINO EM ANDAMENTO</span><strong>${esc(t.programName)} · Dia ${esc(t.day)}</strong><div class="meta">${done} de ${total} séries · salvo há ${mins} min</div></div><div class="actions"><button type="button" class="primary" id="resumeTrainingBtn">Retomar</button><button type="button" class="danger" id="discardTrainingBtn">Descartar</button></div>`;
  $("resumeTrainingBtn").onclick = resumeTrainingDraft;
  $("discardTrainingBtn").onclick = async () => {
    if (
      await askConfirm("Descartar o treino em andamento? O progresso não salvo será perdido.", {
        ok: "Descartar",
        danger: true,
      })
    ) {
      clearTrainingDraft();
      checkTrainingDraft();
    }
  };
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    if (activeTraining) trainingWakeLock(true);
    restTick();
  }
});
$("finishTrainingBtn").onclick = async () => {
  if (!activeTraining) return;
  const total = activeTraining.exercises.reduce((n, x) => n + (Number(x.sets) || 0), 0),
    done = activeTraining.exercises.reduce((n, x) => n + x.doneSets.length, 0);
  if (
    done === 0 &&
    !(await askConfirm("Você ainda não concluiu nenhuma série. Finalizar mesmo assim?", {
      ok: "Finalizar",
      cancel: "Continuar treino",
    }))
  )
    return;
  const session = {
    id: uid(),
    programId: activeTraining.programId,
    programName: activeTraining.programName,
    day: activeTraining.day,
    dayLabel: activeTraining.dayLabel || "",
    date: activeTraining.date || today(),
    completedSets: done,
    totalSets: total,
    duration: Math.max(1, Math.round((Date.now() - activeTraining.startedAt) / 60000)),
    effort: Number($("finishEffort")?.value) || 0,
    exercises: activeTraining.exercises.map((x) => ({
      ...x,
      doneSets: [...x.doneSets],
      actualLoads: { ...(x.actualLoads || {}) },
      actualReps: { ...(x.actualReps || {}) },
    })),
  };
  data.workoutSessions = data.workoutSessions || [];
  data.workouts = data.workouts || [];
  if (!data.workoutSessions.some((s) => s.id === session.id)) data.workoutSessions.push(session);
  if (!data.workouts.some((w) => w.sessionId === session.id)) {
    data.workouts.push({
      id: session.id,
      sessionId: session.id,
      date: session.date,
      name: `${session.programName} — Dia ${session.day}${session.dayLabel ? " · " + session.dayLabel : ""}`,
      programId: session.programId,
      programName: session.programName,
      programDay: session.day,
      programDayLabel: session.dayLabel,
      completedSets: done,
      totalSets: total,
      duration: session.duration,
      exercises: session.exercises.map((ex) => ({
        name: ex.name,
        load: ex.currentLoad ?? ex.load ?? "",
        sets: ex.doneSets.length,
        reps:
          ex.repsMin != null && ex.repsMax != null
            ? ex.repsMin === ex.repsMax
              ? String(ex.repsMin)
              : `${ex.repsMin}–${ex.repsMax}`
            : "",
        actualLoads: { ...(ex.actualLoads || {}) },
        actualReps: { ...(ex.actualReps || {}) },
        doneSets: [...ex.doneSets],
      })),
    });
  }
  activeTraining = null;
  if ($("finishEffort")) $("finishEffort").value = "";
  stopRestTimer();
  restRemaining = 0;
  clearTrainingDraft();
  save();
  renderActiveTraining();
  toast(`Treino registrado no histórico do dia ${session.date}: ${done} de ${total} séries concluídas.`, "ok");
  if (done > 0 && typeof wkStoryAsk === "function") wkStoryAsk(session.id);
};
trainingDayKeys.forEach(ensureDraftDay);
renderDayTabs();
selectDraftDay("A");
let mentorBusy = false;
function mentorStatus(message) {
  const el = $("mentorStatus");
  if (el) el.textContent = message || "";
}
function renderMentorMessages(messages) {
  const box = $("mentorMessages");
  if (!box) return;
  box.innerHTML = messages.length
    ? messages
        .map((m) =>
          m.role === "user"
            ? `<div class="mentor-msg-row user"><div class="mentor-msg user"><span class="meta">VOCÊ · ${m.created_at ? esc(new Date(m.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })) : "agora"}</span>${esc(m.content || "")}</div></div>`
            : `<div class="mentor-msg-row assistant"><div class="mentor-mini-avatar" aria-hidden="true">☠</div><div class="mentor-msg assistant"><span class="meta">A MORTE · ${m.created_at ? esc(new Date(m.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })) : "agora"}</span>${typeof asMentorHtml === "function" ? asMentorHtml(m.content || "") : esc(m.content || "")}</div></div>`,
        )
        .join("")
    : '<div class="mentor-welcome"><strong>Você não tem tempo infinito.</strong>Eu não estou aqui para assustar você. Estou aqui para lembrar que cada dia é uma escolha. O que precisa enfrentar hoje?</div>';
  box.scrollTop = box.scrollHeight;
}
async function loadMentorHistory() {
  if (!currentUser || !sb) {
    mentorStatus("Entre na sua conta para usar o Mentor.");
    return;
  }
  try {
    const { data: rows, error } = await sb
      .from("mentor_messages")
      .select("id,role,content,created_at")
      .eq("user_id", currentUser.id)
      .order("created_at", { ascending: false })
      .limit(60);
    if (error) throw error;
    renderMentorMessages((rows || []).reverse());
    mentorStatus("Histórico carregado.");
  } catch (e) {
    console.warn("Histórico do Mentor indisponível", e);
    mentorStatus("O histórico será habilitado após aplicar o SQL de configuração do Mentor no Supabase.");
  }
}
$("mentorRefresh").onclick = loadMentorHistory;
$("mentorForm").onsubmit = async (e) => {
  e.preventDefault();
  if (mentorBusy) return;
  const field = $("mentorInput"),
    message = field.value.trim();
  if (!message) return;
  if (!currentUser || !sb) {
    mentorStatus("Entre na sua conta antes de conversar com o Mentor.");
    return;
  }
  mentorBusy = true;
  $("mentorSend").disabled = true;
  mentorStatus("O Mentor está pensando...");
  const box = $("mentorMessages");
  const temp = document.createElement("div");
  temp.className = "mentor-msg-row user";
  const tempBubble = document.createElement("div");
  tempBubble.className = "mentor-msg user";
  tempBubble.innerHTML = '<span class="meta">VOCÊ · agora</span>';
  tempBubble.appendChild(document.createTextNode(message));
  temp.appendChild(tempBubble);
  box.appendChild(temp);
  box.scrollTop = box.scrollHeight;
  field.value = "";
  try {
    const { data: result, error } = await sb.functions.invoke("caverna-mentor", { body: { message } });
    if (error) throw error;
    if (result?.error) throw new Error(result.error);
    await loadMentorHistory();
    mentorStatus("Resposta recebida.");
  } catch (err) {
    console.error("Erro no Mentor", err);
    field.value = message;
    mentorStatus(
      "Não foi possível obter resposta. Verifique se a função caverna-mentor foi publicada e se a chave da IA está configurada nos segredos do Supabase. Detalhe: " +
        (err.message || "erro desconhecido"),
    );
  } finally {
    mentorBusy = false;
    $("mentorSend").disabled = false;
    field.focus();
  }
};

// Módulo Finanças: projetos criados livremente pelo usuário e dados financeiros no payload sincronizado.
function indData() {
  if (!data.independencia) data.independencia = { transactions: [], debts: [], goals: [], cards: [], projects: [] };
  const x = data.independencia;
  x.transactions = Array.isArray(x.transactions) ? x.transactions : [];
  x.debts = Array.isArray(x.debts) ? x.debts : [];
  x.goals = Array.isArray(x.goals) ? x.goals : [];
  x.cards = Array.isArray(x.cards) ? x.cards : [];
  x.projects = Array.isArray(x.projects) ? x.projects : [];
  return x;
}
const indMoney = (n) => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
function renderIndependencia() {
  const x = indData(),
    month = today().slice(0, 7),
    tx = x.transactions.filter((t) => (t.date || "").slice(0, 7) === month),
    income = tx.filter((t) => t.type === "income").reduce((a, t) => a + Number(t.amount), 0),
    expense = tx.filter((t) => t.type === "expense").reduce((a, t) => a + Number(t.amount), 0),
    debt = x.debts.reduce((a, d) => a + Number(d.amount), 0),
    saved = x.goals.reduce((a, g) => a + Number(g.current), 0);
  $("indBalance").textContent = indMoney(income - expense);
  $("indDebtTotal").textContent = indMoney(debt);
  $("indSavings").textContent = indMoney(saved);
  $("indTxCount").textContent = x.transactions.length + " registros";
  $("indTransactionList").innerHTML = x.transactions.length
    ? [...x.transactions]
        .sort((a, b) => (b.date || "").localeCompare(a.date || ""))
        .slice(0, 12)
        .map(
          (t) =>
            `<div class="listitem row"><div><strong>${esc(t.description)}</strong><div class="meta">${esc(t.date)} · ${esc(t.category || "Outros")}</div></div><strong style="color:${t.type === "income" ? "#9aa99a" : "#d58b8b"}">${t.type === "income" ? "+" : "−"} ${indMoney(t.amount)}</strong></div>`,
        )
        .join("")
    : "Nenhuma movimentação cadastrada.";
  $("indDebtCount").textContent = x.debts.length + " dívidas";
  $("indDebtList").innerHTML = x.debts.length
    ? x.debts
        .map(
          (d) =>
            `<div class="listitem row"><div><strong>${esc(d.name)}</strong><div class="meta">${[d.due ? "Vencimento: " + esc(d.due) : "Sem vencimento informado", d.rate ? "Juros: " + esc(String(d.rate).replace(".", ",")) + "% a.m." : "", d.minPayment ? "Parcela: " + indMoney(d.minPayment) : ""].filter(Boolean).join(" · ")}</div></div><strong>${indMoney(d.amount)}</strong><button type="button" class="small danger" data-on-click="removeIndItem('debts','${d.id}')">Excluir</button></div>`,
        )
        .join("")
    : "Nenhuma dívida cadastrada.";
  $("indGoalCount").textContent = x.goals.length + (x.goals.length === 1 ? " meta" : " metas");
  $("indGoalList").innerHTML = x.goals.length
    ? x.goals
        .map((g) => {
          const target = Math.max(0.01, Number(g.target) || 0.01),
            cur = Math.max(0, Number(g.current) || 0),
            pct = Math.min(100, Math.round((cur / target) * 100));
          return `<div class="listitem"><div class="row"><div><strong>${esc(g.name)}</strong><div class="meta">${indMoney(cur)} de ${indMoney(target)}${g.deadline ? " · Prazo: " + esc(g.deadline) : ""}</div></div><button type="button" class="small danger" data-on-click="removeIndItem('goals','${g.id}')">Excluir</button></div><div class="progress"><i style="width:${pct}%"></i></div><small class="meta">${pct}%</small></div>`;
        })
        .join("")
    : "Nenhuma meta cadastrada.";
  $("indProjectCount").textContent = x.projects.length + " " + (x.projects.length === 1 ? "projeto" : "projetos");
  $("indProjectList").innerHTML = x.projects.length
    ? x.projects
        .map((p) => {
          const target = Number(p.target || 0);
          return `<details class="fin-project-item"><summary><span><strong>${esc(p.name)}</strong><small>${esc(p.description || "Projeto pessoal")}</small></span><span class="pill">${target > 0 ? indMoney(target) : "Abrir projeto"}</span></summary><div class="fin-project-detail">${p.description ? `<p class="meta">${esc(p.description)}</p>` : ""}<div class="meta">${p.deadline ? "Prazo: " + esc(p.deadline) : "Sem prazo definido"}${target > 0 ? " · Objetivo: " + indMoney(target) : ""}</div>${
            (p.goals || []).length
              ? `<div class="fin-project-goals"><strong>Metas deste projeto</strong>${p.goals
                  .map((g) => {
                    const pct = Math.min(
                      100,
                      Math.round((Number(g.current || 0) / Math.max(1, Number(g.target || 1))) * 100),
                    );
                    return `<div class="fin-project-goal"><div class="row"><span>${esc(g.name)}</span><span class="meta">${pct}%</span></div><div class="progress"><i style="width:${pct}%"></i></div><small>${indMoney(g.current || 0)} de ${indMoney(g.target)}</small></div>`;
                  })
                  .join("")}</div>`
              : ""
          }<form class="fin-project-goal-form" data-on-submit="addIndProjectGoal(event,'${p.id}')"><label>Adicionar meta ao projeto</label><div class="formgrid"><div><input name="goalName" required maxlength="60" placeholder="Nome da meta"></div><div><input name="goalTarget" type="number" min="0.01" step="0.01" required placeholder="Valor desejado (R$)"></div></div><button type="submit" class="small" style="margin-top:8px">+ Adicionar meta</button></form><div class="actions" style="margin-top:12px"><button type="button" class="small danger" data-on-click="removeIndItem('projects','${p.id}')">Excluir projeto</button></div></div></details>`;
        })
        .join("")
    : '<div class="fin-project-empty"><span class="fin-empty-icon">＋</span><strong>Nenhum projeto por enquanto</strong><p>Este espaço é seu. Crie um projeto quando decidir o que quer conquistar.</p></div>';
  $("indCardList").innerHTML = x.cards
    .map(
      (c) =>
        `<div class="listitem"><strong>${esc(c.name)}</strong><div class="meta">Limite: ${indMoney(c.limit)} · Fatura informada: ${indMoney(c.invoice)}</div></div>`,
    )
    .join("");
}
window.addIndProjectGoal = (e, id) => {
  e.preventDefault();
  const form = e.currentTarget,
    project = indData().projects.find((p) => p.id === id);
  if (!project) return;
  project.goals = Array.isArray(project.goals) ? project.goals : [];
  project.goals.push({
    id: uid(),
    name: form.elements.goalName.value.trim(),
    target: Number(form.elements.goalTarget.value),
    current: 0,
  });
  save();
};
window.removeIndItem = async (kind, id) => {
  if (!(await askConfirm("Excluir este registro?", { ok: "Excluir", danger: true }))) return;
  const x = indData();
  x[kind] = x[kind].filter((i) => i.id !== id);
  save();
};
$("indNewProjectBtn").onclick = () => {
  $("indProjectForm").classList.remove("hidden");
  $("indProjectName").focus();
};
$("indCancelProject").onclick = () => {
  $("indProjectForm").classList.add("hidden");
  $("indProjectForm").reset();
};
$("indProjectForm").onsubmit = (e) => {
  e.preventDefault();
  indData().projects.push({
    id: uid(),
    name: $("indProjectName").value.trim(),
    description: $("indProjectDescription").value.trim(),
    target: Number($("indProjectTarget").value || 0),
    deadline: $("indProjectDeadline").value,
    createdAt: new Date().toISOString(),
  });
  e.target.reset();
  e.target.classList.add("hidden");
  save();
};
$("indTransactionForm").onsubmit = (e) => {
  e.preventDefault();
  const x = indData();
  x.transactions.push({
    id: uid(),
    type: $("indTxType").value,
    date: $("indTxDate").value,
    description: $("indTxDescription").value.trim(),
    category: $("indTxCategory").value,
    amount: Number($("indTxAmount").value),
  });
  e.target.reset();
  $("indTxDate").value = today();
  save();
};
$("indDebtForm").onsubmit = (e) => {
  e.preventDefault();
  indData().debts.push({
    id: uid(),
    name: $("indDebtName").value.trim(),
    amount: Number($("indDebtAmount").value),
    due: $("indDebtDue").value,
    rate: $("indDebtRate").value === "" ? "" : Number($("indDebtRate").value),
    minPayment: $("indDebtMin").value === "" ? "" : Number($("indDebtMin").value),
  });
  e.target.reset();
  save();
};
$("indGoalForm").onsubmit = (e) => {
  e.preventDefault();
  indData().goals.push({
    id: uid(),
    name: $("indGoalName").value.trim(),
    target: Number($("indGoalTarget").value),
    current: Number($("indGoalCurrent").value || 0),
    deadline: $("indGoalDeadline").value,
  });
  e.target.reset();
  $("indGoalCurrent").value = "0";
  save();
};
$("indCardForm").onsubmit = (e) => {
  e.preventDefault();
  indData().cards.push({
    id: uid(),
    name: $("indCardName").value.trim(),
    limit: Number($("indCardLimit").value || 0),
    invoice: Number($("indCardInvoice").value || 0),
  });
  e.target.reset();
  $("indCardInvoice").value = "0";
  save();
};
$("indMentorBtn").onclick = () => {
  const x = indData();
  const hasData = x.transactions.length + x.debts.length + x.goals.length + x.cards.length > 0;
  showPage("mentor");
  $("mentorInput").value = hasData
    ? "Analise minha situação financeira com os dados que estão no app (renda, despesas por categoria, dívidas, cartões e metas) e monte um plano com números: quanto sobra por mês, o que priorizar, quanto destinar a cada dívida e meta, em quantos meses chego lá e qual é o primeiro passo desta semana."
    : "Quero organizar minhas finanças, mas ainda não cadastrei nada. Quais dados devo cadastrar primeiro (renda, despesas, dívidas, metas) para você montar um plano para mim?";
  $("mentorInput").focus();
};
$("indTxDate").value = today();

const pageVisible = (p) => {
  const e = $("page-" + p);
  return !!e && !e.classList.contains("hidden");
};
function renderAll() {
  if (typeof moApply === "function") moApply();
  if (typeof nvRender === "function") nvRender();
  if (typeof pfShareCardsRender === "function") pfShareCardsRender();
  if (pageVisible("today")) {
    renderToday();
    if (typeof clTodayRender === "function") clTodayRender();
  }
  if (pageVisible("habits")) renderHabits();
  if (pageVisible("physical")) renderPhysical();
  if (pageVisible("books")) renderBooks();
  if (pageVisible("study") && typeof stRender === "function" && !document.activeElement?.closest?.("#page-study"))
    stRender();
  if (pageVisible("dream") && typeof drRender === "function" && !document.activeElement?.closest?.("#page-dream"))
    drRender();
  if (pageVisible("exec") && typeof exRender === "function" && !document.activeElement?.closest?.("#page-exec"))
    exRender();
  if (pageVisible("review") && typeof exReviewRender === "function") exReviewRender();
  if (pageVisible("settings") && typeof pfRender === "function" && !document.activeElement?.closest?.("#profileCard"))
    pfRender();
  if (pageVisible("friends") && typeof amRender === "function") amRender();
  if (pageVisible("screens") && typeof tvRender === "function") tvRender();
  if (pageVisible("vision") && typeof vsRender === "function" && !document.activeElement?.closest?.("#page-vision"))
    vsRender();
  if (pageVisible("modules") && typeof moRender === "function" && !document.activeElement?.closest?.("#page-modules"))
    moRender();
  if (pageVisible("meds") && typeof mdRender === "function" && !document.activeElement?.closest?.("#page-meds"))
    mdRender();
  if (pageVisible("games") && typeof gmRender === "function") gmRender();
  if (pageVisible("trophies") && typeof trRender === "function") trRender();
  if (pageVisible("friend") && typeof fpRender === "function") fpRender();
  if (pageVisible("gratitude")) renderGratitude();
  if (pageVisible("failures")) renderFailures();
  if (pageVisible("training")) renderTraining();
  if (pageVisible("independencia")) renderIndependencia();
  if (pageVisible("nutrition")) renderNutrition();
  if (
    pageVisible("settings") &&
    typeof asSettingsRender === "function" &&
    !document.activeElement?.closest?.("#asSettings")
  )
    asSettingsRender();
}
$("exportBtn").onclick = () => {
  let blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
    a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "caverna-backup-" + today() + ".json";
  a.click();
  URL.revokeObjectURL(a.href);
};
$("importBtn").onclick = () => $("importFile").click();
$("importFile").onchange = async (e) => {
  let f = e.target.files[0];
  if (!f) return;
  try {
    let d = JSON.parse(await f.text());
    if (
      !d ||
      typeof d !== "object" ||
      Array.isArray(d) ||
      !Array.isArray(d.habits) ||
      !d.checks ||
      typeof d.checks !== "object"
    )
      throw 0;
    if (await askConfirm("Substituir os dados atuais pelos dados do arquivo?", { ok: "Substituir", danger: true })) {
      try {
        localStorage.setItem("cavernaPreImportBackup", JSON.stringify(data));
      } catch (_) {}
      data = normalizeData(d);
      save();
    }
  } catch {
    toast("Arquivo inválido.");
  }
  e.target.value = "";
};
$("notifyPermission").onclick = async () => {
  if (!("Notification" in window)) {
    $("notifyStatus").textContent = "Este navegador não oferece notificações.";
    return;
  }
  let p = await Notification.requestPermission();
  $("notifyStatus").textContent = "Permissão: " + p;
};
$("clearData").onclick = async () => {
  if (
    await askConfirm("Apagar todos os registros? Exporte um backup antes, se quiser guardá-los.", {
      ok: "Apagar tudo",
      danger: true,
    })
  ) {
    localStorage.removeItem("cavernaData");
    data = freshData();
    save();
  }
};
renderAll();
/* ===== Interface: volta ao topo ao trocar de página ===== */
(function () {
  const original = window.showPage;
  window.showPage = function (p) {
    original(p);
    window.scrollTo(0, 0);
  };
})();
$("todayHabits").addEventListener("click", (e) => {
  if (e.target.closest("input,button,a,label")) return;
  const row = e.target.closest(".habit");
  if (!row) return;
  const cb = row.querySelector('input[type="checkbox"]');
  if (!cb) return;
  const idx = [...$("todayHabits").children].indexOf(row);
  cb.checked = !cb.checked;
  cb.dispatchEvent(new Event("change", { bubbles: true }));
  if (navigator.vibrate)
    try {
      navigator.vibrate(12);
    } catch (_) {}
  const nr = $("todayHabits").children[idx];
  if (nr) {
    nr.classList.add("pulse");
  }
});
$("syncStatus").addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    if (currentUser) persistUserData();
  }
});
/* ===== Constância: sequência de dias e mapa dos últimos 30 dias ===== */
function addDaysStr(str, n) {
  const d = new Date(str + "T12:00:00");
  d.setDate(d.getDate() + n);
  return d.toLocaleDateString("en-CA");
}
function constancyStats() {
  const checks = data.checks || {},
    doneBy = {},
    firstByHabit = {};
  let first = null;
  for (const k in checks) {
    if (!checks[k]) continue;
    const m = /^(\d{4}-\d{2}-\d{2})_(.+)$/.exec(k);
    if (!m) continue;
    (doneBy[m[1]] = doneBy[m[1]] || new Set()).add(m[2]);
    if (!first || m[1] < first) first = m[1];
    if (!firstByHabit[m[2]] || m[1] < firstByHabit[m[2]]) firstByHabit[m[2]] = m[1];
  }
  const todayStr = today(),
    habits = (data.habits || []).filter((h) => h.active !== false);
  const startOf = (h) => (h.createdAt ? String(h.createdAt).slice(0, 10) : firstByHabit[h.id] || todayStr);
  const info = (date) => {
    if (!first || date < first) return { date, sched: 0, done: 0, state: "none" };
    const wd = new Date(date + "T12:00:00").getDay();
    const sched = habits.filter((h) => startOf(h) <= date && (h.frequency !== "weekly" || (h.days || []).includes(wd)));
    const done = sched.filter((h) => doneBy[date] && doneBy[date].has(h.id)).length;
    return {
      date,
      sched: sched.length,
      done,
      state: !sched.length ? "none" : done === sched.length ? "full" : done === 0 ? "miss" : "part",
    };
  };
  const lower = addDaysStr(todayStr, -1095);
  let streak = 0,
    best = 0,
    run = 0;
  if (first) {
    /* sequência atual: de hoje para trás; hoje incompleto não quebra, dias sem hábito programado são ignorados */
    for (let d = todayStr; d >= first && d >= lower; d = addDaysStr(d, -1)) {
      const x = info(d);
      if (x.state === "none") continue;
      if (x.state === "full") {
        streak++;
        continue;
      }
      if (d === todayStr) continue;
      break;
    }
    for (let d = first < lower ? lower : first; d <= todayStr; d = addDaysStr(d, 1)) {
      const x = info(d);
      if (x.state === "none") continue;
      if (x.state === "full") {
        run++;
        if (run > best) best = run;
      } else if (d !== todayStr) run = 0;
    }
  }
  const days = [];
  let sSum = 0,
    dSum = 0,
    fullDays = 0;
  for (let i = 29; i >= 0; i--) {
    const x = info(addDaysStr(todayStr, -i));
    days.push(x);
    sSum += x.sched;
    dSum += x.done;
    if (x.state === "full") fullDays++;
  }
  return {
    streak,
    best: Math.max(best, streak),
    days,
    rate: sSum ? Math.round((dSum / sSum) * 100) : 0,
    fullDays,
    hasData: !!first,
    todayStr,
  };
}
function cnLabel(d) {
  const t = new Date(d.date + "T12:00:00").toLocaleDateString("pt-BR", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
  });
  return (
    t +
    ": " +
    (d.sched ? d.done + " de " + d.sched + (d.sched === 1 ? " hábito" : " hábitos") : "sem hábitos programados")
  );
}
/* Data de criação de cada hábito: sem ela, um hábito ignorado nunca contaria nos dias passados. */
function ensureHabitCreatedAt() {
  const first = {};
  let changed = false;
  for (const k in data.checks || {}) {
    if (!data.checks[k]) continue;
    const m = /^(\d{4}-\d{2}-\d{2})_(.+)$/.exec(k);
    if (m && (!first[m[2]] || m[1] < first[m[2]])) first[m[2]] = m[1];
  }
  for (const h of data.habits || []) {
    if (!h.createdAt) {
      h.createdAt = first[h.id] || today();
      changed = true;
    }
  }
  return changed;
}
function renderConstancy() {
  const grid = $("constancyGrid");
  if (!grid) return;
  if (ensureHabitCreatedAt()) {
    save();
    return;
  }
  const st = constancyStats(),
    chip = $("streakChip");
  if (chip) {
    chip.className = "streak-chip" + (st.streak ? "" : " zero");
    chip.textContent = st.streak
      ? "🔥 " + st.streak + (st.streak === 1 ? " dia seguido" : " dias seguidos")
      : "Comece sua sequência hoje";
  }
  $("cnStreak").textContent = st.streak;
  $("cnBest").textContent = st.best;
  $("cnRate").textContent = st.rate + "%";
  const lvl = { none: 0, miss: 1, part: 2, full: 4 };
  grid.innerHTML = st.days
    .map((d) => {
      let l = lvl[d.state];
      if (d.state === "part" && d.done / d.sched >= 0.5) l = 3;
      return `<div class="cd l${l}${d.date === st.todayStr ? " today" : ""}" role="listitem" data-date="${d.date}" aria-label="${cnLabel(d)}"></div>`;
    })
    .join("");
}
$("constancyGrid").addEventListener("click", (e) => {
  const c = e.target.closest(".cd");
  if (!c) return;
  const d = constancyStats().days.find((x) => x.date === c.dataset.date);
  if (d) $("constancyDetail").textContent = cnLabel(d);
});

/* ===== UI v3 ===== */
(function () {
  const wide = () => matchMedia("(min-width:761px)").matches;
  if (wide()) document.querySelectorAll("details.fold").forEach((d) => (d.open = true));
  document.addEventListener(
    "submit",
    (e) => {
      const d = e.target.closest && e.target.closest("details.fold");
      if (d) {
        d.dataset.pending = "1";
        setTimeout(() => {
          delete d.dataset.pending;
        }, 0);
      }
    },
    true,
  );
  const _save = save;
  save = function () {
    const r = _save.apply(this, arguments);
    if (!wide())
      document.querySelectorAll('details.fold[data-pending="1"]').forEach((d) => {
        d.open = false;
        delete d.dataset.pending;
      });
    return r;
  };
  document.addEventListener("click", (e) => {
    document.querySelectorAll("details.row-menu[open]").forEach((d) => {
      if (!d.contains(e.target)) d.open = false;
    });
  });
  function nextWorkout() {
    const progs = (data.workoutPrograms || [])
      .map(normalizeProgram)
      .filter((p) => p.days.some((d) => d.exercises.length));
    if (!progs.length) return null;
    const sess = (data.workoutSessions || []).slice().sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    const last = sess[0];
    const prog = (last && progs.find((p) => p.id === last.programId)) || progs[0];
    const days = prog.days.filter((d) => d.exercises.length);
    const doneToday = sess.some((s) => s.date === today());
    let idx = 0;
    if (last && prog.id === last.programId) {
      const i = days.findIndex((d) => d.key === last.day);
      idx = i < 0 ? 0 : (i + 1) % days.length;
    }
    return { prog, day: days[idx], doneToday };
  }
  function renderTodayWorkout() {
    const box = $("todayWorkout");
    if (!box) return;
    const live = activeTraining ? { t: activeTraining } : readTrainingDraft();
    if (live) {
      const t = live.t;
      box.innerHTML = `<div class="today-workout live"><div><span class="tw-eyebrow">TREINO EM ANDAMENTO</span><strong>${esc(t.programName)} · Dia ${esc(t.day)}</strong></div><button type="button" class="primary" id="twResume">Continuar</button></div>`;
      $("twResume").onclick = () => {
        showPage("training");
        if (activeTraining) {
          $("trainingHome").classList.add("hidden");
          $("trainingDayView").classList.remove("hidden");
        } else resumeTrainingDraft();
      };
      return;
    }
    const w = nextWorkout();
    if (!w) {
      box.innerHTML = "";
      return;
    }
    if (w.doneToday) {
      box.innerHTML = `<div class="today-workout done"><div><span class="tw-eyebrow">TREINO DE HOJE</span><strong>✓ Concluído</strong><small>${esc(w.prog.name)}</small></div></div>`;
      return;
    }
    const d = w.day,
      n = d.exercises.length;
    box.innerHTML = `<div class="today-workout"><div><span class="tw-eyebrow">TREINO DE HOJE</span><strong>${esc(d.label || "Dia " + d.key)}</strong><small>${esc(w.prog.name)} · Dia ${esc(d.key)} · ${n} exercício${n === 1 ? "" : "s"}</small></div><button type="button" class="primary" id="twStart">Iniciar</button></div>`;
    $("twStart").onclick = () => {
      showPage("training");
      startProgramDay(w.prog.id, d.key);
    };
  }
  const _rt = renderToday;
  renderToday = function () {
    _rt();
    renderTodayWorkout();
  };
  const _rp = renderPhysical;
  renderPhysical = function () {
    _rp();
    const pg = $("page-physical");
    if (pg) pg.classList.toggle("has-model", !!(data.profile && data.profile.bodyGender));
  };
})();
registerCavernaSW();
bootAuth();

// Training screen navigation initialization
try {
  trainingNavigate("hub");
} catch (e) {}
