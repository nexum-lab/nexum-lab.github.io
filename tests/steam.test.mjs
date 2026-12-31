import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coverUrl, isoDay, ownedUrl, parseSteamInput, shapeOwned, vanityUrl } from '../supabase/functions/caverna-steam/logic.ts';

test('parseSteamInput: ID, link do perfil e nome personalizado', () => {
  assert.deepEqual(parseSteamInput('76561198000000000'), { id64: '76561198000000000' });
  assert.deepEqual(parseSteamInput('https://steamcommunity.com/profiles/76561198000000000/'), { id64: '76561198000000000' });
  assert.deepEqual(parseSteamInput('steamcommunity.com/id/meu_nome'), { vanity: 'meu_nome' });
  assert.deepEqual(parseSteamInput(' meu_nome '), { vanity: 'meu_nome' });
  assert.equal(parseSteamInput(''), null);
  assert.equal(parseSteamInput('https://evil.com/x y'), null);
  assert.equal(parseSteamInput('steamcommunity.com/profiles/123'), null);
  assert.equal(parseSteamInput(null), null);
});

test('URLs: chave codificada e só api.steampowered.com', () => {
  assert.match(ownedUrl('76561198000000000', ' K&1 '), /^https:\/\/api\.steampowered\.com\/IPlayerService\/GetOwnedGames\/v1\/\?key=K%261&steamid=76561198000000000&include_appinfo=1/);
  assert.match(vanityUrl('a b', 'K'), /^https:\/\/api\.steampowered\.com\/ISteamUser\/ResolveVanityURL\/v1\/\?key=K&vanityurl=a%20b$/);
  assert.equal(coverUrl(1245620), 'https://cdn.cloudflare.steamstatic.com/steam/apps/1245620/header.jpg');
});

test('shapeOwned: horas, recentes, data e ordem; perfil privado devolve null', () => {
  assert.equal(isoDay(1767225600), '2026-01-01');
  assert.equal(isoDay(0), '');
  const raw = { response: { games: [
    { appid: 1, name: 'Velho', playtime_forever: 600, rtime_last_played: 1600000000 },
    { appid: 2, name: ' Novo ', playtime_forever: 125, playtime_2weeks: 90, rtime_last_played: 1767225600 },
    { appid: 3, name: 'Nunca', playtime_forever: 0 },
    { appid: 'x', name: 'ruim' },
    { appid: 4, name: '' },
    null,
  ] } };
  const r = shapeOwned(raw);
  assert.deepEqual(r.map((g) => g.name), ['Novo', 'Velho', 'Nunca']);
  assert.deepEqual(r[0], { appid: 2, name: 'Novo', hours: 2, recent: 2, last: '2026-01-01', cover: coverUrl(2) });
  assert.equal(r[2].last, '');
  assert.equal(shapeOwned({ response: {} }), null);
  assert.equal(shapeOwned(null), null);
  assert.equal(shapeOwned({ response: { games: Array.from({ length: 300 }, (_, i) => ({ appid: i + 1, name: 'J' + i })) } }).length, 120);
});

import { achUrl, parseAppids, shapeAch } from '../supabase/functions/caverna-steam/logic.ts';
test('conquistas: appids limpos, URL oficial e contagem', () => {
  assert.deepEqual(parseAppids([10, '20', 10, -1, 'x', 1.5]), [10, 20]);
  assert.equal(parseAppids(Array.from({ length: 80 }, (_, i) => i + 1)).length, 40);
  assert.equal(parseAppids(null).length, 0);
  assert.match(achUrl('76561198000000000', 'K', 10), /^https:\/\/api\.steampowered\.com\/ISteamUserStats\/GetPlayerAchievements\/v1\/\?key=K&steamid=76561198000000000&appid=10/);
  const raw = { playerstats: { success: true, achievements: [{ achieved: 1, unlocktime: 1767225600 }, { achieved: 0, unlocktime: 0 }, { achieved: 1, unlocktime: 1700000000 }] } };
  assert.deepEqual(shapeAch(10, raw), { appid: 10, earned: 2, total: 3, last: '2026-01-01' });
  assert.equal(shapeAch(10, { playerstats: { success: false } }), null);
  assert.equal(shapeAch(10, { playerstats: { success: true, achievements: [] } }), null);
  assert.equal(shapeAch(10, null), null);
});

import { mergeGames, recentUrl, shapeRecent } from '../supabase/functions/caverna-steam/logic.ts';
test('Família Steam: jogos emprestados entram pela lista de jogados recentemente', () => {
  assert.match(recentUrl('76561198000000000', 'K'), /^https:\/\/api\.steampowered\.com\/IPlayerService\/GetRecentlyPlayedGames\/v1\/\?key=K&steamid=76561198000000000/);
  const rec = shapeRecent({ response: { games: [{ appid: 1569580, name: 'Blue Prince', playtime_forever: 360, playtime_2weeks: 360 }, { appid: 2, name: 'Hades', playtime_forever: 60 }, { appid: 'x', name: 'ruim' }] } });
  assert.deepEqual(rec.map((g) => [g.appid, g.hours, g.recent, g.last]), [[1569580, 6, 6, ''], [2, 1, 1, '']]);
  const owned = shapeOwned({ response: { games: [{ appid: 2, name: 'Hades', playtime_forever: 120, rtime_last_played: 1767225600 }] } });
  const all = mergeGames(owned, rec);
  assert.deepEqual(all.map((g) => g.name), ['Blue Prince', 'Hades']);
  assert.equal(all[1].hours, 2);
  assert.equal(mergeGames(null, []), null);
  assert.deepEqual(mergeGames(null, rec).map((g) => g.appid), [1569580, 2]);
  assert.equal(shapeRecent(null).length, 0);
});

import { schemaUrl, shapeSchema } from '../supabase/functions/caverna-steam/logic.ts';
test('Esquema do jogo: lista oficial de conquistas para marcar à mão', () => {
  assert.match(schemaUrl(1569580, 'K'), /GetSchemaForGame\/v2\/\?key=K&appid=1569580&l=brazilian/);
  const sc = shapeSchema(1569580, { game: { gameName: 'Blue Prince', availableGameStats: { achievements: [
    { name: 'ACH_1', displayName: 'Inheritance Trophy', description: 'Reach Room 46', hidden: 0 },
    { name: 'ACH_2', displayName: 'Segredo', hidden: 1 }, { displayName: 'sem nome' }, null ] } } });
  assert.equal(sc.name, 'Blue Prince');
  assert.deepEqual(sc.achievements.map((a) => [a.id, a.title, a.desc, a.hidden]), [['ACH_1', 'Inheritance Trophy', 'Reach Room 46', false], ['ACH_2', 'Segredo', '', true]]);
  assert.equal(shapeSchema(1, {}), null);
  assert.equal(shapeSchema(1, { game: { gameName: 'x' } }), null);
});
