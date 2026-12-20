/* NEXUM LAB — assistente pessoal: blocos do dia (leitura, estudo, treino, Aura Parfum...) com Modo Foco do iPhone
   (via Atalhos), playlist no treino, cobrança quando o bloco atrasa e cobrança da Aura Parfum.
   Dados em data.assistant = { blocks, aura: { tasks }, log: { "AAAA-MM-DD": { idDoBloco: { startedAt, doneAt } } } }.
   Carrega depois de app.js e focus.js. */

/* ---------- Parte 1: funções puras (testadas em tests/assistant.test.mjs) ---------- */
const AS_KINDS = [
  ["leitura", "Leitura"],
  ["estudo", "Estudo"],
  ["treino", "Treino"],
  ["aura", "Aura Parfum"],
  ["projeto", "Projeto principal"],
  ["sono", "Sono"],
  ["outro", "Outro"],
];
const AS_DAYS = [
  ["all", "Todos os dias", [0, 1, 2, 3, 4, 5, 6]],
  ["week", "Seg–Sex", [1, 2, 3, 4, 5]],
  ["mwf", "Seg / Qua / Sex", [1, 3, 5]],
  ["weekend", "Fim de semana", [0, 6]],
];
const AS_DEFAULT_BLOCKS = [
  {
    id: "as-estudo",
    kind: "estudo",
    name: "Estudo",
    time: "09:00",
    minutes: 60,
    days: "week",
    shortcut: "Foco Estudo",
    playlist: "",
    active: true,
  },
  {
    id: "as-aura",
    kind: "aura",
    name: "Aura Parfum",
    time: "14:00",
    minutes: 90,
    days: "week",
    shortcut: "Foco Aura",
    playlist: "",
    active: true,
  },
  {
    id: "as-treino",
    kind: "treino",
    name: "Treino",
    time: "18:00",
    minutes: 60,
    days: "all",
    shortcut: "",
    playlist: "",
    active: true,
  },
  {
    id: "as-leitura",
    kind: "leitura",
    name: "Leitura",
    time: "21:00",
    minutes: 30,
    days: "all",
    shortcut: "Foco Leitura",
    playlist: "",
    active: true,
  },
];
const AS_HEALTH_HABITS = [
  { name: "Tomar o remédio", time: "08:00" },
  { name: "Tomar creatina", time: "09:00" },
  { name: "Beber a meta de água", time: "15:00", target: "meta do dia" },
  { name: "Foco na alimentação planejada", time: "12:30" },
];

