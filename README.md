# Caverna — Neon Noir

Aplicação web de hábitos, treino, leitura, finanças e evolução pessoal, publicada no GitHub Pages
(`index.html` na raiz) com Supabase (Auth, banco, Edge Functions e Cron).

## Estrutura
- `index.html` — estrutura da página; `styles.css` — estilos; `app.js` — lógica da aplicação.
- `vendor/supabase-2.119.0.js` — supabase-js hospedado localmente (sem CDN; atualizar = trocar o arquivo e o nome no `index.html`/`service-worker.js`).
- `assets/` — imagens do modelo corporal (`.webp`).
- `service-worker.js` — notificações push **e** modo offline (cache do app).
- `manifest.webmanifest`, `icon-*.png` — instalação como app (PWA).
- `caverna-2.0/` — fundação técnica para a evolução futura (ainda não conectada ao banco).
- `scripts/`, `tests/`, `.github/workflows/ci.yml` — verificações, testes e CI (veja abaixo).
- `docs/SUPABASE_CHECKLIST.md` — consultas somente-leitura para conferir tabelas e permissões.
- `ATUALIZACAO-2026-11-30.md` — estrutura, CSP e testes; `ATUALIZACAO-2026-11-27.md` — versão anterior.
- `README-LEGACY.md` — descrição funcional detalhada da aplicação.

## Publicação
Envie o conteúdo desta pasta para a raiz da branch publicada. Passo a passo em `LEIA-ME.txt`.

## Importante
- Não aplique migrações SQL de `caverna-2.0/` no Supabase de produção.
- Faça backup (Exportar dados) antes de qualquer mudança.
- Ao publicar nova versão, rode `npm run stamp` (atualiza `CACHE_VERSION` com o hash dos arquivos). O CI falha se esquecer.

## Desenvolvimento
```bash
npm install
npm run verify      # verificações estáticas + testes unitários + testes no navegador
npm run format      # formata app.js e styles.css (o CI exige este formato)
npx playwright install chromium   # uma vez, para o teste no navegador
```
- **CSP**: `index.html` tem uma Content-Security-Policy sem `unsafe-inline` para scripts. Não use `onclick=`/`onchange=`/`onsubmit=` nem `<script>` embutido: use `data-on-click="funcao('arg')"` (idem `data-on-change`, `data-on-submit`); a função precisa ser global (`function nome` ou `window.nome =`). `npm run check` valida isso.
