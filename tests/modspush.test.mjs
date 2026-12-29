import { test } from 'node:test';
import assert from 'node:assert/strict';
import { offModules } from '../supabase/functions/caverna-push-reminders/modules.ts';
import { dueNudges, nudgePrefs } from '../supabase/functions/caverna-push-reminders/nudges.ts';
import { dueMedNudges } from '../supabase/functions/caverna-push-reminders/meds.ts';

test('offModules lê payload.modules.off com segurança', () => {
  assert.deepEqual([...offModules(null)], []);
  assert.deepEqual([...offModules({ modules: { off: 'x' } })], []);
  assert.deepEqual([...offModules({ modules: { off: ['meds', 'study'] } })].sort(), ['meds', 'study']);
});

const now = { date: '2026-12-24', time: '14:00', weekday: 4 };
const base = { habits: [{ id: 'h1', name: 'Ler', frequency: 'daily' }], checks: {} };

test('«dia parado» (hábitos) não sai com Hábitos oculto, e sai sem ocultar', () => {
  const prefs = nudgePrefs(base);
  assert.ok(dueNudges(now, base, prefs, new Set()).some((n) => n.kind === 'idle'));
  const off = { ...base, modules: { off: ['habits'] } };
  assert.ok(!dueNudges(now, off, nudgePrefs(off), new Set()).some((n) => n.kind === 'idle'));
});

test('revisão de estudo, sonhos e regras somem quando o módulo está oculto', () => {
  const p = {
    ...base,
    study: { lessons: [{ title: 'A', done: true, rev: [{ on: '2026-12-20', done: false }] }], reviewTime: '14:00' },
    dreams: { list: [{ id: 'd1', title: 'Casa' }], remind: { t1: '14:00' } },
    exec: { rules: [{ id: 'r1', when: 'x', then: 'y', time: '14:00' }] },
  };
  const kinds = (pl) => dueNudges(now, pl, nudgePrefs(pl), new Set()).map((n) => n.kind);
  const on = kinds(p);
  assert.ok(on.includes('as_revisao_s') && on.includes('as_sonho_a_s') && on.includes('as_r1_s'));
  const off = kinds({ ...p, modules: { off: ['study', 'dream', 'exec'] } });
  assert.ok(!off.includes('as_revisao_s') && !off.includes('as_sonho_a_s') && !off.includes('as_r1_s'));
});

test('medicação oculta não cobra dose', () => {
  const p = { meds: { list: [{ id: 'm1', name: 'X', pills: 1, times: ['14:00'], days: [0, 1, 2, 3, 4, 5, 6] }], log: {} } };
  assert.equal(dueMedNudges(now, p, new Set()).length, 1);
  assert.equal(dueMedNudges(now, { ...p, modules: { off: ['meds'] } }, new Set()).length, 0);
});
