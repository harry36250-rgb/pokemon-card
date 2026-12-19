// 找卡 Worker（普通 Worker，用 importScripts 加载 OpenCV.js）：
// 在画面里找出 63:88 的四边形（卡牌边框），用透视变换把卡拉正成竖放的标准卡图。
// 横放的卡也会被转成竖的；倒放的卡由卡牌库里的 180° 向量负责认。
/* global cv */
self.importScripts('../vendor/opencv/opencv.js');

const ASPECT = 63 / 88;

// OpenCV.js 的模块对象带有 then 方法，不能直接 await（会一直等自己），这里等运行时初始化回调
const ready = new Promise((resolve) => {
  const check = () => {
    if (self.cv && self.cv.Mat) resolve();
    else if (self.cv) self.cv.onRuntimeInitialized = resolve;
    else setTimeout(check, 50);
  };
  check();
});

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** 四个点排成 左上、右上、右下、左下 */
function order(pts) {
  const sum = pts.map((p) => p[0] + p[1]);
  const diff = pts.map((p) => p[1] - p[0]);
  const at = (arr, fn) => pts[arr.indexOf(fn(...arr))];
  return [at(sum, Math.min), at(diff, Math.min), at(sum, Math.max), at(diff, Math.max)];
}

function sides(q) {
  return [0, 1, 2, 3].map((i) => dist(q[i], q[(i + 1) % 4]));
}

/** 形状检查：对边长度接近、四个角接近直角（允许一定透视） */
function sane(q) {
  const s = sides(q);
  if (Math.min(s[0], s[2]) / Math.max(s[0], s[2]) < 0.7) return false;
  if (Math.min(s[1], s[3]) / Math.max(s[1], s[3]) < 0.7) return false;
  for (let i = 0; i < 4; i++) {
    const p = q[i];
    const a = q[(i + 3) % 4];
    const b = q[(i + 1) % 4];
    const v1 = [a[0] - p[0], a[1] - p[1]];
    const v2 = [b[0] - p[0], b[1] - p[1]];
    const cos = Math.abs(v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(...v1) * Math.hypot(...v2));
    if (cos > 0.35) return false;
  }
  return true;
}

function polyArea(q) {
  let a = 0;
  for (let i = 0; i < 4; i++) a += q[i][0] * q[(i + 1) % 4][1] - q[(i + 1) % 4][0] * q[i][1];
  return Math.abs(a) / 2;
}

