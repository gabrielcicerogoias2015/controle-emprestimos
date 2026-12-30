// Busca sempre a versão nova; sem internet, usa a última guardada.
const CACHE = 'emprestimos-v1';
const ARQUIVOS = ['./', 'estilo.css', 'manifest.webmanifest', 'icones/icone-192.png', 'js/app.js', 'js/calculo.js', 'js/dados.js', 'js/config.js'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  const nosso = url.origin === location.origin, sdk = url.href.startsWith('https://www.gstatic.com/firebasejs/');
  if (e.request.method !== 'GET' || !(nosso || sdk)) return;
  const guardar = r => { if (r.ok) { const copia = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copia)); } return r; };
  e.respondWith(sdk
    ? caches.match(e.request).then(r => r || fetch(e.request).then(guardar))
    : fetch(e.request, { cache: 'no-cache' }).then(guardar).catch(() => caches.match(e.request).then(r => r || caches.match('./'))));
});
