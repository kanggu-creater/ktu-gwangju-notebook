/* ============================================================================
   전교조 광주지부 업무수첩 — 서비스 워커 (홈 화면에 설치·오프라인 열기용)
   · 같은 사이트의 정적 파일만 다룹니다. 네트워크를 먼저 보고, 실패할 때만 캐시를 씁니다.
     그래서 앱을 고쳐 올리면 새 화면이 바로 보입니다.
   · 다른 주소(Apps Script 공유 저장소·외부 API)는 손대지 않고 그대로 네트워크로 보냅니다.
     (동기화 요청을 캐시하면 다른 기기의 자료가 엉킬 수 있습니다.)
   · 앱을 새로 올릴 때는 아래 CACHE 이름의 버전을 올리면 예전 캐시가 지워집니다.
   ========================================================================== */
var CACHE = 'ktu-notebook-v10';
var SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/chamdung.png',
  './assets/chamdung-face.png',
  './assets/chamdung-line.png',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/icon-maskable-192.png',
  './assets/icon-maskable-512.png',
  './assets/apple-touch-icon.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE)
      .then(function (c) {
        /* 하나가 없어도 설치가 막히지 않도록 파일별로 담는다. */
        return Promise.all(SHELL.map(function (u) {
          return c.add(u).catch(function () { return null; });
        }));
      })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys.map(function (k) {
          if (k !== CACHE) return caches.delete(k);
          return null;
        }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (!req || req.method !== 'GET') return;

  var url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;   /* 공유 저장소·외부 API 는 그대로 통과 */
  if (req.headers && req.headers.get('range')) return;

  e.respondWith(
    fetch(req).then(function (res) {
      if (res && res.ok && res.type === 'basic') {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function () {});
      }
      return res;
    }).catch(function () {
      return caches.match(req, { ignoreSearch: true }).then(function (hit) {
        if (hit) return hit;
        if (req.mode === 'navigate') return caches.match('./index.html');
        return Response.error();
      });
    })
  );
});
