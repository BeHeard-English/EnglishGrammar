/**
 * sw.js — Lightweight App-Shell Service Worker for Be Heard | Grammar Master.
 * Pure static, 100% relative ./ paths. Never pre-caches data/topics JSON pools;
 * opened topic files are cached opportunistically up to MAX_CACHED_TOPICS.
 */

const SHELL_CACHE = 'beheard-grammar-shell-v3.6.4';
const TOPIC_CACHE = 'beheard-grammar-topics-v1';
const MAX_CACHED_TOPICS = 40;

const SHELL_ASSETS = [
  './',
  './index.html',
  './site.webmanifest',
  './css/theme.css?v=3.6.4',
  './css/style.css?v=3.6.1',
  './js/theme.js',
  './js/app.js?v=3.6.1',
  './js/storage.js',
  './js/db-loader.js',
  './js/quiz-engine.js',
  './js/grader.js',
  './js/icons.js',
  './js/renderer.js',
  './assets/logo.svg',
  './assets/favicon.svg?v=3.5.2',
  './assets/favicon-32x32.png?v=3.5.2',
  './assets/icon-192.png',
  './assets/icon-512.png',
];

function isCacheableResponse(res) {
  return Boolean(res && res.ok && res.status === 200 && res.type === 'basic');
}

function getScopeInfo() {
  const scopeUrl = new URL(self.registration.scope);
  const scopePath = scopeUrl.pathname.endsWith('/')
    ? scopeUrl.pathname
    : `${scopeUrl.pathname}/`;
  return { scopeUrl, scopePath };
}

function isCoreShellPath(relPath) {
  if (relPath === '' || relPath === 'data/manifest.json') return true;
  if (relPath === 'sw.js') return false;
  return (
    relPath.endsWith('.html') ||
    relPath.endsWith('.css') ||
    relPath.endsWith('.js') ||
    relPath.endsWith('.webmanifest')
  );
}

async function pruneTopicCache(cache) {
  const keys = await cache.keys();
  if (keys.length <= MAX_CACHED_TOPICS) return;
  const excess = keys.length - MAX_CACHED_TOPICS;
  await Promise.all(keys.slice(0, excess).map((key) => cache.delete(key)));
}

async function handleNavigation(request) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const res = await fetch(request);
    if (isCacheableResponse(res)) {
      await cache.put('./index.html', res.clone());
    }
    return res;
  } catch {
    const fallback = (await cache.match('./index.html')) || (await cache.match('./'));
    if (fallback) return fallback;
    throw new Error('Offline navigation unavailable');
  }
}

async function handleNetworkFirst(request) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const res = await fetch(request);
    if (isCacheableResponse(res)) {
      await cache.put(request, res.clone());
    }
    return res;
  } catch {
    const cached =
      (await cache.match(request, { ignoreSearch: false })) ||
      (await cache.match(request, { ignoreSearch: true }));
    if (cached) return cached;
    throw new Error('Offline asset unavailable');
  }
}

async function handleTopicPool(request, event) {
  const cache = await caches.open(TOPIC_CACHE);
  const cached = await cache.match(request, { ignoreSearch: false });
  if (cached) return cached;

  const res = await fetch(request);
  if (isCacheableResponse(res)) {
    const clone = res.clone();
    event.waitUntil(
      cache
        .put(request, clone)
        .then(() => pruneTopicCache(cache))
        .catch(() => {})
    );
  }
  return res;
}

async function handleAssetSwr(request, event) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(request, { ignoreSearch: false });
  const networkPromise = fetch(request)
    .then((res) => {
      if (isCacheableResponse(res)) {
        cache.put(request, res.clone()).catch(() => {});
      }
      return res;
    })
    .catch(() => null);

  if (cached) {
    event.waitUntil(networkPromise);
    return cached;
  }

  const fresh = await networkPromise;
  if (fresh) return fresh;
  return fetch(request);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) =>
        Promise.allSettled(
          SHELL_ASSETS.map((asset) =>
            cache.add(new Request(asset, { cache: 'reload' }))
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                (key.startsWith('beheard-grammar-shell-') && key !== SHELL_CACHE) ||
                (key.startsWith('beheard-grammar-topics-') && key !== TOPIC_CACHE)
            )
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const { scopeUrl, scopePath } = getScopeInfo();
  const isBareScopeNav =
    request.mode === 'navigate' &&
    scopePath.length > 1 &&
    url.pathname === scopePath.slice(0, -1);

  if (!url.href.startsWith(scopeUrl.href) && !isBareScopeNav) return;

  const relPath = url.pathname.startsWith(scopePath)
    ? url.pathname.slice(scopePath.length)
    : '';

  if (
    relPath === 'studio.html' ||
    relPath.startsWith('js/studio/') ||
    relPath === 'css/studio.css'
  ) {
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request));
    return;
  }

  if (relPath.startsWith('data/topics/') && relPath.endsWith('.json')) {
    event.respondWith(handleTopicPool(request, event));
    return;
  }

  if (isCoreShellPath(relPath)) {
    event.respondWith(handleNetworkFirst(request));
    return;
  }

  if (relPath.startsWith('assets/')) {
    event.respondWith(handleAssetSwr(request, event));
  }
});
