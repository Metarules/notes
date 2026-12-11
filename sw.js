// Service worker: форма открывается из копии на устройстве, а не ждёт GitHub Pages на медленной связи.
// - Страница (index.html): сначала сеть, но не дольше NAV_WAIT_MS — дальше копия; свежая версия всё равно
//   докачивается и сохраняется для следующего раза. Без связи — копия сразу.
// - Файлы с ?v= (скрипты, стили, значки): из копии, они не меняются — новая версия идёт под новым ?v=;
//   старые версии того же файла удаляем, чтобы копия не росла.
// - Остальное своё (manifest, privacy и т. п.): копия сразу, обновление в фоне.
// Запросы к серверу (script.google.com) и ко входу Google не трогаем совсем.
var CACHE = "budget-v1";
var NAV_WAIT_MS = 1500;

self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function put(req, res) {
  if (!res || !res.ok || res.type !== "basic") return;
  var copy = res.clone();
  caches.open(CACHE).then(function (c) { return c.put(req, copy); }).catch(function () {});
}
// новая версия файла с ?v= → старые версии того же файла из копии убираем
function putVersioned(req, res) {
  if (!res || !res.ok || res.type !== "basic") return;
  var copy = res.clone(), path = new URL(req.url).pathname;
  caches.open(CACHE).then(function (c) {
    return c.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { var u = new URL(k.url); return u.pathname === path && k.url !== req.url; })
        .map(function (k) { return c.delete(k); }));
    }).then(function () { return c.put(req, copy); });
  }).catch(function () {});
}

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // сервер, вход Google — мимо

  if (req.mode === "navigate") {
    var key = new Request(url.origin + url.pathname); // без #… и ?… — одна копия страницы
    e.respondWith(new Promise(function (resolve) {
      var done = false;
      function give(r) { if (!done && r) { done = true; resolve(r); } }
      var net = fetch(req).then(function (res) { put(key, res); return res; });
      net.then(give, function () {
        caches.match(key).then(function (c) { give(c || Response.error()); });
      });
      setTimeout(function () { caches.match(key).then(function (c) { give(c); }); }, NAV_WAIT_MS);
    }));
    return;
  }

  if (url.searchParams.has("v")) {
    e.respondWith(caches.match(req).then(function (c) {
      return c || fetch(req).then(function (res) { putVersioned(req, res); return res; });
    }));
    return;
  }

  e.respondWith(caches.match(req).then(function (c) {
    var net = fetch(req).then(function (res) { put(req, res); return res; });
    if (c) { net.catch(function () {}); return c; }
    return net;
  }));
});
