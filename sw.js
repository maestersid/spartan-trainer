// Offline support. Network first, so updates show up; cache when there is no signal.
const CACHE = 'spartan-v1';
const FILES = [
	'./', 'index.html', 'css/app.css', 'js/app.js', 'js/plan.js', 'js/store.js', 'js/chart.js', 'js/garmin.js', 'js/apple.js', 'js/runs.js',
	'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (event) => {
	event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
	event.waitUntil(caches.keys()
		.then((keys) => Promise.all(keys.filter((k) => k.startsWith('spartan-') && k !== CACHE).map((k) => caches.delete(k))))
		.then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
	if (event.request.method !== 'GET') return;
	event.respondWith(fetch(event.request)
		.then((response) => {
			if (response.ok) {
				const copy = response.clone();
				caches.open(CACHE).then((c) => c.put(event.request, copy));
			}
			return response;
		})
		.catch(() => caches.match(event.request, { ignoreSearch: true })));
});
