/* 칸소리 민원 창구 — service worker (v: 20261221a)
   정적 자산만 캐시한다. HTML(문서)은 네트워크 우선 → 캐시 버스팅(?v=)과 충돌하지 않는다.
   Supabase API 등 외부 요청은 절대 캐시하지 않는다. */
var VERSION = '20261221a';
var CACHE = 'km-' + VERSION;
var CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css?v=20261220b',
  './js/config.js?v=20261221a',
  './js/util.js?v=20261221a',
  './js/storage.js?v=20261221a',
  './js/api.js?v=20261221a',
  './js/image.js?v=20261221a',
  './js/ui.js?v=20261221a',
  './js/pwa.js?v=20261221a',
  './js/admin.js?v=20261221a',
  './js/kakao.js?v=20261221a',
  './js/xlsx.js?v=20261221a',
  './js/pdf.js?v=20261221a',
  './js/app.js?v=20261221a',
  './icons/icon-192.png?v=20261220a',
  './icons/apple-touch-icon-180.png?v=20261220a',
  './icons/favicon.svg?v=20261220a',
  './icons/icon-512.png?v=20261220a',
  './icons/icon-maskable-512.png?v=20261220a',
  './icons/header-logo.png?v=20261220c'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (c) {
      // 하나가 실패해도 설치가 깨지지 않도록 개별 처리
      return Promise.all(CORE.map(function (u) {
        return c.add(new Request(u, { cache: 'reload' })).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        if (k.indexOf('km-') === 0 && k !== CACHE) return caches.delete(k);
        return null;
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;

  var url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return; // Supabase 등 외부는 그대로 통과
  // 혹시 같은 오리진으로 오는 API 경로가 생겨도 캐시하지 않는다
  if (/^\/(rest|storage|auth|realtime|functions)\//.test(url.pathname)) return;

  // 문서: 네트워크 우선(3.5초) → 캐시 폴백
  if (req.mode === 'navigate') {
    event.respondWith(
      new Promise(function (resolve) {
        var settled = false;
        var timer = setTimeout(function () {
          if (settled) return;
          settled = true;
          caches.match('./index.html').then(function (c) { resolve(c || fetch(req)); });
        }, 3500);
        fetch(req).then(function (res) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (res && res.ok) {
            var copy = res.clone();
            caches.open(CACHE).then(function (c) { c.put('./index.html', copy); }).catch(function () {});
          }
          resolve(res);
        }).catch(function () {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          caches.match('./index.html').then(function (c) {
            resolve(c || new Response('오프라인 상태예요. 연결 후 다시 열어 주세요.',
              { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }));
          });
        });
      })
    );
    return;
  }

  // 정적 자산: 캐시 우선 + 뒤에서 갱신
  if (/\.(css|js|png|svg|jpg|jpeg|webp|webmanifest|woff2?)$/.test(url.pathname) ||
    url.pathname.indexOf('/icons/') !== -1) {
    event.respondWith(
      caches.match(req).then(function (hit) {
        var net = fetch(req).then(function (res) {
          if (res && res.ok) {
            var copy = res.clone();
            caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function () {});
          }
          return res;
        }).catch(function () { return hit; });
        return hit || net;
      })
    );
    return;
  }

  // 그 외(manifest 등)는 네트워크 우선
  event.respondWith(
    fetch(req).catch(function () { return caches.match(req); })
  );
});
