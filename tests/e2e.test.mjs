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
      select() { return api; }, eq() { return api; }, update() { return api; },
      upsert(v) { st.op = 'upsert'; st.v = v; return api; },
      maybeSingle() {
        if (st.table === 'caverna_access') return Promise.resolve({ data: { status: 'approved' }, error: null });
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
    rpc: async (n, a) => {
      if (n === 'caverna_touch') return { data: window.__touch || null, error: null };
      if (n === 'caverna_friends_list') return { data: window.__friends || null, error: null };
      if (n === 'caverna_board') return { data: window.__board || [], error: null };
      if (n === 'caverna_stats_put') { window.__puts = (window.__puts || []).concat([a]); return { data: true, error: null }; }
      if (n === 'caverna_shelves') return { data: window.__shelves || [], error: null };
      if (n === 'caverna_shelf_put') { window.__shelfPuts = (window.__shelfPuts || []).concat([a]); return { data: true, error: null }; }
      if (n === 'caverna_friend_profile') return { data: window.__fprof || null, error: null };
      if (n === 'caverna_wall_list') return { data: window.__wall || [], error: null };
      if (n === 'caverna_email_find_get') return { data: true, error: null };
      if (n === 'caverna_email_find_setting') { window.__emailFind = a.on_; return { data: true, error: null }; }
      if (n === 'caverna_wall_sent') return { data: window.__wsent || [], error: null };
      if (n === 'caverna_wall_react') { window.__wreacts = (window.__wreacts || []).concat([a.emoji]); return { data: true, error: null }; }
      if (n === 'caverna_wall_send') { window.__sent = (window.__sent || []).concat([a.body]); return { data: 'ok', error: null }; }
      if (n === 'caverna_react') { window.__reacts = (window.__reacts || []).concat([a.emoji]); return { data: true, error: null }; }
      if (n === 'caverna_screens_put') { window.__screensPuts = (window.__screensPuts || []).concat([a]); return { data: true, error: null }; }
      if (n === 'caverna_lists_put') { window.__listPuts = (window.__listPuts || []).concat([a]); return { data: true, error: null }; }
      if (n === 'caverna_games_put') { window.__gamePuts = (window.__gamePuts || []).concat([a]); return { data: true, error: null }; }
      if (n === 'caverna_find_profile') return { data: window.__found || null, error: null };
      window.__rpcs = (window.__rpcs || []).concat(n + (a && a.target ? ':' + a.target : ''));
      return { data: n === 'caverna_friend_request' ? 'pending_out' : null, error: null };
    },
    functions: { invoke: async (name, o) => (window.__invokes = (window.__invokes || []).concat([name + ':' + ((o && o.body && (o.body.action || o.body.to)) || '')]), name === 'caverna-game-search' ? { data: window.__gmedia || { results: [] }, error: null } : window.__steamNotCfg && name === 'caverna-steam' ? { data: null, error: { context: { json: async () => ({ error: 'not_configured' }) } } } : name === 'caverna-psn' ? { data: window.__psn || { error: 'npsso_rejected' }, error: null } : name === 'caverna-steam' ? { data: (o && o.body && o.body.action === 'schema' ? window.__schema : o && o.body && o.body.action === 'achievements' ? window.__ach : window.__steam) || { error: 'private_or_empty' }, error: null } : name === 'caverna-media-search' ? { data: window.__media || { results: [] }, error: null } : { data: null, error: null }) },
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

async function openApp(stubSupabase = true, fakeSrc = FAKE_SUPABASE, welcome = false, seed = null) {
  const ctx = await browser.newContext({ serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', e => problems.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  if (!welcome) await page.addInitScript(() => { if (!localStorage.getItem('cavernaData')) { localStorage.setItem('cavernaData', JSON.stringify({ onboarding: { done: true } })); localStorage.setItem('cavernaOwner', 'user-1'); } });
  if (seed) await page.addInitScript((kv) => { for (const k in kv) localStorage.setItem(k, kv[k]); }, seed);
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', e => (window.__csp = (window.__csp || []).concat(e.violatedDirective + ' ' + e.blockedURI)));
  });
  if (stubSupabase) await page.route('**/vendor/supabase-*.js', r => r.fulfill({ contentType: 'text/javascript', body: fakeSrc }));
  await page.goto(base);
  return { ctx, page, problems };
}

test('Hoje em seções: Agenda e Corpo abertas, Mente e Balanço fechadas, e a escolha é lembrada', async () => {
  const { ctx, page, problems } = await openApp();
  await page.waitForSelector('#appShell', { state: 'visible' });
  const open = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('details.today-sec')].map((d) => [d.dataset.sec, d.open])));
  assert.deepEqual(await open(), { agenda: true, corpo: true, mente: false, balanco: false });
  await page.locator('#tsec-mente > summary').click();
  assert.equal((await open()).mente, true);
  await page.waitForFunction(() => (localStorage.getItem('nexum-today-sections') || '').includes('"mente":true'));
  await page.reload();
  await page.waitForSelector('#appShell', { state: 'visible' });
  assert.equal((await open()).mente, true);
  await page.waitForFunction(() => document.getElementById('tsSum-corpo').textContent.includes('Água'));
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('Medicação: cadastra remédio, mostra a dose em Hoje, marca «Tomei» e desconta o estoque', async () => {
  const { ctx, page, problems } = await openApp();
  await page.waitForSelector('#appShell', { state: 'visible' });
  await page.evaluate(() => showPage('meds'));
  await page.waitForSelector('#mdRoot form');
  await page.fill('#mdRoot input[name=name]', 'Losartana');
  await page.fill('#mdRoot input[name=dose]', '50 mg');
  await page.fill('#mdRoot input[name=forWho]', 'Mãe');
  await page.fill('#mdRoot input[name=t1]', '00:01');
  await page.fill('#mdRoot input[name=stock]', '10');
  await page.click('#mdRoot button[type=submit]');
  await page.waitForSelector('#mdRoot .md-item');
  assert.match(await page.locator('#mdRoot .md-item').innerText(), /Losartana 50 mg/);
  assert.deepEqual(await page.evaluate(() => data.meds.list.map((m) => [m.name, m.forWho, m.times, m.stock])), [['Losartana', 'Mãe', ['00:01'], 10]]);
  await page.evaluate(() => showPage('today'));
  await page.evaluate(() => document.querySelectorAll('details.today-sec').forEach((d) => { d.open = true; }));
  await page.waitForSelector('#todayMeds .md-dose');
  await page.click('#todayMeds [data-on-click^="mdDose"][data-on-click$="\'taken\')"]');
  await page.waitForSelector('#todayMeds .md-taken, #todayMeds p.meta');
  assert.equal(await page.evaluate(() => data.meds.list[0].stock), 9);
  assert.equal(await page.evaluate(() => Object.values(data.meds.log[today()])[0].s), 'taken');
  assert.deepEqual(problems.filter((p) => !/Failed to load resource/.test(p)), []);
  await ctx.close();
});

test('Personalizar o app: ocultar esconde o módulo em todo lugar e não apaga os dados', async () => {
  const { ctx, page, problems } = await openApp();
  await page.waitForSelector('#appShell', { state: 'visible' });
  await page.evaluate(() => {
    data.habits = [{ id: 'h1', name: 'Ler', frequency: 'daily', category: 'Mente' }];
    data.workoutSessions = [{ id: 's1', date: today(), exercises: [] }];
    save();
    showPage('modules');
  });
  await page.waitForSelector('#moRoot .mo-card');
  assert.ok((await page.locator('#moRoot .mo-card').count()) >= 15);
  // desliga Treinos (pede confirmação)
  await page.locator('#moRoot input[aria-label="Treinos"]').uncheck();
  await page.locator('dialog.cf-dialog button[data-r="1"]').click();
  await page.waitForFunction(() => document.documentElement.classList.contains('mo-off-training'));
  assert.deepEqual(await page.evaluate(() => data.modules.off), ['training']);
  assert.equal(await page.evaluate(() => data.workoutSessions.length), 1); // dados guardados
  assert.equal(await page.evaluate(() => nvAllItems(false).some((i) => i.page === 'training')), false);
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('#quickSheet .more-item')].some((b) => /Treino/.test(b.textContent))), false);
  // a tela do módulo oculto não abre
  await page.evaluate(() => showPage('training'));
  assert.equal(await page.evaluate(() => document.getElementById('page-training').classList.contains('hidden')), true);
  // Hábitos também pode ser oculto: o cartão some da Hoje
  await page.evaluate(() => showPage('modules'));
  await page.locator('#moRoot input[aria-label="Hábitos"]').uncheck();
  await page.locator('dialog.cf-dialog button[data-r="1"]').click();
  await page.waitForFunction(() => document.documentElement.classList.contains('mo-off-habits'));
  await page.evaluate(() => showPage('today'));
  assert.equal(await page.locator('#page-today .habits-card').isVisible(), false);
  assert.equal(await page.evaluate(() => data.habits.length), 1);
  // religa os dois: tudo volta
  await page.evaluate(() => showPage('modules'));
  await page.locator('#moRoot input[aria-label="Treinos"]').check();
  await page.locator('#moRoot input[aria-label="Hábitos"]').check();
  await page.waitForFunction(() => !document.documentElement.className.includes('mo-off-'));
  assert.deepEqual(await page.evaluate(() => data.modules.off), []);
  assert.equal(await page.evaluate(() => nvAllItems(false).some((i) => i.page === 'training')), true);
  await page.evaluate(() => showPage('training'));
  assert.equal(await page.evaluate(() => document.getElementById('page-training').classList.contains('hidden')), false);
  assert.deepEqual(problems.filter((p) => !/Failed to load resource/.test(p)), []);
  await ctx.close();
});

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
  // conta nova começa sem hábitos: cria um pelo formulário
  await page.evaluate(() => (document.getElementById('habitFold').open = true));
  await page.fill('#habitName', 'Hábito de teste');
  await page.locator('#habitForm button[type=submit]').first().click();

  // data-on-change="toggleHabit('id',this.checked)" -> grava e envia ao (falso) Supabase
  await page.locator('#page-today').waitFor({ state: 'attached' });
  await page.locator('#nexumAreas [data-area="today"]').click();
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

