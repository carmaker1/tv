"use strict";
var CACHE_NAME = "vecherok-tv-105-core";
var ART_CACHE = "vecherok-tv-103-art";
var ART_TOTAL = 120;
var CORE_FILES = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./fonts/regular.woff",
  "./fonts/bold.woff",
  "./audio/open.mp3",
  "./audio/hit.mp3",
  "./audio/buzzer.mp3",
  "./art/menu/logo.webp",
  "./art/menu/movie.webp",
  "./art/menu/who.webp",
  "./art/menu/word.webp",
  "./art/menu/memory.webp",
  "./icons/favicon.png",
  "./icons/apple-touch-icon.png"
];

self.addEventListener("install", function (e) {
  e.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return Promise.all(
        CORE_FILES.map(function (url) {
          var isDoc = url === "./" || url === "./index.html";
          return fetch(url, isDoc ? { cache: "no-cache" } : { cache: "default" })
            .then(function (resp) {
              if (resp && resp.ok) return cache.put(url, resp);
            })
            .catch(function () {});
        })
      );
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys
          .filter(function (k) { return k !== CACHE_NAME && k !== ART_CACHE; })
          .map(function (k) { return caches.delete(k); })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener("fetch", function (e) {
  if (e.request.method !== "GET") return;
  var url;
  try { url = new URL(e.request.url); } catch (_err) { return; }
  if (url.origin !== self.location.origin) return;

  var isHtml = e.request.mode === "navigate" || url.pathname.slice(-1) === "/" || url.pathname.slice(-5) === ".html";
  if (isHtml) {
    e.respondWith(
      fetch(e.request, { cache: "no-cache" }).then(function (resp) {
        if (resp && resp.ok && resp.type === "basic") {
          var clone = resp.clone();
          caches.open(CACHE_NAME).then(function (c) {
            return c.put(e.request, clone);
          }).catch(function () {});
        }
        return resp;
      }).catch(function () {
        return caches.match(e.request).then(function (cached) {
          return cached || caches.match("./index.html") || Response.error();
        });
      })
    );
    return;
  }

  var isArt = url.pathname.indexOf("/art/films/") !== -1;
  var bucket = isArt ? ART_CACHE : CACHE_NAME;

  e.respondWith(
    caches.match(e.request).then(function (cached) {
      if (cached) return cached;
      return fetch(e.request).then(function (resp) {
        if (resp && resp.ok && resp.type === "basic") {
          var clone = resp.clone();
          caches.open(bucket).then(function (c) {
            return c.put(e.request, clone);
          }).catch(function () {});
        }
        return resp;
      }).catch(function () {
        return cached || Response.error();
      });
    })
  );
});

var warming = false;
self.addEventListener("message", function (e) {
  if (!e.data || e.data.type !== "WARM_ART" || warming) return;
  warming = true;
  e.waitUntil(
    caches.open(ART_CACHE).then(function (cache) {
      var done = 0;
      var missing = [];
      var checks = [];
      for (var i = 0; i < ART_TOTAL; i++) {
        (function (idx) {
          var u = "./art/films/" + idx + ".webp";
          checks.push(
            cache.match(u).then(function (hit) {
              if (hit) done++;
              else missing.push(u);
            })
          );
        })(i);
      }
      function notify(err) {
        return self.clients.matchAll({ includeUncontrolled: true }).then(function (clients) {
          clients.forEach(function (cl) {
            cl.postMessage({ type: "ART_PROGRESS", done: done, total: ART_TOTAL, error: !!err });
          });
        });
      }
      return Promise.all(checks).then(function () {
        return notify(false);
      }).then(function () {
        var BATCH = 6;
        var pos = 0;
        function nextBatch() {
          if (pos >= missing.length) return Promise.resolve();
          var slice = missing.slice(pos, pos + BATCH);
          pos += BATCH;
          var anyOk = false;
          return Promise.all(
            slice.map(function (u) {
              return fetch(u, { cache: "default" }).then(function (resp) {
                if (resp && resp.ok) {
                  anyOk = true;
                  return cache.put(u, resp).then(function () { done++; });
                }
              }).catch(function () {});
            })
          ).then(function () {
            return notify(!anyOk && done < ART_TOTAL);
          }).then(function () {
            if (!anyOk) return Promise.resolve();
            return nextBatch();
          });
        }
        return nextBatch();
      });
    }).catch(function () {}).then(function () {
      warming = false;
    })
  );
});
