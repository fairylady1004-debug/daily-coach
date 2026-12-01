// 인터넷이 잠깐 끊겨도 앱이 열리게 화면 파일을 보관한다. 파일을 고치면 VERSION 을 올린다.
const VERSION = 'diet-coach-v10';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'foods.js', 'coach.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];
// 깃허브 페이지는 파일을 10분간 재사용하라고 알려 주므로, 브라우저 보관본을 건너뛰고 서버에서 확인한다
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // 새 버전을 먼저 받아 보고, 안 되면 보관한 파일을 쓴다
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => { const copy = r.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request).then((r) => r || caches.match('index.html'))));
});
