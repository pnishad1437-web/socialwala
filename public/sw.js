const CACHE_NAME = "socialwala-shell-v3";
const APP_SHELL_ASSETS = [
  "/manifest.json",
  "/icons/icon-192.webp",
  "/icons/icon-512.webp",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
];

function isAllowedExternalTarget(url) {
  if (url.protocol !== "https:") return false;
  if (url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  const path = url.pathname;
  if (
    (host === "www.linkedin.com" || host === "linkedin.com" || host === "in.linkedin.com") &&
    (path.startsWith("/company/officialdevengers") || path.startsWith("/company/officialwebhurry"))
  ) {
    return true;
  }
  if (host === "whatsapp.com" && path.startsWith("/channel/0029Vb8m2ZzHAdNWqpVR9A25")) {
    return true;
  }
  if (
    (host === "x.com" || host === "twitter.com") &&
    (path === "/intent/tweet" || path.startsWith("/devkishannishad"))
  ) {
    return true;
  }
  return false;
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;

  if (request.method !== "GET") {
    return;
  }

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Only handle same-origin requests
  if (url.origin !== self.location.origin) {
    return;
  }

  // Never cache API routes or live/sensitive data
  if (url.pathname.startsWith("/api/")) {
    return;
  }

  // Cache-first for known static app shell icons & manifest
  if (APP_SHELL_ASSETS.includes(url.pathname)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return response;
          })
      )
    );
    return;
  }

  // Network-first for navigations so users always get fresh app state
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(() => caches.match("/manifest.json").then(() => Response.error()))
    );
  }
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  let targetUrl = "/";
  let isExternal = false;
  const rawUrl =
    event.notification.data && typeof event.notification.data.url === "string"
      ? event.notification.data.url
      : "/";
  try {
    const resolved = new URL(rawUrl, self.location.origin);
    if (resolved.origin === self.location.origin) {
      targetUrl = resolved.toString();
    } else if (isAllowedExternalTarget(resolved)) {
      targetUrl = resolved.toString();
      isExternal = true;
    }
  } catch {
    targetUrl = "/";
  }

  // Direct jump to LinkedIn / WhatsApp Channel / X app — no extra tap through Socialwala!
  if (isExternal) {
    event.waitUntil(
      self.clients.openWindow ? self.clients.openWindow(targetUrl) : Promise.resolve()
    );
    return;
  }

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ("focus" in client) {
            client.focus();
            if ("navigate" in client && targetUrl) {
              return client.navigate(targetUrl).catch(() => client);
            }
            return client;
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});
