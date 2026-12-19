// 把任意来源的卡牌图（视频帧裁剪区、卡图文件）等比缩放后居中贴到正方形画布。
// 网页识别和开发期预计算向量都用这一个函数，保证两边输入一致。
import { CONFIG } from './config.js';

function makeCanvas(size) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(size, size);
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

/**
 * @param {CanvasImageSource} source 视频、图片、ImageBitmap 或 canvas
 * @param {{x:number,y:number,w:number,h:number}} [rect] 只取源图中的这个区域，默认整张
 * @returns {ImageData} INPUT_SIZE × INPUT_SIZE 的 RGBA 像素
 */
export function toSquareImageData(source, rect) {
  const size = CONFIG.INPUT_SIZE;
  const sw = source.videoWidth || source.naturalWidth || source.width;
  const sh = source.videoHeight || source.naturalHeight || source.height;
  const r = rect || { x: 0, y: 0, w: sw, h: sh };

  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const [pr, pg, pb] = CONFIG.PAD_COLOR;
  ctx.fillStyle = `rgb(${pr},${pg},${pb})`;
  ctx.fillRect(0, 0, size, size);

  const scale = Math.min(size / r.w, size / r.h);
  const dw = Math.round(r.w * scale);
  const dh = Math.round(r.h * scale);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, r.x, r.y, r.w, r.h, (size - dw) / 2, (size - dh) / 2, dw, dh);
  return ctx.getImageData(0, 0, size, size);
}

/** 把图片旋转 deg 度（0/90/180/270），返回 canvas；开发期建库生成多方向向量时用 */
export function rotated(source, deg) {
  const sw = source.naturalWidth || source.width;
  const sh = source.naturalHeight || source.height;
  const side = deg % 180 === 0;
  const w = side ? sw : sh;
  const h = side ? sh : sw;
  const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
  const ctx = canvas.getContext('2d');
  ctx.translate(w / 2, h / 2);
  ctx.rotate((deg * Math.PI) / 180);
  ctx.drawImage(source, -sw / 2, -sh / 2);
  return canvas;
}
