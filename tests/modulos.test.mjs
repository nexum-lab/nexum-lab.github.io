import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFunctions } from './load-functions.mjs';

const MODS = [
  { id: 'habits', pages: ['habits'], dp: ['habitos'], quick: ['habit'], quests: ['habits'] },
  { id: 'training', pages: ['training'], dp: ['treino'], quick: ['workout'], quests: ['workout'] },
  { id: 'nutrition', pages: ['nutrition'], dp: ['add_food', 'macros', 'agua'], quick: ['food', 'water'], quests: ['water'] },
];
const s = loadFunctions(['moNormalize', 'moIsOn', 'moPageOk', 'moDpOk', 'moQuickOk', 'moQuestOk', 'moSet'], { MO_MODULES: MODS }, 'modulos.js');
const J = (x) => JSON.parse(JSON.stringify(x));

test('moNormalize: só ids conhecidos, sem repetir; vazio = tudo ligado', () => {
  assert.deepEqual(J(s.moNormalize(null)), { off: [] });
  assert.deepEqual(J(s.moNormalize({ off: ['habits', 'habits', 'xx', 5, 'training'] })), { off: ['habits', 'training'] });
  assert.deepEqual(J(s.moNormalize({ off: 'habits' })), { off: [] });
});

test('páginas, painel, ＋ e placar respeitam o módulo desligado', () => {
  const m = { off: ['training', 'nutrition'] };
  assert.equal(s.moPageOk(m, 'training'), false);
  assert.equal(s.moPageOk(m, 'habits'), true);
  assert.equal(s.moPageOk(m, 'today'), true); // páginas sem módulo ficam sempre ligadas
  assert.equal(s.moDpOk(m, 'agua'), false);
  assert.equal(s.moDpOk(m, 'habitos'), true);
  assert.equal(s.moQuickOk(m, 'workout'), false);
  assert.equal(s.moQuickOk(m, 'habit'), true);
  assert.equal(s.moQuestOk(m, 'water'), false);
  assert.equal(s.moQuestOk(null, 'water'), true);
});

test('moSet liga e desliga sem mexer nos outros e ignora id desconhecido', () => {
  let m = s.moSet(null, 'habits', false);
  assert.deepEqual(J(m), { off: ['habits'] });
  m = s.moSet(m, 'training', false);
  assert.deepEqual(J(m), { off: ['habits', 'training'] });
  m = s.moSet(m, 'habits', true);
  assert.deepEqual(J(m), { off: ['training'] });
  assert.deepEqual(J(s.moSet(m, 'nada', false)), { off: ['training'] });
  assert.equal(s.moIsOn(m, 'habits'), true);
});
