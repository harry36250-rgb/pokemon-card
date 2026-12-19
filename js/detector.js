// 主线程这一侧的找卡 Worker 封装。OpenCV.js 约 10 MB，在模型加载完后再后台加载；
// 加载完成前 ready 为 false，识别会退回到“只看识别框”的方式。
import { CONFIG } from './config.js';

export class Detector {
  constructor() {
    this.worker = new Worker(new URL('./detector.worker.js', import.meta.url));
    this.pending = new Map();
    this.nextId = 1;
    this.ready = false;
    this.worker.onmessage = (e) => {
      const msg = e.data;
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

  async init() {
    await this._call({ type: 'init' });
    this.ready = true;
  }

  /**
   * @param {ImageData} frame 整帧画面
   * @param {{maxQuads?:number, extra?:Array<Array<[number,number]>>}} [opts] extra：额外要拉正的四边形（帧坐标）
   * @returns {Promise<{items:Array<{kind:'detected'|'guide', quad:number[][], image:ImageData}>, ms:number}>}
   */
  detect(frame, { maxQuads = CONFIG.PHOTO_MAX_QUADS, extra = [] } = {}) {
    return this._call(
      { type: 'detect', frame, extra, maxQuads, detectSide: CONFIG.DETECT_SIDE, warpSize: CONFIG.WARP_SIZE },
      [frame.data.buffer],
    );
  }
}
