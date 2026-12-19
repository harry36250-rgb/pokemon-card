// 主线程这一侧的 Worker 封装：init() 加载模型，embed() 返回 Promise<Float32Array>。
import { CONFIG } from './config.js';

export class Embedder {
  constructor() {
    this.worker = new Worker(new URL('./embedder.worker.js', import.meta.url), { type: 'module' });
    this.pending = new Map();
    this.nextId = 1;
    this.onProgress = null;
    this.worker.onmessage = (e) => {
      const msg = e.data;
      if (msg.type === 'progress') {
        if (this.onProgress) this.onProgress(msg);
        return;
      }
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      if (msg.type === 'error') p.reject(new Error(msg.message));
      else p.resolve(msg);
    };
  }

  _call(payload, transfer) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ ...payload, id }, transfer || []);
    });
  }

  init() {
    return this._call({ type: 'init', modelId: CONFIG.MODEL_ID, dtype: CONFIG.MODEL_DTYPE });
  }

  /** @param {ImageData} imageData @returns {Promise<{vec: Float32Array, ms: number}>} */
  embed(imageData) {
    return this._call({ type: 'embed', imageData }, [imageData.data.buffer]);
  }
}
