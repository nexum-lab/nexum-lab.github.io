import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFunctions } from './load-functions.mjs';

const s = loadFunctions(
  ['mdText', 'mdMinutes', 'mdDoseKey', 'mdNormalize', 'mdDosesFor', 'mdDoseStatus', 'mdStockDays', 'mdPillsLabel', 'mdDaysLabel'],
  { MD_DATE: /^\d{4}-\d{2}-\d{2}$/, MD_TIME: /^([01]\d|2[0-3]):[0-5]\d$/, MD_WINDOW_MIN: 60, MD_DAYS: ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] },
  'meds.js',
);
const J = (x) => JSON.parse(JSON.stringify(x));

test('mdNormalize: limpa o inválido, ordena horários e mantém o válido', () => {
  const m = J(s.mdNormalize({
    hideName: true,
    list: [
      { id: 'a', name: '  Losartana ', dose: '50 mg', pills: 0.1, forWho: 'Mãe', times: ['20:00', '08:00', 'xx', '08:00'], days: [1, 9, 3], end: '2026-13', stock: '12' },
      { id: 'b', name: '', times: ['08:00'] },
      { id: '!!', name: 'ruim' },
      { name: 'sem id' },
    ],
    log: { '2026-12-24': { 'a_08:00': { s: 'taken', n: 1 }, 'a_20:00': { s: 'lixo' } }, ruim: {} },
  }));
  assert.equal(m.hideName, true);
  assert.equal(m.list.length, 1);
  assert.deepEqual(m.list[0], { id: 'a', name: 'Losartana', dose: '50 mg', pills: 0.25, forWho: 'Mãe', times: ['08:00', '20:00'], days: [1, 3], end: '', stock: 12, paused: false });
  assert.deepEqual(m.log, { '2026-12-24': { 'a_08:00': { s: 'taken', snooze: '', n: 1 } } });
  assert.deepEqual(J(s.mdNormalize(null)), { list: [], log: {}, hideName: false });
});

test('mdDosesFor e mdDoseStatus: dia, pausa, janela de cobrança e adiamento', () => {
  const meds = s.mdNormalize({ list: [{ id: 'a', name: 'X', times: ['08:00', '20:00'], days: [4] }, { id: 'p', name: 'Y', times: ['09:00'], paused: true }] });
  assert.deepEqual(J(s.mdDosesFor(meds, '2026-12-24', 4)).map((d) => d.key), ['a_08:00', 'a_20:00']);
  assert.deepEqual(J(s.mdDosesFor(meds, '2026-12-25', 5)), []);
  const d = { key: 'a_08:00', time: '08:00' };
  assert.equal(s.mdDoseStatus(meds, d, '2026-12-24', 7 * 60), 'upcoming');
  assert.equal(s.mdDoseStatus(meds, d, '2026-12-24', 8 * 60 + 20), 'due');
  assert.equal(s.mdDoseStatus(meds, d, '2026-12-24', 9 * 60 + 1), 'missed');
  meds.log['2026-12-24'] = { 'a_08:00': { s: '', snooze: '08:30', n: 0 } };
  assert.equal(s.mdDoseStatus(meds, d, '2026-12-24', 8 * 60 + 10), 'snoozed');
  assert.equal(s.mdDoseStatus(meds, d, '2026-12-24', 8 * 60 + 31), 'due');
  meds.log['2026-12-24'] = { 'a_08:00': { s: 'taken', snooze: '', n: 1 } };
  assert.equal(s.mdDoseStatus(meds, d, '2026-12-24', 8 * 60 + 31), 'taken');
});

test('estoque e rótulos', () => {
  assert.equal(s.mdStockDays({ stock: 10, pills: 1, times: ['08:00', '20:00'] }), 5);
  assert.equal(s.mdStockDays({ stock: 1, pills: 2, times: ['08:00'] }), 0);
  assert.equal(s.mdStockDays({ stock: null, pills: 1, times: ['08:00'] }), null);
  assert.equal(s.mdPillsLabel(1), '1 comprimido');
  assert.equal(s.mdPillsLabel(0.5), '0,5 comprimido');
  assert.equal(s.mdPillsLabel(2), '2 comprimidos');
  assert.equal(s.mdDaysLabel([0, 1, 2, 3, 4, 5, 6]), 'todos os dias');
  assert.equal(s.mdDaysLabel([1, 3]), 'Seg, Qua');
});
