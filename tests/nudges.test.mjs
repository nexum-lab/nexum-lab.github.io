import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dreamNudges, weeklyStudyNudges, reviewNudges, ruleNudges, firstStep, dueNudges, nudgePrefs, missedYesterday, minutes, addDays, DEFAULT_PREFS } from '../supabase/functions/caverna-push-reminders/nudges.ts';

// 2026-12-01 é terça (2)
const at = (time, date = '2026-12-01', weekday = 2) => ({ date, time, weekday });
const H = (id, x = {}) => ({ id, name: 'H' + id, frequency: 'daily', ...x });
const none = new Set();

test('minutes e addDays', () => {
  assert.equal(minutes('08:30'), 510);
  assert.equal(minutes('24:00'), null);
  assert.equal(minutes('8:30'), null);
  assert.equal(minutes(undefined), null);
  assert.equal(addDays('2026-12-01', -1), '2026-11-30');
  assert.equal(addDays('2026-01-01', -1), '2025-12-31');
});

test('nudgePrefs: padrões e validação', () => {
  assert.deepEqual(nudgePrefs({}), DEFAULT_PREFS);
  assert.deepEqual(nudgePrefs(null), DEFAULT_PREFS);
  const p = nudgePrefs({ nudgePrefs: { plan: { on: false, time: '07:15' }, idle: { on: 'sim', time: '99:99' }, close: 'x' } });
  assert.deepEqual(p.plan, { on: false, time: '07:15' });
  assert.deepEqual(p.idle, DEFAULT_PREFS.idle);
  assert.deepEqual(p.close, DEFAULT_PREFS.close);
});

test('plano: sai na janela se não há prioridades; some se já definiu, desligado ou já enviado', () => {
  const pay = { habits: [H('a')], checks: {} };
  const prefs = nudgePrefs(pay);
  assert.equal(dueNudges(at('07:59'), pay, prefs, none).length, 0);
  assert.equal(dueNudges(at('08:00'), pay, prefs, none).map(n => n.kind).join(), 'plan');
  assert.equal(dueNudges(at('08:44'), pay, prefs, none).length, 1);
  assert.equal(dueNudges(at('08:45'), pay, prefs, none).length, 0);
  assert.equal(dueNudges(at('08:10'), { ...pay, plans: { '2026-12-01': { priorities: [{ text: 'x' }] } } }, prefs, none).length, 0);
  assert.equal(dueNudges(at('08:10'), pay, prefs, new Set(['plan'])).length, 0);
  assert.equal(dueNudges(at('08:10'), { ...pay, nudgePrefs: { plan: { on: false } } }, nudgePrefs({ nudgePrefs: { plan: { on: false } } }), none).length, 0);
});

test('plano cita o hábito que falhou ontem', () => {
  const pay = { habits: [H('a', { name: 'Ler' }), H('b')], checks: { '2026-11-30_b': true } };
  const [n] = dueNudges(at('08:00'), pay, nudgePrefs(pay), none);
  assert.match(n.body, /Ontem “Ler” ficou de fora/);
});

test('idle: só se há hábitos hoje e nenhum feito; usa a versão mínima quando existe', () => {
  const pay = { habits: [H('a', { minimal: 'ler 1 página', name: 'Ler' })], checks: {} };
  const [n] = dueNudges(at('14:05'), pay, nudgePrefs(pay), none);
  assert.equal(n.kind, 'idle');
  assert.match(n.body, /ler 1 página/);
  assert.equal(dueNudges(at('14:05'), { ...pay, checks: { '2026-12-01_a': true } }, nudgePrefs(pay), none).length, 0);
  assert.equal(dueNudges(at('14:05'), { habits: [], checks: {} }, nudgePrefs({}), none).length, 0);
  // hábito semanal de outro dia não conta
  assert.equal(dueNudges(at('14:05'), { habits: [H('w', { frequency: 'weekly', days: [1] })], checks: {} }, nudgePrefs({}), none).length, 0);
});

test('fechamento: some se o dia já foi fechado; horário configurável', () => {
  const pay = { habits: [], checks: {} };
  assert.equal(dueNudges(at('21:00'), pay, nudgePrefs(pay), none)[0].kind, 'close');
  assert.equal(dueNudges(at('21:10'), { closings: { '2026-12-01': { win: 'x' } } }, nudgePrefs({}), none).length, 0);
  const custom = { nudgePrefs: { close: { on: true, time: '22:30' } } };
  assert.equal(dueNudges(at('21:10'), custom, nudgePrefs(custom), none).length, 0);
  assert.equal(dueNudges(at('22:31'), custom, nudgePrefs(custom), none).length, 1);
});

