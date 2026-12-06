// Service worker: guarda la app para que funcione sin internet.
// Las APIs (cotizaciones, precios, GitHub) siempre van a la red.
const VERSION = 'fin-v1.6.2'; // subir en cada versión para que los teléfonos tomen los cambios
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/util.js', 'js/store.js', 'js/fx.js', 'js/calc.js', 'js/sync.js', 'js/crypto.js', 'js/prices.js', 'js/ui.js', 'js/ctx.js',
  'js/forms.js', 'js/views1.js', 'js/views2.js', 'js/views3.js', 'js/views4.js', 'js/calendario.js', 'js/economia.js', 'js/consultorio/datos.js', 'js/consultorio/leer.js', 'js/consultorio/reporte.js', 'js/consultorio/vista.js', 'js/demo.js',
  'js/importar/extraer.js', 'js/importar/parse.js', 'js/importar/plan.js',
  'data/cedears.json', 'data/spy.json', 'icons/icon.svg', 'icons/icon-192.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Red primero (para recibir actualizaciones), caché si no hay conexión. El código propio se revalida siempre
  // contra GitHub Pages (sin esto, el teléfono puede usar hasta 10 min una copia vieja del navegador).
  const fresco = url.pathname.includes('/vendor/') ? e.request : new Request(e.request, { cache: 'no-cache' });
  e.respondWith(fetch(fresco).then((r) => { const copy = r.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request).then((r) => r || caches.match('index.html'))));
});
