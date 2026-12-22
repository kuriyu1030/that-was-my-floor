// 入口。部屋を作る・部屋につなぐ・それ以外は絵や画面のファイル
import { Room } from './room.ts';
import type { Env } from './room.ts';

export { Room };

const CODE = /^\/api\/room\/(\d{6})$/;
const json = (x: unknown, status = 200): Response => new Response(JSON.stringify(x), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

/** 同じ所から短い間に来すぎたら断る。厳密でなくてよい */
const seen = new Map<string, { n: number; at: number }>();
function busy(ip: string, max: number): boolean {
  const now = Date.now();
  if (seen.size > 5000) seen.clear();
  const x = seen.get(ip);
  if (!x || now - x.at > 60_000) {
    seen.set(ip, { n: 1, at: now });
    return false;
  }
  return ++x.n > max;
}

export default {
  async fetch(req, env): Promise<Response> {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) {
      // ここへ来るのは、置いてあるファイルにない道だけ。部屋へのリンクなら、画面の入口を返す
      if (/^\/r\/\d{0,6}\/?$/.test(url.pathname)) return env.ASSETS.fetch(new URL('/', url));
      if (req.headers.get('sec-fetch-mode') === 'navigate') return Response.redirect(new URL('/', url).href, 302);
      // 入口で代えてはいけない。公開の切り替わりの間に、絵や書体のつもりで端末に控えられてしまう
      return new Response('見つかりません', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
    }
    // よそのページからは使わせない
    const from = req.headers.get('origin');
    if (from) {
      const h = URL.canParse(from) ? new URL(from) : null;
      const near = (x: string): boolean => x === 'localhost' || x === '127.0.0.1';
      if (!h || (h.host !== url.host && !(near(h.hostname) && near(url.hostname)))) return json({ why: 'よそからは使えません' }, 403);
    }
    const ip = req.headers.get('cf-connecting-ip') ?? 'local';
    if (url.pathname === '/api/room' && req.method === 'POST') {
      if (!env.TRIAL && busy(`make:${ip}`, 12)) return json({ why: '続けて作りすぎです。少し待ってください。' }, 429);
      for (let k = 0; k < 6; k++) {
        const r = new Uint32Array(1);
        crypto.getRandomValues(r);
        const code = String(100000 + (r[0]! % 900000));
        if (await env.ROOMS.get(env.ROOMS.idFromName(code)).make(code)) return json({ code });
      }
      return json({ why: '部屋を用意できませんでした。もう一度ためしてください。' }, 503);
    }
    const m = CODE.exec(url.pathname);
    if (m && req.headers.get('upgrade') === 'websocket') {
      if (!env.TRIAL && busy(`join:${ip}`, 90)) return json({ why: '少し待ってください' }, 429);
      return env.ROOMS.get(env.ROOMS.idFromName(m[1]!)).fetch(req);
    }
    return json({ why: '見つかりません' }, 404);
  },
} satisfies ExportedHandler<Env>;