function asTimeMin(time) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time || "");
  return m ? Math.min(23, +m[1]) * 60 + Math.min(59, +m[2]) : null;
}
function asDaysList(key) {
  return (AS_DAYS.find((x) => x[0] === key) || AS_DAYS[0])[2];
}
// Só aceita links https (playlist) — nenhum outro esquema é aceito.
function asSafeUrl(u) {
  try {
    const url = new URL(String(u || "").trim());
    return url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}
// Link que abre o atalho do app Atalhos do iPhone e volta para o app ao terminar.
function asShortcutUrl(name, backUrl) {
  const n = String(name || "").trim();
  if (!n) return "";
  return (
    "shortcuts://x-callback-url/run-shortcut?name=" +
    encodeURIComponent(n) +
    (backUrl ? "&x-success=" + encodeURIComponent(backUrl) : "")
  );
}
// Primeiro passo de 2 minutos: a menor ação que tira o bloco do zero. Padrão por tipo; o bloco pode ter o seu.
const AS_FIRST_STEPS = {
  treino: "Calce o tênis e encha a garrafa de água",
  leitura: "Abra o livro na página marcada",
  estudo: "Abra a próxima aula do curso",
  aura: "Abra a tarefa-alvo e escreva a primeira linha",
  projeto: "Abra o projeto e escreva a primeira linha",
  sono: "Guarde o celular longe da cama e deite",
};
function asFirstStep(b) {
  const own = String((b && b.first) || "").trim();
  return own || AS_FIRST_STEPS[b && b.kind] || "";
}
function asCleanBlocks(list) {
  const kinds = AS_KINDS.map((k) => k[0]),
    out = [];
  for (const b of Array.isArray(list) ? list : []) {
    if (!b || typeof b !== "object") continue;
    const time = asTimeMin(b.time) == null ? "" : String(b.time).padStart(5, "0");
    if (!time) continue;
    out.push({
      id: String(b.id || "as" + out.length + Math.random().toString(36).slice(2, 6)).replace(/[^\w-]/g, ""),
      kind: kinds.includes(b.kind) ? b.kind : "outro",
      name:
        String(b.name || "Bloco")
          .trim()
          .slice(0, 40) || "Bloco",
      time,
      minutes: Math.min(480, Math.max(5, Math.round(Number(b.minutes)) || 30)),
      days: AS_DAYS.some((x) => x[0] === b.days) ? b.days : "all",
      shortcut: String(b.shortcut || "")
        .trim()
        .slice(0, 60),
      playlist: asSafeUrl(b.playlist),
      first: String(b.first || "")
        .trim()
        .slice(0, 80),
      reward: String(b.reward || "")
        .trim()
        .slice(0, 80),
      active: b.active !== false,
    });
  }
  return out;
}
function asBlocksOn(blocks, dow) {
  return blocks
    .filter((b) => b.active !== false && asDaysList(b.days).includes(dow))
    .sort((a, b) => asTimeMin(a.time) - asTimeMin(b.time));
}
// Situação de cada bloco de hoje: done | running | due (hora de começar) | missed (passou o horário sem começar) | upcoming.
function asPlan(blocks, dayLog, dow, nowMin, runningId) {
  return asBlocksOn(blocks, dow).map((b) => {
    const e = (dayLog && dayLog[b.id]) || {},
      moved = e.movedTo && asTimeMin(e.movedTo) !== null ? e.movedTo : null,
      start = asTimeMin(moved || b.time),
      end = start + b.minutes;
    let status = "upcoming";
    if (e.doneAt) status = "done";
    else if (e.skippedAt) status = "skipped";
    else if (runningId === b.id || e.startedAt) status = "running";
    else if (nowMin >= end) status = "missed";
    else if (nowMin >= start) status = "due";
    return {
      ...b,
      time: moved || b.time,
      moved: !!moved,
      status,
      startMin: start,
      endMin: end,
      lateMin: Math.max(0, nowMin - start),
    };
  });
}
// Próximo horário livre hoje (de 5 em 5 min, a partir de daqui a ~5 min) para remarcar um bloco; null se não couber no dia.
function asNextSlot(plan, nowMin, minutes) {
  let at = Math.ceil((nowMin + 5) / 5) * 5;
  for (let guard = 0; guard < 50; guard++) {
    const clash = plan.find(
      (b) =>
        (b.status === "upcoming" || b.status === "due" || b.status === "running") &&
        b.startMin < at + minutes &&
        b.endMin > at,
    );
    if (!clash) break;
    at = Math.ceil(clash.endMin / 5) * 5;
  }
  if (at + minutes > 23 * 60 + 55) return null;
  return String(Math.floor(at / 60)).padStart(2, "0") + ":" + String(at % 60).padStart(2, "0");
}
// Dias seguidos (antes de hoje, só os dias em que o bloco estava programado) sem concluir o bloco.
function asMissStreak(block, log, todayKey, limit = 14) {
  if (!block) return 0;
  const days = asDaysList(block.days);
  let n = 0;
  for (let i = 1; i <= limit; i++) {
    const k = asAddDays(todayKey, -i);
    if (!days.includes(new Date(k + "T12:00:00").getDay())) continue;
    const e = log && log[k] && log[k][block.id];
    if (e && e.doneAt) break;
    n++;
  }
  return n;
}
const AS_STUCK_DAYS = 3;
const AS_REASONS = [
  ["tempo", "Sem tempo", "Encurte o bloco para 15 minutos: melhor pouco do que nada."],
  ["cansaco", "Cansaço", "Se é cansaço, mude o bloco para um horário em que você tem mais energia."],
  ["vontade", "Sem vontade", "Comece só 2 minutos. O resto vem depois de começar."],
  ["imprevisto", "Imprevistos", "Imprevisto acontece: remarque o bloco em vez de pular."],
  ["horario", "Horário ruim", "Ajuste o horário do bloco em Configurações → Assistente."],
];
// Primeiro bloco de hoje que já travou (≥3 dias seguidos sem fazer) e sobre o qual ainda não perguntei hoje.
function asStuckBlock(a, plan, todayKey) {
  for (const b of plan) {
    if (b.status === "done" || b.status === "running") continue;
    const r = a.reasons && a.reasons[b.id];
    if (r && r.date === todayKey) continue;
    const days = asMissStreak(b, a.log, todayKey);
    if (days >= AS_STUCK_DAYS) return { block: b, days };
  }
  return null;
}
// Qual bloco mostrar agora: o que está rodando, senão o que já devia ter começado, senão o próximo.
function asPick(plan) {
  return (
    plan.find((b) => b.status === "running") ||
    plan.find((b) => b.status === "due") ||
    plan.find((b) => b.status === "missed") ||
    plan.find((b) => b.status === "upcoming") ||
    null
  );
}
function asAddDays(dateKey, n) {
  const d = new Date(dateKey + "T12:00:00");
  d.setDate(d.getDate() + n);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
// Dias seguidos (até hoje, sem contar hoje se ainda não feito) sem concluir nenhum bloco da Aura Parfum.
function asAuraGap(blocks, log, todayKey, limit = 30) {
  const ids = blocks.filter((b) => b.kind === "aura").map((b) => b.id);
  if (!ids.length) return { gap: 0, doneToday: false };
  const did = (k) => ids.some((id) => log && log[k] && log[k][id] && log[k][id].doneAt);
  const doneToday = did(todayKey);
  let gap = 0;
  for (let i = doneToday ? 0 : 1; i <= limit; i++) {
    if (did(asAddDays(todayKey, -i))) break;
    gap++;
  }
  return { gap: doneToday ? 0 : gap, doneToday };
}
function asDoneCount(log) {
  let n = 0;
  for (const day of Object.values(log || {})) for (const e of Object.values(day || {})) if (e && e.doneAt) n++;
  return n;
}
// Próxima entrega: a pendente de prazo mais próximo; sem prazo, a primeira da lista.
function asNextTask(tasks) {
  const pending = (Array.isArray(tasks) ? tasks : []).filter((t) => t && !t.done),
    dated = pending.filter((t) => t.due).sort((x, y) => (x.due < y.due ? -1 : x.due > y.due ? 1 : 0));
  return dated[0] || pending[0] || null;
}
// Prazo digitado: "28/12", "28/12/2026" ou "2026-12-28" → "AAAA-MM-DD" (vazio se inválido). Sem ano: neste ano, ou no próximo se já passou há muito.
function asParseDue(str, todayKey) {
  const s = String(str || "").trim();
  let y, m, d;
  let r = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (r) [y, m, d] = [+r[1], +r[2], +r[3]];
  else if ((r = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/.exec(s))) {
    [d, m] = [+r[1], +r[2]];
    y = r[3] ? (r[3].length === 2 ? 2000 + +r[3] : +r[3]) : +todayKey.slice(0, 4);
    if (
      !r[3] &&
      Date.parse(`${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}T12:00:00Z`) <
        Date.parse(todayKey + "T12:00:00Z") - 180 * 86400000
    )
      y++;
  } else return "";
  const key = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
    dt = new Date(key + "T12:00:00Z");
  return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === m && dt.getUTCDate() === d ? key : "";
}
const asShortDate = (key) => (key ? key.slice(8, 10) + "/" + key.slice(5, 7) : "");
// Uma tarefa por linha: "[x] texto | 28/12" ([x] = entregue; "| prazo" é opcional). O "feito" vem só da marca [x],
// porque a caixa de texto mostra as entregues com ela.
function asCleanTasks(text, existing = [], todayKey = "2000-01-01") {
  return String(text || "")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 30)
    .map((line, i) => {
      const done = /^\[x\]\s*/i.test(line),
        body = line.replace(/^\[x\]\s*/i, ""),
        cut = body.lastIndexOf("|"),
        tail = cut >= 0 ? body.slice(cut + 1) : "",
        due = cut >= 0 ? asParseDue(tail, todayKey) : "",
        label = (cut >= 0 && (due || !tail.trim()) ? body.slice(0, cut) : body).trim().slice(0, 100);
      if (!label) return null;
      const old = existing.find((x) => x.text === label);
      return {
        id: old ? old.id : "t" + i + Math.random().toString(36).slice(2, 6),
        text: label,
        done,
        ...(due ? { due } : {}),
        ...(done ? { doneAt: (old && old.doneAt) || todayKey } : {}),
      };
    })
    .filter(Boolean);
}
// Texto de uma tarefa para a caixa de edição (inverso de asCleanTasks).
function asTaskLine(t) {
  return (t.done ? "[x] " : "") + t.text + (t.due ? " | " + asShortDate(t.due) : "");
}
function asMondayOf(dateKey) {
  const d = new Date(dateKey + "T12:00:00Z"),
    dow = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}
// Semana da Aura Parfum: entregas feitas (doneAt na semana), meta, quanto já deveria estar entregue hoje e tarefas vencidas.
function asAuraWeek(tasks, todayKey, target) {
  const list = Array.isArray(tasks) ? tasks : [],
    goal = Math.min(14, Math.max(1, Math.round(Number(target)) || 3)),
    monday = asMondayOf(todayKey),
    delivered = list.filter((t) => t && t.done && t.doneAt && t.doneAt >= monday && t.doneAt <= todayKey).length,
    dow = Math.min(5, ((new Date(todayKey + "T12:00:00Z").getUTCDay() + 6) % 7) + 1),
    expected = Math.ceil((goal * dow) / 5),
    overdue = list.filter((t) => t && !t.done && t.due && t.due < todayKey);
  return { delivered, goal, expected, behind: delivered < expected && dow >= 2, overdue };
}
// Mensagem de cobrança do assistente.
// Cobrança dura: direta e sem rodeio, sempre sobre o comportamento (nunca xinga quem você é). Nível pelo atraso: 1 na hora, 2 a partir de 15 min, 3 a partir de 45 min.
function asTough(kind, name, time, late) {
  const n = Math.max(0, Math.round(late || 0)),
    i = n >= 45 ? 2 : n >= 15 ? 1 : 0,
    T = {
      treino: [
        `São ${time} e você ainda não foi treinar. Está esperando o quê?`,
        `Já são ${n} min de atraso e nada de treino. Vai continuar procrastinando isso também ou vai acordar pra vida?`,
        `${n} min e você segue sem treinar. Quantas vezes vai prometer e não cumprir? Levanta e vai agora.`,
      ],
      leitura: [
        "Hora da leitura. Hoje não dá prazer, mas um dia vai dar, e só dá se você fizer agora. Abre o livro.",
        `Você promete e não cumpre. A leitura continua parada há ${n} min. Vai continuar sendo assim?`,
        `${n} min de atraso na leitura. O prazer vem depois de fazer, não antes. Abre o livro agora, sem negociar.`,
      ],
      aura: [
        `Aura Parfum às ${time}. Você falou que ia construir isso. Abre agora.`,
        `${n} min de atraso na Aura Parfum. Você disse que era prioridade. Vai continuar enrolando?`,
        `${n} min e a Aura Parfum segue parada. Ninguém vai construir isso por você. Começa agora.`,
      ],
      projeto: [
        `Projeto principal às ${time}. É o único que importa agora. Abre e trabalha.`,
        `${n} min de atraso no projeto principal. Você escolheu terminar este. Vai abandonar de novo por outra ideia?`,
        `${n} min e o projeto principal segue parado. Ideia nova não é desculpa: volta pra ele agora.`,
      ],
      sono: [
        `Hora de dormir (${time}). Guarda o celular e deita agora. Dormir bem sustenta todo o resto.`,
        `${n} min depois da hora de dormir. Cada minuto acordado agora custa o treino de amanhã. Deita.`,
        `${n} min de atraso para dormir. Para de negociar com o sono e vai agora.`,
      ],
      estudo: [
        `Estudo às ${time}. Você marcou, então começa agora.`,
        `${n} min de atraso no estudo. Vai continuar adiando o que você mesmo decidiu fazer?`,
        `${n} min e o estudo segue parado. Para de negociar com você mesmo e abre o material.`,
      ],
    },
    D = [
      `${name} às ${time}. Você combinou isso consigo mesmo. Começa agora.`,
      `${n} min de atraso em ${name}. Vai continuar prometendo e não cumprindo?`,
      `${n} min e ${name} segue parado. Para de negociar e faz.`,
    ];
  return (T[kind] || D)[i];
}
function asNag(b, auraGap, tough = false) {
  if (!b) return "";
  if (b.status === "running") return "Em andamento. Mantenha o foco.";
  if (tough && (b.status === "due" || b.status === "missed"))
    return asTough(b.kind, b.name, b.time, b.status === "missed" ? Math.max(b.lateMin, 45) : b.lateMin);
  if (b.status === "due") {
    if (b.kind === "aura")
      return b.lateMin > 10
        ? `Aura Parfum está esperando há ${b.lateMin} min. Comece agora.`
        : "Hora da Aura Parfum. Comece agora.";
    return b.lateMin > 10
      ? `Você está ${b.lateMin} min atrasado. Comece agora, mesmo pelo mínimo.`
      : "Está na hora. Comece agora.";
  }
  if (b.status === "missed")
    return b.kind === "aura"
      ? "O bloco da Aura Parfum passou. Ainda dá tempo de uma versão curta."
      : "Esse bloco passou. Faça 10 minutos agora ou reagende.";
  return auraGap >= 1 && b.kind === "aura" ? `Aura Parfum está parada há ${auraGap} dia(s). Não deixe pra depois.` : "";
}

// Ações propostas pelo Mentor no fim da resposta: [[acao:tipo:id]]. Só tipos conhecidos; o app confere os ids antes de mostrar.
const AS_ACTIONS = ["iniciar_bloco", "concluir_bloco", "abrir_treino", "marcar_habito"];
function asParseActions(text) {
  const actions = [],
    clean = String(text || "")
      .replace(/\[\[acao:([a-z_]+)(?::([\w-]{1,60}))?\]\]/g, (_, type, id) => {
        if (AS_ACTIONS.includes(type) && !actions.some((a) => a.type === type && a.id === (id || "")))
          actions.push({ type, id: id || "" });
        return "";
      })
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  return { text: clean, actions: actions.slice(0, 3) };
}
// Resumo curto do dia para o briefing: "Estudo 09:00 · Aura Parfum 14:00 · Treino 18:00".
function asAgendaLine(plan) {
  return plan.map((b) => `${b.name} ${b.time}`).join(" · ");
}
// Primeiro bloco de amanhã e alvo da Aura (para o fechamento da noite).
function asTomorrow(blocks, tasks, dateKey) {
  const dow = new Date(asAddDays(dateKey, 1) + "T12:00:00").getDay(),
    list = asBlocksOn(blocks, dow),
    task = asNextTask(tasks);
  return { count: list.length, first: list[0] || null, auraTask: task ? task.text : "" };
}

// Modo invertido (turno da noite): desloca todos os horários em 12 h; ligar de novo desfaz.
const AS_SHIFT_HOURS = 12;
function asShiftTime(time, hours) {
  const m = asTimeMin(time);
  if (m == null) return time;
  const t = (((m + hours * 60) % 1440) + 1440) % 1440;
  return String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0");
}
// Desloca horários dos blocos, dos hábitos com horário e dos avisos do dia (padrões 08:00/14:00/21:00). Não mexe nos dias da semana.
function asShiftAll(d, hours) {
  const a = d.assistant || {};
  for (const b of a.blocks || []) b.time = asShiftTime(b.time, hours);
  for (const h of d.habits || []) if (h.time) h.time = asShiftTime(h.time, hours);
  const defaults = { plan: "08:00", idle: "14:00", close: "21:00" };
  d.nudgePrefs = d.nudgePrefs && typeof d.nudgePrefs === "object" ? d.nudgePrefs : {};
  for (const k of Object.keys(defaults)) {
    const cur = d.nudgePrefs[k] && typeof d.nudgePrefs[k] === "object" ? d.nudgePrefs[k] : {};
    d.nudgePrefs[k] = {
      on: typeof cur.on === "boolean" ? cur.on : true,
      time: asShiftTime(asTimeMin(cur.time) == null ? defaults[k] : cur.time, hours),
    };
  }
}

// ---- Voz: "iniciar estudo", "terminei", "marcar remédio", "bebi 500 ml de água", ou qualquer pergunta para o Mentor ----
const asNorm = (s) =>
  String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
// Item cujo nome combina com o que foi dito (um contém o outro, ou compartilham uma palavra de 4+ letras).
function asMatchName(said, items) {
  const t = asNorm(said);
  if (!t) return null;
  const words = t.split(" ").filter((w) => w.length >= 4);
  let best = null;
  for (const it of items) {
    const n = asNorm(it.name);
    if (!n) continue;
    const score =
      n === t ? 3 : n.includes(t) || t.includes(n) ? 2 : words.some((w) => n.split(" ").includes(w)) ? 1 : 0;
    if (score && (!best || score > best.score)) best = { it, score };
  }
  return best ? best.it : null;
}
// ctx = { blocks: [{id,name}], habits: [{id,name}], currentId } → { type, id?, ml?, text? }
function asParseVoice(said, ctx) {
  const t = asNorm(said);
  if (!t) return { type: "none" };
  if (/\bagua\b/.test(t) && /\b(bebi|tomei|beber|tomar|mais|registrar|agua)\b/.test(t)) {
    const n = /(\d{2,4})\s*(ml|mililitros)?/.exec(t),
      litros = /(\d+(?:[.,]\d+)?)\s*(l|litro|litros)\b/.exec(said.toLowerCase());
    let ml = n ? +n[1] : /\bgarrafa\b/.test(t) ? 500 : /\blitro\b/.test(t) ? 1000 : 250;
    if (litros) ml = Math.round(parseFloat(litros[1].replace(",", ".")) * 1000);
    return { type: "agua", ml: Math.min(5000, Math.max(50, ml)) };
  }
  let m = /^(iniciar|inicia|comecar|comeco|vou comecar|foco|bora)\b\s*(.*)$/.exec(t);
  if (m) {
    const b = m[2] ? asMatchName(m[2], ctx.blocks) : ctx.blocks.find((x) => x.id === ctx.currentId);
    return b ? { type: "iniciar_bloco", id: b.id, name: b.name } : { type: "none" };
  }
  m = /^(terminei|concluir|conclui|acabei|finalizei|fim)\b\s*(.*)$/.exec(t);
  if (m) {
    const b = m[2] ? asMatchName(m[2], ctx.blocks) : ctx.blocks.find((x) => x.id === ctx.currentId);
    return b ? { type: "concluir_bloco", id: b.id, name: b.name } : { type: "none" };
  }
  m = /^(marcar|marca|fiz|completei|cumpri|feito)\b\s*(.*)$/.exec(t);
  if (m) {
    const h = asMatchName(m[2], ctx.habits);
    return h ? { type: "marcar_habito", id: String(h.id), name: h.name } : { type: "none" };
  }
  return { type: "mentor", text: String(said).trim() };
}

/* ---------- Parte 2: tela ---------- */
const AS_AWAY_MS = 2 * 60000;
const AS_TIMER_KEY = "nexumBlockTimer";
function asState() {
  if (!data.assistant || typeof data.assistant !== "object" || Array.isArray(data.assistant)) data.assistant = {};
  const a = data.assistant;
  if (!Array.isArray(a.blocks)) a.blocks = AS_DEFAULT_BLOCKS.map((b) => ({ ...b }));
  if (!a.aura || !Array.isArray(a.aura.tasks)) a.aura = { tasks: [] };
  if (!a.log || typeof a.log !== "object") a.log = {};
  return a;
}
function asReadTimer() {
  try {
    const t = JSON.parse(localStorage.getItem(AS_TIMER_KEY) || "null");
    return t && t.blockId && Number.isFinite(t.endAt) ? t : null;
  } catch {
    return null;
  }
}
function asWriteTimer(t) {
  try {
    if (t) localStorage.setItem(AS_TIMER_KEY, JSON.stringify(t));
    else localStorage.removeItem(AS_TIMER_KEY);
  } catch {}
}
const asClock = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
};
function asNowMin() {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}
function asCurrent() {
  const a = asState(),
    t = asReadTimer(),
    key = today(),
    run = t && t.date === key ? t.blockId : null,
    plan = asPlan(a.blocks, a.log[key], new Date().getDay(), asNowMin(), run);
  return { a, plan, pick: asPick(plan), timer: t && t.date === key ? t : null };
}

