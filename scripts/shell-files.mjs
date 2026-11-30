// Lê a lista SHELL do service-worker.js e calcula o hash do conteúdo desses arquivos.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const SW_PATH = join(ROOT, 'service-worker.js');

export function shellFiles(swSource = readFileSync(SW_PATH, 'utf8')) {
  const block = /const SHELL = \[([\s\S]*?)\];/.exec(swSource);
  if (!block) throw new Error('SHELL não encontrado em service-worker.js');
  return [...block[1].matchAll(/'\.\/([^']*)'/g)].map(m => m[1] || 'index.html');
}

export function shellHash(files = shellFiles()) {
  const h = createHash('sha256');
  for (const f of [...new Set(files)].sort()) {
    h.update(f + '\0');
    h.update(readFileSync(join(ROOT, f)));
    h.update('\0');
  }
  return h.digest('hex').slice(0, 10);
}
