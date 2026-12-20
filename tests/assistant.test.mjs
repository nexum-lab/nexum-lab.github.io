import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFunctions } from './load-functions.mjs';

const a = loadFunctions(
  ['AS_KINDS', 'AS_DAYS', 'asTimeMin', 'asDaysList', 'asSafeUrl', 'asShortcutUrl', 'asCleanBlocks', 'asBlocksOn', 'asPlan', 'asPick', 'asAddDays', 'asAuraGap', 'asDoneCount', 'asNextTask', 'asCleanTasks', 'asNag'],
  { URL, encodeURIComponent },
  'assistant.js',
);

const blocks = [
  { id: 'e', kind: 'estudo', name: 'Estudo', time: '09:00', minutes: 60, days: 'week', active: true },
  { id: 'au', kind: 'aura', name: 'Aura', time: '14:00', minutes: 90, days: 'all', active: true },
  { id: 'off', kind: 'outro', name: 'Off', time: '10:00', minutes: 30, days: 'all', active: false },
];

test('asSafeUrl: só https', () => {
  assert.equal(a.asSafeUrl('javascript:alert(1)'), '');
  assert.equal(a.asSafeUrl('http://x.com'), '');
  assert.equal(a.asSafeUrl(' https://music.youtube.com/playlist?list=1 '), 'https://music.youtube.com/playlist?list=1');
  assert.equal(a.asSafeUrl(''), '');
});

test('asShortcutUrl: codifica nome e volta para o app', () => {
  assert.equal(a.asShortcutUrl('', 'https://x'), '');
  assert.equal(a.asShortcutUrl('Foco Leitura', 'https://x/a'), 'shortcuts://x-callback-url/run-shortcut?name=Foco%20Leitura&x-success=https%3A%2F%2Fx%2Fa');
});

test('asCleanBlocks: descarta sem hora, limita minutos, higieniza id e playlist', () => {
  const out = a.asCleanBlocks([{ id: 'a b!', name: 'X', time: '9:05', minutes: 9999, playlist: 'ftp://x' }, { name: 'sem hora', time: '' }, null, { id: 'ok', time: '07:30', minutes: 1, kind: 'zzz', days: 'nope' }]);
  assert.equal(out.length, 2);
  assert.equal(out[0].id, 'ab');
  assert.equal(out[0].time, '09:05');
  assert.equal(out[0].minutes, 480);
  assert.equal(out[0].playlist, '');
  assert.deepEqual([out[1].minutes, out[1].kind, out[1].days], [5, 'outro', 'all']);
});

test('asPlan/asPick: dia útil, atraso e bloco a mostrar', () => {
  const dow = 1; // segunda
  assert.equal(a.asBlocksOn(blocks, 0).length, 1); // domingo: só a Aura (Estudo é seg-sex; Off inativo)
  const early = a.asPlan(blocks, {}, dow, 8 * 60, null);
  assert.equal(a.asPick(early).id, 'e');
  assert.equal(early[0].status, 'upcoming');
  const late = a.asPlan(blocks, {}, dow, 9 * 60 + 20, null);
  assert.deepEqual([late[0].status, late[0].lateMin], ['due', 20]);
  const missed = a.asPlan(blocks, {}, dow, 10 * 60 + 1, null);
  assert.equal(missed[0].status, 'missed');
  const done = a.asPlan(blocks, { e: { doneAt: 1 } }, dow, 9 * 60 + 20, null);
  assert.equal(done[0].status, 'done');
  assert.equal(a.asPick(done).id, 'au');
  const running = a.asPlan(blocks, { e: { startedAt: 1 } }, dow, 9 * 60 + 20, 'e');
  assert.equal(running[0].status, 'running');
});

test('asAuraGap: conta dias sem concluir a Aura', () => {
  const log = { '2026-12-17': { au: { doneAt: 1 } } };
  assert.deepEqual({ ...a.asAuraGap(blocks, log, '2026-12-20') }, { gap: 2, doneToday: false });
  assert.deepEqual({ ...a.asAuraGap(blocks, { '2026-12-20': { au: { doneAt: 1 } } }, '2026-12-20') }, { gap: 0, doneToday: true });
  assert.equal(a.asAuraGap([], {}, '2026-12-20').gap, 0);
});

