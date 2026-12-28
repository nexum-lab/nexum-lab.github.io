import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dueMedNudges, medText } from '../supabase/functions/caverna-push-reminders/meds.ts';

const med = { id: 'm1', name: 'Losartana', dose: '50 mg', pills: 1, forWho: '', times: ['08:00'], days: [0, 1, 2, 3, 4, 5, 6], paused: false };
const mk = (over = {}, log = {}, hideName = false) => ({ meds: { list: [{ ...med, ...over }], log: { '2026-12-24': log }, hideName } });
const at = (time, weekday = 4) => ({ date: '2026-12-24', time, weekday });
const none = new Set();

test('antes do horário não avisa; no horário avisa; fora da janela não avisa', () => {
  assert.equal(dueMedNudges(at('07:59'), mk(), none).length, 0);
  const n = dueMedNudges(at('08:00'), mk(), none);
  assert.equal(n.length, 1);
  assert.equal(n[0].title, '💊 Hora do remédio');
  assert.match(n[0].body, /Tomar Losartana 50 mg \(1 comprimido\)/);
  assert.equal(n[0].stage, 0);
  assert.equal(dueMedNudges(at('09:06'), mk(), none).length, 0);
});

test('cobra a cada 5 minutos: uma etapa por janela, sem repetir a já enviada', () => {
  const sent = new Set(['m1_08:00|0']);
  assert.equal(dueMedNudges(at('08:03'), mk(), sent).length, 0);
  const n = dueMedNudges(at('08:05'), mk(), sent);
  assert.equal(n.length, 1);
  assert.equal(n[0].stage, 1);
  assert.equal(n[0].title, '💊 Remédio atrasado');
  assert.match(n[0].body, /Pendente há 5 min/);
  // o Cron pode perder um minuto: ainda dentro da janela de 5 min envia a etapa
  assert.equal(dueMedNudges(at('08:09'), mk(), sent).length, 1);
});

test('em 1 hora: 12 cobranças e um último aviso «não confirmada», depois silêncio', () => {
  const stages = [];
  for (let m = 0; m <= 70; m++) {
    const time = `${String(8 + Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    for (const x of dueMedNudges(at(time), mk(), new Set(stages.map((s) => `m1_08:00|${s}`)))) stages.push(x.stage);
  }
  assert.deepEqual(stages, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  const last = dueMedNudges(at('09:00'), mk(), new Set(stages.slice(0, 12).map((s) => `m1_08:00|${s}`)));
  assert.equal(last[0].title, '💊 Dose não confirmada');
});

test('marcar como feito ou pulado para os avisos', () => {
  assert.equal(dueMedNudges(at('08:05'), mk({}, { 'm1_08:00': { s: 'taken' } }), none).length, 0);
  assert.equal(dueMedNudges(at('08:05'), mk({}, { 'm1_08:00': { s: 'skipped' } }), none).length, 0);
});

test('adiar: silêncio até o novo horário e depois cobra com etapas próprias', () => {
  const log = { 'm1_08:00': { s: '', snooze: '08:20' } };
  assert.equal(dueMedNudges(at('08:10'), mk({}, log), none).length, 0);
  const n = dueMedNudges(at('08:20'), mk({}, log), new Set(['m1_08:00|0']));
  assert.equal(n.length, 1);
  assert.equal(n[0].stage, 100);
});

test('dias da semana, pausa e data final', () => {
  assert.equal(dueMedNudges(at('08:00', 4), mk({ days: [1, 2] }), none).length, 0);
  assert.equal(dueMedNudges(at('08:00', 1), mk({ days: [1, 2] }), none).length, 1);
  assert.equal(dueMedNudges(at('08:00'), mk({ paused: true }), none).length, 0);
  assert.equal(dueMedNudges(at('08:00'), mk({ end: '2026-12-23' }), none).length, 0);
  assert.equal(dueMedNudges(at('08:00'), mk({ end: '2026-12-24' }), none).length, 1);
});

test('remédio para outra pessoa e nome escondido', () => {
  const other = dueMedNudges(at('08:00'), mk({ forWho: 'Mãe' }), none)[0];
  assert.match(other.body, /Dar Losartana 50 mg \(1 comprimido\) à Mãe/);
  assert.match(other.body, /«Dei»/);
  const hid = dueMedNudges(at('08:00'), mk({ forWho: 'Mãe' }, {}, true), none)[0];
  assert.ok(!/Losartana/.test(hid.body));
  assert.match(hid.body, /Dar o remédio das 08:00 à Mãe/);
  assert.ok(!/Losartana/.test(medText(med, '08:00', true, 10, true).body));
});

test('payload inválido ou sem medicação não envia nada', () => {
  for (const p of [null, {}, { meds: null }, { meds: { list: 'x' } }, { meds: { list: [null, { id: '!!', times: ['08:00'] }] } }]) {
    assert.deepEqual(dueMedNudges(at('08:00'), p, none), []);
  }
});
