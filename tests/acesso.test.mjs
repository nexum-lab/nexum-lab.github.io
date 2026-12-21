import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFunctions } from './load-functions.mjs';

const s = loadFunctions(["acGateText"], {}, 'acesso.js');
const J = (x) => JSON.parse(JSON.stringify(x));

test('acGateText: pendente e recusado têm mensagens diferentes', () => {
  assert.match(J(s.acGateText('pending')).title, /Aguardando/);
  assert.match(J(s.acGateText('rejected')).title, /não aprovado/);
  assert.match(J(s.acGateText('qualquer')).title, /Aguardando/);
});

const s2 = loadFunctions(['acBaseMs', 'acDaysSince', 'acIsInactive', 'acSeenLabel', 'acWarnDefault'], { AC_INACTIVE_DAYS: 10, AC_WARN_DAYS: 3 }, 'acesso.js');
const NOW = Date.parse('2026-12-23T12:00:00Z');
const dd = (n) => new Date(NOW - n * 86400000).toISOString();

test('inatividade: dias, limite de 10 dias e «manter» zera a contagem', () => {
  const r = { status: 'approved', requested_at: dd(60), decided_at: dd(59), last_seen_at: dd(11) };
  assert.equal(s2.acDaysSince(r, NOW), 11);
  assert.equal(s2.acIsInactive(r, NOW), true);
  assert.equal(s2.acIsInactive({ ...r, last_seen_at: dd(9) }, NOW), false);
  assert.equal(s2.acIsInactive({ ...r, kept_at: dd(1) }, NOW), false);
  assert.equal(s2.acIsInactive({ ...r, status: 'blocked' }, NOW), false);
  assert.match(s2.acSeenLabel(r, NOW), /há 11 dias/);
  assert.match(s2.acWarnDefault(12), /12 dias.*3 dias.*Continuar usando/);
});

test('acGateText: conta bloqueada', () => {
  assert.match(J(s.acGateText('blocked')).title, /bloqueada/);
});
