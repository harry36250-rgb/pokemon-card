// 连续帧确认：避免翻卡和模糊时结果乱跳。
// 每帧喂入 topK 结果；最近 window 帧里有 agree 帧都是同一张卡（且分数、差距达标）才确认。
// 确认后锁定显示；连续 release 帧都不再是这张卡（换卡或移开）就解锁，等待下一张。

export const State = Object.freeze({
  IDLE: 'idle', // 框里没有可信结果
  SEEING: 'seeing', // 有候选，正在积累帧数
  LOCKED: 'locked', // 已确认，正在显示结果
});

export class Stabilizer {
  constructor({ window, agree, minScore, minMargin, release }) {
    Object.assign(this, { window, agree, minScore, minMargin, release });
    this.reset();
  }

  reset() {
    this.history = []; // 每帧的候选卡 index，不可信的帧记为 -1
    this.state = State.IDLE;
    this.locked = null; // 已确认的 {card, index, score}
    this.misses = 0;
  }

  /** 单帧是否可信：第一名分数够高，并明显领先第二名 */
  _vote(top) {
    if (!top.length || top[0].score < this.minScore) return -1;
    if (top[0].card && top[0].card.reject) return -1; // 最像“卡背”等拒识样本：不算认出
    if (top.length > 1 && top[0].score - top[1].score < this.minMargin) return -1;
    return top[0].index;
  }

  /**
   * @param {Array<{index:number, score:number, card:object}>} top 本帧 topK
   * @returns {{state:string, result:object|null, changed:boolean}} changed=刚刚确认了一张新卡
   */
  push(top) {
    const vote = this._vote(top);

    if (this.state === State.LOCKED) {
      if (vote === this.locked.index) {
        this.misses = 0;
        this.locked = top[0];
      } else if (++this.misses >= this.release) {
        this.history = [];
        this.locked = null;
        this.state = State.IDLE;
      }
      return { state: this.state, result: this.locked, changed: false };
    }

    this.history.push(vote);
    if (this.history.length > this.window) this.history.shift();

    const counts = new Map();
    for (const v of this.history) if (v >= 0) counts.set(v, (counts.get(v) || 0) + 1);
    let winner = -1;
    let most = 0;
    for (const [idx, c] of counts) if (c > most) [winner, most] = [idx, c];

    if (winner >= 0 && most >= this.agree && vote === winner) {
      this.state = State.LOCKED;
      this.locked = top[0];
      this.misses = 0;
      return { state: this.state, result: this.locked, changed: true };
    }
    this.state = counts.size ? State.SEEING : State.IDLE;
    return { state: this.state, result: null, changed: false };
  }
}
