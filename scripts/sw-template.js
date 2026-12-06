/* Generated with a release-specific inventory by prepare-launch.mjs. */
const RELEASE = __RELEASE__;
const SHELL = __SHELL__;
const FILES = new Set(__FILES__);
const ROUTES = new Set(__ROUTES__);
const ROOT = new URL(self.registration.scope);
const NAMESPACE = `riya:${ROOT.pathname}:`;
const CACHE = `${NAMESPACE}${RELEASE}`;
const PUZZLES = `${CACHE}:puzzles`;
const absolute = relative => new URL(relative, ROOT).href;
const local = url => url.origin === ROOT.origin && url.pathname.startsWith(ROOT.pathname) ? url.pathname.slice(ROOT.pathname.length) : null;
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Bounded parallelism; never download the full puzzle catalogue or engines on install.
    for (let i = 0; i < SHELL.length; i += 12) {
      await cache.addAll(SHELL.slice(i, i + 12).map(path => new Request(absolute(path), {cache:'reload'})));
    }
    // Do not skipWaiting: existing games may be in progress.
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name.startsWith(NAMESPACE) && name !== CACHE && name !== PUZZLES) await caches.delete(name);
    await self.clients.claim();
  })());
});
let puzzleWrites = Promise.resolve();
async function save(cache, key, response, puzzle) {
  if (!response.ok || response.status !== 200 || response.redirected || response.type === 'opaque' || response.headers.has('content-range')) return;
  try {
    if (!puzzle) { await cache.put(key, response.clone()); return; }
    // Serialize eviction so concurrent shard requests cannot grow this cache unbounded.
    const copy = response.clone();
    const job = puzzleWrites.then(async () => {
      await cache.delete(key);
      await cache.put(key, copy);
      const keys = await cache.keys();
      for (const old of keys.slice(0, Math.max(0, keys.length - 24))) await cache.delete(old);
    });
    puzzleWrites = job.catch(() => {});
    await job;
  } catch { /* Quota or private-mode failures must never prevent online play. */ }
}
async function route(request, key, {cacheFirst=false, navigation=false, puzzle=false}={}) {
  let cache;
  try { cache = await caches.open(puzzle ? PUZZLES : CACHE); } catch {}
  if (cacheFirst && cache) { const cached = await cache.match(key).catch(()=>undefined); if (cached) return cached; }
  try {
    const response = await fetch(request);
    if (cache) await save(cache, key, response, puzzle);
    return response;
  } catch {
    const cached = await cache?.match(key).catch(()=>undefined);
    if (cached) return cached;
    if (navigation) {
      const fallback = await cache?.match(absolute('offline.html')).catch(()=>undefined);
      if (fallback) return fallback;
    }
    return new Response('Not available offline. Reconnect and try again.', {status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}});
  }
}
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url), path = local(url);
  if (path === null || path === 'sw.js') return;
  if (request.mode === 'navigate') {
    const canonical = path === '' || path.endsWith('/') ? path : `${path}/`;
    // Static route HTML is query independent. Leave the actual navigation URL intact.
    if (ROUTES.has(canonical)) event.respondWith(route(request, absolute(canonical), {navigation:true}));
    return;
  }
  if (!FILES.has(path) || (url.search && !((path.endsWith('.txt') || path.endsWith('.rsc')) && [...url.searchParams.keys()].every(k => k === '_rsc')))) return;
  const puzzle = path.startsWith('puzzle-data/') && path !== 'puzzle-data/manifest.json';
  event.respondWith(route(request, absolute(path), {cacheFirst:path.startsWith('_next/static/') || path.startsWith('brand/') || puzzle, puzzle}));
});
