import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    base: process.env.VITE_BASE || './',
    
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.ts',
        registerType: 'autoUpdate',
        injectRegister: false,
        manifestFilename: 'manifest.json',
        includeAssets: [
          'apple-touch-icon.png',
          'icon.svg',
          'offline.html',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'screenshot-wide.png',
          'screenshot-narrow.png',
        ],
        manifest: {
          id: '/comandasyavzla/',
          name: 'ComandaYa — Punto de Venta',
          short_name: 'ComandaYa',
          description:
            'Punto de venta para restaurante con entregas a domicilio, retiro en local, comandas térmicas y control de caja.',
          lang: 'es',
          dir: 'ltr',
          theme_color: '#ea580c',
          background_color: '#ffffff',
          display: 'standalone',
          display_override: ['standalone', 'minimal-ui'],
          orientation: 'any',
          start_url: '/comandasyavzla/',
          scope: '/comandasyavzla/',
          categories: ['business', 'food', 'productivity'],
          icons: [
            {
              src: '/comandasyavzla/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/comandasyavzla/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/comandasyavzla/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          screenshots: [
            {
              src: '/comandasyavzla/screenshot-wide.png',
              sizes: '1280x720',
              type: 'image/png',
              form_factor: 'wide',
              label: 'ComandaYa Punto de Venta en Pantalla Grande',
            },
            {
              src: '/comandasyavzla/screenshot-narrow.png',
              sizes: '720x1280',
              type: 'image/png',
              form_factor: 'narrow',
              label: 'ComandaYa en Celular y Tablet',
            },
          ],
          share_target: {
            action: '/comandasyavzla/',
            method: 'GET',
            params: {
              title: 'title',
              text: 'text',
              url: 'url',
            },
          },
          shortcuts: [
            {
              name: 'Nuevo Pedido',
              short_name: 'Pedido',
              description: 'Tomar un nuevo pedido a domicilio o retiro en local',
              url: '/comandasyavzla/?tab=pos', 
              icons: [
                {
                  src: '/comandasyavzla/pwa-192x192.png',
                  sizes: '192x192',
                  type: 'image/png',
                },
              ],
            },
            {
              name: 'Comandas y Cocina',
              short_name: 'Comandas',
              description: 'Ver pedidos en preparación, listos y en ruta',
              url: '/?tab=comandas',
              icons: [
                {
                  src: '/pwa-192x192.png',
                  sizes: '192x192',
                  type: 'image/png',
                },
              ],
            },
            {
              name: 'Caja y Ventas',
              short_name: 'Caja',
              description: 'Consultar arqueo de caja y resumen de ventas del día',
              url: '/?tab=resumen',
              icons: [
                {
                  src: '/pwa-192x192.png',
                  sizes: '192x192',
                  type: 'image/png',
                },
              ],
            },
            {
              name: 'Menú y Ajustes',
              short_name: 'Menú',
              description: 'Administrar platillos, categorías, repartidores e impresoras',
              url: '/?tab=menu',
              icons: [
                {
                  src: '/pwa-192x192.png',
                  sizes: '192x192',
                  type: 'image/png',
                },
              ],
            },
          ],
          file_handlers: [
            {
              action: '/?tab=menu',
              accept: {
                'text/csv': ['.csv'],
                'application/json': ['.json'],
                'text/plain': ['.txt'],
              },
            },
          ],
          launch_handler: {
            client_mode: ['focus-existing', 'auto'],
          },
          protocol_handlers: [
            {
              protocol: 'web+comandaya',
              url: '/?protocol=%s',
            },
            {
              protocol: 'mailto',
              url: '/?protocol=%s',
            },
          ],
          prefer_related_applications: false,
          related_applications: [
            {
              platform: 'play',
              url: 'https://play.google.com/store/apps/details?id=com.comandaya.pos.twa',
              id: 'com.comandaya.pos.twa',
            },
          ],
          iarc_rating_id: 'e584b761-3a45-4c28-9f12-000000000000',
          scope_extensions: [
            {
              type: 'origin',
              origin: 'https://ais-pre-ggdtf73mljupcir4vrru5a-586484832718.us-east1.run.app',
            },
            {
              type: 'origin',
              origin: 'https://buy.stripe.com',
            },
          ],
        },
        injectManifest: {
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
        },
        devOptions: {
          enabled: process.env.DISABLE_HMR !== 'true',
          type: 'module',
        },
      }),
      // Serves a self-contained Service Worker at /sw.js and injects manifest link during dev
      // when DISABLE_HMR=true (avoiding vite-plugin-pwa's DevPlugin HMR crash on import.meta.hot.send).
      {
        name: 'dev-sw-middleware',
        apply: 'serve',
        transformIndexHtml(html) {
          if (process.env.DISABLE_HMR !== 'true') {
            return html;
          }
          if (html.includes('rel="manifest"')) {
            return html;
          }
          return html.replace(
            '</head>',
            '    <link rel="manifest" href="/manifest.json" />\n  </head>'
          );
        },
        configureServer(server) {
          if (process.env.DISABLE_HMR !== 'true') {
            return;
          }
          server.middlewares.use('/sw.js', (_req, res) => {
            const devSwSource = `const DEV_CACHE_NAME = 'comandaya-dev-shell-v2';
const OFFLINE_FALLBACK_URL = '/offline.html';
const SHELL_ASSETS = [
  '/',
  OFFLINE_FALLBACK_URL,
  '/manifest.json',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches
      .open(DEV_CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .catch(() => undefined)
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('comandaya-dev-shell-') && key !== DEV_CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (
    url.pathname === '/sw.js' ||
    url.pathname.startsWith('/@vite') ||
    url.pathname.startsWith('/@react-refresh') ||
    url.pathname.startsWith('/@fs') ||
    url.pathname.startsWith('/node_modules/')
  ) {
    return;
  }

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (
          response &&
          response.ok &&
          (request.mode === 'navigate' ||
            url.pathname === '/manifest.json' ||
            request.destination === 'image')
        ) {
          const clone = response.clone();
          caches.open(DEV_CACHE_NAME).then((cache) => cache.put(request, clone)).catch(() => undefined);
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        if (request.mode === 'navigate') {
          const offlinePage = await caches.match(OFFLINE_FALLBACK_URL);
          if (offlinePage) return offlinePage;
        }
        return Response.error();
      })
  );
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'ComandaYa',
    body: 'Tienes una nueva actualización de pedidos o comandas.',
    url: '/?tab=comandas',
    tag: 'comandaya-push',
  };

  if (event.data) {
    try {
      payload = { ...payload, ...event.data.json() };
    } catch {
      const text = event.data.text();
      if (text) payload.body = text;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: payload.tag,
      vibrate: [200, 100, 200],
      data: { url: payload.url || '/' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.focus && client.url) {
          try {
            if (new URL(client.url).origin === self.location.origin) {
              return client.focus();
            }
          } catch {
            // Ignorar URL inválida
          }
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});

self.addEventListener('sync', (event) => {
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        client.postMessage({
          type: 'COMANDAYA_BACKGROUND_SYNC',
          tag: event.tag || 'comandaya-sync-orders',
        });
      }
    })
  );
});

self.addEventListener('periodicsync', (event) => {
  event.waitUntil(
    Promise.all([
      caches
        .open(DEV_CACHE_NAME)
        .then((cache) => cache.addAll([OFFLINE_FALLBACK_URL, '/manifest.json']))
        .catch(() => undefined),
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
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
`;
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
            res.setHeader('Service-Worker-Allowed', '/');
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            res.end(devSwSource);
          });
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
