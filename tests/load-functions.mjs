// Carrega funções puras de app.js em um contexto isolado (sem DOM), extraindo-as pelo nome.
// Depende do app.js estar formatado (prettier): declarações de topo terminam em "}" na coluna 0.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function extract(src, name) {
  const fn = new RegExp(`^(?:async )?function ${name}\\b[\\s\\S]*?^\\}`, 'm').exec(src);
  if (fn) return fn[0];
  const decl = new RegExp(`^(?:const|let) ${name}\\b[\\s\\S]*?^(?:\\S[^\\n]*;|\\};?)$`, 'm').exec(src);
  if (decl) return decl[0];
  throw new Error(`não encontrei "${name}"`);
}

export function loadFunctions(names, globals = {}, file = 'app.js') {
  const src = readFileSync(join(ROOT, file), 'utf8');
  const ctx = vm.createContext({ ...globals });
  const code = names.map(n => extract(src, n)).join('\n') + `\n({ ${names.join(', ')} })`;
  return vm.runInContext(code, ctx);
}
