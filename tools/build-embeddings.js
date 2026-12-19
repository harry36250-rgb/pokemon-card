// 开发工具：在浏览器里为卡牌库预计算向量。
// 与网页识别共用 Embedder 和 toSquareImageData，保证库向量和摄像头向量处在同一空间。
import { CONFIG } from '../js/config.js';
import { Embedder } from '../js/embedder.js';
import { toSquareImageData, rotated } from '../js/preprocess.js';
import { packEmbeddings, parseEmbeddings, Matcher } from '../js/matcher.js';

const logEl = document.getElementById('log');
const log = (s) => (logEl.textContent += '\n' + s);

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图片加载失败：' + src));
    img.src = src;
  });
}

async function run() {
  logEl.textContent = '加载 cards.json…';
  const { cards } = await (await fetch('../' + CONFIG.DATA.cards)).json();
  log(`共 ${cards.length} 张卡`);

  const embedder = new Embedder();
  log('加载模型…');
  await embedder.init();

  // 两个方向：先写全库正放，再写全库倒放（180°），matcher 按 行号 % 卡数 对应到卡
  const ANGLES = [0, 180];
  const byAngle = ANGLES.map(() => []);
  const t0 = performance.now();
  for (const [i, card] of cards.entries()) {
    const img = await loadImage('../' + card.image);
    for (const [a, deg] of ANGLES.entries()) {
      const { vec } = await embedder.embed(toSquareImageData(deg ? rotated(img, deg) : img));
      byAngle[a].push(vec);
    }
    log(`${i + 1}/${cards.length} ${card.id} ${card.name}`);
  }
  const vectors = byAngle.flat();
  const parts = 1 + CONFIG.REGION_ROWS * CONFIG.REGION_COLS;
  const d = vectors[0].length / parts;
  log(`完成，${ANGLES.length} 个方向，${parts} 段 × ${d} 维，耗时 ${((performance.now() - t0) / 1000).toFixed(1)} 秒`);

  // 自检：每张卡自己检索自己应该排第一；同时给出与最相似的另一张卡的分数，帮助设置门槛
  const buf = packEmbeddings(vectors, d, parts);
  const matcher = new Matcher(cards, parseEmbeddings(buf.slice(0)), { globalWeight: CONFIG.SCORE_GLOBAL_WEIGHT });
  let closest = 0;
  for (const [i, v] of byAngle[0].entries()) {
    const top = matcher.topK(v, 2);
    if (top[0].index !== i) log(`⚠ ${cards[i].id} 自检失败，排第一的是 ${top[0].card.id}`);
    closest = Math.max(closest, top[1] ? top[1].score : 0);
  }
  log(`自检：不同卡之间最高相似度 ${closest.toFixed(3)}（去中心化后；仅供参考，门槛以摄像头实测为准）`);

  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([buf], { type: 'application/octet-stream' }));
  a.download = 'embeddings.bin';
  a.click();
  window.__embeddings = buf; // 供自动化脚本读取
  log('已下载 embeddings.bin，请放到 data/ 目录');
}

document.getElementById('run').addEventListener('click', () => run().catch((e) => log('出错：' + e.message)));
