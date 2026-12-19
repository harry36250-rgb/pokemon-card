// 识别 Worker：在后台线程加载本地模型，把图片变成一个归一化的特征向量。
// 所有文件都从本站加载：模型在 models/，运行库在 vendor/，不访问 Hugging Face 或 CDN。
import { AutoProcessor, AutoModel, env, RawImage } from '../vendor/transformers/transformers.min.js';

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

function normalize(vec) {
  let n = 0;
  for (let i = 0; i < vec.length; i++) n += vec[i] * vec[i];
  n = Math.sqrt(n) || 1;
  const out = new Float32Array(vec.length);
  for (let i = 0; i < vec.length; i++) out[i] = vec[i] / n;
  return out;
}

// 不同模型输出不同：优先用 pooler_output / image_embeds，否则取 [CLS] token（第 0 个）
async function embed(imageData) {
  const image = new RawImage(imageData.data, imageData.width, imageData.height, 4).rgb();
  const { pixel_values } = await processor(image);
  const out = await model({ pixel_values });
  const t = out.pooler_output ?? out.image_embeds ?? out.last_hidden_state;
  const dims = t.dims;
  const vec = t.data.subarray(0, dims[dims.length - 1]);
  return normalize(vec);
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
