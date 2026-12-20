import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFunctions } from './load-functions.mjs';

const a = loadFunctions(
  ['AS_KINDS', 'AS_DAYS', 'asTimeMin', 'asDaysList', 'asSafeUrl', 'asShortcutUrl', 'asCleanBlocks', 'asBlocksOn', 'asPlan', 'asPick', 'asAddDays', 'asAuraGap', 'asDoneCount', 'asNextTask', 'asCleanTasks', 'asNag', 'asTough', 'asNextSlot', 'asMissStreak', 'AS_STUCK_DAYS', 'asStuckBlock', 'AS_FIRST_STEPS', 'asFirstStep'],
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
  const t = a.asCleanTasks('[x] A\n\n B \nC', [{ id: 'k', text: 'A', done: true }]);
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

const v = loadFunctions(['asParseDue', 'asShortDate', 'asCleanTasks', 'asTaskLine', 'asMondayOf', 'asAuraWeek', 'asNorm', 'asMatchName', 'asParseVoice'], { asTimeMin: a.asTimeMin, asNextTask: a.asNextTask }, 'assistant.js');
const J = (x) => JSON.stringify(x);

test('asParseDue: formatos, ano implícito e datas inválidas', () => {
  assert.equal(v.asParseDue('28/12', '2026-12-20'), '2026-12-28');
  assert.equal(v.asParseDue('5/1', '2026-12-20'), '2027-01-05'); // já passou há muito: próximo ano
  assert.equal(v.asParseDue('28/12/26', '2026-12-20'), '2026-12-28');
  assert.equal(v.asParseDue('2026-12-28', '2026-12-20'), '2026-12-28');
  assert.equal(v.asParseDue('31/02', '2026-12-20'), '');
  assert.equal(v.asParseDue('amanhã', '2026-12-20'), '');
});

test('asCleanTasks/asTaskLine: prazo, [x] e ida e volta', () => {
  const t = v.asCleanTasks('Fechar frascos | 28/12\n[x] Logo | 2026-12-10\nTexto com | barra\n\n', [], '2026-12-20');
  assert.equal(J(t.map((x) => [x.text, x.done, x.due || null, x.doneAt || null])), J([['Fechar frascos', false, '2026-12-28', null], ['Logo', true, '2026-12-10', '2026-12-20'], ['Texto com | barra', false, null, null]]));
  assert.equal(t.map(v.asTaskLine).join('|'), 'Fechar frascos | 28/12|[x] Logo | 10/12|Texto com | barra');
  const keep = v.asCleanTasks('[x] Logo | 10/12', [{ id: 'k', text: 'Logo', done: true, doneAt: '2026-12-15' }], '2026-12-20')[0];
  assert.equal(J([keep.id, keep.doneAt]), J(['k', '2026-12-15']));
});

test('asNextTask: prazo mais próximo primeiro', () => {
  const next = a.asNextTask([{ text: 'A', done: false }, { text: 'C', done: false, due: '2026-12-30' }, { text: 'B', done: false, due: '2026-12-25' }, { text: 'X', done: true, due: '2026-12-01' }]);
  assert.equal(next.text, 'B');
});

test('asAuraWeek: entregas da semana, esperado até hoje, atraso e vencidas', () => {
  const tasks = [{ text: 'a', done: true, doneAt: '2026-12-21' }, { text: 'b', done: false, due: '2026-12-18' }, { text: 'c', done: true, doneAt: '2026-12-10' }];
  const w = v.asAuraWeek(tasks, '2026-12-23', 5); // quarta: esperado ceil(5*3/5)=3
  assert.equal(J([w.delivered, w.goal, w.expected, w.behind, w.overdue.length]), J([1, 5, 3, true, 1]));
  assert.equal(v.asAuraWeek(tasks, '2026-12-21', 3).behind, false); // segunda: nunca "atrasada"
  assert.equal(v.asMondayOf('2026-12-27'), '2026-12-21'); // domingo
});

test('asParseVoice: comandos de voz', () => {
  const ctx = { blocks: [{ id: 'e', name: 'Estudo' }, { id: 'au', name: 'Aura Parfum' }], habits: [{ id: 'h1', name: 'Tomar o remédio' }, { id: 'h2', name: 'Orar' }], currentId: 'au' };
  const p = (s) => v.asParseVoice(s, ctx);
  assert.equal(J(p('Iniciar estudo')), J({ type: 'iniciar_bloco', id: 'e', name: 'Estudo' }));
  assert.equal(p('começar').id, 'au'); // sem nome: o bloco atual
  assert.equal(J(p('terminei a aura')), J({ type: 'concluir_bloco', id: 'au', name: 'Aura Parfum' }));
  assert.equal(p('terminei').id, 'au');
  assert.equal(J(p('marcar remédio')), J({ type: 'marcar_habito', id: 'h1', name: 'Tomar o remédio' }));
  assert.equal(p('marcar xyz').type, 'none');
  assert.equal(J(p('bebi 500 ml de água')), J({ type: 'agua', ml: 500 }));
  assert.equal(p('bebi uma garrafa de água').ml, 500);
  assert.equal(p('tomei 1,5 litros de água').ml, 1500);
  assert.equal(p('bebi água').ml, 250);
  assert.equal(J(p('o que eu faço agora?')), J({ type: 'mentor', text: 'o que eu faço agora?' }));
  assert.equal(p('').type, 'none');
});

test('asPlan: remarcado usa novo horário; pulado sai da fila', () => {
  const log = { e: { movedTo: '11:00' }, au: { skippedAt: 1 } };
  const p = a.asPlan(blocks, log, 1, 10 * 60, null);
  const e = p.find((b) => b.id === 'e'), au = p.find((b) => b.id === 'au');
  assert.equal(e.time, '11:00');
  assert.equal(e.status, 'upcoming');
  assert.equal(au.status, 'skipped');
  assert.equal(a.asPick(p).id, 'e');
});

test('asNextSlot: próximo horário livre sem sobrepor outros blocos', () => {
  const plan = a.asPlan(blocks, {}, 1, 10 * 60, null); // e(09:00-10:00) missed, au 14:00-15:30
  assert.equal(a.asNextSlot(plan.filter((b) => b.id !== 'e'), 10 * 60, 60), '10:05');
  assert.equal(a.asNextSlot(plan.filter((b) => b.id !== 'e'), 13 * 60 + 30, 60), '15:30');
  assert.equal(a.asNextSlot(plan, 23 * 60 + 30, 60), null);
});

test('asMissStreak: conta só dias programados e para no dia feito', () => {
  const b = { id: 'e', days: 'week' };
  // hoje = segunda 2026-12-21; sexta 18, qui 17, qua 16 falhos; fim de semana não conta
  assert.equal(a.asMissStreak(b, {}, '2026-12-21', 5), 3); // sex, qui, qua (sáb/dom não contam; limite de 5 dias)
  assert.equal(a.asMissStreak(b, { '2026-12-17': { e: { doneAt: 1 } } }, '2026-12-21'), 1);
  assert.equal(a.asMissStreak(b, { '2026-12-16': { e: { doneAt: 1 } } }, '2026-12-21'), 2);
});

test('asStuckBlock: pergunta só com 3+ dias e uma vez por dia', () => {
  const day = '2026-12-21';
  const plan = a.asPlan([{ id: 'e', kind: 'estudo', name: 'Estudo', time: '09:00', minutes: 60, days: 'week', active: true }], {}, 1, 8 * 60, null);
  const st = a.asStuckBlock({ blocks: [], log: {} }, plan, day);
  assert.equal(st.block.id, 'e');
  assert.ok(st.days >= 3);
  assert.equal(a.asStuckBlock({ log: {}, reasons: { e: { date: day, reason: 'tempo' } } }, plan, day), null);
  assert.equal(a.asStuckBlock({ log: { '2026-12-18': { e: { doneAt: 1 } } } }, plan, day), null);
});

test('asTough: cobrança dura escala com o atraso e não xinga', () => {
  assert.match(a.asTough('treino', 'Treino', '14:00', 0), /São 14:00 e você ainda não foi treinar\. Está esperando o quê\?/);
  assert.match(a.asTough('treino', 'Treino', '14:00', 20), /acordar pra vida/);
  assert.match(a.asTough('leitura', 'Leitura', '21:00', 20), /Você promete e não cumpre/);
  assert.match(a.asTough('outro', 'Yoga', '10:00', 50), /50 min e Yoga segue parado/);
  for (const k of ['treino', 'leitura', 'aura', 'estudo', 'outro'])
    for (const m of [0, 20, 60]) assert.doesNotMatch(a.asTough(k, 'X', '10:00', m), /incompetente|fracassad|idiota|burr/i);
  assert.match(a.asNag({ status: 'due', kind: 'treino', name: 'Treino', time: '18:00', lateMin: 5 }, 0, true), /Está esperando o quê/);
  assert.match(a.asNag({ status: 'due', kind: 'treino', name: 'Treino', time: '18:00', lateMin: 5 }, 0, false), /Está na hora/);
});

test('asCleanBlocks guarda primeiro passo e recompensa; asFirstStep cai no padrão', () => {
  const [b] = JSON.parse(J(a.asCleanBlocks([{ id: 'x', kind: 'treino', time: '14:00', first: '  Vista a camiseta ', reward: 'um episódio' }])));
  assert.equal(b.first, 'Vista a camiseta');
  assert.equal(b.reward, 'um episódio');
  assert.equal(a.asFirstStep(b), 'Vista a camiseta');
  assert.match(a.asFirstStep({ kind: 'treino' }), /tênis/);
  assert.equal(a.asFirstStep({ kind: 'outro' }), '');
});
