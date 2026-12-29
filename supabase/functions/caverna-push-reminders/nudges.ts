import { offModules } from "./modules.ts";
// Avisos do dia (plano da manhã, dia parado, fechamento): lógica pura, sem rede nem banco.
// Testada em tests/nudges.test.mjs. O app grava as preferências em payload.nudgePrefs.

export type NudgeKind = "plan" | "idle" | "close";
export type NudgePrefs = Record<NudgeKind, { on: boolean; time: string }>;
export type Now = { date: string; time: string; weekday: number };
export type Nudge = { kind: string; title: string; body: string };

export const DEFAULT_PREFS: NudgePrefs = {
  plan: { on: true, time: "08:00" },
  idle: { on: true, time: "14:00" },
  close: { on: true, time: "21:00" },
};
// Tolerância para o Cron perder um minuto: o aviso vale por até 45 min depois do horário.
export const WINDOW_MIN = 45;

const KINDS: NudgeKind[] = ["plan", "idle", "close"];

export function minutes(time: unknown): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(String(time ?? ""));
  if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2]);
  return h < 24 && mi < 60 ? h * 60 + mi : null;
}

// Preferências com padrões seguros: valores inválidos voltam ao padrão.
export function nudgePrefs(payload: any): NudgePrefs {
  const raw = payload?.nudgePrefs && typeof payload.nudgePrefs === "object" ? payload.nudgePrefs : {};
  const out = {} as NudgePrefs;
  for (const k of KINDS) {
    const r = raw[k] && typeof raw[k] === "object" ? raw[k] : {};
    out[k] = {
      on: typeof r.on === "boolean" ? r.on : DEFAULT_PREFS[k].on,
      time: minutes(r.time) !== null ? String(r.time) : DEFAULT_PREFS[k].time,
    };
  }
  return out;
}

function isScheduled(habit: any, weekday: number): boolean {
  if (habit?.active === false) return false;
  if (habit?.frequency === "weekly") return Array.isArray(habit.days) && habit.days.includes(weekday);
  return true;
}

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Hábitos programados ontem e hoje, não feitos ontem nem hoje (regra: nunca falhe duas vezes).
export function missedYesterday(habits: any[], checks: Record<string, unknown>, now: Now): any[] {
  const y = addDays(now.date, -1);
  const yWeekday = (now.weekday + 6) % 7;
  return (habits ?? []).filter((h) =>
    isScheduled(h, yWeekday) && isScheduled(h, now.weekday) &&
    !checks?.[`${y}_${h.id}`] && !checks?.[`${now.date}_${h.id}`] &&
    !(typeof h.createdAt === "string" && h.createdAt > y)
  );
}

const clip = (s: unknown, n: number) => String(s ?? "").slice(0, n);

// Quais avisos devem sair agora. `alreadySent` = tipos já enviados hoje (idempotência).
export function dueNudges(now: Now, payload: any, prefs: NudgePrefs, alreadySent: Set<string>): Nudge[] {
  const cur = minutes(now.time);
  if (cur === null) return [];
  const habits: any[] = Array.isArray(payload?.habits) ? payload.habits : [];
  const checks = payload?.checks && typeof payload.checks === "object" ? payload.checks : {};
  const inWindow = (k: NudgeKind) => {
    const t = minutes(prefs[k].time);
    return prefs[k].on && t !== null && cur >= t && cur < t + WINDOW_MIN && !alreadySent.has(k);
  };
  const out: Nudge[] = [];

  if (inWindow("plan")) {
    const planned = payload?.plans?.[now.date]?.priorities;
    if (!(Array.isArray(planned) && planned.length)) {
      const missed = missedYesterday(habits, checks, now);
      out.push({
        kind: "plan",
        title: "NEXUM LAB — Plano do dia",
        body: missed.length
          ? `Ontem “${clip(missed[0].name, 40)}” ficou de fora. Hoje não pode falhar de novo. Defina suas 3 prioridades em 1 minuto.`
          : "Quais 3 coisas fazem hoje valer a pena? Defina suas prioridades em 1 minuto, antes que o dia decida por você.",
      });
      out[out.length - 1].body += assistantBriefing(now, payload);
    }
  }

  const off = offModules(payload);
  if (inWindow("idle") && !off.has("habits")) {
    const scheduled = habits.filter((h) => isScheduled(h, now.weekday));
    const anyDone = scheduled.some((h) => !!checks[`${now.date}_${h.id}`]);
    if (scheduled.length > 0 && !anyDone) {
      const next = scheduled[0];
      out.push({
        kind: "idle",
        title: "NEXUM LAB — O dia está passando",
        body: next.minimal
          ? `Nada marcado ainda. Comece pelo mínimo: ${clip(next.minimal, 60)} (${clip(next.name, 40)}).`
          : `Nada marcado ainda. Comece pela menor coisa possível: ${clip(next.name, 40)}. Só 2 minutos.`,
      });
    }
  }

  if (inWindow("close")) {
    if (!payload?.closings?.[now.date]) {
      out.push({
        kind: "close",
        title: "NEXUM LAB — Feche o dia",
        body: "1 minuto: o que foi bom hoje e qual é a primeira coisa de amanhã? Deixe decidido agora.",
      });
      out[out.length - 1].body += assistantWrapUp(now, payload);
    }
  }
  out.push(...assistantNudges(now, payload, alreadySent));
  if (!off.has("exec")) out.push(...ruleNudges(now, payload, alreadySent));
  if (!off.has("study")) {
    out.push(...reviewNudges(now, payload, alreadySent));
    out.push(...weeklyStudyNudges(now, payload, alreadySent));
  }
  if (!off.has("dream")) out.push(...dreamNudges(now, payload, alreadySent));
  return out;
}

