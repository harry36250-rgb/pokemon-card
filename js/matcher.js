// 卡牌库与向量比对。
//
// embeddings.bin 格式（v2）：头部 20 字节，全部小端 uint32：
//   magic 'PKE2'、行数 N、每段维度 D、段数 P、数据类型（1 = float16，0 = float32）
// 之后 N 行，每行 P×D 个数。第 0 段是整体特征，其余是卡面各区块的特征。
// 行数可以是卡数的整数倍：第 r 行属于第 (r % 卡数) 张卡。build-embeddings 依次写入
// 正放和倒放（180°）两个方向的全库向量，这样卡倒着拿也能认，而每帧仍只算一次模型。
// 横放的卡由找卡模块拉正成竖的，不需要 90° 方向的向量。

const MAGIC = 0x32454b50; // 'PKE2'

function f16ToF32(h) {
  const s = h & 0x8000 ? -1 : 1;
  const e = (h >> 10) & 0x1f;
  const f = h & 0x3ff;
  if (e === 0) return s * 2 ** -14 * (f / 1024);
  if (e === 31) return f ? NaN : s * Infinity;
  return s * 2 ** (e - 15) * (1 + f / 1024);
}

const f32 = new Float32Array(1);
const u32 = new Uint32Array(f32.buffer);
function f32ToF16(v) {
  f32[0] = v;
  const x = u32[0];
  const sign = (x >>> 16) & 0x8000;
  const e = ((x >>> 23) & 0xff) - 127 + 15;
  const m = x & 0x7fffff;
  if (e <= 0) return sign; // 太小，按 0 处理（特征值不会这么小）
  if (e >= 31) return sign | 0x7c00;
  let h = sign | (e << 10) | (m >>> 13);
  if (m & 0x1000) h++; // 四舍五入
  return h;
}

export function parseEmbeddings(buffer) {
  const head = new DataView(buffer, 0, 20);
  if (head.getUint32(0, true) !== MAGIC) throw new Error('embeddings.bin 是旧格式，请用 tools/build-embeddings.html 重新生成');
  const n = head.getUint32(4, true);
  const d = head.getUint32(8, true);
  const parts = head.getUint32(12, true);
  const dtype = head.getUint32(16, true);
  const count = n * d * parts;
  const expected = 20 + count * (dtype === 1 ? 2 : 4);
  if (buffer.byteLength !== expected) {
    throw new Error(`embeddings.bin 大小不对：应为 ${expected} 字节，实际 ${buffer.byteLength}`);
  }
  let vectors;
  if (dtype === 1) {
    const raw = new Uint16Array(buffer, 20, count);
    vectors = new Float32Array(count);
    for (let i = 0; i < count; i++) vectors[i] = f16ToF32(raw[i]);
  } else {
    vectors = new Float32Array(buffer, 20, count);
  }
  return { n, d, parts, vectors };
}

/** @param {Float32Array[]} vectors 每行 parts×d 个数 */
export function packEmbeddings(vectors, d, parts = 1, half = true) {
  const n = vectors.length;
  const count = n * d * parts;
  const buffer = new ArrayBuffer(20 + count * (half ? 2 : 4));
  const head = new DataView(buffer, 0, 20);
  head.setUint32(0, MAGIC, true);
  head.setUint32(4, n, true);
  head.setUint32(8, d, true);
  head.setUint32(12, parts, true);
  head.setUint32(16, half ? 1 : 0, true);
  if (half) {
    const body = new Uint16Array(buffer, 20, count);
    vectors.forEach((v, i) => {
      for (let j = 0; j < d * parts; j++) body[i * d * parts + j] = f32ToF16(v[j]);
    });
  } else {
    const body = new Float32Array(buffer, 20, count);
    vectors.forEach((v, i) => body.set(v, i * d * parts));
  }
  return buffer;
}