test('asCleanTasks/asNextTask: mantém o feito e acha a próxima pendente', () => {
  const t = a.asCleanTasks('A\n\n B \nC', [{ id: 'k', text: 'A', done: true }]);
  assert.deepEqual([...t.map((x) => x.text)], ['A', 'B', 'C']);
  assert.equal(t[0].done, true);
  assert.equal(a.asNextTask(t).text, 'B');
  assert.equal(a.asNextTask([]), null);
});

test('asNag e asDoneCount', () => {
  assert.match(a.asNag({ status: 'due', kind: 'aura', lateMin: 30 }, 0), /Aura Parfum está esperando há 30 min/);
  assert.equal(a.asNag(null, 0), '');
  assert.equal(a.asDoneCount({ d1: { x: { doneAt: 1 }, y: { startedAt: 2 } }, d2: { z: { doneAt: 3 } } }), 2);
});

const m = loadFunctions(['AS_ACTIONS', 'asParseActions', 'asAgendaLine', 'asTomorrow'], { asBlocksOn: a.asBlocksOn, asAddDays: a.asAddDays, asNextTask: a.asNextTask }, 'assistant.js');

test('asParseActions: extrai ações válidas, remove a marcação e ignora tipos desconhecidos/duplicados', () => {
  const r = m.asParseActions('Comece agora.\n\n[[acao:iniciar_bloco:as-aura]]\n[[acao:iniciar_bloco:as-aura]]\n[[acao:apagar_tudo:x]]\n[[acao:abrir_treino]]');
  assert.equal(r.text, 'Comece agora.');
  assert.equal(JSON.stringify(r.actions), JSON.stringify([{ type: 'iniciar_bloco', id: 'as-aura' }, { type: 'abrir_treino', id: '' }]));
  assert.equal(m.asParseActions('sem ação').actions.length, 0);
});

test('asTomorrow: primeiro bloco de amanhã e alvo da Aura', () => {
  const t = m.asTomorrow(blocks, [{ text: 'Frascos', done: false }], '2026-12-21'); // segunda → terça
  assert.equal(JSON.stringify([t.count, t.first.id, t.auraTask]), JSON.stringify([2, 'e', 'Frascos']));
  assert.equal(m.asTomorrow(blocks, [], '2026-12-25').count, 1); // sexta → sábado: só a Aura (todos os dias)
});

const sh = loadFunctions(['AS_SHIFT_HOURS', 'asShiftTime', 'asShiftAll'], { asTimeMin: a.asTimeMin }, 'assistant.js');

test('asShiftTime: desloca 12 h com volta ao redor do dia e ida e volta exata', () => {
  assert.equal(sh.asShiftTime('09:00', 12), '21:00');
  assert.equal(sh.asShiftTime('21:30', 12), '09:30');
  assert.equal(sh.asShiftTime('00:05', -12), '12:05');
  assert.equal(sh.asShiftTime('', 12), '');
  assert.equal(sh.asShiftTime(sh.asShiftTime('14:20', 12), -12), '14:20');
});

test('asShiftAll: blocos, hábitos com horário e avisos; ida e volta restaura', () => {
  const d = { assistant: { blocks: [{ time: '09:00' }, { time: '21:00' }] }, habits: [{ time: '08:00' }, { time: '' }, {}], nudgePrefs: { plan: { on: false, time: '07:00' } } };
  sh.asShiftAll(d, 12);
  assert.equal(JSON.stringify(d.assistant.blocks.map((b) => b.time)), JSON.stringify(['21:00', '09:00']));
  assert.equal(JSON.stringify(d.habits.map((h) => h.time || null)), JSON.stringify(['20:00', null, null]));
  assert.equal(JSON.stringify(d.nudgePrefs), JSON.stringify({ plan: { on: false, time: '19:00' }, idle: { on: true, time: '02:00' }, close: { on: true, time: '09:00' } }));
  sh.asShiftAll(d, -12);
  assert.equal(JSON.stringify(d.assistant.blocks.map((b) => b.time)), JSON.stringify(['09:00', '21:00']));
  assert.equal(d.nudgePrefs.close.time, '21:00');
  assert.equal(d.nudgePrefs.plan.on, false);
});
