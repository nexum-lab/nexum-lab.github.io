# Atualização de 30/11/2026 (estrutura, segurança e testes)

## Estrutura
- `index.html` (250 KB, CSS e JS numa linha só) foi dividido em `index.html`, `styles.css` e `app.js`,
  formatados com Prettier (diffs e revisões passam a ser legíveis). Comportamento inalterado.
- `supabase-js` 2.119.0 agora é servido de `vendor/` (mesma origem): remove a dependência do CDN
  e dispensa SRI. O service worker o inclui no cache offline.

## Segurança
- **Content-Security-Policy** (meta tag): scripts só da própria origem, sem `unsafe-inline`/`unsafe-eval`;
  conexões só para o Supabase e a base TACO; sem `<object>`, `<base>` ou formulários externos.
- Os 54 `onclick/onchange/onsubmit` inline viraram `data-on-click/change/submit`, tratados por um
  despachante (início do `app.js`) que **não avalia código**: só chama funções globais pelo nome, com
  argumentos literais. Testado: `data-on-click="alert(1)"` não executa nada.
- Limite conhecido: `style-src` ainda permite `'unsafe-inline'` (há ~30 `style=""` no HTML); risco bem menor.
  As políticas RLS do Supabase continuam sendo a defesa real dos dados (`docs/SUPABASE_CHECKLIST.md`).

## Testes e CI
- `npm run check`: sintaxe, ausência de handlers inline/scripts embutidos, CSP, ações apontando para
  funções existentes, arquivos do SHELL e `CACHE_VERSION` atualizado.
- `npm test`: testes unitários de `sanitizeData`, `normalizeData`, `migrateWorkoutPrograms` e `esc`.
- `npm run test:e2e`: Chromium com Supabase simulado — login, navegação, marcar hábito e sincronizar, sem
  violações de CSP.
- `.github/workflows/ci.yml` roda tudo em cada push/PR.

## Cache do service worker
- `CACHE_VERSION` agora é o hash dos arquivos do app (`npm run stamp`), não precisa mais ser editado à mão.
- `app.js` e `styles.css` usam rede primeiro (cache só offline), evitando `index.html` novo com `app.js` antigo.

## Para publicar
Envie `index.html`, `styles.css`, `app.js`, `vendor/`, `service-worker.js` juntos. Faça backup antes
(Configurações → Exportar dados) e teste login, marcar hábito e abrir offline.
