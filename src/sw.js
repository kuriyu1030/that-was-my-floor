// 一度開いたあとは、電波がなくても始められるように、画面の部品を端末に控えておく。
// 一覧は組み立てのときに書き込まれる（vite.config.ts）。中身が変わらない物は取り直さない。
const FILES = /*FILES*/ {};
const SHELF = 'yuka';
const key = (path) => `${path}?${FILES[path]}`;

async function bring(shelf, path) {
  const r = await fetch(path === '/index.html' ? '/' : path, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${path} ${r.status}`);
  const body = await r.arrayBuffer();
  const sum = [...new Uint8Array(await crypto.subtle.digest('SHA-256', body))].slice(0, 8).map((x) => x.toString(16).padStart(2, '0')).join('');
  // 公開の切り替わりの途中で、前の版を拾うことがある。違う物は控えずに、次の機会を待つ
  if (sum !== FILES[path]) throw new Error(`${path} の中身が一覧と違います`);
  const headers = new Headers(r.headers);
  headers.delete('content-encoding');
  headers.delete('content-length');
  await shelf.put(key(path), new Response(body, { headers }));
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const shelf = await caches.open(SHELF);
    const todo = [];
    for (const path of Object.keys(FILES)) if (!(await shelf.match(key(path)))) todo.push(path);
    const work = async () => {
      for (let p = todo.shift(); p; p = todo.shift()) await bring(shelf, p);
    };
    await Promise.all([work(), work(), work(), work()]);
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const shelf = await caches.open(SHELF);
    const keep = new Set(Object.keys(FILES).map(key));
    for (const r of await shelf.keys()) {
      const u = new URL(r.url);
      if (!keep.has(u.pathname + u.search)) await shelf.delete(r);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return;
  const page = e.request.mode === 'navigate' && (u.pathname === '/' || u.pathname.startsWith('/r/'));
  const path = page ? '/index.html' : u.pathname;
  if (!FILES[path]) return;
  e.respondWith((async () => (await (await caches.open(SHELF)).match(key(path))) ?? fetch(e.request))());
});

self.addEventListener('message', (e) => {
  if (e.data === 'skip') self.skipWaiting();
});
