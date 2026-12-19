// 卡牌库与向量比对。
// embeddings.bin 格式：头部 8 字节（uint32 卡数 N、uint32 维度 D，小端），之后 N×D 个 float32，
// 行数可以是卡数的整数倍：第 r 行属于第 (r % 卡数) 张卡。build-embeddings 依次写入
// 0°、90°、180°、270° 四个方向的全库向量，这样卡牌转了方向也能认，而每帧仍只算一次模型。

export function parseEmbeddings(buffer) {
  const head = new DataView(buffer, 0, 8);
  const n = head.getUint32(0, true);
  const d = head.getUint32(4, true);
  const expected = 8 + n * d * 4;
  if (buffer.byteLength !== expected) {
    throw new Error(`embeddings.bin 大小不对：应为 ${expected} 字节，实际 ${buffer.byteLength}`);
  }
  return { n, d, vectors: new Float32Array(buffer, 8, n * d) };
}

export function packEmbeddings(vectors, d) {
  const n = vectors.length;
  const buffer = new ArrayBuffer(8 + n * d * 4);
  const head = new DataView(buffer, 0, 8);
  head.setUint32(0, n, true);
  head.setUint32(4, d, true);
  const body = new Float32Array(buffer, 8, n * d);
  vectors.forEach((v, i) => body.set(v, i * d));
  return buffer;
}

export class Matcher {
  /** @param {Array<object>} cards @param {{n:number,d:number,vectors:Float32Array}} emb */
  constructor(cards, emb) {
    if (!cards.length || emb.n % cards.length !== 0) {
      throw new Error(`cards.json 有 ${cards.length} 张卡，但向量文件有 ${emb.n} 条，请重新生成向量`);
    }
    this.cards = cards;
    this.views = emb.n / cards.length; // 每张卡有几个方向的向量
    // 去中心化：减去库内平均向量再归一化。否则少数“万金油”卡会和什么画面都很像（hubness），
    // 实测摄像头画面总是被同一两张卡抢走第一名。
    const { n, d, vectors } = emb;
    const mean = new Float32Array(d);
    for (let i = 0; i < n; i++) for (let j = 0; j < d; j++) mean[j] += vectors[i * d + j] / n;
    this.mean = mean;
    const centered = new Float32Array(n * d);
    for (let i = 0; i < n; i++) centered.set(this._center(vectors.subarray(i * d, (i + 1) * d)), i * d);
    this.emb = { n, d, vectors: centered };
    this._scores = new Float32Array(cards.length);
  }

  _center(v) {
    const out = new Float32Array(v.length);
    let norm = 0;
    for (let j = 0; j < v.length; j++) {
      out[j] = v[j] - this.mean[j];
      norm += out[j] * out[j];
    }
    norm = Math.sqrt(norm) || 1;
    for (let j = 0; j < v.length; j++) out[j] /= norm;
    return out;
  }

  /** 返回分数最高的 k 张不同的卡：[{card, index, score}]，每张卡取它各方向里的最高分 */
  topK(query, k = 3) {
    const { n, d, vectors } = this.emb;
    if (query.length !== d) throw new Error(`向量维度不符：模型输出 ${query.length}，库里是 ${d}`);
    query = this._center(query);
    const c = this.cards.length;
    const scores = this._scores.fill(-Infinity);
    for (let r = 0; r < n; r++) {
      let s = 0;
      const off = r * d;
      for (let j = 0; j < d; j++) s += query[j] * vectors[off + j];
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
