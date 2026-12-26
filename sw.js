/**
 * Copyright (c) 2026 A Sairam Kumar Patro | https://itsairamkumar.com
 *
 * UniPulse OS ,  Service Worker (sw.js)
 *
 * Educational Notes:
 * 1. App-Shell Caching: Caches only static local UI assets so the PWA loads fast and works offline.
 * 2. Firebase SDK Bypass: NEVER intercept or cache requests to `firestore.googleapis.com`,
 *    `identitytoolkit.googleapis.com`, or `securetoken.googleapis.com`. The Firestore Web SDK
 *    manages its own IndexedDB offline persistence (`persistentLocalCache`) and WebChannel streams.
 * 3. Notification Click Routing: Focuses an existing UniPulse tab (and updates its hash route)
 *    or opens a new standalone window directly to the target route (`#quizzes`, `#notices`, etc.).
 * 4. Push Event Scaffold: Ready for future Firebase Cloud Messaging (FCM) background payloads.
 *    NOTE: True background pushes when the browser/app is completely closed require a trusted
 *    backend sender (e.g., Cloud Functions on Blaze plan, Cloudflare Worker, or Node server)
 *    along with a Web Push VAPID key pair from Firebase Console -> Cloud Messaging.
 */

const CACHE_NAME = 'unipulse-os-shell-v14';
const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './css/tailwind.min.css',
  './css/styles.css',
  './manifest.json',
  './firebase/firebase-config.js',
  './js/featureFlags.js',
  './js/demo-data.js',
  './js/auth.js',
  './js/db.js',
  './js/future-modules.js',
  './js/app.js'
];

// Hosts that must always bypass Service Worker caching so Firebase Auth & Firestore sync cleanly
const FIREBASE_BYPASS_HOSTS = [
  'firestore.googleapis.com',
  'identitytoolkit.googleapis.com',
  'securetoken.googleapis.com',
  'firebaseinstallations.googleapis.com',
  'fcmregistrations.googleapis.com'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((oldKey) => caches.delete(oldKey))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Bypass Firebase live APIs completely
  if (FIREBASE_BYPASS_HOSTS.some((host) => url.hostname.includes(host))) {
    return;
  }

  // Only handle same-origin app-shell requests with Network-First, Cache-Fallback
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(req)
        .then((networkRes) => {
          if (networkRes && networkRes.status === 200 && networkRes.type === 'basic') {
            const copy = networkRes.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return networkRes;
        })
        .catch(() => caches.match(req).then((cached) => cached || caches.match('./index.html')))
    );
  }
});

/**
 * Handle clicks on live notifications triggered via `swRegistration.showNotification(...)`
 * or future FCM background `push` events.
 */
function sanitizeNotificationUrl(rawUrl) {
  try {
    const resolved = new URL(String(rawUrl || './#dashboard'), self.location.origin);
    if (resolved.origin !== self.location.origin) return './#dashboard';
    return './' + (resolved.hash || '#dashboard');
  } catch {
    return './#dashboard';
  }
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = sanitizeNotificationUrl(event.notification.data && event.notification.data.url);

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          const hashIndex = targetUrl.indexOf('#');
          const hash = hashIndex >= 0 ? targetUrl.slice(hashIndex) : '#dashboard';
          client.postMessage({ type: 'UNIPULSE_NAVIGATE', hash });
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});

/**
 * Future Firebase Cloud Messaging (FCM) background Push scaffold.
 * True closed-app push notifications require a trusted server/Cloud Function to call
 * the FCM v1 Send API using a VAPID-registered device token.
 */
self.addEventListener('push', (event) => {
  let payload = {
    title: 'UniPulse OS Alert',
    body: 'You have a new campus update.',
    url: './#dashboard',
    tag: 'unipulse-push'
  };

  if (event.data) {
    try {
      const json = event.data.json();
      const notif = json.notification || json.data || json;
      payload = {
        title: notif.title || payload.title,
        body: notif.body || payload.body,
        url: (json.data && json.data.url) || notif.url || payload.url,
        tag: (json.data && json.data.tag) || payload.tag
      };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      tag: payload.tag,
      renotify: true,
      data: { url: payload.url }
    })
  );
});
