// sw.js – Service Worker: macht die App offline-fähig.
// Er legt alle App-Dateien in einen Cache. Beim nächsten Start kommen sie
// von dort, auch ohne Internet. Deine Aufgaben liegen NICHT hier, sondern im localStorage.
//
// Neue Version veröffentlichen: VERSION hochzählen, sonst bleibt das alte im Cache.

const VERSION = "tagwerk-v1.0.0";
const FILES = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./css/style.css",
  "./js/app.js",
  "./js/dates.js",
  "./js/store.js",
  "./js/logic.js",
  "./js/reminders.js",
  "./js/timer.js",
  "./fonts/bricolage-grotesque.woff2",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(FILES)));
});

self.addEventListener("activate", (event) => {
  // alte Versionen aufräumen
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))),
  );
});

// Die App fragt nach "Neu laden" -> neue Version sofort aktivieren
self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});

// Erst Cache, dann Netz (Cache first). Nur eigene GET-Anfragen.
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      return fetch(req).catch(() => (req.mode === "navigate" ? caches.match("./index.html") : Response.error()));
    }),
  );
});

// Tipp auf eine Mitteilung öffnet die App
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const client = list.find((c) => "focus" in c);
      return client ? client.focus() : self.clients.openWindow("./");
    }),
  );
});
