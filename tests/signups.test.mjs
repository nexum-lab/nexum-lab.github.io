import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newSignups, signupPushText } from '../supabase/functions/caverna-push-reminders/signups.ts';

test('newSignups: só pendentes ainda não avisados e que não são admin', () => {
  const rows = [
    { user_id: 'a', status: 'pending', signup_notified_at: null },
    { user_id: 'b', status: 'pending', signup_notified_at: '2026-12-23T10:00:00Z' },
    { user_id: 'c', status: 'approved', signup_notified_at: null },
    { user_id: 'adm', status: 'pending', signup_notified_at: null },
    { user_id: 'd', status: 'rejected', signup_notified_at: null },
  ];
  assert.deepEqual(newSignups(rows, ['adm']).map((r) => r.user_id), ['a']);
});

test('newSignups: sem a coluna (migração não aplicada) nada é enviado', () => {
  assert.deepEqual(newSignups([{ user_id: 'a', status: 'pending' }], []), []);
  assert.deepEqual(newSignups(undefined, []), []);
});

test('signupPushText: com e sem e-mail', () => {
  assert.match(signupPushText('ana@exemplo.com'), /^ana@exemplo\.com pediu acesso/);
  assert.match(signupPushText(''), /^Alguém pediu acesso/);
  assert.ok(signupPushText('x'.repeat(200)).length < 200);
});