test('missedYesterday respeita dias da semana, pausados e recém-criados', () => {
  const habits = [H('a'), H('c', { createdAt: '2026-12-01' }), H('d', { active: false }), H('e', { frequency: 'weekly', days: [2] })];
  assert.deepEqual(missedYesterday(habits, {}, at('08:00')).map(h => h.id), ['a']);
});

test('dados malformados não quebram', () => {
  assert.deepEqual(dueNudges(at('08:00'), null, DEFAULT_PREFS, none).map(n => n.kind), ['plan']);
  assert.deepEqual(dueNudges(at('xx'), {}, DEFAULT_PREFS, none), []);
  assert.deepEqual(dueNudges(at('14:00'), { habits: 'x', checks: 5 }, DEFAULT_PREFS, none), []);
});

// ---- Assistente ----
import { assistantNudges } from '../supabase/functions/caverna-push-reminders/nudges.ts';
const blk = (x = {}) => ({ id: 'as-aura', kind: 'aura', name: 'Aura Parfum', time: '14:00', minutes: 90, days: 'week', active: true, ...x });
const asPay = (blocks, extra = {}) => ({ habits: [], checks: {}, assistant: { blocks, aura: { tasks: [{ text: 'Fechar frascos', done: false }] }, log: {}, ...extra } });

test('assistente: aviso na hora e aviso de atraso, com alvo da Aura', () => {
  const pay = asPay([blk()]);
  const s = assistantNudges(at('14:00'), pay, none);
  assert.deepEqual(s.map((n) => n.kind), ['as_as-aura_s']);
  assert.match(s[0].body, /Alvo: Fechar frascos/);
  assert.deepEqual(assistantNudges(at('14:20'), pay, none).map((n) => n.kind), ['as_as-aura_s', 'as_as-aura_l']);
  assert.deepEqual(assistantNudges(at('14:20'), pay, new Set(['as_as-aura_s'])).map((n) => n.kind), ['as_as-aura_l']);
  assert.deepEqual(assistantNudges(at('13:59'), pay, none), []);
  assert.deepEqual(assistantNudges(at('15:30'), pay, none), []); // fora da janela de 45 min do aviso de atraso (14:15 + 45)
});

test('assistente: não avisa se iniciado/concluído, fora do dia, inativo, push desligado ou dados inválidos', () => {
  const log = (e) => ({ log: { '2026-12-01': { 'as-aura': e } } });
  assert.deepEqual(assistantNudges(at('14:00'), asPay([blk()], log({ startedAt: 1 })), none), []);
  assert.deepEqual(assistantNudges(at('14:00'), asPay([blk()], log({ doneAt: 1 })), none), []);
  assert.deepEqual(assistantNudges(at('14:00', '2026-12-06', 0), asPay([blk()]), none), []); // domingo, bloco seg–sex
  assert.deepEqual(assistantNudges(at('14:00'), asPay([blk({ active: false })]), none), []);
  const off = asPay([blk()]); off.assistant.push = false;
  assert.deepEqual(assistantNudges(at('14:00'), off, none), []);
  assert.deepEqual(assistantNudges(at('14:00'), asPay([blk({ id: 'a b!' }), blk({ time: '99:00' }), null]), none), []);
  assert.deepEqual(assistantNudges(at('14:00'), {}, none), []);
  assert.deepEqual(assistantNudges(at('14:00'), { assistant: { blocks: 'x' } }, none), []);
});

test('dueNudges inclui os avisos do assistente', () => {
  const pay = asPay([blk()]);
  const kinds = dueNudges(at('14:00'), pay, nudgePrefs(pay), none).map((n) => n.kind);
  assert.ok(kinds.includes('as_as-aura_s'));
});

// ---- Briefing da manhã e fechamento ----
import { assistantBriefing, assistantWrapUp } from '../supabase/functions/caverna-push-reminders/nudges.ts';

test('briefing: lista os blocos de hoje e o alvo da Aura; vazio sem assistente', () => {
  const pay = asPay([blk(), blk({ id: 'e', kind: 'estudo', name: 'Estudo', time: '09:00' })]);
  assert.equal(assistantBriefing(at('08:00'), pay), ' Hoje: Estudo 09:00 · Aura Parfum 14:00. Alvo da Aura: Fechar frascos.');
  assert.equal(assistantBriefing(at('08:00'), {}), '');
  assert.equal(assistantBriefing(at('08:00', '2026-12-06', 0), pay), ''); // domingo: blocos seg–sex
});

