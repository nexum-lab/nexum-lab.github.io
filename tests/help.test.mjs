import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadFunctions } from './load-functions.mjs';

const s = loadFunctions(['HELP_SECTIONS', 'helpMatches'], {}, 'help.js');
const J = (x) => JSON.parse(JSON.stringify(x));
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('guia: toda seção tem título, resumo e passos, com ids únicos', () => {
  const secs = J(s.HELP_SECTIONS);
  assert.ok(secs.length >= 10);
  assert.equal(new Set(secs.map((x) => x.id)).size, secs.length);
  for (const x of secs) {
    assert.ok(x.title && x.what && x.steps.length, x.id);
  }
});

test('guia: as páginas citadas existem no index.html', () => {
  for (const x of J(s.HELP_SECTIONS)) if (x.page) assert.ok(html.includes(`id="page-${x.page}"`), x.page);
});

test('guia: busca por palavra', () => {
  const sec = J(s.HELP_SECTIONS).find((x) => x.id === 'hoje');
  assert.equal(s.helpMatches(sec, 'água'), true);
  assert.equal(s.helpMatches(sec, 'zzzz'), false);
  assert.equal(s.helpMatches(sec, ''), true);
});

test('guia: cobre stories e administração, e a administração só aparece para a administradora', () => {
  const ids = J(s.HELP_SECTIONS).map((x) => x.id);
  assert.ok(ids.includes('stories') && ids.includes('admin'));
  const src = fs.readFileSync(new URL('../help.js', import.meta.url), 'utf8');
  assert.match(src, /\["mentor", "admin"\]\.includes\(s\.id\)/);
  const all = JSON.stringify(J(s.HELP_SECTIONS));
  for (const t of ['Calorias automáticas', 'Hora de dormir', 'Continuar usando', 'Aguardando aprovação']) assert.ok(all.includes(t), t);
});