window.asStart = (id) => {
  const a = asState(),
    b = a.blocks.find((x) => x.id === id);
  if (!b) return;
  const key = today();
  a.log[key] = a.log[key] || {};
  a.log[key][id] = { ...(a.log[key][id] || {}), startedAt: Date.now() };
  asWriteTimer({ blockId: id, date: key, endAt: Date.now() + b.minutes * 60000, minutes: b.minutes, name: b.name });
  save();
  if (b.kind === "treino") {
    showPage("training");
    if (b.playlist) window.open(b.playlist, "_blank", "noopener");
  }
  asRender();
  // Por último: abre o atalho do iPhone (liga o Modo Foco) e volta para o app ao terminar.
  const url = asShortcutUrl(b.shortcut, location.href.split("#")[0]);
  if (url) setTimeout(() => (location.href = url), 150);
};
window.asPlaylist = (id) => {
  const b = asState().blocks.find((x) => x.id === id);
  if (b && b.playlist) window.open(b.playlist, "_blank", "noopener");
};
window.asFinish = async (id) => {
  const a = asState(),
    b = a.blocks.find((x) => x.id === id);
  if (!b) return;
  if (b.kind === "aura") {
    const task = asNextTask(a.aura.tasks);
    if (task && (await askConfirm(`Você entregou «${task.text}»?`, { ok: "Sim, entreguei", cancel: "Ainda não" })))
      Object.assign(task, { done: true, doneAt: today() });
  }
  const key = today(),
    leaves = (a.log[key] && a.log[key][id] && a.log[key][id].leaves) || 0;
  a.log[key] = a.log[key] || {};
  a.log[key][id] = { ...(a.log[key][id] || {}), doneAt: Date.now() };
  asWriteTimer(null);
  save();
  toast(`${b.name} concluído. +${GM_XP.block} XP`, "ok");
  if (b.reward) setTimeout(() => toast(`🎁 Recompensa liberada: ${b.reward}`, "ok"), 1800);
  if (leaves) setTimeout(() => toast(`Você saiu do foco ${leaves} vez(es) neste bloco.`), 3600);
  asRender();
};

