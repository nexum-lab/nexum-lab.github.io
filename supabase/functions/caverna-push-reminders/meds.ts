// Medicação: avisos no horário e cobrança a cada 5 minutos (regras puras, testadas em tests/medspush.test.mjs).
// O app grava em payload.meds: { list: [{ id, name, dose, pills, forWho, times, days, end, paused }],
// log: { "AAAA-MM-DD": { "<id>_<HH:MM>": { s: "taken"|"skipped"|"", snooze: "HH:MM" } } }, hideName }.
export const MED_NAG_MIN = 5; // intervalo da cobrança
export const MED_WINDOW_MIN = 60; // depois disso: último aviso e fim da cobrança
export const MED_FINAL_STAGE = MED_WINDOW_MIN / MED_NAG_MIN; // 12
export const MED_SNOOZE_OFFSET = 100; // etapas depois de um adiamento não colidem com as primeiras

import { offModules } from "./modules.ts";
export type MedNow = { date: string; time: string; weekday: number };
export type MedNudge = { key: string; stage: number; title: string; body: string };

const clip = (s: unknown, n: number) => String(s ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const mins = (t: unknown) => (TIME.test(String(t ?? "")) ? Number(String(t).slice(0, 2)) * 60 + Number(String(t).slice(3)) : null);

function pillsText(n: unknown): string {
  const v = Math.min(10, Math.max(0.25, Number(n) || 1));
  return String(v).replace(".", ",") + (v <= 1 ? " comprimido" : " comprimidos");
}

// Texto do aviso de uma dose. `late` = minutos desde o horário (0 = na hora).
export function medText(med: any, time: string, hideName: boolean, late: number, final: boolean) {
  const who = clip(med?.forWho, 40);
  const verb = who ? "Dar" : "Tomar";
  const name = clip(med?.name, 60) + (clip(med?.dose, 40) ? " " + clip(med?.dose, 40) : "");
  const target = who ? ` à ${who}` : "";
  const what = hideName ? `o remédio das ${time}` : `${name} (${pillsText(med?.pills)})`;
  if (final) {
    return {
      title: "💊 Dose não confirmada",
      body: hideName
        ? `A dose das ${time}${who ? " de " + who : ""} não foi confirmada. Confira no app.`
        : `${name}${who ? " de " + who : ""} das ${time} não foi confirmado. Se já ${who ? "deu" : "tomou"}, marque no app; senão, confira.`,
    };
  }
  const done = who ? "«Dei»" : "«Tomei»";
  return {
    title: late > 0 ? "💊 Remédio atrasado" : "💊 Hora do remédio",
    body:
      `${verb} ${what}${target}.` +
      (late > 0 ? ` Pendente há ${late} min. Marque ${done} no app para parar os avisos.` : ` Marque ${done} no app.`),
  };
}

// Doses previstas hoje (remédio ativo, dia da semana, data final).
export function medDosesToday(payload: any, now: MedNow) {
  const meds = payload?.meds;
  if (!meds || !Array.isArray(meds.list)) return [];
  const out: { key: string; med: any; time: string }[] = [];
  for (const m of meds.list) {
    if (!m || m.paused === true || !/^[\w-]{1,40}$/.test(String(m.id ?? ""))) continue;
    if (typeof m.end === "string" && /^\d{4}-\d{2}-\d{2}$/.test(m.end) && now.date > m.end) continue;
    if (Array.isArray(m.days) && m.days.length && !m.days.includes(now.weekday)) continue;
    for (const t of Array.isArray(m.times) ? m.times : []) if (TIME.test(String(t))) out.push({ key: `${m.id}_${t}`, med: m, time: String(t) });
  }
  return out;
}

// Quais avisos de medicação devem sair agora. `sent` = «chave|etapa» já enviados hoje (idempotência).
export function dueMedNudges(now: MedNow, payload: any, sent: Set<string>): MedNudge[] {
  const cur = mins(now.time);
  if (cur === null || offModules(payload).has("meds")) return [];
  const hide = payload?.meds?.hideName === true;
  const day = payload?.meds?.log?.[now.date] && typeof payload.meds.log[now.date] === "object" ? payload.meds.log[now.date] : {};
  const out: MedNudge[] = [];
  for (const d of medDosesToday(payload, now)) {
    const e = day[d.key];
    if (e && (e.s === "taken" || e.s === "skipped")) continue;
    const start = mins(d.time)!;
    const sn = e && TIME.test(String(e.snooze ?? "")) ? mins(e.snooze)! : null;
    const base = sn !== null && sn > start ? sn : start;
    if (cur < base) continue;
    const idx = Math.floor((cur - base) / MED_NAG_MIN);
    if (idx > MED_FINAL_STAGE) continue;
    const stage = idx + (base === start ? 0 : MED_SNOOZE_OFFSET);
    if (sent.has(`${d.key}|${stage}`)) continue;
    const final = idx === MED_FINAL_STAGE;
    const t = medText(d.med, d.time, hide, cur - start, final);
    out.push({ key: d.key, stage, ...t });
  }
  return out;
}
