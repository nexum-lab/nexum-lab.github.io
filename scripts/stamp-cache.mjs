// Atualiza CACHE_VERSION no service-worker.js com o hash dos arquivos do app.
// Uso: node scripts/stamp-cache.mjs [--check]   (--check só verifica; sai com erro se estiver desatualizado)
import { readFileSync, writeFileSync } from 'node:fs';
import { SW_PATH, shellHash } from './shell-files.mjs';

const src = readFileSync(SW_PATH, 'utf8');
const expected = `nexum-lab-${shellHash()}`;
const re = /const CACHE_VERSION = '[^']*';/;
if (!re.test(src)) throw new Error('CACHE_VERSION não encontrado');
const next = src.replace(re, `const CACHE_VERSION = '${expected}';`);

if (process.argv.includes('--check')) {
  if (next !== src) {
    console.error(`CACHE_VERSION desatualizado (esperado ${expected}). Rode: npm run stamp`);
    process.exit(1);
  }
  console.log(`CACHE_VERSION ok (${expected})`);
} else {
  writeFileSync(SW_PATH, next);
  console.log(`CACHE_VERSION = ${expected}`);
}