export class Matcher {
  /**
   * @param {Array<object>} cards
   * @param {{n:number,d:number,parts?:number,vectors:Float32Array}} emb
   * @param {{globalWeight?:number}} [opts] 整体特征的权重，其余平分给各区块
   */
  constructor(cards, emb, opts = {}) {
    if (!cards.length || emb.n % cards.length !== 0) {
      throw new Error(`cards.json 有 ${cards.length} 张卡，但向量文件有 ${emb.n} 条，请重新生成向量`);
    }
    const parts = emb.parts || 1;
    const { n, d, vectors } = emb;
    this.cards = cards;
    this.views = n / cards.length; // 每张卡有几个方向的向量
    this.parts = parts;
    this.d = d;
    const gw = parts === 1 ? 1 : opts.globalWeight ?? 0.5;
    this.weights = Float32Array.from({ length: parts }, (_, p) => (p === 0 ? gw : (1 - gw) / (parts - 1)));

    // 去中心化：每段减去库内平均向量再归一化。否则少数“万金油”卡会和什么画面都很像（hubness）。
    const w = d * parts;
    const mean = new Float32Array(w);
    for (let i = 0; i < n; i++) for (let j = 0; j < w; j++) mean[j] += vectors[i * w + j] / n;
    this.mean = mean;
    const centered = new Float32Array(n * w);
    for (let i = 0; i < n; i++) centered.set(this._center(vectors.subarray(i * w, (i + 1) * w)), i * w);
    this.rows = n;
    this.vectors = centered;
    this._scores = new Float32Array(cards.length);
  }

  /** 减均值，并把每一段各自归一化 */
  _center(v) {
    const { d, parts } = this;
    const out = new Float32Array(d * parts);
    for (let p = 0; p < parts; p++) {
      const o = p * d;
      let norm = 0;
      for (let j = 0; j < d; j++) {
        out[o + j] = v[o + j] - this.mean[o + j];
        norm += out[o + j] * out[o + j];
      }
      norm = Math.sqrt(norm) || 1;
      for (let j = 0; j < d; j++) out[o + j] /= norm;
    }
    return out;
  }

  /** 返回分数最高的 k 张不同的卡：[{card, index, score}]，每张卡取它各方向里的最高分 */
  topK(query, k = 3) {
    const { d, parts, rows, vectors, weights } = this;
    const w = d * parts;
    if (query.length !== w) throw new Error(`向量维度不符：模型输出 ${query.length}，库里是 ${w}`);
    query = this._center(query);
    const c = this.cards.length;
    const scores = this._scores.fill(-Infinity);
    for (let r = 0; r < rows; r++) {
      const off = r * w;
      let s = 0;
      for (let p = 0; p < parts; p++) {
        const o = p * d;
        let dot = 0;
        for (let j = 0; j < d; j++) dot += query[o + j] * vectors[off + o + j];
        s += weights[p] * dot;
      }
      const i = r % c;
      if (s > scores[i]) scores[i] = s;
    }
    const best = [];
    for (let i = 0; i < c; i++) {
      if (best.length < k || scores[i] > best[best.length - 1].score) {
        best.push({ index: i, score: scores[i] });
        best.sort((a, b) => b.score - a.score);
        if (best.length > k) best.pop();
      }
    }
    return best.map((b) => ({ ...b, card: this.cards[b.index] }));
  }
}

/** 单次结果是否可信：第一名不是拒识样本（卡背），分数够高，并明显领先第二名 */
export function isConfident(top, minScore, minMargin) {
  if (!top.length || top[0].card.reject || top[0].score < minScore) return false;
  return top.length < 2 || top[0].score - top[1].score >= minMargin;
}

/**
 * 同一张图的多个候选区域（找到的四边形、识别框、整张图）各算一次 topK，挑出最终结果：
 * 优先取“可信”的候选里分数最高的；都不可信时取分数最高的（通常会显示认不出）。
 * @param {Array<{top:Array}>} runs
 */
export function pickBest(runs, minScore, minMargin) {
  const good = runs.filter((r) => isConfident(r.top, minScore, minMargin));
  const pool = good.length ? good : runs;
  return pool.reduce((a, b) => (b.top[0].score > a.top[0].score ? b : a));
}
