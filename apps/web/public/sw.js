// Minimal service worker: makes the app installable as its own window.
// It does NOT cache anything, so updates always show immediately.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