// Volta pro foco: se você sai do app durante um bloco em andamento e demora para voltar, o app avisa e conta a saída.
let asHiddenAt = 0;
document.addEventListener("visibilitychange", () => {
  if (typeof data === "undefined") return;
  if (document.visibilityState === "hidden") {
    asHiddenAt = Date.now();
    return;
  }
  const away = asHiddenAt ? Date.now() - asHiddenAt : 0;
  asHiddenAt = 0;
  const t = asReadTimer();
  if (!t || t.date !== today() || Date.now() >= t.endAt || away < AS_AWAY_MS) return;
  const a = asState(),
    e = (a.log[t.date] = a.log[t.date] || {});
  e[t.blockId] = { ...(e[t.blockId] || {}), leaves: ((e[t.blockId] && e[t.blockId].leaves) || 0) + 1 };
  save();
  toast(`Você ficou ${Math.round(away / 60000)} min fora do bloco «${t.name}». Volte pro foco agora.`);
});
window.asMove = (id) => {
  const { a, plan } = asCurrent(),
    b = plan.find((x) => x.id === id);
  if (!b) return;
  const slot = asNextSlot(
    plan.filter((x) => x.id !== id),
    asNowMin(),
    b.minutes,
  );
  if (!slot) return toast("Não cabe mais hoje. Pule o bloco e recomece amanhã.");
  const key = today();
  a.log[key] = a.log[key] || {};
  a.log[key][id] = { ...(a.log[key][id] || {}), movedTo: slot };
  save();
  asRender();
  toast(`${b.name} remarcado para ${slot}.`, "ok");
};
window.asSkip = (id) => {
  const a = asState(),
    b = a.blocks.find((x) => x.id === id),
    key = today();
  if (!b) return;
  a.log[key] = a.log[key] || {};
  a.log[key][id] = { ...(a.log[key][id] || {}), skippedAt: Date.now() };
  asWriteTimer(null);
  save();
  asRender();
  toast(`${b.name} pulado hoje. Sem culpa, mas amanhã conta.`);
};
window.asWhy = (id, code) => {
  const a = asState(),
    r = AS_REASONS.find((x) => x[0] === code);
  if (!r || !a.blocks.some((b) => b.id === id)) return;
  a.reasons = a.reasons && typeof a.reasons === "object" ? a.reasons : {};
  a.reasons[id] = { date: today(), reason: code };
  save();
  asRender();
  toast(r[2], "ok");
};
window.asCancel = (id) => {
  const a = asState(),
    key = today();
  if (a.log[key] && a.log[key][id] && !a.log[key][id].doneAt) delete a.log[key][id];
  asWriteTimer(null);
  save();
  asRender();
};

