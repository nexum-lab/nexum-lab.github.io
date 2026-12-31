import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFunctions } from './load-functions.mjs';

const s = loadFunctions(['fnBody'], {}, 'app.js');
const J = (x) => JSON.parse(JSON.stringify(x));
test('fnBody: usa os dados; em erro HTTP lê o corpo JSON; senão devolve null', async () => {
  assert.deepEqual(J(await s.fnBody({ data: { ok: 1 }, error: null })), { ok: 1 });
  assert.deepEqual(J(await s.fnBody({ data: null, error: { context: { json: async () => ({ error: 'not_configured' }) } } })), { error: 'not_configured' });
  assert.equal(await s.fnBody({ data: null, error: { context: { json: async () => { throw new Error('x'); } } } }), null);
  assert.equal(await s.fnBody({ data: null, error: new Error('rede') }), null);
  assert.equal(await s.fnBody(null), null);
});
