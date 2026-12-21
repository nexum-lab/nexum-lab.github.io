import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadFunctions } from './load-functions.mjs';

const PL_TABS = [{ k: 'streak' }, { k: 'workouts' }, { k: 'study' }, { k: 'habits' }, { k: 'trainstreak' }];
const s = loadFunctions(['plValueText', 'plRank', 'plPayload', 'plAnyShared', 'plMedal', 'plTrainStreak'], { PL_TABS }, 'placar.js');
const J = (x) => JSON.parse(JSON.stringify(x));

test('plRank: ordena, ignora quem não compartilhou e empata na mesma posição', () => {
  const r = J(s.plRank([
    { user_id: 'a', workouts: 3 }, { user_id: 'b', workouts: null }, { user_id: 'c', workouts: 5 }, { user_id: 'd', workouts: 3 }, { user_id: 'e' },
  ], 'workouts'));
  assert.deepEqual(r.map((x) => [x.user_id, x.pos]), [['c', 1], ['a', 2], ['d', 2]]);
  assert.deepEqual(J(s.plRank(null, 'x')), []);
});

test('plPayload: só envia o que está liberado e limita valores', () => {
  const nums = { streak: 9, workouts: 4, study_min: 120, habit_pct: 150 };
  assert.deepEqual(J(s.plPayload({}, nums)), { streak: null, workouts: null, study_min: null, habit_pct: null, train_streak: null });
  assert.deepEqual(J(s.plPayload({ streak: true, habits: true }, nums)), { streak: 9, workouts: null, study_min: null, habit_pct: 100, train_streak: null });
  assert.equal(s.plPayload({ streak: 'true' }, nums).streak, null);
  assert.equal(s.plPayload({ streak: true }, { streak: -3 }).streak, 0);
});

test('plAnyShared, plMedal e textos neutros', () => {
  assert.equal(s.plAnyShared({ streak: false }), false);
  assert.equal(s.plAnyShared({ study: true }), true);
  assert.equal(s.plAnyShared(null), false);
  assert.equal(s.plMedal(1), '🥇');
  assert.equal(s.plMedal(5), '5º');
  assert.equal(s.plValueText('workouts', 1), '1 treino');
  assert.equal(s.plValueText('streak', 4), '4 dias seguidos');
  assert.equal(s.plValueText('habits', 80), '80% dos hábitos');
});

test('SQL do placar: sem escrita direta, funções revogadas de anon, nada sensível', () => {
  const sql = fs.readFileSync(new URL('../docs/supabase/2026-12-25-placar.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '');
  assert.match(sql, /enable row level security/);
  assert.doesNotMatch(sql, /for (insert|update|delete|all) to authenticated\s+using \(user_id = auth\.uid\(\)\)/);
  for (const f of ['caverna_stats_put', 'caverna_stats_clear', 'caverna_board']) assert.match(sql, new RegExp('revoke all on function public\\.' + f));
  assert.doesNotMatch(sql, /mentor|finance|dream|weight|mood/i);
});

test('plTrainStreak: dias seguidos com treino; hoje sem treino não zera', () => {
  const ss = ['2026-12-18', '2026-12-19', '2026-12-20'].map((date) => ({ date }));
  assert.equal(s.plTrainStreak(ss, '2026-12-20'), 3);
  assert.equal(s.plTrainStreak(ss, '2026-12-21'), 3);
  assert.equal(s.plTrainStreak(ss, '2026-12-22'), 0);
  assert.equal(s.plTrainStreak([{ date: '2026-12-21' }, { date: '2026-12-19' }], '2026-12-21'), 1);
  assert.equal(s.plTrainStreak(null, '2026-12-21'), 0);
  assert.equal(s.plPayload({ trainstreak: true }, { train_streak: 4 }).train_streak, 4);
});
