import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFunctions } from './load-functions.mjs';

const GM_COVER_RE = /^https:\/\/media\.rawg\.io\/media\/(crop\/\d+\/\d+\/)?games\/[A-Za-z0-9_/.-]+\.(jpg|jpeg|png|webp)$/;
const GM_STATUS = [['playing'], ['done'], ['platinum'], ['queue'], ['paused'], ['dropped']];
const g = loadFunctions(['gmCoverOk', 'gmNormalizeItem'], { GM_COVER_RE, GM_STATUS, GM_GENRES: ['Ação', 'RPG', 'Indie', 'Tiro'] }, 'jogos.js');
const s = loadFunctions(
  ['rjMonthName', 'rjPeriods', 'rjStats', 'rjStar', 'rjArchetype', 'rjGenreTitle', 'rjDaysLabel', 'rjSlides', 'rjCaptionText'],
  { gmNormalizeItem: g.gmNormalizeItem, RJ_PER_PAGE: 8 },
  'recapjogos.js',
);
const J = (x) => JSON.parse(JSON.stringify(x));
const item = (o) => ({ id: o.title, status: 'done', date: '2026-12-05', ...o });

test('rjMonthName e rjPeriods: meses recentes primeiro e depois os anos; só zerados com data', () => {
  assert.equal(s.rjMonthName('2026-12', false), 'dezembro de 2026');
  assert.equal(s.rjMonthName('2026-03', true), 'Mar 2026');
  const p = J(s.rjPeriods([
    item({ title: 'A' }), item({ title: 'B', date: '2026-11-02', status: 'platinum' }), item({ title: 'C', status: 'queue' }),
    item({ title: 'D', date: '' }), item({ title: 'E', date: '2025-01-09' }),
  ]));
  assert.deepEqual(p.map((x) => x.key), ['m:2026-12', 'm:2026-11', 'm:2025-01', 'y:2026', 'y:2025']);
  assert.deepEqual(J(s.rjPeriods([])), []);
});

test('rjStats: totais do mês, melhor nota, maratona e plataforma favorita', () => {
  const items = [
    item({ title: 'A', hours: 20, rating: 8, platform: 'PS5', year: 2020 }),
    item({ title: 'B', hours: 60, rating: 10, platform: 'PS5', year: 2018, status: 'platinum' }),
    item({ title: 'C', hours: 10, platform: 'PC', year: 2022 }),
    item({ title: 'Outro mês', date: '2026-11-30', hours: 99 }),
  ];
  const m = J(s.rjStats(items, 'm:2026-12'));
  assert.equal(m.finished, 3);
  assert.equal(m.platinum, 1);
  assert.equal(m.hours, 90);
  assert.equal(m.avgHours, 30);
  assert.equal(m.top.title, 'B');
  assert.equal(m.longest.title, 'B');
  assert.deepEqual(m.favPlat, { name: 'PS5', n: 2 });
  assert.equal(m.platforms, 2);
  assert.equal(m.avgStars, 4.5);
  assert.equal(m.avgYear, 2020);
  assert.equal(J(s.rjStats(items, 'y:2026')).finished, 4);
  assert.equal(J(s.rjStats(items, 'm:2020-01')).finished, 0);
});

test('rjArchetype: escolhe o traço mais forte e cita o segundo', () => {
  const base = { finished: 3, platinum: 0, hoursGames: 3, avgHours: 30, ratedCount: 0, avgStars: 0, avgYear: 0, platforms: 1, genresKnown: 0, genreCount: 0, topGenre: null };
  assert.equal(s.rjArchetype({ ...base, platinum: 3 }, 2026).title, 'Caçador de Platinas');
  assert.equal(s.rjArchetype({ ...base, avgHours: 90 }, 2026).title, 'Maratonista de Sofá');
  assert.equal(s.rjArchetype({ ...base, avgHours: 8 }, 2026).title, 'Velocista de Finais');
  assert.equal(s.rjArchetype({ ...base, avgYear: 2000 }, 2026).title, 'Viajante do Tempo');
  assert.equal(s.rjArchetype({ ...base, platforms: 4 }, 2026).title, 'Explorador de Mundos');
  assert.equal(s.rjArchetype({ ...base, ratedCount: 3, avgStars: 2.5 }, 2026).title, 'Crítico Implacável');
  assert.equal(s.rjArchetype({ ...base, ratedCount: 3, avgStars: 4.6 }, 2026).title, 'Coração de Ouro');
  const two = J(s.rjArchetype({ ...base, avgHours: 90, avgYear: 2005 }, 2026));
  assert.equal(two.title, 'Maratonista de Sofá');
  assert.equal(two.extra, 'Viajante do Tempo');
  assert.equal(s.rjArchetype(base, 2026).title, 'Jogador de Carteirinha');
});

