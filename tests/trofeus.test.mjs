import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFunctions } from './load-functions.mjs';

const s = loadFunctions(['trNum', 'trTiers', 'trSum', 'trNormalizeGame', 'trNormalize', 'trMergePsn', 'trMergeSteam', 'trStats', 'trSort', 'trPayload', 'trSafeShared', 'trParseAppid'], {}, 'trofeus.js');
const J = (x) => JSON.parse(JSON.stringify(x));
const SC = 'https://cdn.cloudflare.steamstatic.com/steam/apps/10/header.jpg';

test('trNormalizeGame: PlayStation soma os tipos; Steam usa a contagem; capa só da Steam', () => {
  const p = J(s.trNormalizeGame({ k: 'psn:1', p: 'psn', title: ' Nioh ', def: { b: 30, s: 10, g: 5, p: 1 }, got: { b: 15, s: 5, g: 2, p: 0 } }));
  assert.deepEqual([p.total, p.earned, p.pct, p.plat], [46, 22, 48, false]);
  const q = J(s.trNormalizeGame({ k: 'psn:1', p: 'psn', title: 'x', def: { p: 1 }, got: { p: 1 } }));
  assert.equal(q.plat, true);
  const st = J(s.trNormalizeGame({ k: 'steam:10', p: 'steam', title: 'Hades', total: 49, earned: 49, cover: SC }));
  assert.deepEqual([st.pct, st.plat, st.cover], [100, true, SC]);
  assert.equal(J(s.trNormalizeGame({ k: 'a', p: 'steam', title: 't', total: 5, earned: 99, cover: 'https://evil.com/x.jpg' })).earned, 5);
  assert.equal(J(s.trNormalizeGame({ k: 'a', p: 'steam', title: 't', total: 5, earned: 1, cover: 'https://evil.com/x.jpg' })).cover, '');
});

test('trMergePsn troca só os jogos da PlayStation; trMergeSteam troca só os jogos devolvidos', () => {
  const cur = { psn: null, games: [
    { k: 'psn:old', p: 'psn', title: 'Velho', def: { b: 1 }, got: { b: 1 } },
    { k: 'steam:10', p: 'steam', title: 'Hades', total: 49, earned: 10 },
    { k: 'steam:20', p: 'steam', title: 'Celeste', total: 10, earned: 5 },
  ] };
  const r = J(s.trMergePsn(cur, { summary: { level: 99, progress: 20, tier: 3, earned: { b: 5, s: 4, g: 3, p: 2 } }, titles: [{ id: 'N2', name: 'Nioh', def: { b: 2, p: 1 }, earned: { b: 2, p: 1 }, progress: 100, last: '2025-01-02' }] }, '2026-12-30'));
  assert.deepEqual(r.games.map((g) => g.k), ['steam:10', 'steam:20', 'psn:N2']);
  assert.deepEqual([r.psn.level, r.psn.earned.p, r.psn.at], [99, 2, '2026-12-30']);
  const m = J(s.trMergeSteam(r, [{ appid: 10, earned: 49, total: 49, last: '2026-12-01' }, { appid: 30, earned: 1, total: 2, last: '' }, { appid: 99, earned: 0, total: 5 }], { 10: { name: 'Hades', cover: SC }, 30: { name: 'Novo', cover: '' } }, '2026-12-30'));
  const by = Object.fromEntries(m.games.map((g) => [g.k, g]));
  assert.equal(by['steam:10'].pct, 100);
  assert.equal(by['steam:20'].earned, 5);
  assert.equal(by['steam:30'].title, 'Novo');
  assert.equal(by['steam:99'], undefined);
  assert.equal(by['psn:N2'].plat, true);
  assert.equal(m.steamAt, '2026-12-30');
});