// Reações ao que o usuário faz: bloco perdido hoje (remarcar/pular) e bloco que travou há vários dias (perguntar o motivo).
function asReactHtml(a, plan) {
  let html = "";
  const missed = plan.find((b) => b.status === "missed");
  if (missed) {
    const slot = asNextSlot(
      plan.filter((x) => x.id !== missed.id),
      asNowMin(),
      missed.minutes,
    );
    html +=
      `<div class="as-react"><b>Você não começou «${esc(missed.name)}» (${esc(missed.time)}).</b><span>O que fazemos?</span><div class="as-actions">` +
      (slot
        ? `<button class="primary small" data-on-click="asMove('${missed.id}')">Remarcar às ${slot}</button>`
        : "") +
      `<button class="small" data-on-click="asSkip('${missed.id}')">Pular hoje</button></div></div>`;
  }
  const stuck = asStuckBlock(a, plan, today());
  if (stuck)
    html +=
      `<div class="as-react"><b>«${esc(stuck.block.name)}» travou: ${stuck.days} dias sem fazer.</b><span>O que está atrapalhando?</span><div class="as-actions as-chips">` +
      AS_REASONS.map(
        (r) => `<button class="small" data-on-click="asWhy('${stuck.block.id}','${r[0]}')">${esc(r[1])}</button>`,
      ).join("") +
      "</div></div>";
  return html;
}

