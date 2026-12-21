import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wallPushDecision, wallPushText } from '../supabase/functions/caverna-push-reminders/wall.ts';

const now = Date.parse('2026-12-21T12:00:00Z');
const fresh = { created_at: '2026-12-21T11:59:40Z', pushed_at: null };

test('wallPushDecision: só avisa recado novo, ainda sem aviso, com interruptor ligado e fora do intervalo', () => {
  assert.equal(wallPushDecision(fresh, true, null, now), 'send');
  assert.equal(wallPushDecision(fresh, undefined, null, now), 'send');
  assert.equal(wallPushDecision(null, true, null, now), 'missing');
  assert.equal(wallPushDecision({ created_at: '2026-12-21T11:50:00Z', pushed_at: null }, true, null, now), 'stale');
  assert.equal(wallPushDecision({ created_at: 'x', pushed_at: null }, true, null, now), 'stale');
  assert.equal(wallPushDecision({ ...fresh, pushed_at: '2026-12-21T11:59:50Z' }, true, null, now), 'already');
  assert.equal(wallPushDecision(fresh, false, null, now), 'off');
  assert.equal(wallPushDecision(fresh, true, '2026-12-21T11:55:00Z', now), 'throttled');
  assert.equal(wallPushDecision(fresh, true, '2026-12-21T11:40:00Z', now), 'send');
});

test('wallPushText: só o nome de quem escreveu, sem texto do recado', () => {
  assert.equal(wallPushText('Ana'), '💬 Ana deixou um recado no seu mural');
  assert.equal(wallPushText(''), '💬 Você recebeu um recado no seu mural');
  assert.ok(wallPushText('x'.repeat(100)).length < 80);
});
