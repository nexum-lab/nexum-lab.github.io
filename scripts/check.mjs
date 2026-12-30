// Verificações estáticas do app. Uso: node scripts/check.mjs
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT, shellFiles } from './shell-files.mjs';

const read = f => readFileSync(join(ROOT, f), 'utf8');
const errors = [];
const fail = m => errors.push(m);

const html = read('index.html');
const js = read('app.js') + '\n' + read('review.js') + '\n' + read('focus.js') + '\n' + read('goals.js') + '\n' + read('rituals.js') + '\n' + read('insights.js') + '\n' + read('gamify.js') + '\n' + read('assistant.js') + '\n' + read('recap.js') + '\n' + read('help.js') + '\n' + read('story.js') + '\n' + read('tstory.js') + '\n' + read('social.js') + '\n' + read('perfil.js') + '\n' + read('acesso.js') + '\n' + read('onboarding.js') + '\n' + read('calorias.js') + '\n' + read('amigos.js') + '\n' + read('placar.js') + '\n' + read('estante.js') + '\n' + read('amigo.js') + '\n' + read('telas.js') + '\n' + read('jogos.js') + '\n' + read('recapjogos.js') + '\n' + read('navhub.js') + '\n' + read('listas.js') + '\n' + read('alimentos.js') + '\n' + read('visao.js') + '\n' + read('meds.js') + '\n' + read('trofeus.js') + '\n' + read('modulos.js') + '\n' + read('dream.js') + '\n' + read('dash.js') + '\n' + read('study.js') + '\n' + read('exec.js');
const sw = read('service-worker.js');

// 1. Sintaxe
for (const f of ['app.js', 'review.js', 'focus.js', 'goals.js', 'rituals.js', 'insights.js', 'gamify.js', 'assistant.js', 'recap.js', 'help.js', 'story.js', 'tstory.js', 'social.js', 'perfil.js', 'acesso.js', 'onboarding.js', 'calorias.js', 'amigos.js', 'placar.js', 'estante.js', 'amigo.js', 'telas.js', 'jogos.js', 'recapjogos.js', 'navhub.js', 'listas.js', 'alimentos.js', 'visao.js', 'meds.js', 'trofeus.js', 'modulos.js', 'dream.js', 'dash.js', 'study.js', 'exec.js', 'service-worker.js']) {
  try { execFileSync(process.execPath, ['--check', join(ROOT, f)], { stdio: 'pipe' }); }
  catch (e) { fail(`${f}: erro de sintaxe\n${e.stderr}`); }
}

// 2. Sem handlers inline nem scripts/estilos embutidos (exigência da CSP)
const inlineHandler = /[\s"'>]on(click|change|submit|input|keydown|keyup|load|error)\s*=\s*["']/;
for (const [name, src] of [['index.html', html], ['app.js+review.js+focus.js', js]]) {
  const m = inlineHandler.exec(src);
  if (m) fail(`${name}: handler inline "${m[0].trim()}" — use data-on-click/change/submit`);
}
if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(html)) fail('index.html: <script> embutido não é permitido pela CSP');
if (/<style[\s>]/i.test(html)) fail('index.html: <style> embutido — use styles.css');
if (/javascript:/i.test(html + js)) fail('uso de "javascript:" encontrado');

// 3. CSP
const csp = /http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(html)?.[1];
if (!csp) fail('index.html: falta a meta Content-Security-Policy');
else {
  const script = /script-src ([^;]*)/.exec(csp)?.[1] || '';
  if (/unsafe-inline|unsafe-eval|\*/.test(script)) fail(`CSP: script-src permissivo demais (${script})`);
  if (!/object-src 'none'/.test(csp)) fail("CSP: falta object-src 'none'");
}

// 4. Scripts externos precisam de SRI; locais ficam em vendor/
for (const m of html.matchAll(/<script[^>]*\bsrc="([^"]+)"[^>]*>/g)) {
  if (/^https?:/.test(m[1]) && !/integrity="sha(256|384|512)-/.test(m[0])) fail(`script externo sem SRI: ${m[1]}`);
}

// 5. Ações declarativas apontam para funções globais existentes
const used = new Set();
for (const m of (html + js).matchAll(/data-on-(?:click|change|submit)="\s*([A-Za-z_$][\w$]*)\s*\(/g)) used.add(m[1]);
for (const name of used) {
  const ok = new RegExp(`^function\\s+${name}\\b|^async function\\s+${name}\\b|window\\.${name}\\s*=`, 'm').test(js);
  if (!ok) fail(`ação data-on-* chama "${name}", mas não é função global (function ${name} ou window.${name} =)`);
}

// 6. Arquivos do SHELL existem e o manifest/HTML apontam para arquivos reais
for (const f of shellFiles(sw)) if (!existsSync(join(ROOT, f))) fail(`SHELL lista arquivo inexistente: ${f}`);
for (const m of html.matchAll(/(?:src|href)="\.\/([^"#?]+)"/g)) if (!existsSync(join(ROOT, m[1]))) fail(`index.html referencia arquivo inexistente: ${m[1]}`);
for (const f of ['styles.css', 'app.js', 'review.js', 'focus.js', 'goals.js', 'rituals.js', 'insights.js', 'gamify.js', 'gamify.css', 'assistant.js', 'recap.js', 'help.js', 'story.js', 'tstory.js', 'social.js', 'perfil.js', 'acesso.js', 'onboarding.js', 'calorias.js', 'amigos.js', 'placar.js', 'estante.js', 'amigo.js', 'telas.js', 'jogos.js', 'recapjogos.js', 'navhub.js', 'dream.js', 'dash.js', 'study.js', 'exec.js']) if (!shellFiles(sw).includes(f)) fail(`${f} precisa estar no SHELL do service worker`);

if (errors.length) {
  console.error(errors.map(e => '✗ ' + e).join('\n'));
  process.exit(1);
}
console.log(`✓ verificações estáticas ok (${used.size} ações declarativas)`);
