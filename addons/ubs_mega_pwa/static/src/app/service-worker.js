const CACHE_NAME = 'ubs-mega-pwa-v2';
const ASSETS = [
    '/mega_pwa/app',
    '/ubs_mega_pwa/static/src/app/components/app.js',
    '/ubs_mega_pwa/static/lib/tailwind.js',
    '/ubs_mega_pwa/static/manifest.json',
    'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css'
];

self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS))
    );
    self.skipWaiting();
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys().then(keys => Promise.all(
            keys.map(key => key !== CACHE_NAME ? caches.delete(key) : null)
        ))
    );
});

self.addEventListener('fetch', event => {
    // No cachear llamadas a la API (se manejan vía app.js + IndexedDB)
    if (event.request.url.includes('/api/')) {
        return;
    }

    event.respondWith(
        caches.match(event.request).then(response => {
            return response || fetch(event.request).then(fetchRes => {
                return caches.open(CACHE_NAME).then(cache => {
                    // Solo cachear assets estáticos conocidos o del mismo origen
                    if (event.request.url.includes('/static/') || event.request.url.includes('cdnjs')) {
                        cache.put(event.request.url, fetchRes.clone());
                    }
                    return fetchRes;
                });
            });
        }).catch(() => {
            if (event.request.mode === 'navigate') {
                return caches.match('/mega_pwa/app');
            }
        })
    );
});