test('trStats e trSort', () => {
  const games = [
    { k: 'psn:1', p: 'psn', title: 'A', def: { p: 1, b: 1 }, got: { p: 1, b: 1 }, last: '2025-01-01' },
    { k: 'psn:2', p: 'psn', title: 'B', def: { b: 4 }, got: { b: 1 }, last: '2026-01-01' },
    { k: 'steam:3', p: 'steam', title: 'C', total: 10, earned: 10, last: '2026-06-01' },
    { k: 'steam:4', p: 'steam', title: 'D', total: 10, earned: 5 },
  ];
  assert.deepEqual(J(s.trStats(games)), { psnGames: 2, psnPlat: 1, psnComplete: 1, steamGames: 2, steamAch: 15, steamComplete: 1, steamAvg: 75 });
  assert.deepEqual(J(s.trSort(games.map((g) => s.trNormalizeGame(g)), 'all')).map((g) => g.k), ['steam:3', 'psn:2', 'psn:1', 'steam:4']);
  assert.deepEqual(J(s.trSort(games.map((g) => s.trNormalizeGame(g)), 'steam')).map((g) => g.k), ['steam:3', 'steam:4']);
});

test('trPayload: só com «trophies» ligado; leva nível, totais e platinas, nunca a lista completa', () => {
  const T = { psn: { level: 120, progress: 40, tier: 4, earned: { b: 5, s: 4, g: 3, p: 2 }, at: '2026-12-30' }, steamAt: '2026-12-30', games: [
    { k: 'psn:1', p: 'psn', title: 'Nioh', def: { p: 1, b: 2 }, got: { p: 1, b: 2 }, last: '2025-03-04' },
    { k: 'psn:2', p: 'psn', title: 'Outro', def: { b: 4 }, got: { b: 1 }, last: '2026-01-01' },
    { k: 'steam:3', p: 'steam', title: 'Hades', total: 10, earned: 10, last: '2026-06-01' } ] };
  assert.equal(s.trPayload(T, { trophies: false }), null);
  assert.equal(s.trPayload({ games: [] }, { trophies: true }), null);
  const p = J(s.trPayload(T, { trophies: true }));
  assert.deepEqual(p.psn, { level: 120, progress: 40, tier: 4, earned: { b: 5, s: 4, g: 3, p: 2 } });
  assert.deepEqual(p.steam, { games: 1, ach: 10, complete: 1 });
  assert.deepEqual(p.plats.map((x) => x.t), ['Hades', 'Nioh']);
  assert.equal(JSON.stringify(p).includes('Outro'), false);
});
test('trSafeShared: aceita só a forma segura', () => {
  assert.equal(s.trSafeShared(null), null);
  assert.equal(s.trSafeShared({}), null);
  const t = J(s.trSafeShared({ psn: { level: 1e9, progress: 300, earned: { p: 3 } }, plats: [{ t: 'x'.repeat(300), p: 'zz', c: 150 }, null] }));
  assert.equal(t.psn.level, 999);
  assert.equal(t.psn.progress, 100);
  assert.equal(t.plats[0].title.length, 120);
  assert.deepEqual([t.plats[0].p, t.plats[0].pct], ['psn', 100]);
});

test('trParseAppid: link da loja ou número', () => {
  assert.equal(s.trParseAppid('https://store.steampowered.com/app/1569580/Blue_Prince/'), 1569580);
  assert.equal(s.trParseAppid('store.steampowered.com/app/1569580'), 1569580);
  assert.equal(s.trParseAppid(' 1569580 '), 1569580);
  assert.equal(s.trParseAppid('https://exemplo.com/outra'), 0);
  assert.equal(s.trParseAppid(''), 0);
});
test('trNormalizeGame: conquistas marcadas à mão ficam só em jogos da Steam e viram contagem', () => {
  const g = J(s.trNormalizeGame({ k: 'steam:1569580', p: 'steam', title: 'Blue Prince', total: 16, earned: 3, man: ['A', 'B', 'C'] }));
  assert.deepEqual(g.man, ['A', 'B', 'C']);
  assert.equal(g.earned, 3);
  assert.equal(g.pct, 19);
  assert.equal(J(s.trNormalizeGame({ k: 'psn:1', p: 'psn', title: 'x', man: ['A'] })).man, undefined);
  assert.equal(J(s.trNormalizeGame({ k: 'steam:1', p: 'steam', title: 'y', total: 2, earned: 1 })).man, undefined);
});