test('rjSlides: sem jogos não há cartas; com jogos vêm abertura, perfil e resumo', () => {
  const empty = s.rjStats([], 'm:2026-12');
  assert.deepEqual(J(s.rjSlides(empty, 'dezembro de 2026', 2026)), []);
  const st = s.rjStats(
    [item({ title: 'A', hours: 30, rating: 9, platform: 'PS5' }), item({ title: 'B', hours: 50, rating: 7, platform: 'PC' })],
    'm:2026-12',
  );
  const sl = J(s.rjSlides(st, 'dezembro de 2026', 2026));
  assert.deepEqual(sl.map((x) => x.kind).slice(0, 2), ['big', 'big']);
  assert.equal(sl[0].big, '2');
  assert.equal(sl[1].big, '80 h');
  assert.equal(sl.at(-1).kind, 'list');
  assert.ok(sl.some((x) => x.kind === 'game' && x.label === 'JOGO DO MÊS' && x.title === 'A'));
  assert.ok(sl.some((x) => x.kind === 'text' && x.label === 'SEU PERFIL GAMER'));
  assert.match(s.rjDaysLabel(48), /2 dias inteiros/);
  assert.equal(s.rjDaysLabel(10), '');
  assert.match(s.rjCaptionText(st, 'dezembro de 2026'), /2 zerados · 80 h/);
});

test('gêneros: estatística, perfil por gênero e carta do gênero favorito', () => {
  const items = [
    item({ title: 'A', genres: ['RPG', 'Ação'], hours: 30 }), item({ title: 'B', genres: ['RPG'], hours: 30 }),
    item({ title: 'C', genres: ['Indie', 'xx'], hours: 30 }), item({ title: 'D', hours: 30 }),
  ];
  const st = J(s.rjStats(items, 'm:2026-12'));
  assert.deepEqual(st.topGenre, { name: 'RPG', n: 2 });
  assert.equal(st.genresKnown, 3);
  assert.equal(st.genreCount, 3);
  assert.equal(s.rjArchetype(st, 2026).title, 'Mestre de RPG');
  const sl = J(s.rjSlides(st, 'dezembro de 2026', 2026));
  assert.ok(sl.some((x) => x.label === 'GÊNERO FAVORITO' && x.big === 'RPG'));
  const none = J(s.rjSlides(s.rjStats([item({ title: 'Z' })], 'm:2026-12'), 'x', 2026));
  assert.ok(!none.some((x) => x.label === 'GÊNERO FAVORITO'));
});

test('carta-resumo: todos os jogos com horas e notas, 8 por carta, melhor nota primeiro', () => {
  const items = Array.from({ length: 10 }, (_, k) => item({ title: 'J' + k, hours: 10 + k, rating: k % 2 ? 8 : 6, status: k === 0 ? 'platinum' : 'done' }));
  const st = J(s.rjStats(items, 'y:2026'));
  assert.equal(st.all.length, 10);
  assert.deepEqual(st.all[0], { title: 'J9', rating: 8, hours: 19, platinum: false });
  assert.equal(st.all.find((x) => x.title === 'J0').platinum, true);
  const lists = J(s.rjSlides(s.rjStats(items, 'y:2026'), 'o ano de 2026', 2026)).filter((x) => x.kind === 'list');
  assert.equal(lists.length, 2);
  assert.deepEqual(lists.map((x) => x.items.length), [8, 2]);
  assert.deepEqual(lists.map((x) => x.first), [0, 8]);
  assert.match(lists[0].label, /1\/2/);
  assert.match(lists[1].note, /10 zerados · 145 h · nota média 3,5/);
  assert.equal(lists[0].note, 'continua na próxima carta →');
  const one = J(s.rjSlides(s.rjStats(items.slice(0, 3), 'y:2026'), 'x', 2026)).filter((x) => x.kind === 'list');
  assert.equal(one.length, 1);
  assert.doesNotMatch(one[0].label, /\//);
});
