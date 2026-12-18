import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { clientsClaim } from 'workbox-core';
import { ExpirationPlugin } from 'workbox-expiration';
import {
  cleanupOutdatedCaches,
  matchPrecache,
  precacheAndRoute,
  type PrecacheEntry,
} from 'workbox-precaching';
import {
  NavigationRoute,
  registerRoute,
  setCatchHandler,
} from 'workbox-routing';
import {
  CacheFirst,
  NetworkFirst,
  StaleWhileRevalidate,
} from 'workbox-strategies';

interface SwExtendableEvent extends Event {
  waitUntil(f: Promise<unknown>): void;
}

interface SwMessageEvent extends SwExtendableEvent {
  data: { type?: string } | null;
}

interface SwPushEvent extends SwExtendableEvent {
  data?: {
    json: () => Record<string, unknown>;
    text: () => string;
  } | null;
}

interface SwNotificationEvent extends SwExtendableEvent {
  notification: {
    close: () => void;
    data?: { url?: string };
  };
}

interface SwSyncEvent extends SwExtendableEvent {
  tag?: string;
}

interface SwWindowClient {
  url?: string;
  focus?: () => Promise<SwWindowClient>;
  postMessage: (message: unknown) => void;
}

interface SwGlobalScope {
  __WB_MANIFEST: Array<PrecacheEntry | string>;
  location: Location;
  skipWaiting: () => Promise<void>;
  clients: {
    matchAll: (options?: {
      type?: 'window' | 'worker' | 'sharedworker' | 'all';
      includeUncontrolled?: boolean;
    }) => Promise<SwWindowClient[]>;
    openWindow?: (url: string) => Promise<SwWindowClient | null>;
  };
  registration: {
    showNotification: (
      title: string,
      options?: Record<string, unknown>
    ) => Promise<void>;
  };
  addEventListener: (
    type: string,
    listener: (event: never) => void
  ) => void;
}

const swSelf = self as unknown as SwGlobalScope;
const OFFLINE_FALLBACK_URL = '/offline.html';
const OFFLINE_SHELL_CACHE = 'comandaya-offline-shell-v1';

// Precache all Vite build assets & static PWA files injected by VitePWA
precacheAndRoute((self as unknown as SwGlobalScope).__WB_MANIFEST);
cleanupOutdatedCaches();
clientsClaim();

swSelf.addEventListener('install', (event: SwExtendableEvent) => {
  void swSelf.skipWaiting();
  event.waitUntil(
    caches
      .open(OFFLINE_SHELL_CACHE)
      .then((cache) =>
        cache.addAll([
          OFFLINE_FALLBACK_URL,
          '/manifest.json',
          '/pwa-192x192.png',
          '/pwa-512x512.png',
        ])
      )
      .catch(() => undefined)
  );
});

// Intercept navigation requests: NetworkFirst with precached app shell / offline page fallback
registerRoute(
  new NavigationRoute(
    new NetworkFirst({
      cacheName: 'comandaya-pages-cache',
      networkTimeoutSeconds: 4,
      plugins: [
        new CacheableResponsePlugin({
          statuses: [0, 200],
        }),
      ],
    }),
    {
      denylist: [/^\/api\//],
    }
  )
);

// Keep manifest fresh while remaining available offline
registerRoute(
  ({ url }) => url.pathname === '/manifest.json',
  new NetworkFirst({
    cacheName: 'comandaya-manifest-cache',
    plugins: [
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  }),
  'GET'
);

// Cache Google Fonts stylesheets and font binaries
registerRoute(
  ({ url }) => url.origin === 'https://fonts.googleapis.com',
  new CacheFirst({
    cacheName: 'google-fonts-cache',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 10,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  }),
  'GET'
);

registerRoute(
  ({ url }) => url.origin === 'https://fonts.gstatic.com',
  new CacheFirst({
    cacheName: 'gstatic-fonts-cache',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 10,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  }),
  'GET'
);

// Cache same-origin images (logos, icons, screenshots)
registerRoute(
  ({ request, sameOrigin }) => sameOrigin && request.destination === 'image',
  new StaleWhileRevalidate({
    cacheName: 'comandaya-images-cache',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 60,
        maxAgeSeconds: 60 * 60 * 24 * 30,
      }),
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  }),
  'GET'
);

// Offline fallback when network and runtime cache both fail for document navigation
setCatchHandler(async ({ request }) => {
  if (request.destination === 'document' || request.mode === 'navigate') {
    const cachedApp = await matchPrecache('/index.html');
    if (cachedApp) return cachedApp;
    const cachedOffline =
      (await matchPrecache(OFFLINE_FALLBACK_URL)) ||
      (await caches.match(OFFLINE_FALLBACK_URL));
    if (cachedOffline) return cachedOffline;
  }
  return Response.error();
});

swSelf.addEventListener('message', (event: SwMessageEvent) => {
  if (event.data?.type === 'SKIP_WAITING') {
    void swSelf.skipWaiting();
  }
});

// Push notifications for new orders and dispatch alerts
swSelf.addEventListener('push', (event: SwPushEvent) => {
  let title = 'ComandaYa';
  let body = 'Tienes una nueva actualización de pedidos o comandas.';
  let url = '/?tab=comandas';
  let tag = 'comandaya-push';

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (typeof parsed.title === 'string' && parsed.title.trim()) {
        title = parsed.title;
      }
      if (typeof parsed.body === 'string' && parsed.body.trim()) {
        body = parsed.body;
      }
      if (typeof parsed.url === 'string' && parsed.url.trim()) {
        url = parsed.url;
      }
      if (typeof parsed.tag === 'string' && parsed.tag.trim()) {
        tag = parsed.tag;
      }
    } catch {
      const text = event.data.text();
      if (text) {
        body = text;
      }
    }
  }

  event.waitUntil(
    swSelf.registration.showNotification(title, {
      body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag,
      vibrate: [200, 100, 200],
      data: { url },
    })
  );
});

swSelf.addEventListener('notificationclick', (event: SwNotificationEvent) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || '/';

  event.waitUntil(
    swSelf.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((windowClients) => {
        for (const client of windowClients) {
          if (client.focus && client.url) {
            try {
              if (new URL(client.url).origin === swSelf.location.origin) {
                return client.focus();
              }
            } catch {
              // Ignorar URL inválida
            }
          }
        }
        if (swSelf.clients.openWindow) {
          return swSelf.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});

// Background Sync API: notifies open tabs / queues offline sync
swSelf.addEventListener('sync', (event: SwSyncEvent) => {
  event.waitUntil(
    swSelf.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((windowClients) => {
        for (const client of windowClients) {
          client.postMessage({
            type: 'COMANDAYA_BACKGROUND_SYNC',
            tag: event.tag || 'comandaya-sync-orders',
          });
        }
      })
  );
});

// Periodic Background Sync API: keeps offline shell and manifest fresh
swSelf.addEventListener('periodicsync', (event: SwSyncEvent) => {
  event.waitUntil(
    Promise.all([
      caches
        .open(OFFLINE_SHELL_CACHE)
        .then((cache) => cache.addAll([OFFLINE_FALLBACK_URL, '/manifest.json']))
        .catch(() => undefined),
      swSelf.clients
        .matchAll({ type: 'window', includeUncontrolled: true })
        .then((windowClients) => {
          for (const client of windowClients) {
            client.postMessage({
              type: 'COMANDAYA_PERIODIC_SYNC',
              tag: event.tag || 'comandaya-refresh-data',
            });
          }
        }),
    ])
  );
});
