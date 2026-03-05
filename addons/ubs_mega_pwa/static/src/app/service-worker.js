const CACHE_NAME = 'ubs-mega-pwa-v1';
const ASSETS = [
    '/mega_pwa/app',
    '/ubs_mega_pwa/static/src/app/components/app.js',
    '/ubs_mega_pwa/static/lib/tailwind.js',
    '/ubs_mega_pwa/static/manifest.json'
];

self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS))
    );
});

self.addEventListener('fetch', event => {
    event.respondWith(
        caches.match(event.request).then(response => {
            return response || fetch(event.request);
        })
    );
});
