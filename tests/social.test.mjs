import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFunctions } from './load-functions.mjs';

const s = loadFunctions(['soNum', 'soKg', 'soDateBR', 'soTopLoads', 'soRecords', 'soCaption'], {}, 'social.js');
const J = (x) => JSON.parse(JSON.stringify(x));
const sess = (id, date, name, loads) => ({ id, date, exercises: [{ name, doneSets: loads.map((_, i) => i), actualLoads: Object.fromEntries(loads.map((l, i) => [i, l])) }] });

test('soRecords: só conta quando passa o histórico anterior', () => {
  const all = [sess('a', '2026-12-01', 'Supino', [80, 80]), sess('b', '2026-12-10', 'Supino', [82.5]), sess('c', '2026-12-20', 'Supino', [85, 80])];
  assert.deepEqual(J(s.soRecords(all[2], all)), [{ name: 'Supino', load: 85, prev: 82.5 }]);
  assert.deepEqual(J(s.soRecords(all[1], all)), [{ name: 'Supino', load: 82.5, prev: 80 }]);
});

test('soRecords: primeira vez, empate e queda não são recorde', () => {
  const a = sess('a', '2026-12-01', 'Supino', [80]), b = sess('b', '2026-12-05', 'Supino', [80]), c = sess('c', '2026-12-09', 'Supino', [70]);
  assert.deepEqual(J(s.soRecords(a, [a, b, c])), []);
  assert.deepEqual(J(s.soRecords(b, [a, b, c])), []);
  assert.deepEqual(J(s.soRecords(c, [a, b, c])), []);
  assert.deepEqual(J(s.soRecords(null, [])), []);
});

test('soRecords: séries não concluídas e nomes com caixa diferente', () => {
  const a = sess('a', '2026-12-01', 'supino reto', [80]);
  const b = { id: 'b', date: '2026-12-05', exercises: [{ name: 'Supino Reto ', doneSets: [0], actualLoads: { 0: 82, 1: 200 } }] };
  assert.equal(J(s.soRecords(b, [a, b]))[0].load, 82);
});

test('legendas e formatação', () => {
  assert.equal(s.soKg(82.5), '82,5 kg');
  assert.equal(s.soDateBR('2026-12-21'), '21/12');
  assert.match(s.soCaption('streak', { streak: 1, best: 4 }), /1 dia seguido/);
  assert.match(s.soCaption('pr', { records: [{ name: 'Supino', load: 85, prev: 82.5 }] }), /Supino: 85 kg \(antes 82,5 kg\)/);
  assert.match(s.soCaption('week', { habitsPct: null, workouts: 3, pages: 40, volume: 5000 }), /3 treino/);
});