test('Evolução física: resumo, gráfico e histórico a partir das avaliações salvas', async () => {
  const { ctx, page, problems } = await openApp();
  await page.waitForSelector('#appShell', { state: 'visible' });
  await page.evaluate(() => {
    data.body = [
      { id: 'a1', date: '2026-09-01', bodyWeight: '84.2', bodyFat: '21.5', bodyWaist: '92' },
      { id: 'a2', date: '2026-10-05', bodyWeight: '82.1', bodyFat: '20.1', bodyWaist: '90' },
      { id: 'a3', date: '2026-11-20', bodyWeight: '80,4', bodyFat: '18.7', note: '<b>x</b>' },
    ];
    renderAll();
    showPage('physical');
  });
  const summary = await page.locator('#bodySummary').innerText();
  assert.match(summary, /80,4/);
  assert.match(summary, /1,7 kg/);
  assert.equal(await page.locator('#bodyChart svg circle').count(), 3);
  assert.equal(await page.locator('#bodyHistory .pv-entry').count(), 3);
  assert.equal(await page.locator('#bodyHistory b', { hasText: 'x' }).count(), 0, 'observação deve ser escapada');
  // salvar nova avaliação pelo formulário
  await page.locator('#bodyFold > summary').click().catch(() => {});
  await page.evaluate(() => (document.getElementById('bodyFold').open = true));
  await page.fill('#bodyDate', '2026-11-28');
  await page.fill('#bodyWeight', '79.9');
  await page.locator('#bodyForm button[type=submit]').click();
  await page.waitForFunction(() => document.querySelectorAll('#bodyHistory .pv-entry').length === 4);
  await page.selectOption('#bodyChartMetric', 'bodyFat');
  assert.match(await page.locator('#bodyChart .pv-chart-foot').innerText(), /21,5 → 18,7 %/);
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('check-in diário grava no payload e a revisão semanal mostra resumo e salva reflexão', async () => {
  const { ctx, page, problems } = await openApp();
  await page.waitForSelector('#appShell', { state: 'visible' });
  await page.waitForFunction(() => document.getElementById('syncStatus').textContent.includes('Salvo'));
  await page.locator('#nexumAreas [data-area="today"]').click();

  // check-in: tocar de novo no mesmo valor desmarca
  await page.evaluate(() => document.querySelectorAll('details.today-sec').forEach((d) => { d.open = true; }));
  const dot = page.locator('#todayCheckin [aria-label="Energia 4 de 5"]');
  await dot.click();
  assert.equal(await page.locator('#todayCheckin [aria-label="Energia 4 de 5"]').getAttribute('aria-pressed'), 'true');
  await page.locator('#todayCheckin [aria-label="Sono 2 de 5"]').click();
  await page.waitForFunction(() => Object.values(window.__store.row?.payload.checkins || {}).some(c => c.energy === 4 && c.sleep === 2));
  await page.locator('#todayCheckin [aria-label="Sono 2 de 5"]').click();
  assert.equal(await page.locator('#todayCheckin [aria-label="Sono 2 de 5"]').getAttribute('aria-pressed'), 'false');

  // revisão semanal (pelo menu de ações declarativas)
  await page.evaluate(() => showPage('review'));
  await page.waitForSelector('#page-review', { state: 'visible' });
  assert.match(await page.locator('#rvStats').textContent(), /Energia/);
  assert.match(await page.locator('#rvStats').textContent(), /4(,0)?\/5/);
  await page.fill('#rvFocus', 'Dormir antes das 23h <b>x</b>');
  await page.locator('#reviewForm button[type=submit]').click();
  await page.waitForFunction(() => Object.values(window.__store.row?.payload.reviews || {}).some(r => /Dormir/.test(r.focus)));

  // semana anterior e de volta; a reflexão digitada não some ao re-renderizar
  await page.locator('[data-on-click="rvShiftWeek(-1)"]').click();
  assert.equal(await page.locator('#rvTitle').innerText(), 'Semana passada');
  assert.equal(await page.locator('#rvNext').isDisabled(), false);
  await page.locator('#rvNext').click();
  assert.equal(await page.locator('#rvNext').isDisabled(), true);
  assert.match(await page.inputValue('#rvFocus'), /Dormir antes/);
  assert.equal(await page.locator('#page-review b', { hasText: 'x' }).count(), 0, 'texto do usuário deve ser escapado');

  assert.deepEqual(await page.evaluate(() => window.__csp || []), []);
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('Finanças: dívida com juros/parcela e meta com prazo aparecem nas listas e vão para o payload', async () => {
  const { ctx, page, problems } = await openApp();
  await page.waitForSelector('#appShell', { state: 'visible' });
  await page.evaluate(() => {
    showPage('independencia');
    document.querySelectorAll('details[data-fin-accordion]').forEach(d => (d.open = true));
  });
  await page.fill('#indDebtName', 'Cartão <b>x</b>');
  await page.fill('#indDebtAmount', '4000');
  await page.fill('#indDebtRate', '12.5');
  await page.fill('#indDebtMin', '400');
  await page.locator('#indDebtForm button').click();
  await page.fill('#indGoalName', 'Reserva');
  await page.fill('#indGoalTarget', '12000');
  await page.fill('#indGoalCurrent', '3000');
  await page.fill('#indGoalDeadline', '2027-12-15');
  await page.locator('#indGoalForm button').click();

  assert.match(await page.locator('#indDebtList').innerText(), /Juros: 12,5% a\.m\. · Parcela: R\$\s*400,00/);
  const goals = await page.locator('#indGoalList').innerText();
  assert.match(goals, /Reserva/);
  assert.match(goals, /Prazo: 2027-12-15/);
  assert.match(goals, /25%/);
  assert.equal(await page.locator('#indDebtList b').count(), 0, 'nome da dívida deve ser escapado');

  await page.waitForFunction(() => {
    const ind = window.__store.row?.payload.independencia;
    return ind?.debts?.[0]?.rate === 12.5 && ind?.debts?.[0]?.minPayment === 400 && ind?.goals?.[0]?.deadline === '2027-12-15';
  });

  // O Mentor é exclusivo da conta administradora: esta conta de teste não é, então ele fica invisível e inacessível
  assert.equal(await page.locator('.fin-mentor').first().isVisible(), false);
  assert.equal(await page.locator('#nexumAreas [data-area="mentor"]').count(), 0);
  await page.evaluate(() => { showPage('explore'); });
  assert.equal(await page.locator('#exRoot [data-on-click="showPage(\'mentor\')"]').count(), 0);
  await page.evaluate(() => { showPage('you'); });
  assert.equal(await page.locator('#youRoot [data-on-click="showPage(\'mentor\')"]').count(), 0);
  await page.evaluate(() => { showPage('mentor'); });
  assert.equal(await page.locator('#page-mentor').isVisible(), false);
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('Plano de vida: trilha, manhã protegida, auditoria e troca gradual', async () => {
  const { ctx, page, problems } = await openApp();
  await page.waitForSelector('#page-vision', { state: 'attached' });
  await page.evaluate(() => {
    data.study = stNormalize({ courses: [{ id: 'c1', name: 'Curso de vendas', kind: 'curso' }], sessions: [{ courseId: 'c1', lessonId: '', date: today(), minutes: 30 }] });
    showPage('vision');
  });
  await page.waitForSelector('#vsRoot .vs-chips');
  await page.fill('#vsRoot textarea', 'Uma vendedora que lidera um time');
  await page.press('#vsRoot textarea', 'Tab');
  assert.equal(await page.evaluate(() => data.vision.who), 'Uma vendedora que lidera um time');
  await page.fill('#vsRoot form[data-on-submit="vsAddTrack(event)"] input[name=name]', 'Vendas');
  await page.fill('#vsRoot form[data-on-submit="vsAddTrack(event)"] input[name=weeklyMin]', '60');
  await page.click('#vsRoot form[data-on-submit="vsAddTrack(event)"] button');
  await page.waitForSelector('#vsRoot .vs-track');
  await page.selectOption('#vsRoot .vs-track select[data-on-change^="vsTrackCourse"]', 'c1');
  await page.waitForSelector('#vsRoot .vs-bar');
  assert.match(await page.locator('#vsRoot .vs-track').innerText(), /30 de 60 min esta semana \(50%\)/);
  await page.fill('#vsRoot .vs-track input[name=url]', 'http://ruim.com');
  await page.click('#vsRoot .vs-track form button');
  assert.equal(await page.evaluate(() => data.vision.tracks[0].playlists.length), 0);
  await page.fill('#vsRoot .vs-track input[name=t]', 'Vendas B2B');
  await page.fill('#vsRoot .vs-track input[name=url]', 'https://www.youtube.com/playlist?list=abc');
  await page.click('#vsRoot .vs-track form button');
  await page.waitForSelector('#vsRoot .vs-links a[href^="https://www.youtube.com"]');
  // manhã protegida
  await page.click('#vsRoot [data-on-change="vsMorning(\'phone\',this.checked)"]');
  assert.deepEqual(await page.evaluate(() => data.vision.morning.log[today()]), ['phone']);
  assert.match(await page.locator('#vsRoot').innerText(), /1 dia\(s\) seguido\(s\) sem celular/);
  // auditoria vira troca
  await page.click('#vsRoot [data-on-change="vsAuditToggle(\'social\',this.checked)"]');
  await page.fill('#vsRoot input[data-on-change^="vsAuditText(\'from\'"]', '10 min de Instagram');
  await page.press('#vsRoot input[data-on-change^="vsAuditText(\'from\'"]', 'Tab');
  await page.fill('#vsRoot input[data-on-change^="vsAuditText(\'to\'"]', 'leitura');
  await page.press('#vsRoot input[data-on-change^="vsAuditText(\'to\'"]', 'Tab');
  await page.click('#vsRoot [data-on-click="vsAuditToSwap()"]');
  await page.waitForSelector('#vsRoot [data-on-change^="vsSwapDone("]');
  await page.click('#vsRoot [data-on-change^="vsSwapDone("]');
  const v = await page.evaluate(() => data.vision);
  assert.equal(v.swaps.length, 1);
  assert.equal(v.swaps[0].to, 'leitura');
  assert.equal(v.swaps[0].done[await page.evaluate(() => today())], true);
  assert.deepEqual(Object.values(v.audits)[0].waste, ['social']);
  // aparece em Explorar e o cartão de hoje existe
  await page.evaluate(() => showPage('explore'));
  assert.match(await page.locator('#exRoot').innerText(), /Plano de vida/);
  assert.deepEqual(problems.filter((p) => !/Failed to load resource/.test(p)), []);
  await ctx.close();
});

test('Hoje: cartão do Plano de vida com a manhã protegida em destaque', async () => {
  const { ctx, page, problems } = await openApp();
  await page.waitForSelector('#todayVision', { state: 'attached' });
  // sem nada preenchido: convite
  await page.evaluate(() => showPage('today'));
  assert.match(await page.locator('#todayVision').innerText(), /Defina quem você quer ser/);
  await page.evaluate(() => {
    data.vision = vsNormalize({ who: 'Uma vendedora que lidera um time', tracks: [{ id: 't', name: 'Vendas', weeklyMin: 60 }] });
    renderAll();
  });
  await page.waitForSelector('#todayVision .vs-steps');
  assert.equal(await page.locator('#todayVision .vs-step').count(), 6);
  assert.match(await page.locator('#todayVision').innerText(), /Uma vendedora que lidera um time/);
  await page.click('#todayVision .vs-step[data-on-click="vsMorningToggle(\'phone\')"]');
  await page.waitForSelector('#todayVision .vs-step.on');
  assert.deepEqual(await page.evaluate(() => data.vision.morning.log[today()]), ['phone']);
  assert.match(await page.locator('#todayVision').innerText(), /1\/6/);
  await page.click('#todayVision .vs-step.on');
  assert.deepEqual(await page.evaluate(() => data.vision.morning.log[today()]), []);
  // o cartão também existe no painel personalizável
  assert.ok(await page.evaluate(() => DP_CATALOG.some((c) => c.id === 'plano') && DP_PAGES.plano === 'vision'));
  assert.deepEqual(problems.filter((p) => !/Failed to load resource/.test(p)), []);
  await ctx.close();
});

test('Alimentação: catálogo brasileiro, meus alimentos e busca de produtos pelo nome', async () => {
  const { ctx, page, problems } = await openApp();
  await page.waitForSelector('#page-nutrition', { state: 'attached' });
  await page.route('https://brolesi.github.io/**', (r) =>
    r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ foods: [] }) }));
  await page.route('https://world.openfoodfacts.org/**', (r) =>
    r.fulfill({
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({ products: [{ code: '7891000100103', product_name: 'Achocolatado Teste', brands: 'Marca', nutriments: { 'energy-kcal_100g': 400, proteins_100g: 4, carbohydrates_100g: 80, fat_100g: 5 } }] }),
    }));
  await page.evaluate(() => showPage('nutrition'));
  await page.fill('#nutritionFoodSearch', 'mc quarteirão');
  await page.click('#page-nutrition [data-on-click="nutritionSearchFoods()"]');
  await page.waitForSelector('#nutritionFoodResults [data-on-click^="fdPickCat("]');
  assert.match(await page.locator('#nutritionFoodResults').innerText(), /Mc Quarteirão com Queijo[\s\S]*aprox\./i);
  await page.click('#nutritionFoodResults [data-on-click^="fdPickCat("]');
  await page.waitForSelector('#nutritionPortionDialog[open]');
  assert.equal(await page.inputValue('#npGrams'), '200');
  await page.click('#npForm button[type=submit]');
  const e = await page.evaluate(() => Object.values(data.nutritionLog).flat()[0]);
  assert.match(e.name, /Quarteirão/);
  assert.equal(Math.round(e.kcal), 530);
  // alimento personalizado fica salvo e aparece nos favoritos
  await page.click('#page-nutrition [data-on-click="nutritionShowCustom()"]');
  await page.fill('#customFoodName', 'Marmita da Ana');
  await page.fill('#customFoodKcal', '150');
  await page.click('#nutritionCustomForm [data-on-click="nutritionAddCustomFood()"]');
  await page.waitForSelector('#nutritionPortionDialog[open]');
  await page.click('#npForm button[type=submit]');
  assert.equal(await page.evaluate(() => data.myFoods.length), 1);
  await page.fill('#nutritionFoodSearch', '');
  await page.click('#page-nutrition [data-on-click="nutritionSearchFoods()"]');
  await page.waitForSelector('#nutritionFoodResults [data-on-click^="fdPickMine("]');
  assert.match(await page.locator('#nutritionFoodResults').innerText(), /Marmita da Ana/);
  // busca de produtos industrializados pelo nome
  await page.fill('#nutritionFoodSearch', 'achocolatado');
  await page.click('#page-nutrition [data-on-click="nutritionSearchFoods()"]');
  await page.click('#nutritionFoodResults [data-on-click="fdOffSearch()"]');
  await page.waitForSelector('#nutritionOffResults [data-on-click^="fdPickOff("]');
  await page.click('#nutritionOffResults [data-on-click^="fdPickOff("]');
  await page.waitForSelector('#nutritionPortionDialog[open]');
  await page.click('#npForm button[type=submit]');
  assert.ok(await page.evaluate(() => Object.values(data.nutritionLog).flat().some((x) => /Achocolatado Teste/.test(x.name))));
  assert.deepEqual(problems.filter((p) => !/Failed to load resource/.test(p)), []);
  await ctx.close();
});

test('Alimentação: código de barras consulta o Open Food Facts e lança no diário', async () => {
  const { ctx, page, problems } = await openApp();
  await page.waitForSelector('#page-nutrition', { state: 'attached' });
  await page.route('https://world.openfoodfacts.org/**', r =>
    r.fulfill({
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({ status: 1, product: { product_name: 'Barra Teste', brands: 'Marca X', serving_quantity: 40, nutriments: { 'energy-kcal_100g': 400, proteins_100g: 10, carbohydrates_100g: 50, fat_100g: 15 } } }),
    }));
  await page.evaluate(() => showPage('nutrition'));
  await page.click('text=Ler código de barras'); // sem câmera no headless: cai no campo manual
  await page.waitForSelector('#nutritionBarcodeInput', { state: 'visible' });
  await page.fill('#nutritionBarcodeInput', '7891000100103');
  await page.evaluate(() => nutritionBarcodeLookup());
  await page.waitForSelector('#nutritionPortionDialog[open]');
  assert.equal(await page.inputValue('#npGrams'), '40');
  await page.click('#npForm button[type=submit]');
  const entry = await page.evaluate(() => Object.values(data.nutritionLog).flat()[0]);
  assert.equal(entry.name, 'Barra Teste · Marca X');
  assert.equal(entry.source, 'Open Food Facts');
  assert.equal(Math.round(entry.kcal), 160);
  // produto fica salvo: aparece na lista e é reaproveitado sem rede
  assert.equal(await page.evaluate(() => Object.keys(data.scannedFoods).join()), '7891000100103');
  assert.match(await page.locator('#nutritionScannedList').innerText(), /Barra Teste/);
  await page.unroute('https://world.openfoodfacts.org/**');
  await page.route('https://world.openfoodfacts.org/**', r => r.abort());
  await page.click('text=Ler código de barras');
  await page.waitForSelector('#nutritionBarcodeInput', { state: 'visible' });
  await page.fill('#nutritionBarcodeInput', '7891000100103');
  await page.evaluate(() => nutritionBarcodeLookup());
  await page.waitForSelector('#nutritionPortionDialog[open]');
  await page.click('#npCancel');
  await page.click('#nutritionScannedList button[aria-label="Remover produto salvo"]');
  assert.equal(await page.evaluate(() => Object.keys(data.scannedFoods).length), 0);
  assert.deepEqual(await page.evaluate(() => window.__csp || []), []);
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('Biblioteca: "Buscar capa" mostra a capa encontrada e a salva no livro', async () => {
  const { ctx, page } = await openApp();
  await page.waitForSelector('#page-books', { state: 'attached' });
  await page.route('https://www.googleapis.com/**', r =>
    r.fulfill({
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({ items: [{ volumeInfo: { pageCount: 320, imageLinks: { thumbnail: 'http://books.google.com/books/content?id=AbC_123&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api' } } }] }),
    }));
  await page.route('https://books.google.com/**', r => r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="90"><rect width="60" height="90" fill="#468"/></svg>' }));
  await page.evaluate(() => showPage('books'));
  await page.evaluate(() => (document.getElementById('bookFold').open = true));
  await page.fill('#bookTitle', 'Hábitos Atômicos');
  await page.click('#bookCoverSearch');
  await page.waitForFunction(() => /encontrada/.test(document.getElementById('bookCoverStatus').textContent));
  await page.waitForSelector('#bookCoverPreview img', { state: 'attached' });
  assert.equal(await page.inputValue('#bookTotal'), '320');
  await page.click('#bookForm button.primary');
  await page.waitForSelector('#bookReadingNow img, #bookList img', { state: 'attached', timeout: 3000 }).catch(() => {});
  const book = await page.evaluate(() => data.books[0]);
  assert.match(book.cover, /^https:\/\/books\.google\.com\/books\/content\?id=AbC_123/);
  assert.deepEqual(await page.evaluate(() => window.__csp || []), []);
  await ctx.close();
});

test('Biblioteca: timer de leitura abre o modo foco, registra tempo e páginas e sobrevive ao recarregamento', async () => {
  const { ctx, page, problems } = await openApp();
  await page.waitForSelector('#page-books', { state: 'attached' });
  await page.evaluate(() => {
    data.books.push({ id: 'b1', title: 'Livro Teste', author: 'Autora', total: 200, current: 10, status: 'reading', coverTried: 2 });
    save();
    showPage('books');
  });
  await page.click('text=▶ Ler agora');
  await page.waitForSelector('#readFocus:not(.hidden)');
  assert.match(await page.locator('#readFocusTitle').innerText(), /Livro Teste/);
  await page.click('#readFocusToggle'); // pausa
  assert.equal(await page.locator('#readFocusToggle').innerText(), 'Retomar');
  await page.click('#readFocusToggle'); // retoma
  await page.click('#readFocusRun button.small');
  assert.equal(await page.locator('#readFocus').isHidden(), true);
  assert.match(await page.locator('#bookReadBanner').innerText(), /Livro Teste/);
  await page.click('#bookReadBanner button');
  await page.click('#readFocusRun button.primary');
  await page.fill('#readFocusPages', '25');
  await page.fill('#readFocusNote', 'boa ideia');
  await page.click('#readFocusForm button[type=submit]');
  await page.waitForSelector('#readFocus', { state: 'hidden' });
  const r = await page.evaluate(() => ({ rd: data.readings[0], cur: data.books[0].current, t: localStorage.getItem('nexumReadTimer') }));
  assert.equal(r.rd.pages, 25);
  assert.ok(r.rd.minutes >= 1);
  assert.equal(r.cur, 35);
  assert.equal(r.t, null);
  assert.match(await page.locator('#readingHistory').innerText(), /25 páginas · \d+ min/);
  assert.deepEqual(problems.filter(p => !/Failed to load resource/.test(p)), []);
  await ctx.close();
});

test('Treino: descanso ajusta ±15s, pausa e agenda/cancela a notificação nativa', async () => {
  const { ctx, page, problems } = await openApp();
  await page.waitForSelector('#page-training', { state: 'attached' });
  await page.evaluate(() => {
    window.__ln = [];
    window.Capacitor = { Plugins: { LocalNotifications: {
      checkPermissions: async () => ({ display: 'granted' }),
      requestPermissions: async () => ({ display: 'granted' }),
      cancel: async o => window.__ln.push('cancel'),
      schedule: async o => window.__ln.push('schedule:' + o.notifications[0].body),
    } } };
    startRestTimer(60, 'Supino', 1);
  });
  const clock = () => page.locator('#timerNumber').innerText();
  assert.match(await clock(), /^01:0[0-9]$|^00:59$/);
  await page.evaluate(() => restAdjust(15));
  assert.match(await clock(), /^01:1[0-5]$/);
  await page.evaluate(() => restAdjust(-15));
  assert.match(await clock(), /^01:0[0-9]$|^00:59$/);
  await page.evaluate(() => $('timerPauseBtn').click());
  const paused = await clock();
  await page.evaluate(() => restAdjust(15));
  assert.notEqual(await clock(), paused);
  await page.evaluate(() => $('timerPauseBtn').click());
  await page.waitForTimeout(100);
  const calls = await page.evaluate(() => window.__ln);
  assert.ok(calls.some(c => /schedule:Supino/.test(c)), 'agenda notificação nativa');
  assert.ok(calls.filter(c => c === 'cancel').length >= 2);
  await page.evaluate(() => $('timerSkipBtn').click());
  assert.equal(await page.locator('#trainingTimer').isHidden(), true);
  assert.deepEqual(problems.filter(p => !/Failed to load resource/.test(p)), []);
  await ctx.close();
});

test('Biblioteca: buscar por ISBN preenche título, autor, páginas e capa', async () => {
  const { ctx, page, problems } = await openApp();
  await page.waitForSelector('#page-books', { state: 'attached' });
  let q = '';
  await page.route('https://www.googleapis.com/**', r => {
    q = r.request().url();
    r.fulfill({
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({ items: [{ volumeInfo: { title: 'Livro por ISBN', authors: ['A. Autora', 'B. Autor'], pageCount: 210, imageLinks: { thumbnail: 'http://books.google.com/books/content?id=XyZ9&zoom=1&edge=curl' } } }] }),
    });
  });
  await page.route('https://books.google.com/**', r => r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="90"><rect width="60" height="90" fill="#468"/></svg>' }));
  await page.evaluate(() => { showPage('books'); document.getElementById('bookFold').open = true; });
  await page.fill('#bookIsbn', '978-0-306-40615-7');
  await page.click('#bookIsbn + button');
  await page.waitForFunction(() => /Encontrado/.test(document.getElementById('bookCoverStatus').textContent));
  assert.match(q, /isbn:9780306406157/);
  assert.equal(await page.inputValue('#bookTitle'), 'Livro por ISBN');
  assert.equal(await page.inputValue('#bookAuthor'), 'A. Autora, B. Autor');
  assert.equal(await page.inputValue('#bookTotal'), '210');
  await page.waitForSelector('#bookCoverPreview img', { state: 'attached' });
  await page.click('#bookForm button.primary');
  const b = await page.evaluate(() => data.books[0]);
  assert.equal(b.isbn, '9780306406157');
  assert.match(b.cover, /books\.google\.com/);
  // ISBN inválido não consulta a rede
  await page.fill('#bookIsbn', '1234');
  await page.click('#bookIsbn + button');
  assert.match(await page.locator('#bookCoverStatus').innerText(), /inválido/);
  assert.deepEqual(problems.filter(p => !/Failed to load resource/.test(p)), []);
  await ctx.close();
});

test('Biblioteca: botões Insights e Story abrem os painéis por cima da página', async () => {
  const { ctx, page, problems } = await openApp();
  await page.waitForSelector('#appShell', { state: 'visible' });
  await page.evaluate(() => {
    data.books = [{ id: 'b1', title: 'Livro Teste', author: 'Autor', status: 'finished', total: 100, current: 100 }];
    save();
    showPage('books');
    renderBooks();
  });
  await page.locator('[data-on-click="bkOpenNotes(\'b1\')"]').first().click();
  await page.waitForSelector('#bkNotes', { state: 'visible' });
  await page.click('#bkNotes [data-on-click="bkCloseNotes()"]');
  await page.locator('[data-on-click="bkStoryOpen(\'b1\')"]').first().click();
  await page.waitForSelector('#bkStory', { state: 'visible' });
  await page.waitForSelector('#bkStoryPrev canvas', { state: 'attached' });
  assert.deepEqual(problems.filter(p => !/Failed to load resource/.test(p)), []);
  await ctx.close();
});

test('Treino: o painel do Story aparece por cima da página de treino', async () => {
  const { ctx, page, problems } = await openApp();
  await page.waitForSelector('#appShell', { state: 'visible' });
  await page.evaluate(() => {
    data.workoutSessions = [{ id: 's1', programName: 'Ficha', day: 'A', date: '2026-12-21', duration: 50, totalSets: 2, exercises: [{ name: 'Supino', doneSets: [0, 1], actualLoads: { 0: 80, 1: 80 }, actualReps: { 0: 10, 1: 10 } }] }];
    showPage('training');
    wkStoryOpen('s1');
  });
  await page.waitForSelector('#wkStory', { state: 'visible' });
  await page.waitForSelector('#wkStoryPrev canvas', { state: 'attached' });
  assert.deepEqual(problems.filter(p => !/Failed to load resource/.test(p)), []);
  await ctx.close();
});

test('Story de treino: escolhe um treino antigo, define esforço e desenha a moldura', async () => {
  const { ctx, page, problems } = await openApp();
  await page.waitForSelector('#appShell', { state: 'visible' });
  await page.evaluate(() => {
    data.workoutSessions = [{ id: 's9', programName: 'Ficha', day: 'A', dayLabel: 'Peito, ombro e tríceps', date: '2026-12-20', duration: 55, totalSets: 2, exercises: [{ name: 'Supino', doneSets: [0, 1], actualLoads: { 0: 80, 1: 80 }, actualReps: { 0: 10, 1: 10 } }] }];
    showPage('training');
  });
  await page.locator('[data-on-click="wkStoryPick()"]').click();
  await page.waitForSelector('#wkStory', { state: 'visible' });
  await page.locator('[data-on-click="wkStoryOpen(\'s9\')"]').click();
  await page.waitForSelector('#wkStoryPrev canvas', { state: 'attached' });
  await page.locator('[data-on-click="wkStoryEffort(8)"]').click();
  await page.waitForSelector('#wkStoryPrev canvas', { state: 'attached' });
  assert.equal(await page.evaluate(() => data.workoutSessions[0].effort), 8);
  assert.deepEqual(problems.filter(p => !/Failed to load resource/.test(p)), []);
  await ctx.close();
});

test('Stories sociais: sequência, recorde e semana abrem e desenham', async () => {
  const { ctx, page, problems } = await openApp();
  await page.waitForSelector('#appShell', { state: 'visible' });
  await page.evaluate(() => {
    const mk = (id, date, load) => ({ id, programName: 'F', day: 'A', dayLabel: 'Peito', date, duration: 50, exercises: [{ name: 'Supino', doneSets: [0], actualLoads: { 0: load }, actualReps: { 0: 10 } }] });
    data.workoutSessions = [mk('p1', '2026-12-01', 80), mk('p2', '2026-12-20', 85)];
    data.habits = [{ id: 'h1', name: 'Ler', active: true, frequency: 'daily', createdAt: '2026-12-01' }];
    data.checks = { [today() + '_h1']: true };
    save();
    renderToday();
  });
  await page.evaluate(() => document.querySelectorAll('details.today-sec').forEach((d) => { d.open = true; }));
  await page.locator('[data-on-click="soStoryOpen(\'streak\')"]').first().click();
  await page.waitForSelector('#soStory', { state: 'visible' });
  await page.waitForSelector('#soStoryPrev canvas', { state: 'attached' });
  await page.click('#soStory [data-on-click="soStoryClose()"]');
  await page.evaluate(() => soStoryOpen('pr', 'p2'));
  await page.waitForSelector('#soStoryPrev canvas', { state: 'attached' });
  await page.click('#soStory [data-on-click="soStoryClose()"]');
  await page.evaluate(() => soStoryOpen('week'));
  await page.waitForSelector('#soStoryPrev canvas', { state: 'attached' });
  assert.deepEqual(problems.filter(p => !/Failed to load resource/.test(p)), []);
  await ctx.close();
});

test('Stories de estudo e sonho abrem e desenham', async () => {
  const { ctx, page, problems } = await openApp();
  await page.waitForSelector('#appShell', { state: 'visible' });
  await page.evaluate(() => {
    data.study = { courses: [{ id: 'c1', name: 'Português' }], lessons: [], sessions: [{ id: 's1', courseId: 'c1', date: today(), minutes: 45, at: Date.now(), topics: ['Crase'] }] };
    data.dreams = { list: [{ id: 'd1', title: 'Minha casa', cat: 'casa', a: {}, steps: [{ id: 'x', text: 'Guardar R$ 500', done: false }], maps: [] }], remind: { on: true, t1: '07:30', t2: '21:30' }, log: {} };
    save();
  });
  await page.evaluate(() => soStoryOpen('study'));
  await page.waitForSelector('#soStoryPrev canvas', { state: 'attached' });
  await page.click('#soStory [data-on-click="soStoryClose()"]');
  await page.evaluate(() => soStoryOpen('dream', 'd1'));
  await page.waitForSelector('#soStoryPrev canvas', { state: 'attached' });
  assert.deepEqual(problems.filter(p => !/Failed to load resource/.test(p)), []);
  await ctx.close();
});

test('Perfil: card em Configurações aparece e o rascunho respeita a privacidade', async () => {
  const { ctx, page, problems } = await openApp();
  await page.waitForSelector('#appShell', { state: 'visible' });
  await page.evaluate(() => showPage('settings'));
  await page.waitForSelector('#pfUser', { state: 'visible' });
  assert.equal(await page.locator('#pfSh_streak').isChecked(), true); // perfil novo: tudo ligado por padrão
  await page.fill('#pfUser', '@Meu_Nome');
  await page.locator('[data-on-click="pfPickEmoji(\'🔥\')"]').click();
  assert.equal(await page.inputValue('#pfUser'), 'meu_nome');
  assert.deepEqual(problems.filter(p => !/Failed to load resource/.test(p)), []);
  await ctx.close();
});

test('Conta pendente vê a tela de espera e não carrega o app', async () => {
  const { ctx, page, problems } = await openApp(true, FAKE_SUPABASE.replace("status: 'approved'", "status: 'pending'"));
  await page.waitForSelector('#acGate', { state: 'visible' });
  assert.match(await page.locator('#acGate h2').innerText(), /Aguardando aprovação/);
  assert.equal(await page.locator('#appShell').isVisible(), false);
  assert.equal(await page.evaluate(() => window.__store.upserts), 0);
  assert.ok(await page.evaluate(() => window.__invokes.includes('caverna-push-reminders:signup_request')));
  assert.deepEqual(problems.filter(p => !/Failed to load resource/.test(p)), []);
  await ctx.close();
});

test('Conta recusada vê a mensagem de cadastro não aprovado', async () => {
  const { ctx, page } = await openApp(true, FAKE_SUPABASE.replace("status: 'approved'", "status: 'rejected'"));
  await page.waitForSelector('#acGate', { state: 'visible' });
  assert.match(await page.locator('#acGate h2').innerText(), /não aprovado/);
  await ctx.close();
});

test('Boas-vindas: conta nova cria 3 hábitos, meta de água e treino; conta com histórico não vê o assistente', async () => {
  const { ctx, page, problems } = await openApp(true, FAKE_SUPABASE, true);
  await page.waitForSelector('#obOverlay', { state: 'visible' });
  await page.fill('#obName', 'Ana');
  await page.click('#obOverlay [data-on-click="obNext()"]');
  await page.waitForSelector('#obOverlay .ob-mod');
  await page.click('#obOverlay [data-on-click="obNext()"]');
  await page.fill('#obH0', 'Ler 10 páginas');
  await page.fill('#obH1', 'Meditar');
  await page.locator('#obOverlay [data-on-click="obSuggest(\'Dormir cedo\')"]').click();
  assert.equal(await page.inputValue('#obH2'), 'Dormir cedo');
  await page.click('#obOverlay [data-on-click="obNext()"]');
  await page.locator('#obOverlay [data-on-click="obWater(2.5)"]').click();
  await page.click('#obOverlay [data-on-click="obNext()"]');
  await page.locator('#obOverlay [data-on-click="obTpw(4)"]').click();
  await page.click('#obOverlay [data-on-click="obNext()"]');
  await page.fill('#obSleep', '23:00');
  await page.click('#obOverlay [data-on-click="obNext()"]');
  await page.selectOption('#obClSex', 'm');
  await page.fill('#obClAge', '30');
  await page.fill('#obClHeight', '180');
  await page.fill('#obClWeight', '80');
  await page.selectOption('#obClActivity', 'moderado');
  await page.selectOption('#obClGoal', 'ganhar');
  await page.click('#obOverlay [data-on-click="obNext()"]');
  await page.click('#obOverlay [data-on-click="obNext(true)"]');
  await page.waitForSelector('#obOverlay [data-on-click="obFinish()"]');
  await page.click('#obOverlay [data-on-click="obFinish()"]');
  await page.waitForSelector('#obOverlay', { state: 'hidden' });
  const r = await page.evaluate(() => ({ habits: data.habits.map((h) => h.name), water: data.water.goalMl, tpw: data.profile.trainingPerWeek, done: data.onboarding.done, name: data.panel.name, train: data.habits.find((h) => h.name === 'Treinar') }));
  assert.deepEqual(r.habits, ['Ler 10 páginas', 'Meditar', 'Dormir cedo', 'Treinar', 'Beber a meta de água']);
  assert.equal(r.water, 2500);
  assert.equal(r.tpw, 4);
  assert.equal(r.done, true);
  assert.equal(r.name, 'Ana');
  assert.deepEqual(await page.evaluate(() => [data.profile.sleepTime, data.nudgePrefs.close]), ['23:00', { on: true, time: '22:00' }]);
  assert.deepEqual(await page.evaluate(() => data.nutritionGoals), { kcal: 3030, protein: 160, carbs: 436, fat: 72 });
  assert.deepEqual(r.train.days, [1, 2, 4, 5]);
  assert.deepEqual(problems.filter(p => !/Failed to load resource/.test(p)), []);
  await ctx.close();
});

test('Boas-vindas: não aparece para quem já tem hábitos', async () => {
  const { ctx, page } = await openApp();
  await page.waitForSelector('#appShell', { state: 'visible' });
  await page.evaluate(() => { data.onboarding = {}; data.habits = [{ id: 'h', name: 'X', active: true, frequency: 'daily', days: [], category: 'Rotina' }]; });
  assert.equal(await page.evaluate(() => obIsPristine(data)), false);
  assert.equal(await page.locator('#obOverlay').isVisible(), false);
  await ctx.close();
});

test('Dados de outra conta guardados no aparelho NÃO vão para uma conta nova', async () => {
  const alheio = JSON.stringify({ habits: [{ id: 'x', name: 'Hábito da outra conta', active: true, frequency: 'daily', days: [], category: 'Rotina' }], assistant: { blocks: [{ id: 'b', name: 'Treino', time: '18:00', active: true }] } });
  const { ctx, page } = await openApp(true, FAKE_SUPABASE, true, { cavernaData: alheio, cavernaOwner: 'outra-conta' });
  await page.waitForSelector('#appShell', { state: 'visible' });
  await page.waitForFunction(() => window.__store.upserts > 0);
  const r = await page.evaluate(() => ({ habits: data.habits.length, alheio: ((data.assistant && data.assistant.blocks) || []).some((b) => b.id === 'b'), agenda: asState().blocks.length, sent: JSON.stringify(window.__store.row.payload).includes('outra conta') }));
  assert.deepEqual(r, { habits: 0, alheio: false, agenda: 0, sent: false });
  assert.equal(await page.evaluate(() => localStorage.getItem('cavernaOwner')), 'user-1');
  await ctx.close();
});

test('Aparelho com cópia antiga sem dono também não vaza para conta nova', async () => {
  const alheio = JSON.stringify({ habits: [{ id: 'x', name: 'Legado', active: true, frequency: 'daily', days: [], category: 'Rotina' }] });
  const { ctx, page } = await openApp(true, FAKE_SUPABASE, true, { cavernaData: alheio });
  await page.waitForSelector('#appShell', { state: 'visible' });
  await page.waitForFunction(() => window.__store.upserts > 0);
  assert.equal(await page.evaluate(() => data.habits.length), 0);
  await ctx.close();
});

test('Alimentação: calcula calorias automáticas e mostra a meta', async () => {
  const { ctx, page, problems } = await openApp(true);
  await page.evaluate(() => { data.body = [{ date: '2026-01-01', bodyWeight: '82' }]; showPage('nutrition'); });
  await page.waitForSelector('#clCard');
  assert.equal(await page.inputValue('#clWeight'), '82');
  await page.selectOption('#clSex', 'f');
  await page.fill('#clAge', '25');
  await page.fill('#clHeight', '165');
  await page.fill('#clWeight', '60');
  await page.selectOption('#clActivity', 'leve');
  await page.selectOption('#clGoal', 'perder');
  await page.click('#clCard [data-on-click="clSave()"]');
  await page.waitForSelector('#clCard .cl-macros');
  assert.match(await page.locator('#clCard h3').innerText(), /1570 kcal/);
  assert.equal(await page.evaluate(() => data.nutritionGoals.kcal), 1570);
  assert.deepEqual(problems.filter(p => !/Failed to load resource/.test(p)), []);
  await ctx.close();
});

test('Story do treino: foto escolhida da galeria entra na imagem', async () => {
  const { ctx, page, problems } = await openApp(true);
  await page.evaluate(() => { data.workoutSessions = [{ id: 's1', date: '2026-12-20', dayLabel: 'Peito', durationSec: 3600, exercises: [{ name: 'Supino', sets: [{ reps: 10, load: 50, done: true }] }] }]; wkStoryOpen('s1'); });
  await page.waitForSelector('#wkStoryPrev canvas');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAAECAIAAAArjXluAAAAEElEQVR4nGP4z8AARAzYKAB3pAf53le34gAAAABJRU5ErkJggg==', 'base64');
  await page.locator('#wkStory input[type=file]').nth(1).setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: png });
  await page.waitForFunction(() => !!wkPhoto);
  assert.deepEqual(problems.filter(p => !/Failed to load resource/.test(p)), []);
  await ctx.close();
});

test('Conta avisada vê o banner e «Continuar usando» confirma', async () => {
  const { ctx, page, problems } = await openApp(true);
  await page.waitForSelector('#appShell', { state: 'visible' });
  assert.equal(await page.locator('#acWarn .ac-warn').count(), 0);
  await page.evaluate(() => { window.__touch = { warn_deadline: new Date(Date.now() + 3 * 86400000).toISOString(), warn_message: 'Conta inativa, confirme.' }; return acTouch(); });
  assert.match(await page.locator('#acWarn').innerText(), /Conta inativa, confirme\./);
  await page.click('#acWarn [data-on-click="acConfirmActive()"]');
  await page.waitForFunction(() => document.querySelectorAll('#acWarn .ac-warn').length === 0);
  assert.deepEqual(await page.evaluate(() => window.__rpcs), ['caverna_confirm_active']);
  assert.deepEqual(problems.filter(p => !/Failed to load resource/.test(p)), []);
  await ctx.close();
});

test('Amigos: busca por @, envia pedido, mostra pedidos recebidos e aceita', async () => {
  const { ctx, page, problems } = await openApp(true);
  await page.waitForSelector('#appShell', { state: 'visible' });
  await page.evaluate(() => {
    window.__friends = { friends: [{ id: 'f1', user_id: 'u9', username: 'ana', display_name: 'Ana', bio: 'oi', avatar_emoji: '🦁', avatar_color: '#7c3aed' }], incoming: [{ id: 'r1', user_id: 'u8', username: 'beto', display_name: 'Beto' }], outgoing: [], blocked: [] };
    window.__found = { user_id: 'u7', username: 'caio', display_name: 'Caio', relation: 'none' };
    return amLoad(true);
  });
  assert.match(await page.locator('#amBanner').innerText(), /1 pedido de amizade/);
  await page.evaluate(() => showPage('friends'));
  await page.waitForSelector('#amRoot #amHandle');
  assert.match(await page.locator('#amRoot').innerText(), /Ana/);
  assert.match(await page.locator('#amRoot').innerText(), /Pedidos recebidos/);
  await page.fill('#amHandle', '@Caio');
  await page.click('#amRoot [data-on-click="amFind()"]');
  await page.waitForSelector('#amRoot [data-on-click="amSend(\'u7\')"]');
  await page.click('#amRoot [data-on-click="amSend(\'u7\')"]');
  await page.waitForFunction(() => (window.__rpcs || []).includes('caverna_friend_request:u7'));
  assert.match(await page.locator('#amRoot').innerText(), /Pedido enviado/);
  assert.deepEqual(problems.filter(p => !/Failed to load resource/.test(p)), []);
  await ctx.close();
});

test('Amigos: link de convite abre a aba e busca o @', async () => {
  const { ctx, page } = await (async () => {
    const ctx = await browser.newContext({ serviceWorkers: 'block' });
    const page = await ctx.newPage();
    await page.addInitScript(() => { localStorage.setItem('cavernaData', JSON.stringify({ onboarding: { done: true } })); localStorage.setItem('cavernaOwner', 'user-1'); window.__found = { user_id: 'u7', username: 'caio', display_name: 'Caio', relation: 'none' }; });
    await page.route('**/vendor/supabase-*.js', r => r.fulfill({ contentType: 'text/javascript', body: FAKE_SUPABASE }));
    await page.goto(base + '?amigo=@Caio');
    return { ctx, page };
  })();
  await page.waitForSelector('#amRoot [data-on-click="amSend(\'u7\')"]');
  assert.equal(await page.evaluate(() => location.search), '');
  assert.equal(await page.inputValue('#amHandle'), '@caio');
  await page.evaluate(() => { window.__found = null; window.__finds = []; });
  await page.fill('#amHandle', 'Alguem@Exemplo.com');
  await page.click('#amRoot [data-on-click="amFind()"]');
  await page.waitForFunction(() => /e-mail/.test(document.querySelector('#amRoot').innerText));
  assert.equal(await page.inputValue('#amHandle'), 'alguem@exemplo.com');
  await ctx.close();
});

test('Placar: mostra ranking das abas, avisa quem não liberou e só envia o liberado', async () => {
  const { ctx, page, problems } = await openApp(true);
  await page.waitForSelector('#appShell', { state: 'visible' });
  await page.evaluate(() => {
    window.__friends = { friends: [{ id: 'f1', user_id: 'u9', username: 'ana', display_name: 'Ana', avatar_emoji: '🦁', avatar_color: '#7c3aed' }], incoming: [], outgoing: [], blocked: [] };
    window.__board = [{ user_id: 'u9', streak: 5, workouts: 4, study_min: null, habit_pct: null }, { user_id: 'user-1', streak: 2, workouts: null, study_min: null, habit_pct: null }];
    pfProfile = pfNormalize({ username: 'eu', display_name: 'Eu', visible: true, share: { streak: true } });
    pfStatus = 'ready';
    pfUserId = currentUser.id;
    plStatus = 'idle';
    return amLoad(true);
  });
  await page.evaluate(() => showPage('friends'));
  await page.waitForSelector('#amRoot .pl-row');
  let txt = await page.locator('#amRoot .pl-card').innerText();
  assert.match(txt, /Ana[\s\S]*5 dias seguidos/);
  assert.match(txt, /Você[\s\S]*2 dias seguidos/);
  await page.click('#amRoot [data-on-click="plPick(\'workouts\')"]');
  txt = await page.locator('#amRoot .pl-card').innerText();
  assert.match(txt, /4 treinos/);
  assert.match(txt, /Você ainda não está neste placar/);
  await page.evaluate(() => plPush(true));
  const put = await page.evaluate(() => window.__puts.at(-1));
  assert.equal(put.workouts, null);
  assert.equal(put.study_min, null);
  assert.equal(put.habit_pct, null);
  assert.equal(typeof put.streak, 'number');
  assert.deepEqual(problems.filter(p => !/Failed to load resource/.test(p)), []);
  await ctx.close();
});

test('Estantes: mostra livros de amigos sem insights e só envia com permissão', async () => {
  const { ctx, page, problems } = await openApp(true);
  await page.waitForSelector('#appShell', { state: 'visible' });
  await page.evaluate(() => {
    window.__friends = { friends: [{ id: 'f1', user_id: 'u9', username: 'ana', display_name: 'Ana', avatar_emoji: '🦁', avatar_color: '#7c3aed' }], incoming: [], outgoing: [], blocked: [] };
    window.__shelves = [{ user_id: 'u9', books: [{ t: 'Hábitos Atômicos', a: 'James Clear', s: 'r', p: 30 }, { t: 'Sapiens', a: 'Harari', s: 'f' }] }];
    data.books = [{ id: 'b1', title: 'Meu Livro', author: 'Eu', status: 'reading', total: 100, current: 10 }];
    pfProfile = pfNormalize({ username: 'eu', display_name: 'Eu', visible: true, share: {} });
    pfStatus = 'ready';
    pfUserId = currentUser.id;
    shStatus = 'idle';
    return amLoad(true);
  });
  await page.evaluate(() => showPage('friends'));
  await page.waitForSelector('#amRoot .sh-book');
  const txt = await page.locator('#amRoot .sh-card').innerText();
  assert.match(txt, /Ana/);
  assert.match(txt, /Hábitos Atômicos[\s\S]*30% lido/);
  assert.match(txt, /Sapiens/);
  assert.match(txt, /ligue «Meus livros»/);
  await page.evaluate(() => shPush(true));
  assert.equal(await page.evaluate(() => (window.__shelfPuts || []).length), 0);
  await page.evaluate(() => { pfProfile.share.books = true; pfProfile.share.booksdone = true; return shPush(true); });
  const put = await page.evaluate(() => window.__shelfPuts.at(-1));
  assert.deepEqual(put.books, [{ t: 'Meu Livro', a: 'Eu', s: 'r' }]);
  assert.deepEqual(problems.filter(p => !/Failed to load resource/.test(p)), []);
  await ctx.close();
});

test('Compartilhar por módulo: cartão na Biblioteca liga e desliga, resumo no perfil', async () => {
  const { ctx, page, problems } = await openApp(true);
  await page.waitForSelector('#appShell', { state: 'visible' });
  await page.evaluate(() => {
    pfProfile = pfNormalize({ username: 'eu', display_name: 'Eu', visible: true, share: pfDefaultShare() });
    pfStatus = 'ready';
    pfUserId = currentUser.id;
    showPage('books');
    pfShareCardsRender();
  });
  const card = page.locator('#page-books [data-share-card="books"]');
  await card.waitFor({ state: 'visible' });
  assert.match(await card.innerText(), /Livros que estou lendo/);
  assert.equal(await card.locator('input').first().isChecked(), true);
  assert.equal(await card.locator('input').nth(1).isChecked(), true);
  await card.locator('input').nth(1).uncheck();
  await page.waitForFunction(() => pfProfile.share.booksdone === false);
  await card.locator('input').nth(1).check();
  await page.waitForFunction(() => pfProfile.share.booksdone === true);
  await page.evaluate(() => pfStopAll());
  await page.waitForFunction(() => Object.values(pfProfile.share).every((v) => v === false));
  assert.equal(await card.locator('input').first().isChecked(), false);
  assert.deepEqual(problems.filter(p => !/Failed to load resource/.test(p)), []);
  await ctx.close();
});

test('Perfil do amigo: mostra o liberado, reage e envia mensagem pronta', async () => {
  const { ctx, page, problems } = await openApp(true);
  await page.waitForSelector('#appShell', { state: 'visible' });
  await page.evaluate(() => {
    window.__friends = { friends: [{ id: 'f1', user_id: 'u9', username: 'ana', display_name: 'Ana', avatar_emoji: '🦁', avatar_color: '#7c3aed' }], incoming: [], outgoing: [], blocked: [] };
    window.__fprof = { user_id: 'u9', me: false, username: 'ana', display_name: 'Ana', bio: 'bora', avatar_emoji: '🦁', avatar_color: '#7c3aed', wall_off: false,
      week: { train_streak: 4 }, shelf: [{ t: 'Sapiens', a: 'Harari', s: 'r' }],
      activities: [{ id: 'a1', kind: 'workout', day: new Date().toISOString().slice(0, 10), counts: { '🔥': 1 }, mine: null }] };
    return amLoad(true);
  });
  await page.evaluate(() => showPage('friends'));
  await page.click('#amRoot [data-on-click="fpOpen(\'u9\')"]');
  await page.waitForSelector('#fpRoot .fp-act');
  const txt = await page.locator('#fpRoot').innerText();
  assert.match(txt, /4 dias treinados seguidos/);
  assert.match(txt, /Sapiens/);
  assert.match(txt, /Treinou/);
  await page.click('#fpRoot [data-on-click="fpReact(\'a1\',\'💪\')"]');
  await page.waitForFunction(() => (window.__reacts || []).includes('💪'));
  await page.click('#fpRoot [data-on-click="fpSendPreset(0)"]');
  await page.waitForFunction(() => (window.__sent || []).length === 1);
  assert.equal(await page.evaluate(() => window.__sent[0]), 'Bora! 💪');
  assert.ok(await page.evaluate(() => window.__invokes.includes('caverna-push-reminders:wall_message')));
  await page.fill('#fpMsg', 'visite www.exemplo.com');
  await page.click('#fpRoot [data-on-click="fpSendText()"]');
  assert.equal(await page.evaluate(() => window.__sent.length), 1);
  await page.evaluate(() => {
    window.__fprof = { ...window.__fprof, me: true, user_id: currentUser.id, display_name: 'Eu' };
    return fpOpen(currentUser.id, true);
  });
  await page.waitForSelector('#fpRoot .fp-preview-lock');
  assert.match(await page.locator('#fpRoot').innerText(), /Prévia: é assim que seus amigos aceitos veem/);
  assert.equal(await page.locator('#fpRoot [data-on-click="fpWallDelete"]').count(), 0);
  await page.evaluate(() => {
    window.__wall = [{ id: 'w1', from_user: 'u9', username: 'ana', display_name: 'Ana', avatar_emoji: '🦁', avatar_color: '#7c3aed', body: 'Bora!', created_at: new Date().toISOString(), read: false }];
    return fpWallLoad();
  });
  await page.evaluate(() => fpOpen(currentUser.id));
  await page.click('#fpRoot [data-on-click="fpWallReact(\'w1\',\'🔥\')"]');
  await page.waitForFunction(() => (window.__wreacts || []).includes('🔥'));
  await page.waitForSelector('#fpRoot [data-on-click="fpWallReact(\'w1\',\'🔥\')"].primary');
  await page.click('#fpRoot [data-on-click="fpWallReact(\'w1\',\'🔥\')"]');
  await page.waitForFunction(() => window.__wreacts.includes(''));
  await page.evaluate(() => {
    window.__wsent = [{ id: 's1', body: 'Bora treinar', created_at: new Date().toISOString(), reaction: '👏' }];
    window.__fprof = { ...window.__fprof, me: false, user_id: 'u9' };
    return fpOpen('u9');
  });
  await page.waitForSelector('#fpRoot .fp-sent');
  assert.match(await page.locator('#fpRoot .fp-sent').innerText(), /Bora treinar\s*👏/);
  await page.evaluate(() => { window.__fprof = { ...window.__fprof, me: true, user_id: currentUser.id }; return fpOpen(currentUser.id, true); });
  await page.waitForSelector('#fpRoot .fp-preview-lock');
  await page.click('#fpRoot [data-on-click="fpPreviewSet(false)"]');
  await page.waitForSelector('#fpRoot [data-on-click="fpPreviewSet(true)"]');
  assert.equal(await page.locator('#fpRoot .fp-preview-lock').count(), 0);
  assert.deepEqual(problems.filter(p => !/Failed to load resource/.test(p)), []);
  await ctx.close();
});

test('Listas compartilhadas: envia só lista marcada e amigo copia título para a fila', async () => {
  const { ctx, page, problems } = await openApp(true);
  await page.waitForSelector('#appShell', { state: 'visible' });
  await page.evaluate(() => {
    pfProfile = pfNormalize({ username: 'eu', display_name: 'Eu', visible: true, share: {} });
    pfStatus = 'ready';
    pfUserId = currentUser.id;
    const G = gmData();
    G.lists = [{ id: 'l1', name: 'Favoritos' }];
    G.items = [gmNormalizeItem({ id: 'g1', title: 'Hades', status: 'done', lists: ['l1'] })];
    showPage('games');
  });
  await page.evaluate(() => gmTabSet('l'));
  await page.waitForSelector('#gmRoot .ls-share input');
  await page.check('#gmRoot .ls-share input');
  await page.waitForFunction(() => (window.__listPuts || []).some((p) => p.kind === 'games' && p.lists.length === 1));
  assert.equal(await page.evaluate(() => window.__listPuts.at(-1).lists[0].i[0].t), 'Hades');
  await page.evaluate(() => {
    window.__friends = { friends: [{ id: 'f1', user_id: 'u9', username: 'ana', display_name: 'Ana', avatar_emoji: '🦁', avatar_color: '#7c3aed' }], incoming: [], outgoing: [], blocked: [] };
    window.__fprof = { user_id: 'u9', me: false, username: 'ana', display_name: 'Ana', avatar_emoji: '🦁', avatar_color: '#7c3aed', wall_off: false,
      lists: { games: [{ n: 'Para 2027', i: [{ t: 'Celeste', y: 2018, l: 'Switch' }] }] } };
    return amLoad(true);
  });
  await page.evaluate(() => showPage('friends'));
  await page.click('#amRoot [data-on-click="fpOpen(\'u9\')"]');
  await page.waitForSelector('#fpRoot [data-on-click="lsAdd(\'games\',0,0)"]');
  await page.click('#fpRoot [data-on-click="lsAdd(\'games\',0,0)"]');
  const it = await page.evaluate(() => gmData().items.find((i) => i.title === 'Celeste'));
  assert.equal(it.status, 'queue');
  assert.match(await page.locator('#fpRoot').innerText(), /Já está nos seus games/);
  assert.deepEqual(problems.filter(p => !/Failed to load resource/.test(p)), []);
  await ctx.close();
});

test('Filmes e séries: adiciona, avalia, lista, Story e envio só com permissão', async () => {
  const { ctx, page, problems } = await openApp(true);
  await page.waitForSelector('#appShell', { state: 'visible' });
  await page.evaluate(() => {
    pfProfile = pfNormalize({ username: 'eu', display_name: 'Eu', visible: true, share: {} });
    pfStatus = 'ready';
    pfUserId = currentUser.id;
    showPage('screens');
  });
  await page.click('#tvRoot [data-on-click="tvNew()"]');
  await page.fill('#tvTitle', 'Duna');
  await page.fill('#tvYear', '2021');
  await page.selectOption('#tvRating', '9');
  await page.fill('#tvReview', 'Épico demais');
  await page.click('#tvRoot [data-on-click="tvSave()"]');
  await page.waitForSelector('#tvRoot .tv-card');
  const txt = await page.locator('#tvRoot').innerText();
  assert.match(txt, /Duna/);
  assert.match(txt, /★★★★½/);
  await page.evaluate(() => tvPush(true));
  assert.equal(await page.evaluate(() => (window.__screensPuts || []).length), 0);
  await page.evaluate(() => { pfProfile.share.screens = true; return tvPush(true); });
  const put = await page.evaluate(() => window.__screensPuts.at(-1));
  assert.deepEqual(put.items.map((x) => [x.t, x.r, x.s]), [['Duna', 9, 's']]);
  assert.equal(put.items[0].v, undefined);
  await page.click('#tvRoot .tv-card');
  await page.click('#tvRoot [data-on-click^="tvStoryOpen"]');
  await page.waitForSelector('#tvStory .bk-story-cv');
  assert.match(await page.locator('#tvStory').innerText(), /Story · Duna/);
  assert.deepEqual(problems.filter(p => !/Failed to load resource/.test(p)), []);
  await ctx.close();
});

test('Filmes e séries: busca preenche título, ano e pôster', async () => {
  const { ctx, page, problems } = await openApp(true);
  await page.waitForSelector('#appShell', { state: 'visible' });
  await page.evaluate(() => {
    window.__media = { results: [{ title: 'Duna', year: 2021, poster: 'https://image.tmdb.org/t/p/w342/p.jpg' }, { title: 'Duna: Parte Dois', year: 2024, poster: 'http://evil.com/x.jpg' }] };
    showPage('screens');
  });
  await page.click('#tvRoot [data-on-click="tvNew()"]');
  await page.fill('#tvSearchQ', 'duna');
  await page.click('#tvRoot [data-on-click="tvSearch()"]');
  await page.waitForSelector('#tvRoot [data-on-click="tvPick(1)"]');
  assert.equal(await page.locator('#tvRoot .tv-form img[src^="http://evil"]').count(), 0);
  await page.click('#tvRoot [data-on-click="tvPick(0)"]');
  assert.equal(await page.inputValue('#tvTitle'), 'Duna');
  assert.equal(await page.inputValue('#tvYear'), '2021');
  await page.click('#tvRoot [data-on-click="tvSave()"]');
  await page.waitForSelector('#tvRoot .tv-card img');
  assert.equal(await page.evaluate(() => data.screens.items[0].poster), 'https://image.tmdb.org/t/p/w342/p.jpg');
  assert.deepEqual(problems.filter(p => !/Failed to load resource/.test(p)), []);
  await ctx.close();
});

test('Celular: campos de texto têm 16px ou mais (evita o zoom do iPhone que corta o menu inferior)', async () => {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.addInitScript(() => { localStorage.setItem('cavernaData', JSON.stringify({ onboarding: { done: true } })); localStorage.setItem('cavernaOwner', 'user-1'); });
  await page.route('**/vendor/supabase-*.js', r => r.fulfill({ contentType: 'text/javascript', body: FAKE_SUPABASE }));
  await page.goto(base);
  await page.waitForSelector('#appShell', { state: 'visible' });
  const small = [];
  for (const pg of ['today', 'settings', 'friends', 'screens', 'books', 'study', 'habits', 'nutrition', 'goals', 'failures']) {
    await page.evaluate((p) => showPage(p), pg);
    await page.waitForTimeout(120);
    small.push(...await page.evaluate((p) => [...document.querySelectorAll('main input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):not([type=color]):not([type=hidden]), main textarea, main select')]
      .filter(e => e.offsetParent && parseFloat(getComputedStyle(e).fontSize) < 16).map(e => p + ':' + e.tagName + '#' + e.id), pg));
  }
  assert.deepEqual(small, []);
  await ctx.close();
});

test('Games: busca, salva, resumo do ano, Story e envio só com permissão', async () => {
  const { ctx, page, problems } = await openApp(true);
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await page.route('https://media.rawg.io/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  await page.waitForSelector('#appShell', { state: 'visible' });
  await page.evaluate(() => {
    window.__gmedia = { results: [{ title: 'Hades', year: 2020, platform: 'Switch', genres: ['Ação'], cover: 'https://media.rawg.io/media/crop/600/400/games/x/y.jpg' }] };
    pfProfile = pfNormalize({ username: 'eu', display_name: 'Eu', visible: true, share: {} });
    pfStatus = 'ready';
    pfUserId = currentUser.id;
    showPage('games');
  });
  await page.click('#gmRoot [data-on-click="gmNew()"]');
  await page.fill('#gmSearchQ', 'hades');
  await page.click('#gmRoot [data-on-click="gmSearch()"]');
  await page.waitForSelector('#gmRoot [data-on-click="gmPick(0)"]');
  await page.click('#gmRoot [data-on-click="gmPick(0)"]');
  assert.equal(await page.inputValue('#gmTitle'), 'Hades');
  assert.equal(await page.inputValue('#gmPlatform'), 'Switch');
  assert.equal(await page.inputValue('#gmGenre'), 'Ação');
  await page.selectOption('#gmStatus', 'done');
  await page.fill('#gmHours', '30');
  await page.selectOption('#gmRating', '10');
  await page.fill('#gmReview', 'Viciante demais');
  await page.click('#gmRoot [data-on-click="gmSave()"]');
  await page.waitForSelector('#gmRoot .gm-sum');
  assert.match(await page.locator('#gmRoot .gm-sum').innerText(), /1 jogo zerado · 30 h jogadas/);
  await page.click('#gmRoot [data-on-click="gmTabSet(\'z\')"]');
  await page.waitForSelector('#gmRoot .tv-card');
  assert.match(await page.locator('#gmRoot').innerText(), /Hades/);
  await page.evaluate(() => gmPush(true));
  assert.equal(await page.evaluate(() => (window.__gamePuts || []).length), 0);
  await page.evaluate(() => { pfProfile.share.games = true; return gmPush(true); });
  const put = await page.evaluate(() => window.__gamePuts.at(-1));
  assert.deepEqual(put.items.map((x) => [x.t, x.s, x.h, x.r, x.l]), [['Hades', 'd', 30, 10, 'Switch']]);
  assert.equal(put.items[0].v, undefined);
  await page.click('#gmRoot .tv-card');
  await page.click('#gmRoot [data-on-click^="gmStoryOpen"]');
  await page.waitForSelector('#gmStory .bk-story-cv');
  assert.match(await page.locator('#gmStory').innerText(), /Story · Hades/);
  await page.click('#gmStory [data-on-click="gmStoryClose()"]');
  await page.click('#gmRoot [data-on-click="rjOpen()"]');
  await page.waitForSelector('#gmRecap .bk-story-cv');
  assert.match(await page.locator('#gmRecap').innerText(), /Seu recap de jogos/);
  await page.click('#gmRecap [data-on-click="rjNext()"]');
  await page.waitForSelector('#gmRecap .bk-story-cv');
  assert.equal(await page.evaluate(() => rjIdx), 1);
  await page.click('#gmRecap [data-on-click="rjClose()"]');
  assert.equal(await page.locator('#gmRecap').isHidden(), true);
  assert.deepEqual(problems.filter(p => !/Failed to load resource/.test(p)), []);
  await ctx.close();
});

test('Navegação: barra de 5 abas, Explorar com busca e fixados, Você e registro rápido', async () => {
  const { ctx, page, problems } = await openApp(true);
  await page.waitForSelector('#appShell', { state: 'visible' });
  assert.deepEqual(await page.locator('#nexumAreas [data-area]').evaluateAll((l) => l.map((b) => b.dataset.area)), ['today', 'explore', 'quick', 'friends', 'you']);
  assert.equal(await page.locator('#moreSheet, #moreBtn').count(), 0);
  await page.waitForSelector('#todayShortcuts .nv-chip');
  assert.match(await page.locator('#todayShortcuts').innerText(), /Finanças[\s\S]*Metas[\s\S]*Estudo[\s\S]*Filmes e séries/);
  await page.click('#todayShortcuts [data-on-click="showPage(\'goals\')"]');
  await page.waitForSelector('#page-goals:not(.hidden)');
  await page.click('#nexumAreas [data-area="today"]');
  await page.click('#todayShortcuts [data-on-click="nvEditPins()"]');
  await page.waitForSelector('#exRoot .ex-tile.pinned');
  assert.equal(await page.evaluate(() => nvEdit), true);
  await page.click('#exRoot [data-on-click="nvEditToggle()"]');
  await page.click('#nexumAreas [data-area="explore"]');
  await page.waitForSelector('#exRoot .ex-tile');
  const all = await page.locator('#exRoot').innerText();
  for (const t of ['Treinos', 'Alimentação', 'Metas', 'Estudo', 'Biblioteca', 'Sonhos', 'Gratidão', 'Filmes e séries', 'Games', 'Finanças', 'Hábitos']) assert.match(all, new RegExp(t));
  assert.doesNotMatch(all, /Mentor/);
  await page.fill('#exSearch', 'filmes');
  assert.equal(await page.locator('#exGrid .ex-tile').count(), 1);
  await page.fill('#exSearch', '');
  await page.click('#exRoot [data-on-click="nvEditToggle()"]');
  await page.click('#exGrid .ex-tile >> text=Sonhos');
  assert.ok(await page.evaluate(() => data.navPins.includes('dream')));
  await page.click('#exRoot [data-on-click="nvEditToggle()"]');
  await page.click('#exGrid .ex-tile >> text=Biblioteca');
  await page.waitForSelector('#page-books:not(.hidden)');
  await page.click('#nexumAreas [data-area="you"]');
  await page.waitForSelector('#youRoot .yo-head');
  assert.match(await page.locator('#youRoot').innerText(), /Como meus amigos me veem[\s\S]*Meus diários[\s\S]*Configurações[\s\S]*Sair da conta/i);
  assert.equal(await page.locator('#nexumAreas [data-area="you"].active').count(), 1);
  await page.click('#topAvatar');
  await page.waitForSelector('#page-you:not(.hidden)');
  await page.click('#nexumAreas [data-area="quick"]');
  await page.waitForSelector('#quickSheet.open');
  assert.equal(await page.locator('#quickSheet .more-item').count(), 8);
  await page.click('#quickSheet [data-on-click="nvQuickGo(\'game\')"]');
  await page.waitForSelector('#page-games:not(.hidden)');
  assert.equal(await page.locator('#quickSheet.open').count(), 0);
  await page.waitForSelector('#gmRoot #gmTitle');
  assert.deepEqual(problems.filter(p => !/Failed to load resource/.test(p)), []);
  await ctx.close();
});

test('Boas-vindas: desligar módulos pula as etapas deles e grava a escolha sem apagar nada', async () => {
  const { ctx, page } = await openApp(true, FAKE_SUPABASE, true);
  await page.waitForSelector('#obOverlay', { state: 'visible' });
  await page.fill('#obName', 'Ana');
  await page.click('#obOverlay [data-on-click="obNext()"]');
  await page.locator('#obOverlay [data-on-change="obMod(\'training\',this.checked)"]').uncheck();
  await page.locator('#obOverlay [data-on-change="obMod(\'nutrition\',this.checked)"]').uncheck();
  await page.click('#obOverlay [data-on-click="obNext()"]');
  assert.ok(await page.locator('#obH0').count());
  await page.fill('#obH0', 'Meditar');
  await page.click('#obOverlay [data-on-click="obNext()"]');
  assert.ok(await page.locator('#obSleep').count(), 'água e treino pulados: vai direto para dormir');
  await page.click('#obOverlay [data-on-click="obNext(true)"]');
  await page.click('#obOverlay [data-on-click="obNext(true)"]');
  await page.waitForSelector('#obOverlay [data-on-click="obFinish()"]');
  await page.click('#obOverlay [data-on-click="obFinish()"]');
  await page.waitForSelector('#obOverlay', { state: 'hidden' });
  const r = await page.evaluate(() => ({ off: data.modules.off, habits: data.habits.map((h) => h.name) }));
  assert.deepEqual(r.off.sort(), ['nutrition', 'training']);
  assert.deepEqual(r.habits, ['Meditar']);
  await ctx.close();
});

test('Games: importar da Steam traz os jogos recentes, não apaga nada e guarda só o ID do perfil', async () => {
  const { ctx, page } = await openApp(true);
  await page.waitForSelector('#appShell', { state: 'visible' });
  await page.route('https://cdn.cloudflare.steamstatic.com/**', (r) => r.fulfill({ contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') }));
  await page.evaluate(() => {
    data.games = { items: [{ id: 'h1', title: 'Hades', status: 'done', hours: 30, platform: 'Switch' }], lists: [] };
    window.__steam = { steamid: '76561198000000000', games: [
      { appid: 1145360, name: 'Hades', hours: 45, recent: 0, last: '2026-01-02', cover: 'https://cdn.cloudflare.steamstatic.com/steam/apps/1145360/header.jpg' },
      { appid: 1245620, name: 'Elden Ring', hours: 80, recent: 6, last: '2026-12-28', cover: 'https://cdn.cloudflare.steamstatic.com/steam/apps/1245620/header.jpg' },
    ] };
    showPage('games');
  });
  await page.click('#gmRoot [data-on-click="gmSteamToggle()"]');
  await page.fill('#gmSteamId', 'steamcommunity.com/id/diego');
  await page.click('#gmRoot [data-on-click="gmSteamFetch()"]');
  await page.waitForSelector('#gmRoot .gm-steam-row');
  assert.equal(await page.locator('#gmRoot .gm-steam-row').count(), 1);
  await page.locator('#gmRoot [data-on-change="gmSteamAll(this.checked)"]').check();
  assert.equal(await page.locator('#gmRoot .gm-steam-row').count(), 2);
  await page.locator('#gmRoot [data-on-change="gmSteamSel(1145360,this.checked)"]').check();
  await page.click('#gmRoot [data-on-click="gmSteamImport()"]');
  await page.waitForFunction(() => data.games.items.length === 2);
  const r = await page.evaluate(() => ({ items: data.games.items.map((i) => [i.title, i.status, i.hours, i.steam]), id: data.games.steam }));
  assert.deepEqual(r.items, [['Hades', 'done', 45, 1145360], ['Elden Ring', 'playing', 80, 1245620]]);
  assert.equal(r.id, 'steamcommunity.com/id/diego');
  await ctx.close();
});

test('Troféus: importa a PlayStation, atualiza a Steam e não guarda o código NPSSO', async () => {
  const { ctx, page } = await openApp(true);
  await page.waitForSelector('#appShell', { state: 'visible' });
  await page.evaluate(() => {
    data.games = { items: [], lists: [], steam: 'steamcommunity.com/id/diego' };
    window.__psn = { summary: { level: 120, progress: 40, tier: 4, earned: { b: 50, s: 20, g: 10, p: 3 } }, titles: [{ id: 'N1', name: 'Nioh', platform: 'PS4', def: { b: 30, s: 10, g: 5, p: 1 }, earned: { b: 30, s: 10, g: 5, p: 1 }, progress: 100, last: '2025-03-04' }] };
    window.__steam = { steamid: '76561198000000000', games: [{ appid: 1145360, name: 'Hades', hours: 45, recent: 2, last: '2026-12-01', cover: 'https://cdn.cloudflare.steamstatic.com/steam/apps/1145360/header.jpg' }] };
    window.__ach = { achievements: [{ appid: 1145360, earned: 30, total: 49, last: '2026-12-01' }] };
    showPage('trophies');
  });
  await page.click('#trRoot [data-on-click="trPsnToggle()"]');
  await page.fill('#trNpsso', 'a'.repeat(64));
  await page.click('#trRoot [data-on-click="trPsnImport()"]');
  await page.waitForFunction(() => data.trophies && data.trophies.psn && data.trophies.psn.level === 120);
  await page.click('#trRoot [data-on-click="trSteamRefresh()"]');
  await page.waitForFunction(() => data.trophies.games.some((g) => g.k === 'steam:1145360'));
  const t = await page.locator('#trRoot').innerText();
  assert.match(t, /Nível 120/);
  assert.match(t, /Nioh/);
  assert.match(t, /Hades/);
  assert.match(t, /Platina/);
  assert.doesNotMatch(JSON.stringify(await page.evaluate(() => data)), /aaaaaaaaaaaaaaaa/);
  await ctx.close();
});

test('Games: função sem chave mostra «ainda não está ativada» (e não o erro genérico)', async () => {
  const { ctx, page } = await openApp(true);
  await page.waitForSelector('#appShell', { state: 'visible' });
  await page.evaluate(() => { window.__steamNotCfg = true; showPage('games'); });
  await page.click('#gmRoot [data-on-click="gmSteamToggle()"]');
  await page.fill('#gmSteamId', 'diego');
  await page.click('#gmRoot [data-on-click="gmSteamFetch()"]');
  await page.waitForSelector('#gmRoot [role="status"]');
  assert.match(await page.locator('#gmRoot [role="status"]').innerText(), /ainda não está ativada/);
  await ctx.close();
});

test('Perfil do amigo: destaque do que lê/assiste/joga, depois os recentes, «Ver todos» e o cartão de troféus', async () => {
  const { ctx, page } = await openApp(true);
  await page.waitForSelector('#appShell', { state: 'visible' });
  await page.evaluate(() => {
    window.__friends = { friends: [{ id: 'f1', user_id: 'u9', username: 'ana', display_name: 'Ana', avatar_emoji: '🦁', avatar_color: '#7c3aed' }], incoming: [], outgoing: [], blocked: [] };
    const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));
    window.__fprof = { user_id: 'u9', me: false, username: 'ana', display_name: 'Ana', bio: '', avatar_emoji: '🦁', avatar_color: '#7c3aed', wall_off: false,
      shelf: [{ t: 'Sapiens', a: 'Harari', s: 'r' }, { t: 'Dune', a: 'Herbert', s: 'f' }, ...many(10, (i) => ({ t: 'Lido ' + i, a: 'X', s: 'f' }))],
      screens: [{ t: 'Duna 2', k: 'm', s: 's', y: 2024 }, { t: 'Filme B', k: 'm', s: 's' }, { t: 'Severance', k: 's', s: 'g' }, { t: 'Dark', k: 's', s: 's' }],
      games: [{ t: 'Elden Ring', s: 'g', h: 80 }, { t: 'Hades', s: 'd', h: 30 }],
      trophies: { psn: { level: 120, progress: 40, tier: 4, earned: { b: 5, s: 4, g: 3, p: 2 } }, steam: { games: 12, ach: 340, complete: 3 }, plats: [{ t: 'Nioh', p: 'psn', c: 100 }] },
      activities: [] };
    return amLoad(true);
  });
  await page.evaluate(() => showPage('friends'));
  await page.click('#amRoot [data-on-click="fpOpen(\'u9\')"]');
  await page.waitForSelector('#fpRoot .fp-media');
  const t = await page.locator('#fpRoot').innerText();
  for (const re of [/Lendo agora/, /Sapiens/, /Já li/, /Último filme que assisti/, /Duna 2/, /Assistindo agora/, /Severance/, /Jogando agora/, /Elden Ring/, /Zerados e 100%/, /Nível 120/, /Nioh/, /Ver o resto da biblioteca/])
    assert.match(t, new RegExp(re.source, 'i')); // os rótulos aparecem em maiúsculas
  assert.equal(await page.locator('#fpRoot .fp-hero').count(), 4);
  await ctx.close();
});

test('Troféus: marcar conquistas à mão a partir do link da loja e salvar no jogo', async () => {
  const { ctx, page } = await openApp(true);
  await page.waitForSelector('#appShell', { state: 'visible' });
  await page.evaluate(() => {
    window.__schema = { appid: 1569580, name: 'Blue Prince', achievements: [
      { id: 'A1', title: 'Inheritance Trophy', desc: 'Reach Room 46', hidden: false },
      { id: 'A2', title: 'Trophy of Wealth', desc: 'Buy out the Showroom', hidden: false },
      { id: 'A3', title: 'Segredo', desc: '', hidden: true } ] };
    showPage('trophies');
  });
  await page.click('#trRoot [data-on-click="trManOpen()"]');
  await page.fill('#trManId', 'https://store.steampowered.com/app/1569580/Blue_Prince/');
  await page.click('#trRoot [data-on-click="trManOpen()"]');
  await page.waitForSelector('#trRoot .tr-ach');
  assert.equal(await page.locator('#trRoot .tr-ach').count(), 3);
  await page.locator('#trRoot .tr-ach input').nth(0).check();
  await page.locator('#trRoot .tr-ach input').nth(1).check();
  assert.equal(await page.locator('#trManCount').innerText(), '2');
  await page.click('#trRoot [data-on-click="trManSave()"]');
  await page.waitForFunction(() => data.trophies.games.some((g) => g.k === 'steam:1569580' && g.earned === 2 && g.total === 3));
  assert.match(await page.locator('#trRoot').innerText(), /Blue Prince/);
  assert.match(await page.locator('#trRoot').innerText(), /à mão/);
  await page.click('#trRoot [data-on-click="trManOpen(\'1569580\')"]');
  await page.waitForSelector('#trRoot .tr-ach');
  assert.equal(await page.locator('#trRoot .tr-ach input:checked').count(), 2);
  await ctx.close();
});

test('Games: importar arquivo JSON cria jogos e listas, busca capas e não mexe no que já existe', async () => {
  const { ctx, page } = await openApp(true);
  await page.waitForSelector('#appShell', { state: 'visible' });
  await page.evaluate(() => {
    data.games = { items: [{ id: 'h1', title: 'Hades', status: 'done', hours: 30, platform: 'Switch' }], lists: [] };
    window.__gmedia = { results: [{ title: 'Celeste', year: 2018, platform: 'PC', genres: ['Indie'], cover: 'https://media.rawg.io/media/games/abc/abc123.jpg' }] };
    showPage('games');
  });
  await page.click('#gmRoot [data-on-click="gmFileToggle()"]');
  const arquivo = { jogos: [
    { titulo: 'Hades', status: 'queue', listas: ['Roguelikes'] },
    { titulo: 'Celeste', status: 'zerado', nota: 5, listas: ['Roguelikes', 'Indies'] },
    { titulo: 'Jogo Sem Capa', status: 'quero jogar' } ] };
  await page.setInputFiles('#gmRoot input[type=file]', { name: 'jogos.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(arquivo)) });
  await page.waitForSelector('#gmRoot [data-on-click="gmFileImport()"]');
  const t = await page.locator('#gmRoot').innerText();
  assert.match(t, /3 jogos no arquivo/);
  assert.match(t, /2 novos/);
  assert.match(t, /1 que você já tem/);
  await page.click('#gmRoot [data-on-click="gmFileImport()"]');
  await page.waitForFunction(() => data.games.items.length === 3 && data.games.items.find((i) => i.title === 'Celeste').cover);
  const r = await page.evaluate(() => ({ items: data.games.items, lists: data.games.lists.map((l) => l.name) }));
  assert.deepEqual(r.lists, ['Roguelikes', 'Indies']);
  const by = (n) => r.items.find((i) => i.title === n);
  assert.equal(by('Hades').status, 'done');
  assert.equal(by('Hades').lists.length, 1);
  assert.equal(by('Celeste').status, 'done');
  assert.equal(by('Celeste').rating, 10);
  assert.equal(by('Celeste').year, 2018);
  assert.equal(by('Jogo Sem Capa').status, 'queue');
  assert.equal(by('Jogo Sem Capa').cover, '');
  await ctx.close();
});