/** 在缩小后的灰度图上找卡牌四边形，返回原图坐标，按面积从大到小 */
function findQuads(src, detectSide) {
  const scale = detectSide / Math.max(src.cols, src.rows);
  const small = new cv.Mat();
  cv.resize(src, small, new cv.Size(Math.round(src.cols * scale), Math.round(src.rows * scale)), 0, 0, cv.INTER_AREA);
  const gray = new cv.Mat();
  cv.cvtColor(small, gray, cv.COLOR_RGBA2GRAY);
  cv.GaussianBlur(gray, gray, new cv.Size(5, 5), 0);
  const minArea = 0.04 * gray.rows * gray.cols;

  // 灰度中位数，用来定自适应的边缘门槛
  const hist = new Uint32Array(256);
  for (const v of gray.data) hist[v]++;
  let acc = 0;
  let med = 0;
  for (; med < 256; med++) if ((acc += hist[med]) >= gray.data.length / 2) break;

  // 几组不同的边缘门槛和闭运算，弱边（卡在评级盒、卡套里）也尽量找到
  const passes = [
    [0.66 * med, 1.33 * med, 3],
    [30, 90, 3],
    [60, 160, 3],
    [20, 60, 5],
    [40, 120, 7],
  ];
  const found = [];
  const edges = new cv.Mat();
  for (const [lo, hi, k] of passes) {
    cv.Canny(gray, edges, lo, hi);
    const kernel = cv.Mat.ones(k, k, cv.CV_8U);
    if (k > 3) cv.morphologyEx(edges, edges, cv.MORPH_CLOSE, kernel);
    else cv.dilate(edges, edges, kernel);
    kernel.delete();
    const contours = new cv.MatVector();
    const hierarchy = new cv.Mat();
    cv.findContours(edges, contours, hierarchy, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);
    for (let i = 0; i < contours.size(); i++) {
      const c = contours.get(i);
      if (cv.contourArea(c) < minArea) {
        c.delete();
        continue;
      }
      const hull = new cv.Mat();
      cv.convexHull(c, hull, false, true);
      const approx = new cv.Mat();
      cv.approxPolyDP(hull, approx, 0.02 * cv.arcLength(hull, true), true);
      let pts = null;
      if (approx.rows === 4) {
        const d = approx.data32S;
        pts = [0, 1, 2, 3].map((j) => [d[2 * j], d[2 * j + 1]]);
      } else {
        // 圆角或缺角时用最小外接矩形兜底，但轮廓要基本填满这个矩形
        const rect = cv.minAreaRect(hull);
        if (cv.contourArea(hull) / Math.max(1, rect.size.width * rect.size.height) >= 0.9) {
          pts = cv.RotatedRect.points(rect).map((p) => [p.x, p.y]);
        }
      }
      approx.delete();
      hull.delete();
      c.delete();
      if (!pts) continue;
      const q = order(pts);
      const s = sides(q);
      const w = (s[0] + s[2]) / 2;
      const h = (s[1] + s[3]) / 2;
      const asp = Math.min(w, h) / Math.max(w, h);
      if (Math.abs(asp - ASPECT) > 0.07) continue;
      found.push({ area: polyArea(q), quad: q.map(([x, y]) => [x / scale, y / scale]) });
    }
    contours.delete();
    hierarchy.delete();
  }
  edges.delete();
  gray.delete();
  small.delete();

  // 去重（不同门槛会找到同一个框），只保留形状合理的
  found.sort((a, b) => b.area - a.area);
  const tol = 0.03 * Math.max(src.cols, src.rows);
  const out = [];
  for (const f of found) {
    if (!sane(f.quad)) continue;
    if (out.every((o) => o.quad.some((p, i) => dist(p, f.quad[i]) > tol))) out.push(f);
  }
  return out.map((o) => o.quad);
}

/** 把四边形拉正成 W×H 的竖放卡图；横放的四边形先转 90° */
function warp(src, quad, W, H) {
  let q = quad;
  const s = sides(q);
  if (s[0] + s[2] > s[1] + s[3]) q = [q[1], q[2], q[3], q[0]];
  const from = cv.matFromArray(4, 1, cv.CV_32FC2, q.flat());
  const to = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, W, 0, W, H, 0, H]);
  const M = cv.getPerspectiveTransform(from, to);
  const dst = new cv.Mat();
  cv.warpPerspective(src, dst, M, new cv.Size(W, H), cv.INTER_LINEAR, cv.BORDER_REPLICATE);
  const img = new ImageData(new Uint8ClampedArray(dst.data), W, H);
  [from, to, M, dst].forEach((m) => m.delete());
  return img;
}

self.onmessage = async (e) => {
  const { id, type } = e.data;
  try {
    await ready;
    if (type === 'init') {
      self.postMessage({ id, type: 'ready' });
      return;
    }
    // detect：frame 是整帧 ImageData；extra 是额外要拉正的框（例如识别框），也一起返回
    const { frame, detectSide, warpSize, maxQuads, extra = [] } = e.data;
    const t0 = performance.now();
    const src = cv.matFromImageData(frame);
    const quads = findQuads(src, detectSide).slice(0, maxQuads);
    const [W, H] = warpSize;
    const items = [
      ...quads.map((quad) => ({ kind: 'detected', quad })),
      ...extra.map((quad) => ({ kind: 'guide', quad })),
    ].map((it) => ({ ...it, image: warp(src, it.quad, W, H) }));
    src.delete();
    self.postMessage(
      { id, type: 'result', items, ms: performance.now() - t0 },
      items.map((it) => it.image.data.buffer),
    );
  } catch (err) {
    self.postMessage({ id, type: 'error', message: String((err && err.message) || err) });
  }
};
