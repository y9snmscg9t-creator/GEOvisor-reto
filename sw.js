/* Service worker del Visor RETO: funciona sin internet (excepto el mapa de fondo nuevo) y recibe archivos compartidos. */
const VERSION = 'reto-v1';
const SHELL = ['./', 'index.html', 'app.css', 'app.js', 'manifest.webmanifest',
  'lib/leaflet.js', 'lib/leaflet.css', 'lib/jszip.min.js', 'lib/togeojson.umd.js', 'lib/shapefile.min.js', 'lib/proj4.js', 'lib/geographiclib-geodesic.min.js',
  'icons/logo.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png'];
const TILES = 'reto-tiles', MAX_TILES = 1500;

self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('reto-v') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  // Archivos compartidos desde WhatsApp u otra app (Android, app instalada)
  if (req.method === 'POST' && url.pathname.endsWith('/share-target')) {
    e.respondWith((async () => {
      const fd = await req.formData(), c = await caches.open('reto-share');
      let i = 0;
      for (const f of fd.getAll('files')) if (f && f.size) await c.put(new Request(`share/${Date.now()}-${i++}`), new Response(f, {headers: {'x-name': encodeURIComponent(f.name || 'archivo')}}));
      return Response.redirect(new URL('./?shared=1', self.registration.scope).href, 303);
    })());
    return;
  }
  if (req.method !== 'GET') return;
  // Mosaicos del mapa: primero caché (lo ya visto se ve sin señal), luego red
  if (/arcgisonline\.com|tile\.openstreetmap\.org/.test(url.hostname)) {
    e.respondWith((async () => {
      const c = await caches.open(TILES), hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok && res.type === 'cors') {
        await c.put(req, res.clone());
        c.keys().then(ks => { if (ks.length > MAX_TILES) ks.slice(0, ks.length - MAX_TILES).forEach(k => c.delete(k)); });
      }
      return res;
    })());
    return;
  }
  // La app: caché primero y se actualiza en segundo plano
  if (url.origin === location.origin) {
    e.respondWith((async () => {
      const c = await caches.open(VERSION), hit = await c.match(req, {ignoreSearch: true});
      const net = fetch(req).then(res => { if (res.ok) c.put(req, res.clone()); return res; }).catch(() => hit);
      return hit || net;
    })());
  }
});
