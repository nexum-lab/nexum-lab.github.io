// Teste de fumaça no navegador real (Chromium): CSP sem violações, login simulado, ações declarativas e sincronização.
// Requer o pacote "playwright" e o Chromium instalado (npm run test:e2e).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json' };

// Supabase falso: sessão logada e tabela caverna_data em memória (registra os upserts).
const FAKE_SUPABASE = `
window.__store = { row: null, upserts: 0 };
window.supabase = { createClient() {
  const q = (table) => {
    const st = { table, op: 'select' };
    const api = {
      select() { return api; }, eq() { return api; },
      upsert(v) { st.op = 'upsert'; st.v = v; return api; },
      maybeSingle() {
        if (st.table !== 'caverna_data') return Promise.resolve({ data: null, error: null });
        if (st.op === 'upsert') { window.__store.row = { payload: st.v.payload, updated_at: st.v.updated_at }; window.__store.upserts++; }
        return Promise.resolve({ data: window.__store.row, error: null });
      },
    };
    return api;
  };
  const user = { id: 'user-1', email: 'teste@exemplo.com' };
  return {
    auth: {
      getSession: async () => ({ data: { session: { user } } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signOut: async () => ({ error: null }),
    },
    from: q,
    functions: { invoke: async () => ({ data: null, error: null }) },
  };
} };`;

let server, browser, base;
before(async () => {
  server = http.createServer(async (req, res) => {
    const path = new URL(req.url, 'http://x').pathname;
    try {
      const file = join(ROOT, path === '/' ? 'index.html' : path);
      if (!file.startsWith(ROOT)) throw new Error('fora da raiz');
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
      res.end(await readFile(file));
    } catch { res.writeHead(404); res.end(); }
  }).listen(0);
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch();
});
after(async () => { await browser?.close(); server?.close(); });

async function openApp(stubSupabase = true) {
  const ctx = await browser.newContext({ serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', e => problems.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', e => (window.__csp = (window.__csp || []).concat(e.violatedDirective + ' ' + e.blockedURI)));
  });
  if (stubSupabase) await page.route('**/vendor/supabase-*.js', r => r.fulfill({ contentType: 'text/javascript', body: FAKE_SUPABASE }));
  await page.goto(base);
  return { ctx, page, problems };
}

test('tela de login carrega sem violações de CSP nem erros', async () => {
  const { ctx, page, problems } = await openApp(false);
  await page.route('**/*supabase.co/**', r => r.abort());
  await page.waitForSelector('#authScreen');
  assert.equal(await page.locator('#authScreen').isVisible(), true);
  assert.deepEqual(await page.evaluate(() => window.__csp || []), []);
  assert.deepEqual(problems.filter(p => !/supabase\.co|Failed to load resource/.test(p)), []);
  await ctx.close();
});

test('app logado: selo "Salvo", navegação por ação declarativa e hábito sincroniza', async () => {
  const { ctx, page, problems } = await openApp();
  await page.waitForSelector('#appShell', { state: 'visible' });
  await page.waitForFunction(() => document.getElementById('syncStatus').textContent.includes('Salvo'));

  // data-on-click="showPage('habits')"
  await page.locator('[data-on-click="showPage(\'habits\')"]').first().click();
  await page.waitForSelector('#page-habits', { state: 'visible' });

  // data-on-change="toggleHabit('id',this.checked)" -> grava e envia ao (falso) Supabase
  await page.locator('#page-today').waitFor({ state: 'attached' });
  await page.locator('[data-on-click="showPage(\'today\')"], nav [data-page="today"]').first().click();
  const box = page.locator('#todayHabits input[type=checkbox]').first();
  await box.waitFor();
  const before = await page.evaluate(() => window.__store.upserts);
  await box.check();
  await page.waitForFunction(b => window.__store.upserts > b, before);
  const checks = await page.evaluate(() => Object.values(window.__store.row.payload.checks).filter(Boolean).length);
  assert.ok(checks >= 1, 'o check deve estar no payload enviado');
  await page.waitForFunction(() => document.getElementById('syncStatus').textContent.includes('Salvo'));

  assert.deepEqual(await page.evaluate(() => window.__csp || []), []);
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('ação declarativa não executa código arbitrário', async () => {
  const { ctx, page } = await openApp();
  await page.waitForSelector('#appShell', { state: 'visible' });
  const result = await page.evaluate(async () => {
    window.__pwned = false;
    const b = document.createElement('button');
    b.setAttribute('data-on-click', "__pwned = true");
    const b2 = document.createElement('button');
    b2.setAttribute('data-on-click', "alert(window.__pwned = true)");
    document.body.append(b, b2);
    const errs = [];
    const orig = console.error; console.error = (...a) => errs.push(String(a[0]));
    b.click(); b2.click();
    console.error = orig;
    return { pwned: window.__pwned, errs };
  });
  assert.equal(result.pwned, false);
  assert.equal(result.errs.length, 2);
  await ctx.close();
});