function asRenderCore() {
  const box = document.getElementById("todayAssistant");
  if (!box || typeof data === "undefined") return;
  const { a, plan, pick, timer } = asCurrent(),
    aura = asAuraGap(a.blocks, a.log, today()),
    auraBlock = plan.find((b) => b.kind === "aura");
  if (!pick) {
    box.innerHTML = plan.length
      ? '<div class="as-card done"><span class="as-eyebrow">ASSISTENTE</span><strong>Blocos de hoje concluídos ✔</strong></div>'
      : '<div class="as-card"><span class="as-eyebrow">ASSISTENTE</span><strong>Nenhum bloco programado hoje.</strong><small>Configure sua rotina em Configurações → Assistente.</small></div>';
    box.innerHTML += asReactHtml(a, plan) + asAgendaHtml(a, plan);
    return;
  }
  const label = AS_KINDS.find((k) => k[0] === pick.kind)?.[1] || "Bloco",
    nag = asNag(pick, aura.gap, a.tough !== false),
    task = pick.kind === "aura" ? asNextTask(a.aura.tasks) : null,
    until = pick.status === "upcoming" ? pick.startMin - asNowMin() : 0,
    when =
      pick.status === "upcoming"
        ? `começa às ${esc(pick.time)} · em ${until >= 60 ? Math.floor(until / 60) + " h " + (until % 60) + " min" : until + " min"}`
        : `${esc(pick.time)} · ${pick.minutes} min`;
  let buttons = "";
  if (pick.status === "running")
    buttons = `<button class="primary" data-on-click="asFinish('${pick.id}')">Concluir bloco</button><button data-on-click="asCancel('${pick.id}')">Cancelar</button>`;
  else {
    buttons = `<button class="primary" data-on-click="asStart('${pick.id}')">${pick.kind === "treino" ? "Iniciar treino" : "Iniciar foco"}</button>`;
    if (pick.playlist) buttons += `<button data-on-click="asPlaylist('${pick.id}')">🎵 Playlist</button>`;
  }
  const clock =
    pick.status === "running" && timer
      ? `<span class="as-clock" id="asClock">${asClock(timer.endAt - Date.now())}</span>`
      : "";
  const warn =
    auraBlock &&
    pick.id !== auraBlock.id &&
    auraBlock.status !== "done" &&
    (auraBlock.status === "due" || auraBlock.status === "missed" || aura.gap >= 2)
      ? `<div class="as-warn">Aura Parfum ${aura.gap >= 1 ? "parada há " + aura.gap + " dia(s)" : "ainda não foi tocada hoje"}. Não deixe pra depois.</div>`
      : "";
  box.innerHTML =
    `<div class="as-card ${esc(pick.status)}"><div class="as-head"><span class="as-eyebrow">ASSISTENTE · ${esc(label.toUpperCase())}</span>${clock}</div>` +
    `<strong class="as-title">${esc(pick.name)}</strong><small class="as-when">${when}</small>` +
    (task
      ? `<div class="as-task">Próxima entrega: <b>${esc(task.text)}</b>${task.due ? ` · prazo ${esc(asShortDate(task.due))}${task.due < today() ? " (atrasada)" : ""}` : ""}</div>`
      : "") +
    (nag ? `<p class="as-nag">${esc(nag)}</p>` : "") +
    (asFirstStep(pick) && pick.status !== "running"
      ? `<div class="as-first">👟 Primeiro passo (2 min): <b>${esc(asFirstStep(pick))}</b></div>`
      : "") +
    (pick.reward && pick.status !== "done"
      ? `<div class="as-reward">🎁 Depois do bloco: ${esc(pick.reward)}</div>`
      : "") +
    `<div class="as-actions">${buttons}</div>${warn}</div>` +
    asReactHtml(a, plan) +
    asAgendaHtml(a, plan);
}
function asRender() {
  asRenderCore();
  const box = document.getElementById("todayAssistant");
  if (!box || typeof data === "undefined") return;
  const on = !!asState().inverted;
  const speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  box.insertAdjacentHTML(
    "beforeend",
    (speech
      ? `<button type="button" class="as-voice" id="asVoiceBtn" data-on-click="asVoice()">🎤 Falar com o assistente</button>`
      : "") +
      (asSayOpen
        ? `<form class="as-say" data-on-submit="asSay(event)"><input id="asSayInput" name="said" maxlength="300" autocomplete="off" placeholder="Ex.: iniciar estudo · bebi 500 ml · terminei" value="${esc(asSayText)}"><button type="submit" class="primary small">Enviar</button></form>`
        : `<button type="button" class="as-voice" data-on-click="asOpenSay()">⌨ Digitar um comando</button>`) +
      `<button type="button" class="as-invert${on ? " on" : ""}" data-on-click="asToggleInvert()" aria-pressed="${on}">${on ? "☀ Voltar ao dia normal" : "🌙 Inverter o dia (turno da noite)"}</button>`,
  );
}
function asRunSaid(said) {
  const a = asState(),
    cur = asCurrent(),
    cmd = asParseVoice(said, {
      blocks: a.blocks,
      habits: data.habits,
      currentId: cur.pick ? cur.pick.id : "",
    });
  if (cmd.type === "agua") {
    addWater(cmd.ml);
    toast(`Entendi: “${said}” → +${cmd.ml} ml de água.`, "ok");
  } else if (cmd.type === "iniciar_bloco") {
    toast(`Entendi: iniciar ${cmd.name}.`, "ok");
    asStart(cmd.id);
  } else if (cmd.type === "concluir_bloco") {
    toast(`Entendi: concluir ${cmd.name}.`, "ok");
    asFinish(cmd.id);
  } else if (cmd.type === "marcar_habito") {
    toast(`Entendi: marcar ${cmd.name}.`, "ok");
    toggleHabit(cmd.id, true);
  } else if (cmd.type === "mentor") {
    showPage("mentor");
    document.getElementById("mentorInput").value = cmd.text;
    document.getElementById("mentorForm").requestSubmit();
  } else
    toast(`Não entendi “${said}”. Tente: “iniciar estudo”, “terminei”, “marcar remédio” ou “bebi 500 ml de água”.`);
}
let asListening = null;
let asSayOpen = false,
  asSayText = "";
