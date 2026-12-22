// 音を鳴らす。最初に画面へ触れたときに使えるようになる
import loops from './loops.json' with { type: 'json' };
import things from './things.json' with { type: 'json' };

const AT = things.at as unknown as Record<string, [number, number]>;
const LOOP = loops.at as unknown as Record<string, number>;
type Song = 'title' | 'day' | 'storm' | 'last' | 'win' | 'lose' | 'sea' | 'rain';

let ctx: AudioContext | null = null;
let busM: GainNode;
let busS: GainNode;
let pack: AudioBuffer | null = null;
/** 読み込みでずれた分（秒） */
let slip = 0;
let vm = 0.6;
let vs = 0.8;
const got = new Map<string, Promise<ArrayBuffer | null>>();
const songs = new Map<string, Promise<AudioBuffer | null>>();
const fetchOf = (n: string): Promise<ArrayBuffer | null> => {
  let p = got.get(n);
  if (!p) {
    p = fetch(`/snd/${n}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
    got.set(n, p);
    // 失敗したら、次に要るときまた取りに行く
    void p.then((b) => { if (!b) got.delete(n); });
  }
  return p;
};
const songOf = (n: string): Promise<AudioBuffer | null> => {
  let p = songs.get(n);
  if (!p) {
    p = fetchOf(n).then((b) => (b && ctx ? ctx.decodeAudioData(b.slice(0)) : null)).catch(() => null);
    songs.set(n, p);
    void p.then((b) => { if (!b) songs.delete(n); });
  }
  return p;
};

/** 音量は、耳の感じ方に合わせて曲げる */
const ear = (v: number): number => v * v;
export function volume(bgm: number, sfx: number): void {
  vm = bgm;
  vs = sfx;
  if (!ctx) return;
  busM.gain.setTargetAtTime(ear(vm) * 1.25, ctx.currentTime, 0.05);
  busS.gain.setTargetAtTime(ear(vs) * 1.2, ctx.currentTime, 0.02);
}

/** 押した拍子に呼ぶ。ブラウザは、触れるまで音を許さない */
function wake(): void {
  if (!ctx) {
    const A = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!A) return;
    // iPhone で、ほかの音楽を止めずに重ねる
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    if (nav.audioSession) nav.audioSession.type = 'ambient';
    ctx = new A({ latencyHint: 'interactive' });
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -7;
    lim.ratio.value = 6;
    lim.attack.value = 0.003;
    lim.release.value = 0.16;
    lim.connect(ctx.destination);
    busM = ctx.createGain();
    busS = ctx.createGain();
    busM.gain.value = busS.gain.value = 0;
    busM.connect(lim);
    busS.connect(lim);
    volume(vm, vs);
    void fetchOf('things').then((b) => (b ? ctx!.decodeAudioData(b.slice(0)) : null)).then((b) => {
      if (!b) return;
      // 先頭の目印がどこに来たかで、ずれを測る
      const x = b.getChannelData(0);
      const n = Math.min(x.length, Math.round(b.sampleRate * 0.4));
      let at = -1;
      for (let i = 0; i < n; i++) if (Math.abs(x[i]!) > 0.3) { at = i; break; }
      slip = at < 0 ? 0 : at / b.sampleRate - things.mark;
      pack = b;
    }).catch(() => {});
    if (want) play(want);
    if (air) wind(air);
  }
  if (ctx.state !== 'running' && !document.hidden) void ctx.resume();
}
for (const e of ['pointerdown', 'pointerup', 'keydown'] as const) addEventListener(e, wake, { capture: true, passive: true });
document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) void ctx.suspend();
  else void ctx.resume();
});

const last = new Map<string, number>();
export function snd(name: string, gain = 1): void {
  const p = AT[name];
  if (!ctx || !pack || !p || ctx.state !== 'running') return;
  const t = ctx.currentTime;
  // 同じ音が重なりすぎないように
  if (t - (last.get(name) ?? -1) < 0.045) return;
  last.set(name, t);
  const s = ctx.createBufferSource();
  s.buffer = pack;
  // くり返し鳴る音は、少しだけ高さを変える
  if (['hop', 'card', 'take', 'splash', 'eat', 'water', 'food', 'tap'].includes(name)) s.playbackRate.value = 0.95 + Math.random() * 0.1;
  const g = ctx.createGain();
  g.gain.value = gain;
  s.connect(g).connect(busS);
  s.start(t, Math.max(0, p[0] + slip), p[1] + 0.02);
}

interface On { name: string; g: GainNode; s: AudioBufferSourceNode }
let now: On | null = null;
let want: Song | null = null;
let air: 'sea' | 'rain' | null = null;
let airOn: On | null = null;

function run(name: string, b: AudioBuffer, level: number, soft: number, out: AudioNode): On {
  const c = ctx!;
  const s = c.createBufferSource();
  s.buffer = b;
  const len = LOOP[name] ?? 0;
  if (len) {
    s.loop = true;
    s.loopStart = 0.15;
    s.loopEnd = 0.15 + len;
  }
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, c.currentTime);
  g.gain.linearRampToValueAtTime(level, c.currentTime + soft);
  s.connect(g).connect(out);
  s.start(0, len ? loops.pad : 0);
  return { name, g, s };
}
function drop(o: On | null, soft: number): void {
  if (!o || !ctx) return;
  o.g.gain.cancelScheduledValues(ctx.currentTime);
  o.g.gain.setTargetAtTime(0, ctx.currentTime, soft / 3);
  o.s.stop(ctx.currentTime + soft * 1.6);
}
function play(name: Song): void {
  void songOf(name).then((b) => {
    if (!b || !ctx || want !== name || now?.name === name) return;
    drop(now, 1.1);
    const once = !LOOP[name];
    now = run(name, b, 1, once ? 0.01 : 0.7, once ? busS : busM);
    if (once) now.s.onended = () => { if (now?.name === name) now = null; };
  });
}
function wind(name: 'sea' | 'rain'): void {
  void songOf(name).then((b) => {
    if (!b || !ctx || air !== name || airOn?.name === name) return;
    drop(airOn, 2);
    airOn = run(name, b, name === 'rain' ? 0.6 : 0.42, 1.6, busS);
  });
}
/** 曲を替える。null で止める */
export function music(name: Song | null): void {
  if (want === name) return;
  want = name;
  if (!name) {
    drop(now, 1.4);
    now = null;
  } else if (ctx) play(name);
  else void fetchOf(name);
}
/** 波か、雨か */
export function ambience(name: 'sea' | 'rain' | null): void {
  if (air === name) return;
  air = name;
  if (!name) {
    drop(airOn, 1.4);
    airOn = null;
  } else if (ctx) wind(name);
}
/** 題字の裏の対局では、効果音を出さない */
export function quiet(on: boolean): void {
  mute = on;
}
let mute = false;
export const sfx = (name: string, gain = 1): void => { if (!mute) snd(name, gain); };
/** 先に取りに行っておく */
export const warm = (): void => { for (const n of ['things', 'day']) void fetchOf(n); };
