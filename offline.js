const storage = "shelf-station-1";
const local = [
  "/station/index.html",
  "/station/view.js",
  "/station/reader.js",
  "/station/register.js",
  "/common/ui.js",
  "/common/paper.css",
  "/author/source.js",
  "/parcel/issue.js",
];
self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(storage);
      await cache.addAll(local);
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== location.origin || !local.includes(url.pathname)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(storage);
      return (await cache.match(url.pathname)) || fetch(event.request);
    })(),
  );
});
