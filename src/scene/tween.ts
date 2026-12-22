// 動きの進行係。await で順番に、同時に、つなげて書ける。

export type Ease = (t: number) => number;
export const lin: Ease = (t) => t;
export const out: Ease = (t) => 1 - (1 - t) ** 3;
export const both: Ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
export const back: Ease = (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;

interface Run { ms: number; at: number; f: (v: number) => void; ease: Ease; done: () => void; flat: boolean }

export class Tweens {
  private runs: Run[] = [];
  /** 速さの倍率 */
  rate = 1;
  /** 動きだけの速さ。ほかの人の手は、これを下げてゆっくり見せる。読む間（until）には掛けない */
  pace = 1;
  /** 先を急がされている間の倍率 */
  haste = 1;
  /** 見せてきた時間の合計（ミリ秒）。文を読み終えるころを、これで数える */
  clock = 0;
  /** true の間は、動きを省いてすぐ終わらせる */
  rush = false;

  get active(): boolean {
    return this.runs.length > 0;
  }
  go(ms: number, f: (v: number) => void, ease: Ease = out, flat = false): Promise<void> {
    if (this.rush || ms <= 0) {
      f(1);
      return Promise.resolve();
    }
    f(ease(0));
    return new Promise((done) => this.runs.push({ ms, at: 0, f, ease, done, flat }));
  }
  wait(ms: number): Promise<void> {
    return this.go(ms, () => {});
  }
  /** clock が t になるまで待つ */
  until(t: number): Promise<void> {
    return t > this.clock ? this.go(t - this.clock, () => {}, lin, true) : Promise.resolve();
  }
  tick(dt: number): void {
    const step = dt * this.rate * this.haste;
    this.clock += step;
    const list = this.runs;
    for (let i = 0; i < list.length;) {
      const r = list[i]!;
      r.at += r.flat ? step : step * this.pace;
      if (this.rush || r.at >= r.ms) {
        list.splice(i, 1);
        r.f(1);
        r.done();
      } else {
        r.f(r.ease(r.at / r.ms));
        i++;
      }
    }
  }
  /** いま動いているものを全部終わらせる */
  finish(): void {
    for (const r of this.runs.splice(0)) {
      r.f(1);
      r.done();
    }
  }
}
