// 曲と効果音を合成して public/snd に書き出す。ffmpeg が要る。
//   node tools/sound.ts            全部
//   node tools/sound.ts title day  一部だけ（効果音は things）
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { SR, level, sec, wav } from './snd/synth.ts';
import type { Buf } from './snd/synth.ts';
import { THINGS, thing } from './snd/things.ts';
import { TUNES } from './snd/tunes.ts';

const OUT = 'public/snd';
const TMP = '.cache/snd';
mkdirSync(OUT, { recursive: true });
mkdirSync(TMP, { recursive: true });
/** 曲の前後に、つながりの余りを付ける長さ */
const PAD = 0.3;

const encode = (name: string, ch: Buf[], kbps: number): void => {
  const w = `${TMP}/${name}.wav`;
  writeFileSync(w, wav(ch));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', w, '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', `${kbps}k`, ...(ch.length > 1 ? ['-joint_stereo', '1'] : []), '-id3v2_version', '0', '-write_id3v1', '0', `${OUT}/${name}.mp3`]);
  if (!process.argv.includes('--keep')) rmSync(w);
  console.log(`${name}.mp3 ${(ch[0]!.length / SR).toFixed(1)}秒 ${(statSync(`${OUT}/${name}.mp3`).size / 1024).toFixed(0)}KB`);
};
const tune = (name: string): void => {
  const { ch, loop } = TUNES[name]!();
  // 端がつながる曲は、前後を少し余らせる。どこから切っても、つながる
  const out = loop ? ch.map((x) => { const p = sec(PAD); const y = new Float32Array(x.length + p * 2); for (let i = 0; i < y.length; i++) y[i] = x[(i - p + x.length * 2) % x.length]!; return y; }) : ch;
  encode(name, out, name === 'sea' || name === 'rain' ? 64 : 96);
  writeFileSync(`${TMP}/${name}.json`, JSON.stringify({ [name]: loop ? Math.round(loop * SR) / SR : 0 }));
};
/** 効果音は1本につなぐ。先頭に目印の音を置き、読み込みのずれを測れるようにする */
const things = (): void => {
  const at: Record<string, [number, number]> = {};
  const parts: [Buf, number][] = [];
  let t = 0.5;
  for (const name of Object.keys(THINGS)) {
    const x = thing(name);
    const loud = ['thunder', 'cannon', 'boom', 'horn', 'yuka', 'wash'].includes(name) ? 0.17 : ['tap', 'coin', 'card', 'hop', 'eat'].includes(name) ? 0.07 : 0.115;
    // 短い音は、鳴っている所だけで大きさを量る
    let [sum, n] = [0, 0];
    const top = Math.max(...x.map(Math.abs));
    for (const v of x) if (Math.abs(v) > top * 0.04) { sum += v * v; n++; }
    const g = Math.min(loud / Math.sqrt(sum / Math.max(1, n)), 0.92 / top);
    parts.push([x.map((v) => v * g) as Buf, t]);
    at[name] = [Math.round(t * 1000) / 1000, Math.round((x.length / SR) * 1000) / 1000];
    t += x.length / SR + 0.12;
  }
  const all = new Float32Array(sec(t));
  for (let i = 0; i < 40; i++) all[sec(0.2) + i] = Math.sin((i / 40) * Math.PI * 2) * 0.95;
  for (const [x, a] of parts) for (let i = 0; i < x.length; i++) all[Math.round(a * SR) + i]! += x[i]!;
  encode('things', [all], 96);
  writeFileSync('src/audio/things.json', `${JSON.stringify({ mark: 0.2, at })}\n`);
};

const names = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (names.length === 1) names[0] === 'things' ? things() : tune(names[0]!);
else {
  // 1本ずつ別の処理にして、同時に作る
  const list = names.length ? names : ['things', ...Object.keys(TUNES)];
  let bad = 0;
  await Promise.all(list.map((n) => new Promise<void>((ok) => {
    const p = spawn(process.execPath, [import.meta.filename, n, ...process.argv.slice(2).filter((a) => a.startsWith('--'))], { stdio: 'inherit' });
    p.on('exit', (c) => { bad += c ? 1 : 0; ok(); });
  })));
  if (bad) process.exit(1);
  const { readFileSync, existsSync } = await import('node:fs');
  const loops = Object.assign({}, ...Object.keys(TUNES).filter((n) => existsSync(`${TMP}/${n}.json`)).map((n) => JSON.parse(readFileSync(`${TMP}/${n}.json`, 'utf8')) as object)) as object;
  writeFileSync('src/audio/loops.json', `${JSON.stringify({ pad: PAD, at: loops })}\n`);
}
export { level };