// ---- Assistente: avisos dos blocos do dia (payload.assistant) ----
// Para cada bloco programado hoje e ainda não iniciado: um aviso na hora (kind as_<id>_s) e outro 15 min depois
// (as_<id>_l). Desliga tudo com payload.assistant.push === false.
export const ASSISTANT_LATE_MIN = 15;
const AS_DAYS: Record<string, number[]> = {
  all: [0, 1, 2, 3, 4, 5, 6],
  week: [1, 2, 3, 4, 5],
  mwf: [1, 3, 5],
  weekend: [0, 6],
};

// Cobrança dura (padrão; desliga com assistant.tough === false). Sempre sobre o comportamento, nunca xinga quem você é.
export function toughMessage(kind: string, name: string, time: string, late: number): string {
  const n = Math.max(0, Math.round(late || 0)), i = n >= 45 ? 2 : n >= 15 ? 1 : 0;
  const T: Record<string, string[]> = {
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
  };
  const D = [
    `${name} às ${time}. Você combinou isso consigo mesmo. Começa agora.`,
    `${n} min de atraso em ${name}. Vai continuar prometendo e não cumprindo?`,
    `${n} min e ${name} segue parado. Para de negociar e faz.`,
  ];
  return (T[kind] ?? D)[i];
}

// Primeiro passo de 2 minutos (padrão por tipo; o bloco pode ter o seu em `first`).
const FIRST_STEPS: Record<string, string> = {
  treino: "Calce o tênis e encha a garrafa de água",
  leitura: "Abra o livro na página marcada",
  estudo: "Abra a próxima aula do curso",
  aura: "Abra a tarefa-alvo e escreva a primeira linha",
  projeto: "Abra o projeto e escreva a primeira linha",
  sono: "Guarde o celular longe da cama e deite",
};
export function firstStep(b: any): string {
  return clip(b?.first, 80).trim() || FIRST_STEPS[String(b?.kind ?? "")] || "";
}

// Regras "se → então" com horário (payload.exec.rules): um aviso no horário (kind as_<id>_s, que o CHECK do log aceita).
export function ruleNudges(now: Now, payload: any, alreadySent: Set<string>): Nudge[] {
  const cur = minutes(now.time);
  const rules = payload?.exec?.rules;
  if (cur === null || payload?.assistant?.push === false || !Array.isArray(rules)) return [];
  const out: Nudge[] = [];
  for (const r of rules) {
    if (!r || !/^[\w-]{1,30}$/.test(String(r.id ?? "")) || !r.when || !r.then) continue;
    const t = minutes(r.time);
    const kind = `as_${r.id}_s`;
    if (t === null || cur < t || cur >= t + WINDOW_MIN || alreadySent.has(kind)) continue;
    out.push({ kind, title: "NEXUM LAB — Se → então", body: `Se ${clip(r.when, 60)}, então ${clip(r.then, 80)}. Faça agora.` });
  }
  return out;
}

