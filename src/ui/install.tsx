// ホーム画面に置いて遊ぶための仕組み: 端末への控え、版の入れ替え、置き方の案内
import { useEffect, useReducer } from 'preact/hooks';
import { Btn, Paper } from './parts.tsx';

interface Ask extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> }
let ask: Ask | null = null;
let reg: ServiceWorkerRegistration | null = null;
let fresh: ServiceWorker | null = null;
const ears = new Set<() => void>();
const tell = (): void => { for (const f of ears) f(); };

const ios = (): boolean => /iPhone|iPod|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const placed = (): boolean => matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || (navigator as { standalone?: boolean }).standalone === true;

const HOW = {
  ios: '共有のボタンを押して、「ホーム画面に追加」を選びます。見あたらないときは「…」の中を探してください。',
  android: 'ブラウザのメニューから、「ホーム画面に追加」か「アプリをインストール」を選びます。',
  mac: 'メニューの「ファイル」から、「Dockに追加」を選びます。',
} as const;
type Way = 'ask' | keyof typeof HOW | null;
/** この端末での置き方。もう置いてあるか、置けないなら null */
function way(): Way {
  if (placed()) return null;
  if (ask) return 'ask';
  if (ios()) return 'ios';
  const ua = navigator.userAgent;
  if (/Android/.test(ua)) return 'android';
  const v = /Macintosh.*Version\/(\d+).*Safari/.exec(ua);
  return v && !/Chrome|Firefox/.test(ua) && Number(v[1]) >= 17 ? 'mac' : null;
}

/** 新しい版があるか、ホーム画面に置けるかを見ておく */
export function useApp(): { way: Way; fresh: boolean } {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const f = (): void => tick(0);
    ears.add(f);
    return () => { ears.delete(f); };
  }, []);
  return { way: way(), fresh: !!fresh };
}

/** ホーム画面に置く。端末が案内を出せるなら、それに任せる */
export async function place(open: () => void): Promise<void> {
  if (!ask) { open(); return; }
  const a = ask;
  ask = null;
  await a.prompt();
  await a.userChoice.catch(() => null);
  tell();
}
export function Place({ onClose }: { onClose: () => void }) {
  const w = way();
  return (
    <Paper title="ホーム画面に置く" onClose={onClose}>
      <p>アイコンから開くと、画面いっぱいで遊べます。電波がなくても、ひとりでなら始められます。</p>
      <p class="why">{HOW[w === 'ask' || !w ? 'android' : w]}</p>
      <div class="acts"><Btn onClick={onClose}>わかった</Btn></div>
    </Paper>
  );
}

/** 新しい版に入れ替えて、開き直す */
export async function renew(): Promise<void> {
  try {
    if (!fresh) {
      await reg?.update();
      const w = reg?.installing;
      if (w) {
        await Promise.race([
          new Promise<void>((ok) => { w.addEventListener('statechange', () => { if (w.state !== 'installing') ok(); }); }),
          new Promise<void>((ok) => { setTimeout(ok, 15_000); }),
        ]);
      }
    }
    const w = fresh ?? reg?.waiting;
    if (w) {
      const over = new Promise<void>((ok) => { navigator.serviceWorker.addEventListener('controllerchange', () => ok(), { once: true }); });
      w.postMessage('skip');
      await Promise.race([over, new Promise<void>((ok) => { setTimeout(ok, 4000); })]);
    }
  } catch { /* 入れ替えられなくても、開き直しはする */ }
  location.reload();
}

/** iPhone のホーム画面から開いたとき、読み込みの間に出る絵。端末の大きさに合わせてその場で描く */
async function splash(): Promise<void> {
  if (!ios() || placed()) return;
  const img = new Image();
  img.src = '/art/apple-180.png';
  await img.decode();
  const k = devicePixelRatio;
  const [w, h] = [Math.min(screen.width, screen.height), Math.max(screen.width, screen.height)];
  for (const [a, b, turn] of [[w, h, 'portrait'], [h, w, 'landscape']] as const) {
    const c = document.createElement('canvas');
    c.width = a * k;
    c.height = b * k;
    const g = c.getContext('2d')!;
    g.fillStyle = '#2b8a88';
    g.fillRect(0, 0, c.width, c.height);
    const s = 124 * k;
    const [x, y] = [(c.width - s) / 2, (c.height - s) / 2];
    g.beginPath();
    g.roundRect(x, y, s, s, 27 * k);
    g.clip();
    g.drawImage(img, x, y, s, s);
    const l = document.createElement('link');
    l.rel = 'apple-touch-startup-image';
    l.media = `screen and (device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${k}) and (orientation: ${turn})`;
    l.href = c.toDataURL('image/png');
    document.head.append(l);
  }
}

addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  ask = e as Ask;
  tell();
});
addEventListener('appinstalled', () => {
  ask = null;
  tell();
});

/** 画面が出たあとで、端末への控えを始める */
export async function enroll(): Promise<void> {
  void splash().catch(() => {});
  if (!('serviceWorker' in navigator)) return;
  try {
    const r = await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
    reg = r;
    const found = (w: ServiceWorker | null): void => {
      if (!w) return;
      const look = (): void => {
        // はじめての控えは、入れ替えではない
        if (w.state !== 'installed' || !navigator.serviceWorker.controller) return;
        fresh = w;
        tell();
      };
      look();
      w.addEventListener('statechange', look);
    };
    found(r.waiting);
    r.addEventListener('updatefound', () => found(r.installing));
    let last = Date.now();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden || Date.now() - last < 20 * 60_000) return;
      last = Date.now();
      void r.update().catch(() => {});
    });
  } catch { /* 控えられない環境でも、そのまま遊べる */ }
}
