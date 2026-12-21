import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inactiveBase, daysInactive, adminAlerts, dueBlocks, pendingWarnPush } from '../supabase/functions/caverna-push-reminders/inactivity.ts';

const NOW = Date.parse('2026-12-23T12:00:00Z');
const d = (n) => new Date(NOW - n * 86400000).toISOString();
const row = (id, x = {}) => ({ user_id: id, status: 'approved', requested_at: d(60), decided_at: d(59), last_seen_at: d(1), ...x });

test('base de inatividade usa o mais recente entre acesso, «manter» e aprovação', () => {
  assert.equal(daysInactive(row('a', { last_seen_at: d(12) }), NOW), 12);
  assert.equal(daysInactive(row('a', { last_seen_at: d(12), kept_at: d(2) }), NOW), 2);
  assert.equal(daysInactive(row('a', { last_seen_at: null, decided_at: d(5) }), NOW), 5);
  assert.ok(inactiveBase(row('a')) > 0);
});

test('alerta ao admin: só aprovadas, não-admin, ≥ 10 dias, sem aviso e sem alerta já enviado', () => {
  const rows = [
    row('a', { last_seen_at: d(11) }),
    row('b', { last_seen_at: d(9) }),
    row('c', { last_seen_at: d(30), status: 'blocked' }),
    row('adm', { last_seen_at: d(40) }),
    row('d', { last_seen_at: d(20), warn_deadline: d(-2) }),
    row('e', { last_seen_at: d(15), admin_notified_at: d(3) }),
    row('f', { last_seen_at: d(15), admin_notified_at: d(30) }),
  ];
  assert.deepEqual(adminAlerts(rows, NOW, ['adm']).map((r) => r.user_id), ['a', 'f']);
});

test('bloqueio automático só depois do prazo do aviso', () => {
  const rows = [row('a', { warn_deadline: d(1) }), row('b', { warn_deadline: d(-1) }), row('c'), row('adm', { warn_deadline: d(1) }), row('x', { status: 'blocked', warn_deadline: d(1) })];
  assert.deepEqual(dueBlocks(rows, NOW, ['adm']).map((r) => r.user_id), ['a']);
});

test('push do aviso: uma vez só', () => {
  const rows = [row('a', { warn_deadline: d(-2) }), row('b', { warn_deadline: d(-2), warn_pushed_at: d(0) }), row('c')];
  assert.deepEqual(pendingWarnPush(rows, []).map((r) => r.user_id), ['a']);
});
