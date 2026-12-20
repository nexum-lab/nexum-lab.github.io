import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFunctions } from './load-functions.mjs';

const { bookIsbnNorm, bookIsbnOk } = loadFunctions(['bookIsbnNorm', 'bookIsbnOk']);

test('ISBN: normaliza hífens/espaços e mantém o X final', () => {
  assert.equal(bookIsbnNorm('978-0-306-40615-7'), '9780306406157');
  assert.equal(bookIsbnNorm(' 0-8044-2957-x '), '080442957X');
  assert.equal(bookIsbnNorm(null), '');
});

test('ISBN-13 e ISBN-10: valida o dígito verificador', () => {
  assert.equal(bookIsbnOk('9780306406157'), true);
  assert.equal(bookIsbnOk('9780306406158'), false);
  assert.equal(bookIsbnOk('0306406152'), true);
  assert.equal(bookIsbnOk('080442957X'), true);
  assert.equal(bookIsbnOk('0306406153'), false);
});

test('ISBN: rejeita EAN de produto comum e tamanhos inválidos', () => {
  assert.equal(bookIsbnOk('7891000100103'), false); // EAN-13 que não é livro (prefixo 789)
  assert.equal(bookIsbnOk('12345'), false);
  assert.equal(bookIsbnOk(''), false);
});

const { isWaterHabit } = loadFunctions(['isWaterHabit']);
test('isWaterHabit: reconhece hábitos de água ativos', () => {
  assert.equal(isWaterHabit({ name: 'Beber a meta de água' }), true);
  assert.equal(isWaterHabit({ name: 'Hidratação' }), true);
  assert.equal(isWaterHabit({ name: 'Beber agua' }), true);
  assert.equal(isWaterHabit({ name: 'Beber água', active: false }), false);
  assert.equal(isWaterHabit({ name: 'Ler 10 páginas' }), false);
  assert.equal(isWaterHabit(null), false);
});
