import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadFunctions } from './load-functions.mjs';

let n = 0;
const f = loadFunctions(['parseRepsRange', 'parseProgramImport'], {
  uid: () => 'id' + ++n,
  trainingDayKeys: ['A', 'B', 'C', 'D', 'E', 'F'],
});

const plain = (v) => JSON.parse(JSON.stringify(v));
const sample = {
  treinos: [
    { nome: 'Treino A', foco: 'Peito / Ombro', exercicios: [
      { nome: 'Supino máquina', series: 4, reps: '6–10', carga: 46 },
      { nome: 'Abdominal', series: 3, reps: '10-15', carga: null },
    ] },
    { nome: 'Treino D', foco: 'Upper', exercicios: [{ nome: 'Supino reto', series: 4, reps: '6–10', carga: 20 }] },
  ],
};

test('parseRepsRange aceita faixas e número único', () => {
  assert.deepEqual(plain(f.parseRepsRange('6–10')), [6, 10]);
  assert.deepEqual(plain(f.parseRepsRange('8 a 12')), [8, 12]);
  assert.deepEqual(plain(f.parseRepsRange('12')), [12, 12]);
  assert.deepEqual(plain(f.parseRepsRange(undefined)), [8, 12]);
});

test('importa ficha no formato "treinos"', () => {
  const { program, error } = f.parseProgramImport(sample, 'Minha ficha');
  assert.equal(error, undefined);
  assert.equal(program.name, 'Minha ficha');
  assert.deepEqual(plain(program.days.map((d) => [d.key, d.label])), [['A', 'Peito / Ombro'], ['D', 'Upper']]);
  const ex = program.days[0].exercises;
  assert.equal(ex[0].sets, 4);
  assert.equal(ex[0].repsMin, 6);
  assert.equal(ex[0].repsMax, 10);
  assert.equal(ex[0].load, 46);
  assert.equal(ex[1].load, '');
  assert.equal(ex[0].rest, 90);
});

test('importa o arquivo de exemplo completo e rejeita lixo', () => {
  const real = JSON.parse(readFileSync(new URL('./fixtures/ficha_treino.json', import.meta.url), 'utf8'));
  const { program } = f.parseProgramImport(real);
  assert.equal(program.days.length, 4);
  assert.equal(program.days.reduce((s, d) => s + d.exercises.length, 0), 30);
  assert.ok(f.parseProgramImport({}).error);
  assert.ok(f.parseProgramImport('x').error);
  assert.ok(f.parseProgramImport({ treinos: [{ nome: 'A', exercicios: [] }] }).error);
});
