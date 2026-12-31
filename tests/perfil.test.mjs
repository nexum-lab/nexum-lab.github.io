import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFunctions } from './load-functions.mjs';

const s = loadFunctions(['PF_SHARE', 'pfColors', 'pfReserved', 'pfCleanUsername', 'pfUsernameError', 'pfInitials', 'pfNormalize', 'pfDefaultShare'], {}, 'perfil.js');
const J = (x) => JSON.parse(JSON.stringify(x));

test('pfCleanUsername: minúsculas, sem @ e sem símbolos', () => {
  assert.equal(s.pfCleanUsername('@Diego_Nicolato!'), 'diego_nicolato');
  assert.equal(s.pfCleanUsername('Ação Ruim'), 'aoruim');
  assert.equal(s.pfCleanUsername('a'.repeat(40)).length, 20);
  assert.equal(s.pfCleanUsername(null), '');
});

test('pfUsernameError: tamanho mínimo e nomes reservados', () => {
  assert.match(s.pfUsernameError('ab'), /3 caracteres/);
  assert.match(s.pfUsernameError('admin'), /reservado/);
  assert.equal(s.pfUsernameError('diego'), '');
});

test('pfInitials', () => {
  assert.equal(s.pfInitials('Diego Nicolato'), 'DN');
  assert.equal(s.pfInitials('diego'), 'D');
  assert.equal(s.pfInitials(''), '?');
});

test('pfNormalize: compartilhamento começa desligado e valores inválidos são corrigidos', () => {
  const p = J(s.pfNormalize({ username: '@Teste', display_name: 'x'.repeat(90), share: { streak: true, finance: true, study: 'sim' }, avatar_color: 'vermelho' }));
  assert.equal(p.username, 'teste');
  assert.equal(p.display_name.length, 40);
  assert.deepEqual(p.share, { streak: true, workouts: false, study: false, habits: false, books: false, bookpct: false, booksdone: false, trainstreak: false, screens: false, screenreviews: false, games: false, gamereviews: false, trophies: false });
  assert.equal(p.avatar_color, '#7c3aed');
  assert.equal(p.visible, true);
  assert.deepEqual(J(s.pfNormalize(null).share), { streak: false, workouts: false, study: false, habits: false, books: false, bookpct: false, booksdone: false, trainstreak: false, screens: false, screenreviews: false, games: false, gamereviews: false, trophies: false });
});

test('pfDefaultShare: perfil novo começa com tudo ligado (inclusive troféus); nunca algo sensível', () => {
  const d = J(s.pfDefaultShare());
  assert.ok(Object.keys(d).every((k) => d[k] === true));
  assert.ok(d.trophies && d.books && d.games && d.screens && d.gamereviews);
  assert.equal(Object.keys(d).some((k) => /financ|dream|mood|weight|mentor|note/i.test(k)), false);
});