test('fechamento: blocos feitos hoje e primeiro de amanhã', () => {
  const pay = asPay([blk(), blk({ id: 'e', kind: 'estudo', name: 'Estudo', time: '09:00' })], { log: { '2026-12-01': { e: { doneAt: 1 } } } });
  // terça (2): hoje 1 de 2; amanhã (quarta) começa com Estudo 09:00
  assert.equal(assistantWrapUp(at('21:00'), pay), ' Blocos de hoje: 1 de 2. Hoje não fechou: amanhã não pode falhar de novo. Deixe decidida a menor ação. Amanhã começa com Estudo às 09:00.');
  assert.equal(assistantWrapUp(at('21:00'), {}), '');
});

test('dueNudges: plano e fechamento carregam o briefing', () => {
  const pay = { ...asPay([blk()]), habits: [H('a')], checks: {} };
  const plan = dueNudges(at('08:00'), pay, nudgePrefs(pay), none).find((n) => n.kind === 'plan');
  assert.match(plan.body, /Hoje: Aura Parfum 14:00/);
  const close = dueNudges(at('21:00'), pay, nudgePrefs(pay), none).find((n) => n.kind === 'close');
  assert.match(close.body, /Blocos de hoje: 0 de 1/);
});

test('alvo da Aura: tarefa de prazo mais próximo, com o prazo', () => {
  const pay = asPay([blk()], { aura: { tasks: [{ text: 'Sem prazo', done: false }, { text: 'Fechar frascos', done: false, due: '2026-12-28' }] } });
  assert.match(assistantBriefing(at('08:00'), pay), /Alvo da Aura: Fechar frascos \(prazo 28\/12\)\./);
  assert.match(assistantNudges(at('14:00'), pay, none)[0].body, /Alvo: Fechar frascos \(prazo 28\/12\)\./);
});

test('assistantNudges: bloco pulado não avisa; remarcado avisa no novo horário', () => {
  const blk = [{ id: 'x', name: 'Estudo', kind: 'estudo', time: '09:00', minutes: 60, days: 'all', active: true }];
  const mk = (e) => ({ assistant: { blocks: blk, log: { '2026-12-01': { x: e } } } });
  assert.equal(assistantNudges(at('09:00'), mk({ skippedAt: 1 }), none).length, 0);
  assert.equal(assistantNudges(at('09:00'), mk({ movedTo: '11:00' }), none).length, 0);
  assert.deepEqual(assistantNudges(at('11:00'), mk({ movedTo: '11:00' }), none).map((n) => n.kind), ['as_x_s']);
});

test('assistantNudges: cobrança dura por padrão, suave com tough=false', () => {
  const b = [{ id: 'tr', name: 'Treino', kind: 'treino', time: '14:00', minutes: 60, days: 'all', active: true }];
  const hard = assistantNudges(at('14:20'), { assistant: { blocks: b } }, new Set(['as_tr_s']));
  assert.match(hard[0].body, /acordar pra vida/);
  const soft = assistantNudges(at('14:20'), { assistant: { blocks: b, tough: false } }, new Set(['as_tr_s']));
  assert.match(soft[0].body, /min de atraso em Treino/);
  assert.match(assistantNudges(at('14:00'), { assistant: { blocks: b } }, none)[0].body, /ainda não foi treinar/);
});

test('primeiro passo entra no aviso do bloco; o do bloco vence o padrão', () => {
  const b = [{ id: 'tr', name: 'Treino', kind: 'treino', time: '14:00', minutes: 60, days: 'all', active: true }];
  assert.match(assistantNudges(at('14:00'), { assistant: { blocks: b } }, none)[0].body, /Primeiro passo: Calce o tênis/);
  b[0].first = 'Vista a camiseta';
  assert.equal(firstStep(b[0]), 'Vista a camiseta');
  assert.match(assistantNudges(at('14:00'), { assistant: { blocks: b } }, none)[0].body, /Primeiro passo: Vista a camiseta/);
  assert.equal(firstStep({ kind: 'outro' }), '');
});

test('ruleNudges: se → então no horário, uma vez, respeita push desligado', () => {
  const pay = { exec: { rules: [{ id: 'it1', when: 'eu acordar', then: 'bebo água', time: '13:30' }, { id: 'it2', when: 'x', then: 'y', time: '' }] } };
  assert.equal(ruleNudges(at('13:29'), pay, none).length, 0);
  const n = ruleNudges(at('13:30'), pay, none);
  assert.equal(n.length, 1);
  assert.equal(n[0].kind, 'as_it1_s');
  assert.match(n[0].body, /Se eu acordar, então bebo água/);
  assert.equal(ruleNudges(at('13:40'), pay, new Set(['as_it1_s'])).length, 0);
  assert.equal(ruleNudges(at('13:30'), { ...pay, assistant: { push: false } }, none).length, 0);
});