function asOpenSay() {
  asSayOpen = true;
  asRender();
  const i = document.getElementById("asSayInput");
  if (i) i.focus();
}
window.asOpenSay = asOpenSay;
window.asSay = (ev) => {
  ev.preventDefault();
  const v = String(new FormData(ev.target).get("said") || "").trim();
  if (!v) return;
  asSayText = "";
  asSayOpen = false;
  asRender();
  asRunSaid(v);
};
window.asVoice = () => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition,
    btn = document.getElementById("asVoiceBtn");
  if (!SR) return toast("Seu navegador não tem reconhecimento de voz.");
  if (asListening) {
    asListening.stop();
    return;
  }
  const rec = new SR();
  rec.lang = "pt-BR";
  rec.interimResults = false;
  rec.maxAlternatives = 1;
  asListening = rec;
  if (btn) btn.textContent = "🎙 Ouvindo… toque para parar";
  rec.onresult = (e) => asRunSaid(e.results[0][0].transcript);
  rec.onerror = (e) => {
    const denied = e.error === "not-allowed" || e.error === "service-not-allowed";
    if (e.error !== "no-speech") asOpenSay();
    toast(
      denied
        ? "O microfone foi bloqueado. No iPhone, o ditado costuma funcionar só abrindo o app pelo Safari (não pelo ícone da tela de início) e permitindo o microfone."
        : e.error === "no-speech"
          ? "Não ouvi nada. Toque e fale logo em seguida."
          : "A voz falhou neste aparelho (" + e.error + "). Digite ou use o microfone do teclado.",
    );
  };
  rec.onend = () => {
    asListening = null;
    const b = document.getElementById("asVoiceBtn");
    if (b) b.textContent = "🎤 Falar com o assistente";
  };
  try {
    rec.start();
  } catch {
    asListening = null;
  }
};
window.asToggleInvert = async () => {
  const a = asState(),
    on = !!a.inverted;
  const ok = await askConfirm(
    on
      ? "Voltar ao dia normal? Os horários dos blocos, hábitos e avisos voltam 12 horas."
      : "Inverter o dia? Os horários dos blocos, hábitos e avisos serão deslocados em 12 horas (ex.: 09:00 vira 21:00). Dá para desfazer neste mesmo botão.",
    { ok: on ? "Voltar ao normal" : "Inverter" },
  );
  if (!ok) return;
  asShiftAll(data, on ? -AS_SHIFT_HOURS : AS_SHIFT_HOURS);
  a.inverted = !on;
  asWriteTimer(null);
  save();
  renderAll();
  asRender();
  asSettingsRender();
  toast(a.inverted ? "Dia invertido: horários deslocados em 12 h." : "Dia normal restaurado.", "ok");
};

// Briefing do dia (lista dos blocos com situação) e, à noite ou com tudo feito, a prévia de amanhã.
function asAgendaHtml(a, plan) {
  if (!plan.length) return "";
  const icon = { done: "✔", running: "▶", due: "●", missed: "✕", skipped: "–", upcoming: "○" },
    rows = plan
      .map(
        (b) =>
          `<li class="as-ag ${esc(b.status)}"><b aria-hidden="true">${icon[b.status] || "○"}</b><span>${esc(b.time)}</span>${esc(b.name)}</li>`,
      )
      .join("");
  let tomorrow = "";
  if (new Date().getHours() >= 20 || plan.every((b) => b.status === "done")) {
    const t = asTomorrow(a.blocks, a.aura.tasks, today());
    tomorrow = t.count
      ? `<p class="as-tom">Amanhã: <b>${esc(t.first.name)}</b> às ${esc(t.first.time)}${t.auraTask ? " · alvo da Aura: " + esc(t.auraTask) : ""}</p>`
      : '<p class="as-tom">Amanhã não há blocos programados.</p>';
  }
  let week = "";
  if (a.blocks.some((b) => b.kind === "aura")) {
    const w = asAuraWeek(a.aura.tasks, today(), a.aura.weekTarget);
    week =
      `<p class="as-week${w.behind || w.overdue.length ? " warn" : ""}">Aura Parfum · semana: <b>${w.delivered} de ${w.goal}</b> entregas` +
      (w.behind ? ` · atrasada (já deveria ter ${w.expected})` : "") +
      (w.overdue.length ? ` · ${w.overdue.length} tarefa(s) vencida(s): ${esc(w.overdue[0].text)}` : "") +
      "</p>";
  }
  return `<div class="as-agenda"><span class="as-eyebrow">AGENDA DE HOJE</span><ul>${rows}</ul>${week}${tomorrow}</div>`;
}

// Mentor: texto da resposta + botões das ações propostas (só ids que existem nos seus dados).
function asMentorHtml(content) {
  const p = asParseActions(content),
    a = asState(),
    btns = [];
  for (const act of p.actions) {
    if (act.type === "iniciar_bloco" || act.type === "concluir_bloco") {
      const b = a.blocks.find((x) => x.id === act.id);
      if (b) btns.push([act, (act.type === "iniciar_bloco" ? "▶ Iniciar " : "✔ Concluir ") + b.name]);
    } else if (act.type === "marcar_habito") {
      const h = data.habits.find((x) => String(x.id) === act.id);
      if (h) btns.push([act, "✓ Marcar " + h.name]);
    } else if (act.type === "abrir_treino") btns.push([act, "🏋 Abrir treinos"]);
  }
  return (
    esc(p.text) +
    (btns.length
      ? `<div class="as-actions mentor-actions">${btns.map(([act, label]) => `<button type="button" class="primary small" data-on-click="mentorAct('${act.type}','${esc(act.id)}')">${esc(label)}</button>`).join("")}</div>`
      : "")
  );
}
window.mentorAct = (type, id) => {
  if (type === "iniciar_bloco") asStart(id);
  else if (type === "concluir_bloco") asFinish(id);
  else if (type === "abrir_treino") showPage("training");
  else if (type === "marcar_habito" && data.habits.some((h) => String(h.id) === id)) {
    toggleHabit(id, true);
    toast("Hábito marcado como concluído.", "ok");
  }
};

// Cobrança: quando o horário de um bloco chega com o app aberto, avisa uma vez.
function asTick() {
  const t = asReadTimer(),
    el = document.getElementById("asClock");
  if (t && el) {
    const left = t.endAt - Date.now();
    el.textContent = asClock(left);
    if (left <= 0 && !t.notified) {
      asWriteTimer({ ...t, notified: true });
      try {
        playRestBeep();
      } catch {}
      toast(`Tempo do bloco «${t.name}» acabou. Concluiu?`, "ok");
    }
  }
  if (document.visibilityState !== "visible") return;
  const { plan } = asCurrent(),
    due = plan.find((b) => b.status === "due");
  if (due) {
    const k = "asNag-" + today() + "-" + due.id;
    if (!sessionStorage.getItem(k)) {
      sessionStorage.setItem(k, "1");
      toast(asNag(due, 0, asState().tough !== false), "ok");
    }
  }
}
let asLastMin = -1;
setInterval(() => {
  if (typeof data === "undefined" || !document.getElementById("todayAssistant")) return;
  asTick();
  const m = asNowMin();
  if (m !== asLastMin) {
    asLastMin = m;
    const inp = document.getElementById("asSayInput");
    if (inp && document.activeElement === inp) return;
    asRender();
  }
}, 1000);

