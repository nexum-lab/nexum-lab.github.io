import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFunctions } from './load-functions.mjs';

const base = loadFunctions(['FD_CATALOG'], {}, 'alimentos.js');
const s = loadFunctions(['fdNorm', 'fdPer100', 'fdSearch', 'fdOffParse', 'fdMineClean', 'fdMineUpsert', 'fdMineSorted'], { FD_MAX_MINE: 200 }, 'alimentos.js');
const J = (x) => JSON.parse(JSON.stringify(x));
const CAT = J(base.FD_CATALOG);

test('catálogo: linhas completas, sem duplicatas e kcal coerente com os macros', () => {
  const names = new Set();
  for (const r of CAT) {
    assert.equal(r.length, 7, r[0]);
    assert.ok(!names.has(r[0]), 'duplicado: ' + r[0]);
    names.add(r[0]);
    assert.ok(r[2] > 0 && r[3] >= 0, r[0]);
    const est = r[4] * 4 + r[5] * 4 + r[6] * 9;
    if (r[3] > 20 && !/Cerveja|Vinho|Caipirinha|Cachaça/.test(r[0])) assert.ok(Math.abs(est - r[3]) / r[3] < 0.35, `${r[0]}: ${est} vs ${r[3]}`);
  }
  assert.ok(CAT.length >= 120);
});

test('fdNorm e fdSearch: acento, apóstrofo e várias palavras', () => {
  assert.equal(s.fdNorm("McDonald's  Quarteirão"), 'mcdonalds quarteirao');
  const hit = (q) => J(s.fdSearch(q, CAT)).map((i) => CAT[i][0]);
  assert.ok(hit('quarteirao')[0].includes('Quarteirão'));
  assert.ok(hit('mc quarteirão').some((n) => n.includes('Mc Quarteirão com Queijo')));
  assert.ok(hit('mcdonalds big').some((n) => n.includes('Big Mac')));
  assert.ok(hit('COXINHA').length >= 1);
  assert.deepEqual(hit('   '), []);
  assert.deepEqual(hit('zzzzzz'), []);
});

test('fdPer100: converte a porção para 100 g', () => {
  const f = J(s.fdPer100(['Teste', 'X', 200, 530, 30, 37, 30]));
  assert.equal(f.kcal, 265);
  assert.equal(f.protein, 15);
  assert.equal(f.grams, 200);
});

test('fdOffParse: exige nome, código e algum nutriente', () => {
  const ok = J(s.fdOffParse({ code: '7891000100103', product_name: 'Leite', brands: 'Marca, Outra', nutriments: { 'energy-kcal_100g': '60', proteins_100g: 3 } }));
  assert.equal(ok.name, 'Leite · Marca');
  assert.equal(ok.kcal, 60);
  assert.equal(s.fdOffParse({ code: '123', product_name: 'X', nutriments: { proteins_100g: 1 } }), null);
  assert.equal(s.fdOffParse({ code: '7891000100103', product_name: 'X', nutriments: {} }), null);
  assert.equal(s.fdOffParse({ code: '7891000100103', nutriments: { proteins_100g: 1 } }), null);
  assert.equal(s.fdOffParse(null), null);
});

test('Meus alimentos: salva, atualiza pelo nome, edita pelo id e ordena por uso', () => {
  let l = J(s.fdMineUpsert([], { name: 'Marmita da Ana', kcal: 150, protein: 8, carbs: 20, fat: 4 }, '', 'a1'));
  assert.equal(l.length, 1);
  l = J(s.fdMineUpsert(l, { name: 'marmita da ana', kcal: 160, protein: 8, carbs: 20, fat: 4 }, '', 'zzz'));
  assert.equal(l.length, 1);
  assert.equal(l[0].id, 'a1');
  assert.equal(l[0].kcal, 160);
  l = J(s.fdMineUpsert(l, { name: 'Marmita nova', kcal: 100, protein: 1, carbs: 1, fat: 1 }, 'a1', 'zzz'));
  assert.equal(l.length, 1);
  assert.equal(l[0].name, 'Marmita nova');
  l = J(s.fdMineUpsert(l, { name: 'Outro', kcal: 10, protein: 0, carbs: 0, fat: 0 }, '', 'b2'));
  l[1].uses = 5;
  assert.equal(J(s.fdMineSorted(l))[0].name, 'Outro');
  assert.deepEqual(J(s.fdMineClean([{ id: 1, name: 'x' }, null, { id: 'q', name: ' ' }, 'a'])), []);
});