// Revisão espaçada das aulas (payload.study): um aviso por dia, no horário de study.reviewTime (padrão 18:00).
export function reviewNudges(now: Now, payload: any, alreadySent: Set<string>): Nudge[] {
  const cur = minutes(now.time);
  const st = payload?.study;
  if (cur === null || !st || !Array.isArray(st.lessons) || payload?.assistant?.push === false) return [];
  const t = minutes(st.reviewTime) ?? minutes("18:00")!;
  const kind = "as_revisao_s";
  if (cur < t || cur >= t + WINDOW_MIN || alreadySent.has(kind)) return [];
  const due = st.lessons.filter(
    (l: any) => l?.done && Array.isArray(l.rev) && l.rev.some((r: any) => r && !r.done && typeof r.on === "string" && r.on <= now.date),
  );
  if (!due.length) return [];
  return [{
    kind,
    title: "NEXUM LAB — Revisão de estudo",
    body: `${due.length} aula(s) para revisar hoje. 5 min cada, sem olhar: o que você lembra? Comece por «${clip(due[0].title, 40)}».`,
  }];
}

// Domingo à noite: o resumo de estudo da semana está pronto (kind as_resumo_s). Só se houve sessão de estudo na semana.
export function weeklyStudyNudges(now: Now, payload: any, alreadySent: Set<string>): Nudge[] {
  const cur = minutes(now.time);
  const st = payload?.study;
  if (cur === null || now.weekday !== 0 || !st || !Array.isArray(st.sessions) || payload?.assistant?.push === false) return [];
  const kind = "as_resumo_s";
  const t = 21 * 60;
  if (cur < t || cur >= t + WINDOW_MIN || alreadySent.has(kind)) return [];
  const start = addDays(now.date, -6);
  const week = st.sessions.filter((x: any) => x && typeof x.date === "string" && x.date >= start && x.date <= now.date);
  if (!week.length) return [];
  const mins = week.reduce((a: number, x: any) => a + (Number(x.minutes) || 0), 0);
  return [{
    kind,
    title: "NEXUM LAB — Resumo da semana",
    body: `Você estudou ${mins} min em ${week.length} sessão(ões) esta semana. Abra Estudo, exporte o JSON e peça o questionário para fixar o conteúdo.`,
  }];
}

// Lembrete de visualização do sonho do dia (o mesmo escolhido pelo app) e do próximo compromisso. Dois horários por dia.
export function dreamNudges(now: Now, payload: any, alreadySent: Set<string>): Nudge[] {
  const dr = payload?.dreams;
  const cur = minutes(now.time);
  if (cur === null || !dr || typeof dr !== "object" || dr.remind?.on === false || payload?.assistant?.push === false) return [];
  const active = (Array.isArray(dr.list) ? dr.list : []).filter((d: any) => d && !d.done && String(d.title || "").trim());
  if (!active.length) return [];
  const n = String(now.date).split("").reduce((a, c) => a + c.charCodeAt(0), 0);
  const d = active[n % active.length];
  const seen = Array.isArray(dr.log?.[now.date]) && dr.log[now.date].includes(d.id);
  if (seen) return [];
  const next = (Array.isArray(d.steps) ? d.steps : []).find((x: any) => x && !x.done && String(x.text || "").trim());
  const promise = next ? ` Meu compromisso: ${clip(next.text, 90)}.` : "";
  const title = clip(d.title, 60);
  const slots: [string, string, string, string][] = [
    ["a", String(dr.remind?.t1 || "07:30"), `NEXUM LAB — Seu sonho`, `Visualize «${title}» por 2 minutos. Veja a cena, sinta como se já fosse real.${promise}`],
    ["b", String(dr.remind?.t2 || "21:30"), `NEXUM LAB — Seu sonho`, `Antes de dormir, veja «${title}» com todos os detalhes e agradeça como se já tivesse conquistado.${promise}`],
  ];
  const out: Nudge[] = [];
  for (const [id, time, title2, body] of slots) {
    const t = minutes(time);
    const kind = `as_sonho_${id}_s`;
    if (t === null || cur < t || cur >= t + WINDOW_MIN || alreadySent.has(kind)) continue;
    out.push({ kind, title: title2, body });
  }
  return out;
}

