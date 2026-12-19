// 逻辑模块单元测试：node --test test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Stabilizer, State } from '../js/stabilizer.js';
import { Matcher, packEmbeddings, parseEmbeddings } from '../js/matcher.js';
import { Deck } from '../js/deck.js';

const opts = { window: 4, agree: 3, minScore: 0.55, minMargin: 0.03, release: 3 };
const card = (i) => ({ id: `C${i}` });
const hit = (i, s = 0.8, s2 = 0.5) => [{ index: i, score: s, card: card(i) }, { index: i + 100, score: s2, card: card(i + 100) }];
const blur = () => [{ index: 9, score: 0.3, card: card(9) }];

test('连续 3 帧同一张卡才确认，且只提醒一次', () => {
  const st = new Stabilizer(opts);
  assert.equal(st.push(hit(1)).changed, false);
  assert.equal(st.push(hit(1)).state, State.SEEING);
  const r = st.push(hit(1));
  assert.equal(r.changed, true);
  assert.equal(r.result.index, 1);
  for (let i = 0; i < 10; i++) assert.equal(st.push(hit(1)).changed, false); // 停留不重复提醒
});

test('翻卡中途的模糊帧和别的卡不会被确认', () => {
  const st = new Stabilizer(opts);
  const seq = [hit(1), blur(), hit(2), blur(), hit(3), blur()];
  assert.ok(seq.every((t) => !st.push(t).changed));
});

test('最像卡背（拒识样本）时不确认', () => {
  const st = new Stabilizer(opts);
  const back = [{ index: 7, score: 0.9, card: { id: 'card-back', reject: true } }, { index: 1, score: 0.3, card: card(1) }];
  for (let i = 0; i < 5; i++) assert.equal(st.push(back).changed, false);
});

test('第一名与第二名太接近时不确认', () => {
  const st = new Stabilizer(opts);
  for (let i = 0; i < 5; i++) assert.equal(st.push(hit(1, 0.8, 0.79)).changed, false);
});

test('移开卡牌后解锁，下一张（包括同一张再出现）可再次确认', () => {
  const st = new Stabilizer(opts);
  [1, 1, 1].forEach((i) => st.push(hit(i)));
  assert.equal(st.state, State.LOCKED);
  st.push(blur()); st.push(blur());
  assert.equal(st.state, State.LOCKED); // 偶尔一两帧模糊不解锁
  st.push(blur());
  assert.equal(st.state, State.IDLE);
  st.push(hit(1)); st.push(hit(1));
  assert.equal(st.push(hit(1)).changed, true);
});

test('向量文件打包解析与 topK', () => {
  const v = [[1, 0, 0], [0, 1, 0], [0.6, 0.8, 0]].map((a) => Float32Array.from(a));
  const emb = parseEmbeddings(packEmbeddings(v, 3));
  assert.equal(emb.n, 3);
  const m = new Matcher([card(0), card(1), card(2)], emb);
  for (let i = 0; i < 3; i++) assert.equal(m.topK(v[i], 1)[0].index, i); // 每张卡都能检索到自己
  assert.throws(() => new Matcher([card(0), card(1)], emb)); // 3 行不是 2 张卡的整数倍
});

test('卡组：需要 / 已集齐 / 不需要，收下、撤销、重置、刷新后保留进度', () => {
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  const preset = { name: 'x', cards: [{ id: 'C1', need: 2, have: 1 }, { id: 'C2', need: 1, have: 1 }] };
  const d = new Deck(preset, storage);
  assert.equal(d.check('C1').status, 'need');
  assert.equal(d.check('C2').status, 'complete');
  assert.equal(d.check('C3').status, 'skip');
  d.collect('C1');
  assert.equal(d.check('C1').status, 'complete');
  assert.deepEqual(new Deck(preset, storage).check('C1'), { status: 'complete', need: 2, have: 2 }); // 刷新后还在
  d.undo();
  assert.equal(d.check('C1').status, 'need');
  d.collect('C1');
  d.reset();
  assert.equal(d.check('C1').have, 1);
  assert.deepEqual([d.summary().have, d.summary().need], [2, 3]);
});

test('分块特征：一块被反光盖住时，靠其余区块仍能认对', async () => {
  const { pickBest, isConfident } = await import('../js/matcher.js');
  const D = 8;
  const parts = 3;
  const rnd = (seed) => Float32Array.from({ length: D * parts }, (_, i) => Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453 % 1);
  const lib = [rnd(1), rnd(2), rnd(3), rnd(4)];
  const m = new Matcher([card(0), card(1), card(2), card(3)], parseEmbeddings(packEmbeddings(lib, D, parts)), { globalWeight: 0.4 });
  assert.equal(m.parts, 3);
  // 第 2 张卡的查询：最后一块换成第 0 张卡的内容（模拟这一块被反光遮住）
  const q = Float32Array.from(lib[2]);
  q.set(lib[0].subarray(2 * D, 3 * D), 2 * D);
  const top = m.topK(q, 2);
  assert.equal(top[0].index, 2);
  // pickBest：优先取可信的候选，其次取分数最高的
  const confident = { top: [{ score: 0.6, card: card(1) }, { score: 0.3, card: card(2) }], source: 'a' };
  const higherButBack = { top: [{ score: 0.9, card: { id: 'card-back', reject: true } }, { score: 0.1, card: card(2) }], source: 'b' };
  assert.equal(isConfident(higherButBack.top, 0.4, 0.05), false);
  assert.equal(pickBest([higherButBack, confident], 0.4, 0.05).source, 'a');
  assert.equal(pickBest([higherButBack], 0.4, 0.05).source, 'b');
});

test('向量文件 float16 存储误差很小', () => {
  const v = [Float32Array.from([0.123456, -3.5, 12.25, 0.001])];
  const back = parseEmbeddings(packEmbeddings(v, 4)).vectors;
  v[0].forEach((x, i) => assert.ok(Math.abs(back[i] - x) <= Math.abs(x) * 1e-3 + 1e-4, `${x} → ${back[i]}`));
});
