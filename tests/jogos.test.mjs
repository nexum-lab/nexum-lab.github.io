import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadFunctions } from './load-functions.mjs';

const GM_COVER_RE = /^https:\/\/media\.rawg\.io\/media\/(crop\/\d+\/\d+\/)?games\/[A-Za-z0-9_/.-]+\.(jpg|jpeg|png|webp)$/;
const GM_STATUS = [['playing'], ['done'], ['platinum'], ['queue'], ['paused'], ['dropped']];
const s = loadFunctions(['gmCoverOk', 'gmNormalizeItem', 'gmPayload', 'gmSafeShared', 'gmYearSummary', 'gmCaption'], { GM_COVER_RE, GM_STATUS, GM_GENRES: ['Ação', 'RPG', 'Indie', 'Tiro'], GM_MAX_SHARED: 60, tvStars: (r) => (r ? '★'.repeat(Math.floor(r / 2)) : '') }, 'jogos.js');
const J = (x) => JSON.parse(JSON.stringify(x));
const C = 'https://media.rawg.io/media/crop/600/400/games/abc/abc123.jpg';

test('gmCoverOk e gmNormalizeItem', () => {
  assert.equal(s.gmCoverOk(C), true);
  assert.equal(s.gmCoverOk('https://evil.com/games/a.jpg'), false);
  const i = J(s.gmNormalizeItem({ title: '  Elden Ring ', year: 2022, hours: '120.4', rating: 99, status: 'xx', cover: 'http://x', review: 'a'.repeat(400) }));
  assert.equal(i.title, 'Elden Ring');
  assert.equal(i.hours, 120);
  assert.equal(i.rating, 10);
  assert.equal(i.status, 'playing');
  assert.equal(i.cover, '');
  assert.equal(i.review.length, 280);
});

test('gmPayload: só jogando, zerado e 100%; sem fila/pausado/abandonado; resenha só com permissão', () => {
  const items = [
    { id: '1', title: 'A', status: 'done', rating: 8, hours: 40, review: 'ótimo', cover: C, date: '2026-12-01', platform: 'PS5' },
    { id: '2', title: 'B', status: 'queue' }, { id: '3', title: 'C', status: 'paused' }, { id: '4', title: 'D', status: 'dropped' },
    { id: '5', title: 'E', status: 'playing', date: '2026-12-10' }, { id: '6', title: 'F', status: 'platinum', date: '2026-11-01' },
  ];
  assert.deepEqual(J(s.gmPayload(items, {})), []);
  const r = J(s.gmPayload(items, { games: true }));
  assert.deepEqual(r.map((x) => x.t), ['E', 'A', 'F']);
  assert.equal(JSON.stringify(r).includes('ótimo'), false);
  assert.equal(J(s.gmPayload(items, { games: true, gamereviews: true })).find((x) => x.t === 'A').v, 'ótimo');
  assert.equal(r.find((x) => x.t === 'A').l, 'PS5');
});

test('gmSafeShared, gmYearSummary e gmCaption', () => {
  const r = J(s.gmSafeShared([{ t: 'A', s: 'd', c: 'http://x' }, { t: 'B', s: 'q' }, null]));
  assert.equal(r.length, 1);
  assert.equal(r[0].cover, '');
  const sum = J(s.gmYearSummary([{ title: 'A', status: 'done', date: '2026-03-01', hours: 30, rating: 9 }, { title: 'B', status: 'platinum', date: '2026-05-01', hours: 50, rating: 6 }, { title: 'C', status: 'done', date: '2025-01-01', hours: 99 }, { title: 'D', status: 'queue' }], 2026));
  assert.deepEqual(sum, { finished: 2, hours: 80, top: 'A' });
  assert.match(s.gmCaption({ title: 'Hades', year: 2020, platform: 'Switch', hours: 30, rating: 10, review: 'Viciante' }), /Hades \(2020\) · Switch[\s\S]*30 h[\s\S]*#games/);
});

test('SQL dos jogos: RLS, anon sem acesso, capa só do RAWG', () => {
  const sql = fs.readFileSync(new URL('../docs/supabase/2026-12-30-jogos.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '');
  assert.match(sql, /enable row level security/);
  for (const f of ['caverna_games_put', 'caverna_games_clear', 'caverna_friend_profile', 'caverna_activity_put']) assert.match(sql, new RegExp('revoke all on function public\\.' + f));
  assert.match(sql, /media\\\.rawg\\\.io/);
  assert.doesNotMatch(sql, /create policy|mentor|finance|dream/i);
});

test('gmNormalizeItem: gêneros só da lista, sem repetir, até 3', () => {
  assert.deepEqual(J(s.gmNormalizeItem({ title: 'A', genres: ['RPG', 'RPG', 'xx', 'Ação', 'Indie', 'Tiro'] })).genres, ['RPG', 'Ação', 'Indie']);
  assert.deepEqual(J(s.gmNormalizeItem({ title: 'A' })).genres, []);
});
