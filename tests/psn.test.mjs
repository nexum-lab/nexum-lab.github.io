import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authorizeUrl, cleanNpsso, codeFromLocation, shapeSummary, shapeTitles } from '../supabase/functions/caverna-psn/logic.ts';

const N = 'a'.repeat(64);
test('cleanNpsso: só 64 letras e números, inclusive colando o JSON da página', () => {
  assert.equal(cleanNpsso(N), N);
  assert.equal(cleanNpsso(` ${N}\n`), N);
  assert.equal(cleanNpsso(`{"npsso":"${N}"}`), N);
  assert.equal(cleanNpsso('curto'), '');
  assert.equal(cleanNpsso('a'.repeat(63) + '!'), '');
  assert.equal(cleanNpsso(null), '');
});
test('authorizeUrl e codeFromLocation', () => {
  assert.match(authorizeUrl(), /^https:\/\/ca\.account\.sony\.com\/api\/authz\/v3\/oauth\/authorize\?access_type=offline&client_id=/);
  assert.equal(codeFromLocation('com.scee.psxandroid.scecompcall://redirect/?code=v3.AbC123&cid=x'), 'v3.AbC123');
  assert.equal(codeFromLocation('https://x/?error=login_required'), '');
  assert.equal(codeFromLocation(null), '');
});
test('shapeSummary e shapeTitles', () => {
  assert.deepEqual(shapeSummary({ trophyLevel: 123, progress: 45, tier: 4, earnedTrophies: { bronze: 10, silver: 5, gold: 3, platinum: 1 } }), { level: 123, progress: 45, tier: 4, earned: { b: 10, s: 5, g: 3, p: 1 } });
  assert.equal(shapeSummary({}), null);
  assert.equal(shapeSummary(null), null);
  const t = shapeTitles({ trophyTitles: [
    { npCommunicationId: 'NPWR1', trophyTitleName: ' Nioh ', trophyTitlePlatform: 'PS4', definedTrophies: { bronze: 30, silver: 10, gold: 5, platinum: 1 }, earnedTrophies: { bronze: 30, silver: 10, gold: 5, platinum: 1 }, progress: 100, lastUpdatedDateTime: '2025-03-04T10:00:00Z' },
    { npCommunicationId: '', trophyTitleName: 'x' },
    null,
  ] });
  assert.equal(t.length, 1);
  assert.deepEqual(t[0], { id: 'NPWR1', name: 'Nioh', platform: 'PS4', def: { b: 30, s: 10, g: 5, p: 1 }, earned: { b: 30, s: 10, g: 5, p: 1 }, progress: 100, last: '2025-03-04' });
  assert.deepEqual(shapeTitles(null), []);
});
