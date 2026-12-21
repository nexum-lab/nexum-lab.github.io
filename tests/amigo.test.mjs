import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadFunctions } from './load-functions.mjs';

const s = loadFunctions(['fpDayText', 'fpMessageError', 'fpBuildActivities', 'fpWeekLines'], { plValueText: (t, v) => v + ' min' }, 'amigo.js');
const J = (x) => JSON.parse(JSON.stringify(x));

test('fpDayText e fpMessageError', () => {
  assert.equal(s.fpDayText('2026-12-21', '2026-12-21'), 'hoje');
  assert.equal(s.fpDayText('2026-12-20', '2026-12-21'), 'ontem');
  assert.equal(s.fpDayText('2026-12-18', '2026-12-21'), 'há 3 dias');
  assert.match(s.fpMessageError(''), /Escreva/);
  assert.match(s.fpMessageError('x'.repeat(141)), /140/);
  assert.match(s.fpMessageError('veja www.site.com'), /Links/);
  assert.match(s.fpMessageError('https://x.io'), /Links/);
  assert.equal(s.fpMessageError('Bora! 💪'), '');
});

test('fpBuildActivities: só tipo e dia, últimos 14 dias, sem duplicar e com marco de sequência', () => {
  const r = J(s.fpBuildActivities({
    workoutSessions: [{ date: '2026-12-20', exercises: [{ weight: 100 }] }, { date: '2026-12-20' }, { date: '2026-11-01' }],
    studySessions: [{ date: '2026-12-19', minutes: 30 }],
    books: [{ id: 'b1', status: 'finished' }, { id: 'b2', status: 'reading' }],
    readings: [{ bookId: 'b1', date: '2026-12-10', note: 'segredo' }, { bookId: 'b1', date: '2026-12-15' }, { bookId: 'b2', date: '2026-12-16' }],
    streak: 16,
  }, '2026-12-21'));
  assert.deepEqual(r, [
    { kind: 'streak14', day: '2026-12-21' }, { kind: 'workout', day: '2026-12-20' },
    { kind: 'study', day: '2026-12-19' }, { kind: 'book', day: '2026-12-15' },
  ]);
  assert.equal(JSON.stringify(r).includes('segredo'), false);
  assert.deepEqual(J(s.fpBuildActivities(null, '2026-12-21')), []);
});

test('fpWeekLines: só o que veio liberado', () => {
  assert.deepEqual(J(s.fpWeekLines({ train_streak: 4, habit_pct: null })).map((x) => x[1]), ['4 dias treinados seguidos']);
  assert.deepEqual(J(s.fpWeekLines(null)), []);
});

test('SQL do perfil do amigo: RLS em tudo, anon sem acesso, sem policies abertas e sem dados sensíveis', () => {
  const sql = fs.readFileSync(new URL('../docs/supabase/2026-12-28-perfil-amigo.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '');
  for (const t of ['caverna_activity', 'caverna_wall', 'caverna_reactions']) assert.match(sql, new RegExp('alter table public\\.' + t + ' enable row level security'));
  assert.doesNotMatch(sql, /create policy/);
  for (const f of ['caverna_activity_put', 'caverna_friend_profile', 'caverna_react', 'caverna_wall_send', 'caverna_wall_list', 'caverna_wall_delete'])
    assert.match(sql, new RegExp('revoke all on function public\\.' + f));
  assert.doesNotMatch(sql, /mentor|finance|dream|weight|mood|insight/i);
});
