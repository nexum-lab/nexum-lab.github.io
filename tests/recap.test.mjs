import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFunctions } from './load-functions.mjs';

const r = loadFunctions(
  ['RC_MONTHS', 'rcMonthLabel', 'rcAddMonth', 'rcDays', 'rcNum', 'rcVal', 'rcScheduled', 'rcSessionVolume', 'rcTraining', 'rcBody', 'rcTier', 'rcBuild', 'rcMonthsAvailable', 'RC_PAL', 'rcSigned', 'rcSlides'],
  {},
  'recap.js',
);
const J = (x) => JSON.parse(JSON.stringify(x));

test('mês: rótulo, soma e dias', () => {
  assert.equal(r.rcMonthLabel('2026-12'), 'dezembro de 2026');
  assert.equal(r.rcAddMonth('2026-12', 1), '2027-01');
  assert.equal(r.rcAddMonth('2026-01', -1), '2025-12');
  assert.equal(r.rcDays('2026-02').length, 28);
  assert.equal(r.rcVal('78,5'), 78.5);
  assert.equal(r.rcVal(''), null);
});

test('volume da sessão: só séries concluídas com carga e repetições', () => {
  const s = { exercises: [{ doneSets: [0, 1], actualLoads: { 0: '50', 1: '50', 2: '50' }, actualReps: { 0: '10', 1: '8', 2: '10' } }] };
  assert.equal(r.rcSessionVolume(s), 50 * 10 + 50 * 8);
});

const d = {
  habits: [
    { id: 'a', name: 'Treino', active: true },
    { id: 'b', name: 'Leitura', active: true },
  ],
  checks: { '2026-12-01_a': true, '2026-12-01_b': true, '2026-12-02_a': true, '2026-12-03_b': true },
  workoutSessions: [
    { date: '2026-12-02', completedSets: 10, duration: 50, exercises: [] },
    { date: '2026-12-04', completedSets: 12, duration: 40, exercises: [] },
    { date: '2026-11-10', completedSets: 8, duration: 30, exercises: [] },
  ],
  body: [
    { date: '2026-11-20', bodyWeight: '80,0', bodyWaist: '90' },
    { date: '2026-12-15', bodyWeight: '78,5', bodyWaist: '88' },
  ],
  water: { goalMl: 2000, daily: { '2026-12-01': 2500, '2026-12-02': 1000 } },
  goals: [{ done: true, doneAt: '2026-12-05' }],
};

test('rcBuild: hábitos, treino, corpo e água do mês', () => {
  const st = r.rcBuild(d, '2026-12', '2026-12-04');
  assert.equal(st.habits.sched, 8); // 2 hábitos x 4 dias
  assert.equal(st.habits.done, 4);
  assert.equal(st.habits.pct, 50);
  assert.equal(st.habits.perfect, 1);
  assert.equal(st.habits.bestRun, 3);
  assert.deepEqual(J(st.training), { sessions: 2, days: 2, sets: 22, minutes: 90, volume: 0 });
  assert.equal(st.prevTraining.sessions, 1);
  assert.equal(st.waterDays, 1);
  assert.deepEqual(J(st.body.weight), { from: 80, to: 78.5, delta: -1.5, unit: 'kg' });
  assert.equal(st.body.waist.delta, -2);
  assert.equal(st.goalsDone, 1);
  assert.equal(st.tier.name, 'Mês de construção');
});

test('rcBuild: mês futuro ou sem dados não quebra', () => {
  const st = r.rcBuild({}, '2027-01', '2026-12-20');
  assert.equal(st.habits.pct, null);
  assert.equal(st.training.sessions, 0);
  assert.equal(r.rcTier(null).name, 'Mês em branco');
});

test('rcSlides: capa, treino e corpo com os números certos', () => {
  const st = r.rcBuild(d, '2026-12', '2026-12-04');
  const s = J(r.rcSlides(st, { level: 3, title: 'Guerreiro' }));
  assert.equal(s[0].big, '50%');
  assert.ok(s[0].lines.includes('Nível 3 · Guerreiro'));
  const t = s.find((x) => x.id === 'treino');
  assert.equal(t.big, '2');
  assert.ok(t.lines.some((l) => l.includes('+1 treinos vs. mês passado')));
  const c = s.find((x) => x.id === 'corpo');
  assert.equal(c.big, '−1,5 kg');
  const last = s[s.length - 1];
  assert.equal(last.id, 'resumo');
  assert.ok(last.tiles.length >= 3 && last.tiles[0][0] === '50%');
  assert.deepEqual(last.calendar.marks, [2, 4]);
  assert.equal(last.calendar.offset, 1); // 1º/12/2026 é terça
  assert.equal(s[0].pal.bg, '#1ed760');
  assert.ok(!J(r.rcSlides(r.rcBuild({}, '2026-12', '2026-12-20'))).some((x) => x.id === 'corpo'));
});

test('rcMonthsAvailable: do primeiro registro até o mês atual, sem buracos', () => {
  const m = r.rcMonthsAvailable({ checks: { '2026-10-03_a': true }, body: [{ date: '2026-12-02' }] }, '2026-12-20');
  assert.deepEqual(J(m), ['2026-12', '2026-11', '2026-10']);
  assert.deepEqual(J(r.rcMonthsAvailable({}, '2026-12-20')), ['2026-12']);
});
