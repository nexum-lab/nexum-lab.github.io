// CAVERNA — service worker: push + modo offline.
// CACHE_VERSION é gerado automaticamente (hash dos arquivos de SHELL): rode `npm run stamp`
// depois de editar qualquer arquivo do app. O CI falha se estiver desatualizado.
const CACHE_VERSION = 'nexum-lab-714f68360f';
const SHELL = [
  './',
  './index.html',
  './styles.css',
  './gamify.css',
  './app.js',
  './theme.js',
  './review.js',
  './focus.js',
  './goals.js',
  './rituals.js',
  './insights.js',
  './gamify.js',
  './assistant.js',
  './recap.js',
  './help.js',
  './story.js',
  './tstory.js',
  './social.js',
  './perfil.js',
  './acesso.js',
  './onboarding.js',
  './calorias.js',
  './amigos.js',
  './placar.js',
  './estante.js',
  './amigo.js',
  './telas.js',
  './jogos.js',
  './recapjogos.js',
  './navhub.js',
  './listas.js',
  './alimentos.js',
  './visao.js',
  './meds.js',
  './trofeus.js',
  './modulos.js',
  './dream.js',
  './dash.js',
  './study.js',
  './exec.js',
  './vendor/supabase-2.119.0.js',
  './vendor/zxing-library-0.21.3.min.js',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './icon-180.png',
  './assets/body-female.webp',
  './assets/body-male.webp'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_VERSION);
    // addAll falha tudo se um item falhar; por isso um a um, sem derrubar a instalação.
    await Promise.all(SHELL.map(url => cache.add(new Request(url, { cache: 'reload' })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE_VERSION).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Tudo que não for do próprio site (API do Supabase, etc.) segue direto para a rede.
  if (url.origin !== self.location.origin) return;

  // Páginas: rede primeiro (pega atualização), cache se estiver offline.
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        // no-cache: revalida com o servidor (ignora o cache HTTP de 10 min do GitHub Pages).
        const res = await fetch(req.url, { cache: 'no-cache' });
        if (res && res.ok) (await caches.open(CACHE_VERSION)).put('./index.html', res.clone());
        return res;
      } catch (_) {
        return (await caches.match('./index.html')) || (await caches.match('./')) || Response.error();
      }
    })());
    return;
  }

  // Código e estilos: rede primeiro (evita app.js antigo com index.html novo), cache se offline.
  if (req.destination === 'script' || req.destination === 'style') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_VERSION);
      try {
        const res = await fetch(req, { cache: 'no-cache' });
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      } catch (_) {
        return (await cache.match(req)) || Response.error();
      }
    })());
    return;
  }

  // Demais arquivos estáticos: usa o cache e atualiza em segundo plano.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_VERSION);
    const cached = await cache.match(req);
    const network = fetch(req).then(res => {
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    }).catch(() => cached);
    return cached || network;
  })());
});

self.addEventListener('push', event => {
  let payload = { title: 'CAVERNA', body: 'Está na hora de cumprir seu compromisso.', url: './' };
  try { if (event.data) payload = { ...payload, ...event.data.json() }; } catch (_) {}
  event.waitUntil(self.registration.showNotification(payload.title || 'CAVERNA', {
    body: payload.body || 'Está na hora de cumprir seu compromisso.',
    icon: './icon-192.png',
    badge: './icon-192.png',
    data: { url: payload.url || './' }
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || './', self.location.href).href;
  event.waitUntil((async () => {
    const clientsList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clientsList) { if ('focus' in client) { await client.focus(); client.navigate(target); return; } }
    if (self.clients.openWindow) await self.clients.openWindow(target);
  })());
});