export function assistantNudges(now: Now, payload: any, alreadySent: Set<string>): Nudge[] {
  const a = payload?.assistant;
  const cur = minutes(now.time);
  if (cur === null || !a || typeof a !== "object" || a.push === false || !Array.isArray(a.blocks)) return [];
  const dayLog = a.log?.[now.date] && typeof a.log[now.date] === "object" ? a.log[now.date] : {};
  const auraTask = auraTarget(a);
  const out: Nudge[] = [];
  for (const b of a.blocks) {
    if (!b || b.active === false || !/^[\w-]{1,40}$/.test(String(b.id ?? ""))) continue;
    if (!(AS_DAYS[b.days] ?? AS_DAYS.all).includes(now.weekday)) continue;
    const e = dayLog[b.id];
    // Bloco remarcado hoje usa o novo horário; pulado, iniciado ou concluído não recebe aviso.
    const start = minutes(e?.movedTo) ?? minutes(b.time);
    if (start === null) continue;
    if (e?.startedAt || e?.doneAt || e?.skippedAt) continue;
    const name = clip(b.name, 40) || "Bloco";
    const first = firstStep(b);
    const target = (b.kind === "aura" && auraTask ? ` Alvo: ${auraTask}.` : "") + (first ? ` Primeiro passo: ${first}.` : "");
    const slots: [string, number, string, string][] = [
      ["s", start, `NEXUM LAB — ${name} agora`, `Está na hora: ${name}.${target} Comece agora, mesmo que seja pelo mínimo.`],
      [
        "l",
        start + ASSISTANT_LATE_MIN,
        `NEXUM LAB — ${name} atrasado`,
        `${ASSISTANT_LATE_MIN} min de atraso em ${name}.${target} Não deixe pra depois: comece agora.`,
      ],
    ];
    for (const [suffix, at, title, soft] of slots) {
      const kind = `as_${b.id}_${suffix}`;
      const body = a.tough === false ? soft : toughMessage(String(b.kind ?? ""), name, String(e?.movedTo ?? b.time), cur - start) + target;
      if (cur >= at && cur < at + WINDOW_MIN && !alreadySent.has(kind)) out.push({ kind, title, body });
    }
  }
  return out;
}

// ---- Briefing da manhã e fechamento da noite (usam os blocos do assistente) ----
function blocksOn(a: any, weekday: number): any[] {
  return (Array.isArray(a?.blocks) ? a.blocks : [])
    .filter((b: any) => b && b.active !== false && minutes(b.time) !== null && (AS_DAYS[b.days] ?? AS_DAYS.all).includes(weekday))
    .sort((x: any, y: any) => minutes(x.time)! - minutes(y.time)!);
}
const auraTarget = (a: any) => {
  const pending = (Array.isArray(a?.aura?.tasks) ? a.aura.tasks : []).filter((x: any) => x && !x.done);
  const isDue = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const t = pending.filter((x: any) => isDue(x.due)).sort((x: any, y: any) => x.due.localeCompare(y.due))[0] ?? pending[0];
  return t ? clip(t.text, 60) + (isDue(t.due) ? ` (prazo ${t.due.slice(8, 10)}/${t.due.slice(5, 7)})` : "") : "";
};

// Anexado ao aviso "Plano do dia": " Hoje: Estudo 09:00 · Aura Parfum 14:00. Alvo da Aura: ...".
export function assistantBriefing(now: Now, payload: any): string {
  const a = payload?.assistant;
  const list = blocksOn(a, now.weekday);
  if (!list.length) return "";
  const line = list.slice(0, 5).map((b: any) => `${clip(b.name, 24)} ${b.time}`).join(" · ");
  const aura = list.some((b: any) => b.kind === "aura") ? auraTarget(a) : "";
  const nx = payload?.exec?.next;
  const mine = nx && nx.for === now.date && nx.text ? ` Ação mínima de hoje: ${clip(nx.text, 80)}.` : "";
  return ` Hoje: ${line}.${aura ? ` Alvo da Aura: ${aura}.` : ""}${mine}`;
}

// Anexado ao aviso "Feche o dia": quantos blocos foram feitos hoje e o primeiro de amanhã.
export function assistantWrapUp(now: Now, payload: any): string {
  const a = payload?.assistant;
  const today = blocksOn(a, now.weekday);
  const dayLog = a?.log?.[now.date] && typeof a.log[now.date] === "object" ? a.log[now.date] : {};
  const done = today.filter((b: any) => dayLog[b.id]?.doneAt).length;
  const next = blocksOn(a, (now.weekday + 1) % 7)[0];
  const parts: string[] = [];
  if (today.length) parts.push(`Blocos de hoje: ${done} de ${today.length}.`);
  if (today.length && done / today.length < 0.6) parts.push("Hoje não fechou: amanhã não pode falhar de novo. Deixe decidida a menor ação.");
  if (next) parts.push(`Amanhã começa com ${clip(next.name, 24)} às ${next.time}${next.kind === "aura" && auraTarget(a) ? ` (alvo: ${auraTarget(a)})` : ""}.`);
  return parts.length ? " " + parts.join(" ") : "";
}
