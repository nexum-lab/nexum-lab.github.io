import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeAssistant } from '../supabase/functions/caverna-mentor/assistant.ts';

const blocks = [
  { id: 'e', kind: 'estudo', name: 'Estudo', time: '09:00', minutes: 60, days: 'week' },
  { id: 'au', kind: 'aura', name: 'Aura Parfum', time: '14:00', minutes: 90, days: 'week' },
  { id: 'off', kind: 'outro', name: 'Off', time: '10:00', minutes: 30, days: 'all', active: false },
  { id: 'bad id!', kind: 'outro', name: 'X', time: '10:00', minutes: 30, days: 'all' },
];
const base = (extra = {}) => ({ assistant: { blocks, aura: { tasks: [{ text: 'Fechar frascos', done: false }, { text: 'Feita', done: true }] }, log: {}, ...extra } });

test('sem blocos: hasData false', () => {
  assert.deepEqual(summarizeAssistant({}, '2026-12-21', '10:00', 1), { hasData: false });
  assert.deepEqual(summarizeAssistant({ assistant: { blocks: [] } }, '2026-12-21', '10:00', 1), { hasData: false });
});

test('status dos blocos de hoje e filtros', () => {
  const s = summarizeAssistant(base(), '2026-12-21', '15:00', 1); // segunda
  assert.deepEqual(s.blocksToday.map((b) => [b.id, b.status]), [['e', 'missed'], ['au', 'due_now']]);
  assert.equal(summarizeAssistant(base(), '2026-12-21', '08:00', 1).blocksToday[0].status, 'upcoming');
  assert.equal(summarizeAssistant(base(), '2026-12-20', '15:00', 0).blocksToday.length, 0); // domingo
  const started = summarizeAssistant(base({ log: { '2026-12-21': { e: { startedAt: 1 }, au: { startedAt: 1, doneAt: 2 } } } }), '2026-12-21', '15:00', 1);
  assert.deepEqual(started.blocksToday.map((b) => b.status), ['started', 'done']);
});

test('Aura: dias parada, tarefas pendentes e blocos dos últimos 7 dias', () => {
  const s = summarizeAssistant(base({ log: { '2026-12-18': { au: { doneAt: 1 } }, '2026-12-17': { e: { doneAt: 1 } } } }), '2026-12-21', '10:00', 1);
  assert.equal(s.aura.doneToday, false);
  assert.equal(s.aura.daysSinceLastBlock, 2);
  assert.deepEqual(s.aura.pendingTasks, [{ text: 'Fechar frascos', due: null, overdue: false }]);
  assert.equal(s.blocksDoneLast7Days, 2);
  const none = summarizeAssistant({ assistant: { blocks: [blocks[0]], log: {} } }, '2026-12-21', '10:00', 1);
  assert.equal(none.aura, null);
});

test('Aura: tarefas por prazo, vencidas e progresso da semana', () => {
  const tasks = [
    { text: 'Sem prazo', done: false },
    { text: 'Vencida', done: false, due: '2026-12-18' },
    { text: 'Futura', done: false, due: '2026-12-30' },
    { text: 'Feita', done: true, doneAt: '2026-12-21' }, // segunda desta semana
    { text: 'Antiga', done: true, doneAt: '2026-12-10' },
  ];
  const s = summarizeAssistant(base({ aura: { tasks, weekTarget: 4 } }), '2026-12-23', '10:00', 3); // quarta
  assert.deepEqual(s.aura.pendingTasks.map((t) => [t.text, t.overdue]), [['Vencida', true], ['Futura', false], ['Sem prazo', false]]);
  assert.deepEqual(s.aura.week, { delivered: 1, target: 4, expectedByNow: 3, behind: true });
});

