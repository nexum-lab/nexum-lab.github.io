import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFunctions } from './load-functions.mjs';

const MORNING = [['phone', 'a'], ['rise', 'b'], ['light', 'c'], ['coffee', 'd'], ['read', 'e']];
const WASTE = [['social', 'a'], ['news', 'b'], ['series', 'c'], ['videos', 'd'], ['fights', 'e'], ['games', 'f'], ['other', 'g']];
const s = loadFunctions(
  ['vsText', 'vsSafeUrl', 'vsLinks', 'vsNormalize', 'vsAddDays', 'vsWeekStart', 'vsTrackProgress', 'vsMorningStreak', 'vsAuditTrend', 'vsSwapStats', 'vsSwapSuggest'],
  { VS_MORNING: MORNING, VS_WASTE: WASTE, VS_DATE: /^\d{4}-\d{2}-\d{2}$/ },
  'visao.js',
);
const J = (x) => JSON.parse(JSON.stringify(x));

test('vsSafeUrl e vsLinks: só https, nome padrão e limite', () => {
  assert.equal(s.vsSafeUrl('https://youtube.com/playlist?list=1'), 'https://youtube.com/playlist?list=1');
  assert.equal(s.vsSafeUrl('http://x.com'), '');
  assert.equal(s.vsSafeUrl('javascript:alert(1)'), '');
  assert.equal(s.vsSafeUrl('https://a b.com'), '');
  const l = J(s.vsLinks([{ t: '', url: 'https://youtu.be/abc' }, { t: 'x', url: 'ftp://no' }, null]));
  assert.equal(l.length, 1);
  assert.equal(l[0].t, 'youtu.be/abc');
});

test('vsNormalize: limpa o que é inválido e mantém o válido', () => {
  const v = J(s.vsNormalize({
    who: '  Ser vendedora  ', years: 99,
    tracks: [{ id: 't1', name: 'Vendas', weeklyMin: 99999, playlists: [{ t: 'a', url: 'https://x.com/p' }, { url: 'http://x' }] }, { id: 't2', name: '' }, { name: 'sem id' }],
    audits: { '2026-12-21': { waste: ['social', 'lixo'], from: 'IG', to: 'ler' }, ruim: {} },
    swaps: [{ id: 's1', from: 'IG', to: 'ler', minutes: 3, done: { '2026-12-22': true, '2026-12-23': false, x: true } }, { id: 's2', from: '', to: 'x' }],
    morning: { log: { '2026-12-22': ['phone', 'xx'], foo: ['phone'] } },
  }));
  assert.equal(v.who, 'Ser vendedora');
  assert.equal(v.years, 10);
  assert.equal(v.tracks.length, 1);
  assert.equal(v.tracks[0].weeklyMin, 3000);
  assert.equal(v.tracks[0].playlists.length, 1);
  assert.deepEqual(Object.keys(v.audits), ['2026-12-21']);
  assert.deepEqual(v.audits['2026-12-21'].waste, ['social']);
  assert.equal(v.swaps.length, 1);
  assert.equal(v.swaps[0].minutes, 5);
  assert.deepEqual(Object.keys(v.swaps[0].done), ['2026-12-22']);
  assert.deepEqual(v.morning.log, { '2026-12-22': ['phone'] });
  assert.deepEqual(J(s.vsNormalize(null)).tracks, []);
  assert.equal(J(s.vsNormalize(undefined)).years, 5);
});

test('vsWeekStart e vsTrackProgress: minutos da semana contra a meta', () => {
  assert.equal(s.vsWeekStart('2026-12-23'), '2026-12-21'); // quarta → segunda
  assert.equal(s.vsWeekStart('2026-12-27'), '2026-12-21'); // domingo
  const sessions = [
    { courseId: 'c', date: '2026-12-21', minutes: 30 },
    { courseId: 'c', date: '2026-12-22', minutes: 45 },
    { courseId: 'c', date: '2026-12-20', minutes: 99 },
    { courseId: 'outro', date: '2026-12-22', minutes: 50 },
  ];
  const p = J(s.vsTrackProgress({ courseId: 'c', weeklyMin: 150 }, sessions, '2026-12-23'));
  assert.deepEqual(p, { minutes: 75, goal: 150, pct: 50 });
  assert.equal(J(s.vsTrackProgress({ courseId: 'c', weeklyMin: 0 }, sessions, '2026-12-23')).pct, null);
  assert.equal(J(s.vsTrackProgress({ courseId: '', weeklyMin: 60 }, sessions, '2026-12-23')).minutes, 0);
  assert.equal(J(s.vsTrackProgress({ courseId: 'c', weeklyMin: 60 }, sessions, '2026-12-23')).pct, 100);
});

test('vsMorningStreak: conta dias seguidos com «sem celular»', () => {
  const log = { '2026-12-20': ['phone'], '2026-12-21': ['phone', 'read'], '2026-12-22': ['phone'], '2026-12-19': ['rise'] };
  assert.equal(s.vsMorningStreak(log, '2026-12-22'), 3);
  assert.equal(s.vsMorningStreak(log, '2026-12-23'), 3); // hoje ainda não marcou: conta de ontem
  assert.equal(s.vsMorningStreak(log, '2026-12-25'), 0);
  assert.equal(s.vsMorningStreak(null, '2026-12-25'), 0);
});

test('vsAuditTrend: 4 semanas, da mais antiga à atual', () => {
  const t = J(s.vsAuditTrend({ '2026-12-14': { waste: ['social', 'news'] }, '2026-12-21': { waste: ['social'] } }, '2026-12-23', 4));
  assert.deepEqual(t.map((x) => x.week), ['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21']);
  assert.deepEqual(t.map((x) => x.count), [0, 0, 2, 1]);
  assert.deepEqual(t.map((x) => x.done), [false, false, true, true]);
});

test('vsSwapStats e vsSwapSuggest: só sobe depois de uma boa semana', () => {
  const done = {};
  for (const d of ['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-22', '2026-12-23']) done[d] = true;
  const sw = { minutes: 10, done };
  assert.deepEqual(J(s.vsSwapStats(sw, '2026-12-23')), { week: 6, streak: 2 });
  assert.equal(s.vsSwapSuggest(sw, '2026-12-23'), 15);
  assert.equal(s.vsSwapSuggest({ minutes: 10, done: { '2026-12-23': true } }, '2026-12-23'), 0);
  assert.equal(s.vsSwapSuggest({ minutes: 120, done }, '2026-12-23'), 0);
});
