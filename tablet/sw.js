/* Tablet de Mesa Pellegrini — guarda o app no aparelho pra abrir mesmo se o Wi-Fi piscar (22/12/2026).
   Página, programa e cardápio: tenta a internet primeiro (pega atualização na hora) e cai pra cópia guardada.
   Fotos e letra: usa a cópia guardada e renova por trás. Chamadas ao servidor do Clube NÃO passam por aqui. */
const CACHE = 'tablet-pellegrini-v23';
const CASCA = ['./', 'index.html', 'app.js', 'local.js', 'catalogo.js', 'jsQR.min.js', 'painel.html', 'fonts/bebas-neue.woff2',
  'img/logo-sm.webp', 'img/qr-google.svg', 'manifest.webmanifest'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(CASCA)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith(new URL('./', location.href).pathname)) return;
  const estatico = /\.(webp|jpg|jpeg|png|svg|woff2)$/.test(u.pathname);
  const guarda = r => { if (r && r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return r; };
  if (estatico) e.respondWith(caches.match(e.request).then(m => { const rede = fetch(e.request).then(guarda).catch(() => m); return m || rede; }));
  else e.respondWith(fetch(e.request).then(guarda).catch(() => caches.match(e.request, {ignoreSearch: true}).then(m => m || caches.match('index.html'))));
});
