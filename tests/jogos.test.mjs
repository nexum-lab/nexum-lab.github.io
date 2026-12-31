import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadFunctions } from './load-functions.mjs';

const GM_COVER_RE = /^https:\/\/media\.rawg\.io\/media\/(crop\/\d+\/\d+\/)?games\/[A-Za-z0-9_/.-]+\.(jpg|jpeg|png|webp)$/;
const GM_STATUS = [['playing'], ['done'], ['platinum'], ['queue'], ['paused'], ['dropped']];
const GM_STEAM_COVER_RE = /^https:\/\/cdn\.cloudflare\.steamstatic\.com\/steam\/apps\/\d{1,9}\/header\.jpg$/;
const s = loadFunctions(['gmCoverOk', 'gmNormalizeItem', 'gmPayload', 'gmSafeShared', 'gmYearSummary', 'gmCaption', 'gmSteamPlan', 'gmSteamApply', 'gmNorm', 'gmFileStatus', 'gmFilePlan', 'gmFileApply'], { GM_FILE_MAX: 600, GM_COVER_RE, GM_STEAM_COVER_RE, GM_STATUS, GM_GENRES: ['Ação', 'RPG', 'Indie', 'Tiro'], GM_MAX_SHARED: 60, tvStars: (r) => (r ? '★'.repeat(Math.floor(r / 2)) : '') }, 'jogos.js');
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

test('Steam: plano e aplicação não apagam nada, só acrescentam ou atualizam horas', () => {
  const items = [
    { id: 'a', title: 'Hades', status: 'done', hours: 30, platform: 'Switch', cover: C },
    { id: 'b', title: 'Celeste', status: 'playing', hours: 5, steam: 504230 },
  ];
  const games = [
    { appid: 1145360, name: 'Hades', hours: 45, recent: 0, last: '2026-01-02', cover: 'https://cdn.cloudflare.steamstatic.com/steam/apps/1145360/header.jpg' },
    { appid: 504230, name: 'Celeste', hours: 4, recent: 2, last: '2026-12-20', cover: '' },
    { appid: 1245620, name: 'Elden Ring', hours: 80, recent: 6, last: '2026-12-28', cover: 'https://cdn.cloudflare.steamstatic.com/steam/apps/1245620/header.jpg' },
    { appid: 42, name: 'Nunca Joguei', hours: 0, recent: 0, last: '', cover: '' },
    { appid: 'x', name: 'inválido' },
  ];
  const plan = J(s.gmSteamPlan(items, games));
  assert.deepEqual(plan.map((p) => [p.appid, p.existing, p.newHours]), [[1145360, 'a', true], [504230, 'b', false], [1245620, '', false], [42, '', false]]);
  const r = J(s.gmSteamApply(items, plan, '2026-12-30', (() => { let n = 0; return () => 'n' + ++n; })()));
  assert.equal(r.added, 2);
  assert.equal(r.updated, 2);
  const by = Object.fromEntries(r.items.map((i) => [i.title, i]));
  assert.equal(by.Hades.hours, 45);
  assert.equal(by.Hades.steam, 1145360);
  assert.equal(by.Hades.status, 'done');
  assert.equal(by.Hades.cover, C);
  assert.equal(by.Celeste.hours, 5);
  assert.equal(by['Elden Ring'].status, 'playing');
  assert.equal(by['Elden Ring'].date, '2026-12-28');
  assert.equal(by['Elden Ring'].platform, 'PC');
  assert.equal(by['Nunca Joguei'].status, 'queue');
  assert.equal(r.items.length, 4);
});

test('Steam: capa da Steam vale no app, mas nunca vai para os amigos', () => {
  const sc = 'https://cdn.cloudflare.steamstatic.com/steam/apps/1245620/header.jpg';
  assert.equal(s.gmCoverOk(sc), true);
  assert.equal(s.gmCoverOk('https://cdn.cloudflare.steamstatic.com/steam/apps/x/header.jpg'), false);
  const out = J(s.gmPayload([{ title: 'Elden Ring', status: 'playing', cover: sc }], { games: true }));
  assert.equal(out[0].c, undefined);
  assert.equal(J(s.gmNormalizeItem({ title: 'a', steam: '1245620' })).steam, 1245620);
  assert.equal(J(s.gmNormalizeItem({ title: 'a', steam: -3 })).steam, 0);
});

test('gmFileStatus: aceita português e inglês; sem status vira fila', () => {
  assert.equal(s.gmFileStatus('Zerado'), 'done');
  assert.equal(s.gmFileStatus('beaten'), 'done');
  assert.equal(s.gmFileStatus('100%'), 'platinum');
  assert.equal(s.gmFileStatus('Platinado'), 'platinum');
  assert.equal(s.gmFileStatus('jogando'), 'playing');
  assert.equal(s.gmFileStatus('Abandonei'), 'dropped');
  assert.equal(s.gmFileStatus('quero jogar'), 'queue');
  assert.equal(s.gmFileStatus(undefined), 'queue');
});
test('gmFilePlan: lê o arquivo, ignora repetidos e vazios, reconhece o que já existe', () => {
  const have = [{ id: 'g1', title: 'Hádes', status: 'done' }];
  assert.equal(s.gmFilePlan([], { x: 1 }), null);
  const p = J(s.gmFilePlan(have, { jogos: [
    { titulo: 'Hades', status: 'zerado', listas: ['Roguelikes'] },
    { titulo: ' elden ring ', status: 'jogando', nota: 4.5, horas: 80, ano: 2022, plataforma: 'PS5', listas: 'Souls' },
    { titulo: 'ELDEN RING' }, { titulo: '' }, null,
    { title: 'Celeste', data: '2026-02-03' } ] }));
  assert.equal(p.entries.length, 3);
  assert.equal(p.ignored, 3);
  assert.equal(p.entries[0].existing, 'g1');
  assert.deepEqual([p.entries[1].title, p.entries[1].status, p.entries[1].rating, p.entries[1].hours, p.entries[1].year], ['elden ring', 'playing', 9, 80, 2022]);
  assert.deepEqual(p.entries[1].lists, ['Souls']);
  assert.deepEqual([p.entries[2].status, p.entries[2].date], ['queue', '2026-02-03']);
  assert.equal(s.gmFilePlan([], [{ titulo: 'A' }]).entries.length, 1);
});
test('gmFileApply: jogos novos entram, listas são criadas, existentes só ganham a lista', () => {
  let n = 0;
  const newId = () => 'n' + ++n;
  const items = [{ id: 'g1', title: 'Hades', status: 'done', hours: 30, lists: [] }];
  const plan = s.gmFilePlan(items, { jogos: [{ titulo: 'Hades', status: 'queue', listas: ['Roguelikes'] }, { titulo: 'Celeste', status: 'zerado', listas: ['Roguelikes', 'Indies'] }] });
  const r = J(s.gmFileApply(items, [], plan.entries, newId));
  assert.equal(r.added, 1);
  assert.equal(r.updated, 1);
  assert.equal(r.listsAdded, 2);
  assert.deepEqual(r.lists.map((l) => l.name), ['Roguelikes', 'Indies']);
  const hades = r.items.find((i) => i.id === 'g1');
  assert.equal(hades.status, 'done'); // nada é sobrescrito
  assert.equal(hades.hours, 30);
  assert.deepEqual(hades.lists, [r.lists[0].id]);
  const cel = r.items.find((i) => i.title === 'Celeste');
  assert.equal(cel.status, 'done');
  assert.equal(cel.lists.length, 2);
  assert.deepEqual(r.newIds, [cel.id]);
});
