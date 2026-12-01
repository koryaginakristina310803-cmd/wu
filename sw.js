// Минимальный service worker: кэширует оболочку приложения, чтобы трекер
// открывался и без интернета (например, в зале с плохой связью).
const CACHE_NAME = "workout-tracker-v5";
const ASSETS = ["./", "./index.html", "./manifest.json", "./icon-192.png", "./icon-512.png"];

self.addEventListener("install", function (e) {
  e.waitUntil(
    caches.open(CACHE_NAME)
      .then(function (cache) { return cache.addAll(ASSETS); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE_NAME; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

// Сама страница приложения: сначала сеть (чтобы обновления приходили сразу),
// кэш только если сети нет или она не ответила за 4 секунды (плохая связь в зале).
function isPage(req) {
  if (req.mode === "navigate") return true;
  var u = new URL(req.url);
  return u.origin === self.location.origin && (u.pathname.endsWith("/") || u.pathname.endsWith(".html"));
}

function networkFirst(req) {
  return caches.open(CACHE_NAME).then(function (cache) {
    var net = fetch(req, { cache: "no-store" }).then(function (resp) {
      if (resp && resp.status === 200 && resp.type === "basic") cache.put(req, resp.clone());
      return resp;
    });
    var timeout = new Promise(function (resolve) { setTimeout(resolve, 4000); }).then(function () {
      return cache.match(req, { ignoreSearch: true });
    });
    return Promise.race([net, timeout.then(function (c) { return c || net; })]).catch(function () {
      return cache.match(req, { ignoreSearch: true }).then(function (c) { return c || cache.match("./index.html"); });
    });
  });
}

self.addEventListener("fetch", function (e) {
  if (e.request.method !== "GET") return;
  if (isPage(e.request)) { e.respondWith(networkFirst(e.request)); return; }
  // Иконки и прочее: из кэша, в фоне обновляем.
  e.respondWith(
    caches.match(e.request).then(function (cached) {
      var network = fetch(e.request).then(function (resp) {
        if (resp && resp.status === 200 && resp.type === "basic") {
          var clone = resp.clone();
          caches.open(CACHE_NAME).then(function (cache) { cache.put(e.request, clone); });
        }
        return resp;
      }).catch(function () { return cached; });
      return cached || network;
    })
  );
});