test('fechamento avisa quando o dia não fechou e briefing traz a ação mínima', () => {
  const b = [{ id: 'x', name: 'Estudo', kind: 'estudo', time: '09:00', minutes: 60, days: 'all', active: true }];
  assert.match(assistantWrapUp(at('21:00'), { assistant: { blocks: b } }), /não pode falhar de novo/);
  const pay = { assistant: { blocks: b }, exec: { next: { for: '2026-12-01', text: 'abrir a aula 1' } } };
  assert.match(assistantBriefing(at('08:00'), pay), /Ação mínima de hoje: abrir a aula 1/);
});

test('reviewNudges: avisa das revisões vencidas no horário e só uma vez', () => {
  const pay = { study: { reviewTime: '18:00', lessons: [{ title: 'Aula 1', done: true, rev: [{ on: '2026-12-01', done: false }] }, { title: 'X', done: true, rev: [{ on: '2026-12-09', done: false }] }] } };
  assert.equal(reviewNudges(at('17:59'), pay, none).length, 0);
  const n = reviewNudges(at('18:00'), pay, none);
  assert.equal(n.length, 1);
  assert.equal(n[0].kind, 'as_revisao_s');
  assert.match(n[0].body, /1 aula\(s\) para revisar hoje.*«Aula 1»/);
  assert.equal(reviewNudges(at('18:10'), pay, new Set(['as_revisao_s'])).length, 0);
  assert.equal(reviewNudges(at('18:00'), { study: { lessons: [{ done: true, rev: [{ on: '2026-12-02', done: true }] }] } }, none).length, 0);
  assert.equal(reviewNudges(at('18:00'), { ...pay, assistant: { push: false } }, none).length, 0);
});

test('weeklyStudyNudges: domingo 21h, só com estudo na semana, uma vez', () => {
  const sun = (t) => ({ date: '2026-12-27', time: t, weekday: 0 });
  const pay = { study: { sessions: [{ date: '2026-12-22', minutes: 40 }, { date: '2026-12-23', minutes: 30 }, { date: '2026-12-10', minutes: 90 }] } };
  assert.equal(weeklyStudyNudges(sun('20:59'), pay, none).length, 0);
  const n = weeklyStudyNudges(sun('21:00'), pay, none);
  assert.equal(n.length, 1);
  assert.equal(n[0].kind, 'as_resumo_s');
  assert.match(n[0].body, /70 min em 2 sessão/);
  assert.equal(weeklyStudyNudges(sun('21:05'), pay, new Set(['as_resumo_s'])).length, 0);
  assert.equal(weeklyStudyNudges({ date: '2026-12-28', time: '21:00', weekday: 1 }, pay, none).length, 0);
  assert.equal(weeklyStudyNudges(sun('21:00'), { study: { sessions: [] } }, none).length, 0);
});

test('dreamNudges: dois horários, mostra o compromisso e some quando já visualizou', () => {
  const pay = { dreams: { list: [{ id: 'd1', title: 'Casa', steps: [{ text: 'Poupar 500', done: false }] }], remind: { on: true, t1: '07:30', t2: '21:30' }, log: {} } };
  assert.equal(dreamNudges(at('07:29'), pay, none).length, 0);
  const m = dreamNudges(at('07:30'), pay, none);
  assert.equal(m.length, 1);
  assert.equal(m[0].kind, 'as_sonho_a_s');
  assert.match(m[0].body, /Casa/);
  assert.match(m[0].body, /Poupar 500/);
  assert.equal(dreamNudges(at('07:31'), pay, new Set(['as_sonho_a_s'])).length, 0);
  assert.equal(dreamNudges(at('21:31'), pay, none)[0].kind, 'as_sonho_b_s');
  const seen = { dreams: { ...pay.dreams, log: { '2026-12-01': ['d1'] } } };
  assert.equal(dreamNudges(at('07:30'), seen, none).length, 0);
  assert.equal(dreamNudges(at('07:30'), { dreams: { ...pay.dreams, remind: { on: false } } }, none).length, 0);
  assert.equal(dreamNudges(at('07:30'), { dreams: { list: [{ id: 'x', title: 'a', done: true }] } }, none).length, 0);
  assert.equal(dreamNudges(at('07:30'), {}, none).length, 0);
});
