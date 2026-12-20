import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFunctions } from './load-functions.mjs';

const s = loadFunctions(
  ['DR_CATS', 'drBaseQuestions', 'drExtraQuestions', 'drQuestions', 'drNormalize', 'drProgress', 'drPick', 'drNextStep', 'drStreak', 'drExport'],
  {},
  'dream.js',
);
const J = (x) => JSON.parse(JSON.stringify(x));

test('drQuestions: casa tem perguntas extras logo após o cenário', () => {
  const qs = J(s.drQuestions('casa')),
    base = J(s.drQuestions('outro'));
  assert.ok(qs.length > base.length);
  assert.ok(qs.some((q) => q.k === 'h_rooms'));
  assert.equal(new Set(qs.map((q) => q.k)).size, qs.length);
  const i = qs.findIndex((q) => q.k === 'h_rooms');
  assert.ok(i < qs.findIndex((q) => q.k === 'hear'));
});

test('drNormalize: limites, categoria válida, horários e log', () => {
  const r = J(s.drNormalize({ list: [{ id: 'a', title: 'x'.repeat(200), cat: 'nada', a: { why: 'oi' }, steps: [{ id: '1', text: 't', due: 'x' }] }], remind: { t1: '99:99', on: false }, log: { '2026-12-20': ['a'], lixo: [1] } }));
  assert.equal(r.list[0].title.length, 80);
  assert.equal(r.list[0].cat, 'outro');
  assert.equal(r.list[0].steps[0].due, '');
  assert.equal(r.remind.t1, '07:30');
  assert.equal(r.remind.on, false);
  assert.deepEqual(Object.keys(r.log), ['2026-12-20']);
  assert.deepEqual(J(s.drNormalize(null)).list, []);
});

test('drProgress, drPick e drNextStep', () => {
  const d = { cat: 'outro', a: { why: 'x', where: '  ', see: 'y' }, steps: [{ text: 'a', done: true }, { text: 'b' }] };
  const p = J(s.drProgress(d));
  assert.equal(p.done, 2);
  assert.equal(J(s.drNextStep(d)).text, 'b');
  assert.equal(s.drPick([], '2026-12-20'), null);
  const list = [{ id: 'a' }, { id: 'b', done: true }, { id: 'c' }];
  const ids = new Set(['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23'].map((k) => s.drPick(list, k).id));
  assert.ok(!ids.has('b'));
});

test('drStreak conta dias seguidos (hoje ainda pendente não zera)', () => {
  const log = { '2026-12-18': ['a'], '2026-12-19': ['a'] };
  assert.equal(s.drStreak(log, '2026-12-20'), 2);
  log['2026-12-20'] = ['a'];
  assert.equal(s.drStreak(log, '2026-12-20'), 3);
  assert.equal(s.drStreak({}, '2026-12-20'), 0);
});

test('drExport: agrupa respostas preenchidas e traz a instrução de imagem', () => {
  const r = J(s.drExport({ title: 'Minha casa', cat: 'casa', a: { why: 'Família', h_rooms: '3 quartos', see: '' }, steps: [{ text: 'Poupar', due: '2027-01-10', done: false }] }));
  assert.equal(r.sonho, 'Minha casa');
  assert.equal(r.categoria, 'Casa');
  assert.equal(r.descricao['O sonho']['Por que esse sonho é importante para você'], 'Família');
  assert.equal(r.descricao['Detalhes específicos']['Cômodos: quantos e como é cada um'], '3 quartos');
  assert.equal(JSON.stringify(r.descricao).includes('"O que você VÊ'), false);
  assert.equal(r.compromissos[0].prazo, '2027-01-10');
  assert.match(r.instrucao_para_ia, /imagem/);
});
