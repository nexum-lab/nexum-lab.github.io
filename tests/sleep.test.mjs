import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shiftTime, summaryTime } from '../supabase/functions/caverna-push-reminders/sleep.ts';
import { loadFunctions } from './load-functions.mjs';

test('shiftTime: antes de dormir, inclusive virando a meia-noite', () => {
  assert.equal(shiftTime('23:00', -30), '22:30');
  assert.equal(shiftTime('00:10', -30), '23:40');
  assert.equal(shiftTime('08:00', -60), '07:00');
  assert.equal(shiftTime('00:00', -60), '23:00');
  assert.equal(shiftTime('25:00', -30), null);
  assert.equal(shiftTime('', -30), null);
});

test('summaryTime: 30 min antes de dormir, ou 23:30 sem horário', () => {
  assert.equal(summaryTime({ profile: { sleepTime: '08:00' } }), '07:30');
  assert.equal(summaryTime({ profile: { sleepTime: '22:00' } }), '21:30');
  assert.equal(summaryTime({}), '23:30');
  assert.equal(summaryTime({ profile: { sleepTime: 'xx' } }), '23:30');
});

const s = loadFunctions(['obShiftTime'], {}, 'onboarding.js');
test('app e servidor calculam o mesmo horário', () => {
  for (const t of ['23:00', '00:10', '08:00', '07:45']) for (const d of [-30, -60]) assert.equal(s.obShiftTime(t, d), shiftTime(t, d));
  assert.equal(s.obShiftTime('', -30), '');
});
