/* Bloom Together Service Worker
   策略：静态资源 cache-first；页面 network-first 回退缓存。
   不缓存 /api/ 与 Supabase 请求（跨源或含 supabase.co 的一律直通）。 */
const CACHE = 'bloom-together-v2';
const SHELL = ['/dashboard', '/icon-192.png', '/icon-512.png', '/manifest.webmanifest'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // API 与 Supabase 数据请求不缓存
  if (url.pathname.startsWith('/api/') || url.hostname.endsWith('supabase.co')) return;
  if (url.origin !== self.location.origin) return;
  // Next.js RSC 数据请求不缓存，避免部署后拿到旧版本数据导致页面加载失败
  if (url.searchParams.has('_rsc') || request.headers.get('RSC') === '1') return;

  const isStatic =
    url.pathname.startsWith('/_next/static/') ||
    /\.(png|jpg|jpeg|svg|ico|woff2?|css|js)$/.test(url.pathname);

  if (isStatic) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((res) => {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
            return res;
          })
      )
    );
    return;
  }

  // 页面：network-first，失败回退缓存
  event.respondWith(
    fetch(request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((cache) => cache.put(request, copy));
        return res;
      })
      .catch(() => caches.match(request).then((cached) => cached || caches.match('/dashboard')))
  );
});
