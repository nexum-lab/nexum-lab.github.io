import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFunctions } from './load-functions.mjs';

const s = loadFunctions(['acGateText'], {}, 'acesso.js');
const J = (x) => JSON.parse(JSON.stringify(x));

test('acGateText: pendente e recusado têm mensagens diferentes', () => {
  assert.match(J(s.acGateText('pending')).title, /Aguardando/);
  assert.match(J(s.acGateText('rejected')).title, /não aprovado/);
  assert.match(J(s.acGateText('qualquer')).title, /Aguardando/);
});
