/* NEXUM LAB — Medicação: remédios seus ou de outra pessoa, com horários, estoque e cobrança por push.
   Os dados ficam em data.meds (vão junto com os seus dados, nunca para amigos). O aviso no horário e a cobrança
   a cada 5 minutos saem da Edge Function caverna-push-reminders, que lê data.meds. Isto é um lembrete, não
   orientação médica. Carrega depois de visao.js. */

/* ---------- Parte 1: funções puras (testadas em tests/meds.test.mjs) ---------- */
const MD_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MD_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const MD_NAG_MIN = 5; // intervalo da cobrança
const MD_WINDOW_MIN = 60; // depois disso a dose fica «não confirmada»
const MD_DAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
function mdText(v, n) {
  return String(v == null ? "" : v)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, " ")
    .trim()
    .slice(0, n);
}
function mdMinutes(t) {
  return MD_TIME.test(String(t || "")) ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : null;
}
function mdDoseKey(id, time) {
  return String(id) + "_" + time;
}
// Garante a forma de data.meds sem apagar nada válido.
function mdNormalize(raw) {
  const s = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {},
    obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {}),
    out = { list: [], log: {}, hideName: s.hideName === true };
  out.list = (Array.isArray(s.list) ? s.list : [])
    .filter(
      (m) => m && typeof m === "object" && typeof m.id === "string" && /^[\w-]{1,40}$/.test(m.id) && mdText(m.name, 60),
    )
    .slice(0, 30)
    .map((m) => {
      const times = [...new Set((Array.isArray(m.times) ? m.times : []).filter((t) => MD_TIME.test(String(t))))]
          .sort()
          .slice(0, 8),
        days = [...new Set((Array.isArray(m.days) ? m.days : []).map(Number).filter((d) => d >= 0 && d <= 6))].sort(),
        stock = m.stock === null || m.stock === "" || m.stock === undefined ? null : Number(m.stock);
      return {
        id: m.id,
        name: mdText(m.name, 60),
        dose: mdText(m.dose, 40),
        pills: Math.min(10, Math.max(0.25, Math.round((Number(m.pills) || 1) * 4) / 4)),
        forWho: mdText(m.forWho, 40),
        times,
        days: days.length && days.length < 7 ? days : [0, 1, 2, 3, 4, 5, 6],
        end: MD_DATE.test(String(m.end || "")) ? m.end : "",
        stock: Number.isFinite(stock) && stock >= 0 ? Math.min(9999, Math.round(stock * 4) / 4) : null,
        paused: m.paused === true,
      };
    });
  const log = obj(s.log),
    keys = Object.keys(log)
      .filter((k) => MD_DATE.test(k))
      .sort()
      .slice(-60);
  for (const d of keys) {
    const day = {};
    for (const [k, v] of Object.entries(obj(log[d])).slice(0, 80)) {
      if (!v || typeof v !== "object" || k.length > 80) continue;
      const st = v.s === "taken" || v.s === "skipped" ? v.s : "";
      const snooze = MD_TIME.test(String(v.snooze || "")) ? v.snooze : "";
      if (!st && !snooze) continue;
      day[k] = { s: st, snooze, n: st === "taken" ? Math.max(0, Number(v.n) || 0) : 0 };
    }
    out.log[d] = day;
  }
  return out;
}
// Doses previstas para um dia (dateKey) e dia da semana (0 = domingo). Remédio pausado ou vencido não entra.
function mdDosesFor(meds, dateKey, weekday) {
  const out = [];
  for (const m of meds.list) {
    if (m.paused || (m.end && dateKey > m.end) || !m.days.includes(weekday)) continue;
    for (const t of m.times) out.push({ key: mdDoseKey(m.id, t), med: m, time: t });
  }
  return out.sort((a, b) => a.time.localeCompare(b.time) || a.med.name.localeCompare(b.med.name));
}
// Estado da dose agora: taken, skipped, snoozed, upcoming, due (na janela de cobrança) ou missed (janela vencida).
function mdDoseStatus(meds, dose, dateKey, nowMin) {
  const e = (meds.log[dateKey] || {})[dose.key];
  if (e && e.s) return e.s;
  const start = mdMinutes(dose.time);
  const sn = e && e.snooze ? mdMinutes(e.snooze) : null;
  if (sn !== null && sn > start) {
    if (nowMin < sn) return "snoozed";
    return nowMin > sn + MD_WINDOW_MIN ? "missed" : "due";
  }
  if (nowMin < start) return "upcoming";
  return nowMin > start + MD_WINDOW_MIN ? "missed" : "due";
}
// Dias de estoque restantes (null = sem controle de estoque).
function mdStockDays(m) {
  if (m.stock === null || !m.times.length) return null;
  return Math.floor(m.stock / (m.pills * m.times.length));
}
function mdPillsLabel(n) {
  return String(n).replace(".", ",") + (n <= 1 ? " comprimido" : " comprimidos");
}
function mdDaysLabel(days) {
  if (days.length === 7) return "todos os dias";
  return days.map((d) => MD_DAYS[d]).join(", ");
}