/* ---------- Configurações ---------- */
function asSettingsRender() {
  const box = document.getElementById("asSettings");
  if (!box || typeof data === "undefined") return;
  const a = asState();
  box.innerHTML =
    a.blocks
      .map(
        (b, i) =>
          `<div class="as-edit" data-i="${i}"><div class="as-edit-row"><input data-f="name" value="${esc(b.name)}" aria-label="Nome" maxlength="40"><input data-f="time" type="time" value="${esc(b.time)}" aria-label="Horário"><input data-f="minutes" type="number" min="5" max="480" value="${b.minutes}" aria-label="Minutos"></div>` +
          `<div class="as-edit-row"><select data-f="kind" aria-label="Tipo">${AS_KINDS.map((k) => `<option value="${k[0]}"${k[0] === b.kind ? " selected" : ""}>${k[1]}</option>`).join("")}</select><select data-f="days" aria-label="Dias">${AS_DAYS.map((d) => `<option value="${d[0]}"${d[0] === b.days ? " selected" : ""}>${d[1]}</option>`).join("")}</select></div>` +
          `<input data-f="shortcut" value="${esc(b.shortcut)}" placeholder="Nome do atalho do iPhone (ex.: Foco Leitura)" aria-label="Atalho do iPhone" maxlength="60">` +
          `<input data-f="first" value="${esc(b.first || "")}" placeholder="Primeiro passo de 2 min (padrão: ${esc(AS_FIRST_STEPS[b.kind] || "—")})" aria-label="Primeiro passo" maxlength="80">` +
          `<input data-f="reward" value="${esc(b.reward || "")}" placeholder="Recompensa depois do bloco (ex.: um episódio)" aria-label="Recompensa" maxlength="80">` +
          `<input data-f="playlist" value="${esc(b.playlist)}" placeholder="Link da playlist (YouTube Music, https://...)" aria-label="Playlist" inputmode="url">` +
          `<div class="as-edit-row"><label class="as-check"><input type="checkbox" data-f="active"${b.active !== false ? " checked" : ""}> Ativo</label><button type="button" class="small danger" data-as-del="${i}">Remover</button></div></div>`,
      )
      .join("") +
    `<div class="as-edit-row"><button type="button" id="asAdd" class="small">+ Novo bloco</button></div>` +
    `<label class="as-check"><input type="checkbox" id="asTough"${a.tough !== false ? " checked" : ""}> Cobrança dura: avisos diretos que ficam mais pesados a cada atraso</label>` +
    `<label class="as-check"><input type="checkbox" id="asPush"${a.push !== false ? " checked" : ""}> Avisar por push no horário dos blocos (e 15 min depois, se eu não começar)</label>` +
    `<label class="meta" for="asAuraTasks">Aura Parfum — tarefas, uma por linha. Prazo opcional depois de “|” (ex.: Fechar frascos | 28/12). Marque entregues com [x] no início. A primeira pendente vira o alvo do bloco</label>` +
    `<textarea id="asAuraTasks" rows="5" placeholder="Ex.: Fechar fornecedor de frascos">${esc(a.aura.tasks.map(asTaskLine).join("\n"))}</textarea>` +
    `<label class="meta" for="asAuraTarget">Meta da semana (entregas da Aura Parfum)</label><input id="asAuraTarget" type="number" min="1" max="14" value="${Number(a.aura.weekTarget) || 3}">` +
    `<div class="as-edit-row"><button type="button" class="primary" id="asSave">Salvar assistente</button><button type="button" id="asHealth">Criar lembretes de saúde</button></div><p class="meta" id="asStatus" role="status"></p>`;
}
function asReadEditors() {
  const box = document.getElementById("asSettings");
  return [...box.querySelectorAll(".as-edit")].map((row) => {
    const get = (f) => row.querySelector(`[data-f="${f}"]`);
    return {
      id: asState().blocks[+row.dataset.i]?.id,
      name: get("name").value,
      time: get("time").value,
      minutes: get("minutes").value,
      kind: get("kind").value,
      days: get("days").value,
      shortcut: get("shortcut").value,
      playlist: get("playlist").value,
      first: get("first").value,
      reward: get("reward").value,
      active: get("active").checked,
    };
  });
}
document.addEventListener("click", (e) => {
  const box = document.getElementById("asSettings");
  if (!box || !box.contains(e.target)) return;
  const status = (m) => (document.getElementById("asStatus").textContent = m);
  const a = asState();
  const del = e.target.closest("[data-as-del]");
  if (del) {
    const rows = asReadEditors();
    rows.splice(+del.dataset.asDel, 1);
    a.blocks = asCleanBlocks(rows);
    asSettingsRender();
  } else if (e.target.id === "asAdd") {
    a.blocks = asCleanBlocks(
      asReadEditors().concat([
        { name: "Novo bloco", time: "10:00", minutes: 30, kind: "outro", days: "all", active: true },
      ]),
    );
    asSettingsRender();
  } else if (e.target.id === "asSave") {
    const raw = asReadEditors(),
      clean = asCleanBlocks(raw);
    if (clean.length < raw.length) return status("Confira os horários: algum bloco está sem hora válida.");
    if (raw.some((r) => r.playlist.trim() && !asSafeUrl(r.playlist)))
      return status("A playlist precisa ser um link https://");
    a.blocks = clean;
    a.push = document.getElementById("asPush").checked;
    a.tough = document.getElementById("asTough").checked;
    a.aura.tasks = asCleanTasks(document.getElementById("asAuraTasks").value, a.aura.tasks, today());
    a.aura.weekTarget = Math.min(
      14,
      Math.max(1, Math.round(Number(document.getElementById("asAuraTarget").value)) || 3),
    );
    save();
    status("Assistente salvo.");
    asRender();
  } else if (e.target.id === "asHealth") {
    let added = 0;
    for (const h of AS_HEALTH_HABITS) {
      if (data.habits.some((x) => x.name === h.name)) continue;
      data.habits.push({
        id: uid(),
        name: h.name,
        category: "Saúde",
        frequency: "daily",
        days: [],
        time: h.time,
        target: h.target || "",
        minimal: "",
        active: true,
        createdAt: today(),
      });
      added++;
    }
    save();
    status(
      added
        ? `${added} lembrete(s) criado(s) em Hábitos, com horário. Ajuste os horários lá.`
        : "Os lembretes de saúde já existem em Hábitos.",
    );
  }
});
asSettingsRender();
asRender();
