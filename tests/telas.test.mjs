import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadFunctions } from './load-functions.mjs';

const TV_POSTER_RE = /^https:\/\/image\.tmdb\.org\/t\/p\/(w\d{2,3}|original)\/[A-Za-z0-9_.-]+\.(jpg|png)$/;
const TV_STATUS = { m: [['seen'], ['want']], s: [['watching'], ['seen'], ['dropped'], ['want']] };
const s = loadFunctions(['tvPosterOk', 'tvStars', 'tvNormalizeItem', 'tvPayload', 'tvSafeShared', 'tvCaption'], { TV_POSTER_RE, TV_STATUS, TV_MAX_SHARED: 60 }, 'telas.js');
const J = (x) => JSON.parse(JSON.stringify(x));
const P = 'https://image.tmdb.org/t/p/w342/abc123.jpg';

test('tvStars e tvPosterOk', () => {
  assert.equal(s.tvStars(0), '');
  assert.equal(s.tvStars(7), '★★★½');
  assert.equal(s.tvStars(10), '★★★★★');
  assert.equal(s.tvPosterOk(P), true);
  assert.equal(s.tvPosterOk('http://image.tmdb.org/t/p/w342/a.jpg'), false);
  assert.equal(s.tvPosterOk('https://evil.com/t/p/w342/a.jpg'), false);
});

test('tvNormalizeItem: corrige tipo, situação, nota e textos', () => {
  const i = J(s.tvNormalizeItem({ id: 'x', type: 's', title: '  Dark  ', year: 2017, rating: 99, review: 'a'.repeat(400), status: 'xxx', poster: 'http://x' }));
  assert.equal(i.title, 'Dark');
  assert.equal(i.rating, 10);
  assert.equal(i.review.length, 280);
  assert.equal(i.status, 'watching');
  assert.equal(i.poster, '');
  assert.equal(J(s.tvNormalizeItem({ type: 'm', status: 'watching' })).status, 'seen');
});

test('tvPayload: só o liberado; sem «quero ver» nem abandonados; resenha só com permissão', () => {
  const items = [
    { id: '1', type: 'm', title: 'A', rating: 8, review: 'ótimo', status: 'seen', date: '2026-12-01', poster: P },
    { id: '2', type: 'm', title: 'B', status: 'want' },
    { id: '3', type: 's', title: 'C', status: 'dropped' },
    { id: '4', type: 's', title: 'D', status: 'watching', date: '2026-12-10' },
  ];
  assert.deepEqual(J(s.tvPayload(items, {})), []);
  const r = J(s.tvPayload(items, { screens: true }));
  assert.deepEqual(r.map((x) => x.t), ['D', 'A']);
  assert.equal(JSON.stringify(r).includes('ótimo'), false);
  assert.equal(J(s.tvPayload(items, { screens: true, screenreviews: true })).find((x) => x.t === 'A').v, 'ótimo');
});

test('tvSafeShared e tvCaption', () => {
  const r = J(s.tvSafeShared([{ t: 'A', k: 'm', r: 8, p: 'http://x', s: 's' }, { k: 'm' }, null]));
  assert.equal(r.length, 1);
  assert.equal(r[0].poster, '');
  assert.match(s.tvCaption({ type: 'm', title: 'Duna', year: 2021, rating: 9, review: 'Épico' }), /Duna \(2021\)[\s\S]*★★★★½[\s\S]*#filmes/);
});

test('SQL das telas: RLS, anon sem acesso, pôster só do TMDB', () => {
  const sql = fs.readFileSync(new URL('../docs/supabase/2026-12-29-telas.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '');
  assert.match(sql, /enable row level security/);
  for (const f of ['caverna_screens_put', 'caverna_screens_clear', 'caverna_friend_profile', 'caverna_activity_put']) assert.match(sql, new RegExp('revoke all on function public\\.' + f));
  assert.match(sql, /image\\\.tmdb\\\.org/);
  assert.doesNotMatch(sql, /create policy|mentor|finance|dream/i);
});
