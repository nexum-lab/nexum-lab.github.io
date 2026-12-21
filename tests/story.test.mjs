import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFunctions } from './load-functions.mjs';

const s = loadFunctions(['BK_STORY_STYLES', 'bkRatingLabel', 'bkWrapText', 'bkFitReview', 'bkStoryClean', 'bkCaption'], {}, 'story.js');
const J = (x) => JSON.parse(JSON.stringify(x));
const measure = (t) => String(t).length * 10;

test('bkRatingLabel: vírgula e meio ponto', () => {
  assert.equal(s.bkRatingLabel(9.5), '9,5');
  assert.equal(s.bkRatingLabel(8), '8');
  assert.equal(s.bkRatingLabel(9.74), '9,5');
  assert.equal(s.bkRatingLabel(99), '10');
  assert.equal(s.bkRatingLabel(-3), '0');
});

test('bkWrapText: quebra por largura, respeita parágrafos e corta com reticências', () => {
  const r = J(s.bkWrapText(measure, 'um dois tres quatro cinco', 100, 10));
  assert.deepEqual(r.lines, ['um dois', 'tres', 'quatro', 'cinco']);
  assert.equal(r.truncated, false);
  const p = J(s.bkWrapText(measure, 'a b\n\nc d', 100, 10));
  assert.deepEqual(p.lines, ['a b', '', 'c d']);
  const t = J(s.bkWrapText(measure, 'um dois tres quatro cinco seis sete oito', 100, 2));
  assert.equal(t.truncated, true);
  assert.equal(t.lines.length, 2);
  assert.ok(t.lines[1].endsWith('…'));
  assert.ok(measure(t.lines[1]) <= 100);
  const long = J(s.bkWrapText(measure, 'palavragigantesemespaco', 100, 3));
  assert.equal(long.lines.length, 1);
});

test('bkFitReview: texto curto usa fonte grande; longo desce e, no limite, corta', () => {
  const mk = (size) => (t) => String(t).length * (size / 4);
  const short = J(s.bkFitReview(mk, 'Muito bom, recomendo.', 800, 600));
  assert.equal(short.size, 46);
  const long = J(s.bkFitReview(mk, 'palavra '.repeat(400), 800, 500));
  assert.ok(long.size < 46);
  assert.ok(long.lines.length * long.lineHeight <= 500 + long.lineHeight);
});

test('bkStoryClean: nota válida, resenha limitada e estilo padrão', () => {
  assert.deepEqual(J(s.bkStoryClean({ rating: 9.3, review: 'x'.repeat(900), storyStyle: 'zzz' })), { rating: 9.5, review: 'x'.repeat(700), style: 'roxo' });
  assert.equal(J(s.bkStoryClean({ rating: 11 })).rating, null);
  assert.equal(J(s.bkStoryClean({})).rating, null);
  assert.equal(J(s.bkStoryClean({ storyStyle: 'noite' })).style, 'noite');
});

test('bkCaption: título, autor, nota e resenha', () => {
  const t = s.bkCaption({ title: 'Hábitos Atômicos', author: 'James Clear', rating: 9.5, review: 'Muito bom.' });
  assert.match(t, /“Hábitos Atômicos”, de James Clear/);
  assert.match(t, /Nota: 9,5\/10/);
  assert.match(t, /Muito bom\./);
  assert.match(t, /#NexumLab/);
  assert.doesNotMatch(s.bkCaption({ title: 'X' }), /Nota/);
});
