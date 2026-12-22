// Red primero para los archivos propios; copia guardada si no hay conexión. Nunca toca los datos de Firebase.
const C = 'maraton-v1';
const FIJOS = ['https://www.gstatic.com/firebasejs/', 'https://fonts.googleapis.com/', 'https://fonts.gstatic.com/'];
const PROPIOS = ['./', 'index.html', 'style.css', 'plan.js', 'nube.js', 'archivo.js', 'config.js', 'app.js', 'manifest.webmanifest', 'icon-192.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(PROPIOS))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(k => Promise.all(k.filter(x => x.startsWith('maraton-') && x !== C).map(x => caches.delete(x))))
  .then(() => self.clients.claim())));
const guarda = (q, r) => { if (r.ok) { const c = r.clone(); caches.open(C).then(k => k.put(q, c)); } return r; };
self.addEventListener('fetch', e => {
  const q = e.request, u = q.url;
  if (q.method !== 'GET') return;
  if (FIJOS.some(f => u.startsWith(f))) e.respondWith(caches.match(q).then(r => r || fetch(q).then(r => guarda(q, r))));
  else if (u.startsWith(self.registration.scope)) e.respondWith(fetch(q).then(r => guarda(q, r)).catch(() => caches.match(q, { ignoreSearch: true })));
});