/* ---------- Parte 2: tela ---------- */
function mdState() {
  data.meds = mdNormalize(data.meds);
  return data.meds;
}
function mdNowMin() {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}
function mdWho(m) {
  return m.forWho ? " · para " + esc(m.forWho) : "";
}
function mdDoseHtml(d, status) {
  const m = d.med,
    verbDone = m.forWho ? "Dei" : "Tomei",
    label = `${esc(m.name)}${m.dose ? " " + esc(m.dose) : ""}`,
    meta = `${esc(d.time)} · ${esc(mdPillsLabel(m.pills))}${mdWho(m)}`,
    k = `'${esc(m.id)}','${esc(d.time)}'`,
    tag =
      { taken: "✅ feito", skipped: "⏭ pulado", snoozed: "⏳ adiado", due: "🔔 agora", missed: "⚠️ não confirmada" }[
        status
      ] || "";
  const buttons =
    status === "taken" || status === "skipped"
      ? `<button type="button" class="small" data-on-click="mdDose(${k},'undo')">Desfazer</button>`
      : `<button type="button" class="small primary" data-on-click="mdDose(${k},'taken')">${verbDone}</button>` +
        `<button type="button" class="small" data-on-click="mdDose(${k},'snooze')">Adiar 15 min</button>` +
        `<button type="button" class="small" data-on-click="mdDose(${k},'skipped')">Pular hoje</button>`;
  return `<div class="md-dose md-${status}"><div class="md-dose-top"><strong>💊 ${label}</strong><span class="pill">${tag || esc(d.time)}</span></div><div class="meta">${meta}</div><div class="actions">${buttons}</div></div>`;
}
function mdLowStockHtml(meds) {
  const low = meds.list.filter((m) => !m.paused && mdStockDays(m) !== null && mdStockDays(m) <= 3);
  return low
    .map((m) => {
      const d = mdStockDays(m);
      return `<div class="md-low">📦 ${esc(m.name)}${m.forWho ? " (" + esc(m.forWho) + ")" : ""}: ${d <= 0 ? "acabou o estoque" : "estoque para " + d + (d === 1 ? " dia" : " dias")}. Compre mais.</div>`;
    })
    .join("");
}
// Cartão da tela Hoje (dentro da Agenda): doses de hoje, as pendentes primeiro.
function mdTodayRender() {
  const box = document.getElementById("todayMeds");
  if (!box || typeof data === "undefined") return;
  const meds = mdState(),
    t0 = today(),
    doses = mdDosesFor(meds, t0, new Date().getDay()),
    low = mdLowStockHtml(meds);
  if (!doses.length && !low) {
    if (box.innerHTML) box.innerHTML = "";
    return;
  }
  const now = mdNowMin(),
    rows = doses.map((d) => ({ d, st: mdDoseStatus(meds, d, t0, now) })),
    open = rows.filter((r) => r.st !== "taken" && r.st !== "skipped"),
    closed = rows.length - open.length,
    html =
      `<div class="card md-card"><div class="vs-home-head"><span class="as-eyebrow">💊 MEDICAÇÃO</span><button type="button" class="small" data-on-click="showPage('meds')">Abrir</button></div>` +
      (open.length
        ? open.map((r) => mdDoseHtml(r.d, r.st)).join("")
        : doses.length
          ? `<p class="meta">Todas as doses de hoje foram registradas. ✅</p>`
          : "") +
      (closed && open.length ? `<p class="meta">${closed} dose(s) já registrada(s) hoje.</p>` : "") +
      low +
      `</div>`;
  if (box.innerHTML !== html) box.innerHTML = html;
}
function mdRender() {
  const root = document.getElementById("mdRoot");
  if (!root || typeof data === "undefined") return;
  const meds = mdState(),
    t0 = today(),
    doses = mdDosesFor(meds, t0, new Date().getDay()),
    now = mdNowMin(),
    list = meds.list
      .map((m) => {
        const days = mdStockDays(m);
        return (
          `<div class="listitem md-item"><div class="row" style="justify-content:space-between;align-items:center"><strong>💊 ${esc(m.name)}${m.dose ? " " + esc(m.dose) : ""}</strong>` +
          `<span class="pill">${m.paused ? "pausado" : "ativo"}</span></div>` +
          `<div class="meta">${esc(mdPillsLabel(m.pills))} · ${m.times.map(esc).join(", ")} · ${esc(mdDaysLabel(m.days))}${mdWho(m)}${m.end ? " · até " + esc(m.end.split("-").reverse().join("/")) : ""}</div>` +
          `<div class="formgrid"><div><label>Comprimidos em estoque</label><input type="number" min="0" max="9999" step="1" inputmode="decimal" value="${m.stock === null ? "" : m.stock}" placeholder="sem controle" data-on-change="mdStock('${esc(m.id)}',this.value)"></div>` +
          `<div class="meta" style="align-self:end">${days === null ? "" : days <= 0 ? "⚠️ estoque acabou" : "Dura cerca de " + days + (days === 1 ? " dia" : " dias")}</div></div>` +
          `<div class="actions"><button type="button" class="small" data-on-click="mdPause('${esc(m.id)}')">${m.paused ? "Retomar" : "Pausar"}</button><button type="button" class="small danger" data-on-click="mdDel('${esc(m.id)}')">Excluir</button></div></div>`
        );
      })
      .join(""),
    dayChecks = MD_DAYS.map(
      (n, i) => `<label class="as-check"><input type="checkbox" name="d${i}" checked> ${n}</label>`,
    ).join("");
  root.innerHTML =
    `<div class="card"><p class="meta">Cadastre o remédio e os horários: o app manda um push na hora e repete a cada ${MD_NAG_MIN} minutos até você marcar «Tomei» (ou «Dei»). Depois de ${MD_WINDOW_MIN} minutos a dose fica «não confirmada». Vale para remédio seu ou de outra pessoa. As notificações precisam estar ativadas nas Configurações. Isto é um lembrete, não orientação médica.</p></div>` +
    `<div class="card"><h3>Hoje</h3>${
      doses.length
        ? doses.map((d) => mdDoseHtml(d, mdDoseStatus(meds, d, t0, now))).join("")
        : '<p class="meta">Nenhuma dose prevista para hoje.</p>'
    }${mdLowStockHtml(meds)}</div>` +
    `<div class="card"><h3>Meus remédios</h3>${list || '<p class="meta">Nenhum remédio cadastrado ainda.</p>'}</div>` +
    `<details class="card fold" id="mdFold"${meds.list.length ? "" : " open"}><summary><h3>Novo remédio</h3></summary><form class="st-form" data-on-submit="mdAdd(event)">` +
    `<div class="formgrid"><div><label>Remédio</label><input name="name" required maxlength="60" placeholder="Ex.: Losartana"></div><div><label>Dose (opcional)</label><input name="dose" maxlength="40" placeholder="Ex.: 50 mg"></div></div>` +
    `<div class="formgrid"><div><label>Comprimidos por vez</label><input name="pills" type="number" min="0.25" max="10" step="0.25" inputmode="decimal" value="1"></div><div><label>Para quem? (vazio = eu)</label><input name="forWho" maxlength="40" placeholder="Ex.: Mãe"></div></div>` +
    `<label>Horários</label><div class="formgrid"><input name="t1" type="time" required><input name="t2" type="time"><input name="t3" type="time"><input name="t4" type="time"></div>` +
    `<label>Dias da semana</label><div class="vs-chips">${dayChecks}</div>` +
    `<div class="formgrid"><div><label>Comprimidos em estoque (opcional)</label><input name="stock" type="number" min="0" max="9999" step="1" inputmode="decimal"></div><div><label>Tomar até (opcional)</label><input name="end" type="date"></div></div>` +
    `<div class="actions"><button class="primary" type="submit">Salvar remédio</button></div></form></details>` +
    `<div class="card"><label class="as-check"><input type="checkbox" ${meds.hideName ? "checked" : ""} data-on-change="mdHideName(this.checked)"> Esconder o nome do remédio no aviso (a tela bloqueada mostra só «Hora do remédio»)</label></div>`;
}
function mdUpdate() {
  save();
  mdRender();
  mdTodayRender();
}
window.mdAdd = (ev) => {
  ev.preventDefault();
  const f = ev.target,
    meds = mdState(),
    name = mdText(f.name.value, 60),
    times = ["t1", "t2", "t3", "t4"].map((n) => f[n].value).filter((t) => MD_TIME.test(t));
  if (!name || !times.length) return toast("Informe o nome e ao menos um horário.");
  if (meds.list.length >= 30) return toast("Máximo de 30 remédios.");
  const days = [0, 1, 2, 3, 4, 5, 6].filter((i) => f["d" + i].checked);
  if (!days.length) return toast("Escolha ao menos um dia da semana.");
  meds.list.push({
    id: uid(),
    name,
    dose: mdText(f.dose.value, 40),
    pills: Number(f.pills.value) || 1,
    forWho: mdText(f.forWho.value, 40),
    times,
    days,
    end: f.end.value,
    stock: f.stock.value === "" ? null : Number(f.stock.value),
    paused: false,
  });
  data.meds = mdNormalize(meds);
  f.reset();
  toast("Remédio salvo. O aviso sai no horário.");
  mdUpdate();
};
window.mdDose = (id, time, action) => {
  const meds = mdState(),
    m = meds.list.find((x) => x.id === id);
  if (!m || !m.times.includes(time)) return;
  const t0 = today(),
    key = mdDoseKey(id, time),
    day = (meds.log[t0] = meds.log[t0] || {}),
    prev = day[key];
  if (action === "undo") {
    if (prev && prev.s === "taken" && prev.n && m.stock !== null) m.stock = Math.round((m.stock + prev.n) * 4) / 4;
    delete day[key];
  } else if (action === "taken") {
    const used = m.stock === null ? 0 : Math.min(m.stock, m.pills);
    if (m.stock !== null) m.stock = Math.round((m.stock - used) * 4) / 4;
    day[key] = { s: "taken", snooze: "", n: used };
  } else if (action === "skipped") {
    day[key] = { s: "skipped", snooze: "", n: 0 };
  } else if (action === "snooze") {
    const at = Math.min(23 * 60 + 59, mdNowMin() + 15),
      hh = String(Math.floor(at / 60)).padStart(2, "0"),
      mm = String(at % 60).padStart(2, "0");
    day[key] = { s: "", snooze: hh + ":" + mm, n: 0 };
    toast("Aviso adiado para " + hh + ":" + mm + ".");
  } else return;
  mdUpdate();
};
window.mdStock = (id, v) => {
  const m = mdState().list.find((x) => x.id === id);
  if (!m) return;
  const n = v === "" ? null : Number(v);
  m.stock = n === null || (Number.isFinite(n) && n >= 0) ? n : m.stock;
  data.meds = mdNormalize(data.meds);
  mdUpdate();
};
window.mdPause = (id) => {
  const m = mdState().list.find((x) => x.id === id);
  if (!m) return;
  m.paused = !m.paused;
  mdUpdate();
};
window.mdDel = async (id) => {
  const m = mdState().list.find((x) => x.id === id);
  if (!m) return;
  if (!(await askConfirm(`Excluir «${m.name}»? Os avisos deste remédio param.`, { ok: "Excluir", danger: true })))
    return;
  data.meds.list = data.meds.list.filter((x) => x.id !== id);
  mdUpdate();
};
window.mdHideName = (on) => {
  mdState().hideName = !!on;
  mdUpdate();
};
// A tela e o cartão se atualizam sozinhos a cada minuto (a dose vira «agora» ou «não confirmada»).
setInterval(() => {
  if (typeof data === "undefined" || document.hidden) return;
  mdTodayRender();
  if (typeof pageVisible === "function" && pageVisible("meds") && !document.activeElement?.closest?.("#page-meds"))
    mdRender();
}, 60000);
