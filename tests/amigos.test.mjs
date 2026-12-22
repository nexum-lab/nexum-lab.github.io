import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadFunctions } from './load-functions.mjs';

const s = loadFunctions(['amParseInvite', 'amInviteLink', 'amRelationText', 'amErrorText', 'amNormalizeList', 'amParseQuery'], { URLSearchParams, pfCleanUsername: (v) => String(v || '').toLowerCase().replace(/^@+/, '').replace(/[^a-z0-9_]/g, '').slice(0, 20) }, 'amigos.js');
const J = (x) => JSON.parse(JSON.stringify(x));

test('amParseInvite: aceita com ou sem @ e limpa o texto', () => {
  assert.equal(s.amParseInvite('?amigo=@Diego_1'), 'diego_1');
  assert.equal(s.amParseInvite('?amigo=ana'), 'ana');
  assert.equal(s.amParseInvite('?amigo=a'), '');
  assert.equal(s.amParseInvite('?amigo=<script>x</script>'), 'scriptxscript');
  assert.equal(s.amParseInvite('?outro=1'), '');
  assert.equal(s.amParseInvite(''), '');
});

test('amInviteLink: monta o link com o @ e sem sobras do endereço', () => {
  assert.equal(s.amInviteLink('ana', 'https://nexum-lab.github.io/'), 'https://nexum-lab.github.io/?amigo=ana');
  assert.equal(s.amInviteLink('ana', 'https://x.io/app?foo=1#h'), 'https://x.io/app/?amigo=ana');
});

test('amRelationText e amErrorText', () => {
  assert.match(s.amRelationText('friend'), /amigos/);
  assert.match(s.amRelationText('pending_out'), /enviado/);
  assert.equal(s.amRelationText('none'), '');
  assert.match(s.amErrorText({ code: 'PGRST202', message: 'x' }), /não está ativo/);
  assert.match(s.amErrorText({ message: 'Limite de 50 amigos atingido.' }), /Limite de 50/);
  assert.match(s.amErrorText({ message: 'boom' }), /Tente de novo/);
});

test('amNormalizeList: tolera dados vazios ou estranhos', () => {
  assert.deepEqual(J(s.amNormalizeList(null)), { friends: [], incoming: [], outgoing: [], blocked: [] });
  assert.equal(s.amNormalizeList({ friends: [{ user_id: 'a' }, null, { x: 1 }] }).friends.length, 1);
});

test('SQL de amigos: tabela só por funções e fotos só entre amigos', () => {
  const sql = fs.readFileSync(new URL('../docs/supabase/2026-12-24-amigos.sql', import.meta.url), 'utf8').replace(/^--.*$/gm, '');
  assert.match(sql, /enable row level security/);
  assert.doesNotMatch(sql, /for insert|for update|for delete/);
  assert.match(sql, /caverna_is_friend\(\(\(storage\.foldername\(name\)\)\[1\]\)::uuid\)/);
  assert.match(sql, /count\(\*\) into n_me[\s\S]*>= 50/);
  assert.doesNotMatch(sql, /caverna_data|caverna_admins|mentor/i);
});

test('amParseQuery: e-mail completo vira busca exata; o resto é @usuário', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(s.amParseQuery('  Ana.Silva@Gmail.com '))), { kind: 'email', value: 'ana.silva@gmail.com' });
  assert.deepEqual(JSON.parse(JSON.stringify(s.amParseQuery('@Caio'))), { kind: 'handle', value: 'caio' });
  assert.equal(s.amParseQuery('ana@gmail').kind, 'handle');
  assert.equal(s.amParseQuery('ana@').kind, 'handle');
  assert.equal(s.amParseQuery('').value, '');
});
