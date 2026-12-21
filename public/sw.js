// Keeps a copy of the app on the phone so it opens at once, without waiting for the internet (owner, Dec 19).
// Only the app's own files are kept: the music always streams from the Internet Archive and is never touched here.
//
// - the page (index.html): served from the copy at once, refreshed in the background for next time. A page asked
//   for with ?v=<build> (the app's own update reload, see checkForUpdate in main.js) comes from the network first,
//   so an update always lands.
// - /assets/ (code, styles, fonts; their names change with every build): from the copy, fetched once.
// - data/*.json (setlists, trims): from the copy at once, refreshed in the background.
// - version.json: always from the network (it is how the app finds out about updates).
const CACHE = 'estimated-setlist-v1';
// v2 of this file (Dec 21): the update reload asks for the page by its ?v= address.
// The page is handed over as soon as it arrives; its new files are kept afterwards (owner, Dec 20: an update reload
// used to wait for every new file, one after another, on a white screen).

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

async function fromNetwork(req, cache, key = req) {
  // past the browser's own cache (it could hand back the old page again), but files that never change may use it
  const res = await fetch(req, { cache: new URL(req.url).pathname.includes('/assets/') ? 'default' : 'no-cache' });
  if (res.ok && res.type === 'basic') await cache.put(key, res.clone());
  return res;
}

/**
 * The page from the network, kept. `prune`: this page is the one being shown, so files of older builds it no longer
 * uses are let go (never while an older page is still running: it may still need its files).
 */
async function page(key, cache, prune = false, e = null, src = key) {
  const res = await fromNetwork(src, cache, key);
  if (!res.ok) return res;
  const keep = keepFiles(res.clone(), key, cache, prune);
  if (e) e.waitUntil(keep.catch(() => {}));
  else await keep;
  return res;
}

async function keepFiles(res, key, cache, prune) {
  const used = new Set((await res.text()).match(/assets\/[^"' )]+/g) || []);
  // the new page's own code and styles, kept now so it opens even if the next visit has no internet
  for (const a of used) {
    const r = new Request(new URL(a, key.url).href);
    if (!(await cache.match(r))) await fromNetwork(r, cache).catch(() => {});
  }
  if (prune) {
    for (const r of await cache.keys()) {
      const m = /assets\/[^?#]+/.exec(new URL(r.url).pathname);
      if (m && !used.has(m[0])) await cache.delete(r);
    }
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // the Archive's audio, and anything else elsewhere
  if (url.pathname.endsWith('/version.json') || url.pathname.endsWith('/sw.js')) return;

  if (req.mode === 'navigate' && /\/(index\.html)?$/.test(url.pathname)) { // the app's page, not relisten.html
    // one copy of the page, whatever the address says (?v=..., #...)
    const key = new Request(new URL('./', self.registration.scope).href);
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      if (url.searchParams.has('v')) {
        try {
          // asked for with its own address (?v=<build>): the website keeps the plain page for up to 10 minutes after a
          // deploy, so asking for './' could hand back the old version (owner, Dec 21: Update ready didn't always update)
          const res = await page(key, cache, true, e, new Request(url.href));
          if (res.ok) return res;
        } catch { /* offline: the copy */ }
      }
      const kept = await cache.match(key);
      if (kept) {
        e.waitUntil(page(key, cache).catch(() => null)); // fresh for next time
        return kept;
      }
      return (await page(key, cache, true, e).catch(() => null)) || fetch(req);
    })());
    return;
  }

  const immutable = url.pathname.includes('/assets/');
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const kept = await cache.match(req, { ignoreSearch: !immutable });
    // data asked for by a newer build (?v=<build>) than the kept copy came from: from the network first, so a data fix
    // lands on the first open after an update, not the second (owner, Dec 21: a song fixed in the data stayed struck out)
    const v = url.searchParams.get('v');
    if (kept && v && (kept.url ? new URL(kept.url).searchParams.get('v') : null) !== v) {
      try {
        const res = await fromNetwork(req, cache);
        if (res.ok) {
          for (const r of await cache.keys()) if (r.url !== req.url && new URL(r.url).pathname === url.pathname) await cache.delete(r);
          return res;
        }
      } catch { /* offline: the copy */ }
      return kept;
    }
    if (kept) {
      if (!immutable) e.waitUntil(fromNetwork(req, cache).catch(() => {}));
      return kept;
    }
    try {
      return await fromNetwork(req, cache);
    } catch (err) {
      return kept || Response.error();
    }
  })());
});
