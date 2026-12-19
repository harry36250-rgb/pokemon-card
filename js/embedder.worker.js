// 识别 Worker：在后台线程加载本地模型，把图片变成特征向量（整体特征 + 分块特征）。
// 所有文件都从本站加载：模型在 models/，运行库在 vendor/，不访问 Hugging Face 或 CDN。
import { AutoProcessor, AutoModel, env, RawImage } from '../vendor/transformers/transformers.min.js';
import { CONFIG } from './config.js';

const base = new URL('../', import.meta.url).href;

env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = base + 'models/';
env.backends.onnx.wasm.wasmPaths = {
  mjs: base + 'vendor/ort/ort-wasm-simd-threaded.mjs',
  wasm: base + 'vendor/ort/ort-wasm-simd-threaded.wasm',
};

let processor = null;
let model = null;


// 卡面区域在模型 16×16 特征网格里的位置。
// 预处理把卡按 63:88 竖着贴满 INPUT_SIZE 正方形的高度，模型处理器再缩放到 256、居中裁 224，
// 这里按同样的几何算出卡面覆盖哪些格子，再切成 REGION_ROWS × REGION_COLS 块。
function regionGrid() {
  const S = CONFIG.INPUT_SIZE;
  const grid = 16;
  const cell = 224 / grid;
  const sc = 256 / S;
  const cw = S * CONFIG.CARD_ASPECT * sc;
  const ch = S * sc;
  const x0 = 128 - cw / 2 - 16;
  const y0 = 128 - ch / 2 - 16;
  const inside = (i, lo, len) => i * cell + cell / 2 >= lo && i * cell + cell / 2 <= lo + len;
  const cols = [...Array(grid).keys()].filter((i) => inside(i, x0, cw));
  const rows = [...Array(grid).keys()].filter((i) => inside(i, y0, ch));
  const edges = (a, b, k) => [...Array(k + 1).keys()].map((i) => Math.round(a + ((b - a) * i) / k));
  return {
    grid,
    rowEdges: edges(rows[0], rows[rows.length - 1] + 1, CONFIG.REGION_ROWS),
    colEdges: edges(cols[0], cols[cols.length - 1] + 1, CONFIG.REGION_COLS),
  };
}
const REG = regionGrid();

// 特征 = [整体特征（CLS）, 各区块的平均特征 …]，每段 D 维，不归一化（比对时再按段处理）。
// 分块的作用：反光、手指只遮住一两块时，其余区块仍然能对上。
async function embed(imageData) {
  const image = new RawImage(imageData.data, imageData.width, imageData.height, 4).rgb();
  const { pixel_values } = await processor(image);
  const out = await model({ pixel_values });
  const t = out.last_hidden_state;
  const [, tokens, D] = t.dims;
  const data = t.data;
  const { grid, rowEdges, colEdges } = REG;
  if (tokens !== grid * grid + 1) throw new Error(`模型输出 ${tokens} 个 token，和预期的 ${grid * grid + 1} 不符`);
  const parts = 1 + CONFIG.REGION_ROWS * CONFIG.REGION_COLS;
  const vec = new Float32Array(parts * D);
  vec.set(data.subarray(0, D), 0);
  let p = 1;
  for (let ri = 0; ri < CONFIG.REGION_ROWS; ri++) {
    for (let ci = 0; ci < CONFIG.REGION_COLS; ci++, p++) {
      const off = p * D;
      let count = 0;
      for (let r = rowEdges[ri]; r < rowEdges[ri + 1]; r++) {
        for (let c = colEdges[ci]; c < colEdges[ci + 1]; c++) {
          const base = (1 + r * grid + c) * D;
          for (let j = 0; j < D; j++) vec[off + j] += data[base + j];
          count++;
        }
      }
      for (let j = 0; j < D; j++) vec[off + j] /= count;
    }
  }
  return vec;
}

self.onmessage = async (e) => {
  const { type, id } = e.data;
  try {
    if (type === 'init') {
      const { modelId, dtype } = e.data;
      // 直接加载处理器和模型（不用 pipeline()，它在纯本地模式下会漏加载 preprocessor_config.json）
      processor = await AutoProcessor.from_pretrained(modelId);
      model = await AutoModel.from_pretrained(modelId, {
        dtype,
        device: 'wasm',
        progress_callback: (p) => {
          if (p.status === 'progress') self.postMessage({ type: 'progress', file: p.file, progress: p.progress });
        },
      });
      self.postMessage({ type: 'ready', id });
    } else if (type === 'embed') {
      const t0 = performance.now();
      const vec = await embed(e.data.imageData);
      self.postMessage({ type: 'embedding', id, vec, ms: performance.now() - t0 }, [vec.buffer]);
    }
  } catch (err) {
    self.postMessage({ type: 'error', id, message: String(err && err.message || err) });
  }
};
