// 开场 3D 精灵球（金属质感）。源码：tools/ball3d.src.js，打包后：js/ball3d.js
// 打包：npx esbuild tools/ball3d.src.js --bundle --minify --format=esm --outfile=js/ball3d.js
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

// 配色：默认红银（上半深红金属、下半银色金属，腰带和按钮细金边）；gold 为之前的全金版本
const THEMES = {
  redsilver: {
    top: { color: 0x7a0a10, metalness: 0.85, roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.3, envMapIntensity: 0.5 },
    bottom: { color: 0xc9cdd3, metalness: 1, roughness: 0.22, clearcoat: 0.4, clearcoatRoughness: 0.15, envMapIntensity: 0.8 },
    trim: 0xe2bf6e,
    dome: 0xeef0f3,
    glow: [255, 238, 214],
    key: 0xfff0e0,
  },
  gold: {
    top: { color: 0xd4ab55, metalness: 1, roughness: 0.24, clearcoat: 0.4, clearcoatRoughness: 0.2 },
    bottom: { color: 0x0c0b09, metalness: 0.85, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.08 },
    trim: 0xf1d488,
    dome: 0xf3dca0,
    glow: [255, 226, 160],
    key: 0xffd59a,
  },
};

/** 一张从中心向外变透明的圆形光斑贴图，用作球里透出来的光 */
function glowTexture([r, g, b]) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d');
  const grad = x.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.18, `rgba(${r},${g},${b},.9)`);
  grad.addColorStop(0.5, `rgba(${r},${g},${b},.25)`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  x.fillStyle = grad;
  x.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 光束贴图：底部最亮、往上渐暗，左右边缘柔和 */
function rayTexture() {
  const W = 64;
  const H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d');
  const img = x.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    const along = Math.pow(1 - y / H, 1.6) * Math.min(1, (y / H) * 30 + 0.2);
    for (let i = 0; i < W; i++) {
      const d = (i / (W - 1) - 0.5) / 0.2;
      const a = along * Math.exp(-d * d);
      const k = (y * W + i) * 4;
      img.data[k] = 255;
      img.data[k + 1] = 244;
      img.data[k + 2] = 226;
      img.data[k + 3] = Math.round(255 * a);
    }
  }
  x.putImageData(img, 0, 0);
  // 贴图第 0 行在上方：翻转，让亮的一端在锚点（下方）
  const t = new THREE.CanvasTexture(c);
  t.flipY = false;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * 拉丝金属纹路：沿着球的经线方向（贴图横向）拉长的细纹，用作粗糙度和凹凸贴图。
 * 每行亮度随机，横向只轻微变化，看起来就像绕着球一圈圈打磨出来的。
 */
function brushedTexture() {
  const W = 1024;
  const H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d');
  const img = x.createImageData(W, H);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let y = 0; y < H; y++) {
    const row = 215 + (rnd() - 0.5) * 34;
    let v = row;
    for (let i = 0; i < W; i++) {
      v += (row - v) * 0.02 + (rnd() - 0.5) * 3;
      const g = Math.max(0, Math.min(255, v + (rnd() - 0.5) * 8));
      const k = (y * W + i) * 4;
      img.data[k] = img.data[k + 1] = img.data[k + 2] = g;
      img.data[k + 3] = 255;
    }
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/**
 * 在 canvas 上画一个会转的金属精灵球。返回 { open(onFlash): Promise, dispose() }。
 * open()：转回正面、按钮亮起 → 上半球从后面掀开，球里透出光 → 镜头从上方探进球里，光铺满画面。
 */
export function createBall(canvas, { theme = 'redsilver' } = {}) {
  const T = THEMES[theme] || THEMES.redsilver;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.035).texture;
  scene.environmentIntensity = 0.9;

  const camera = new THREE.PerspectiveCamera(27, 1, 0.01, 100);
  const look = new THREE.Vector3(0, 0.12, 0); // 镜头略往上看，球在画面里偏下，给标题留位置

  // 灯光：顶部主光 + 侧后轮廓光 + 弱补光
  const key = new THREE.SpotLight(T.key, theme === 'gold' ? 26 : 18, 30, Math.PI / 5, 0.6, 1.2);
  key.position.set(2.2, 4, 3.5);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xfff1dc, 2.2);
  rim.position.set(-4, 1.5, -2);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0x8899aa, 0.35);
  fill.position.set(-2, -3, 3);
  scene.add(fill);

  const brushed = brushedTexture();
  brushed.anisotropy = renderer.capabilities.getMaxAnisotropy();
  // 纹路只轻轻影响粗糙度和凹凸：正面看几乎看不出，高光扫过时才若隐若现
  const grain = { roughnessMap: brushed, bumpMap: brushed, bumpScale: 0.06 };
  const topMat = new THREE.MeshPhysicalMaterial({ ...T.top, ...grain });
  const bottomMat = new THREE.MeshPhysicalMaterial({ ...T.bottom, ...grain });
  const trim = new THREE.MeshPhysicalMaterial({ color: T.trim, metalness: 1, roughness: 0.14, clearcoat: 1 });
  const band = new THREE.MeshPhysicalMaterial({ color: 0x060606, metalness: 0.6, roughness: 0.35 });
  // 球壳内壁：深色，打开后被里面的光照亮
  const inner = new THREE.MeshStandardMaterial({ color: 0x1b1b1d, metalness: 0.8, roughness: 0.42, side: THREE.BackSide, envMapIntensity: 0.35 });

  const ball = new THREE.Group();
  ball.rotation.set(0.18, 0, 0.12);
  scene.add(ball);

  const GAP = 0.045;
  const topGeo = new THREE.SphereGeometry(1, 128, 64, 0, Math.PI * 2, 0, Math.PI / 2 - GAP);
  const botGeo = new THREE.SphereGeometry(1, 128, 64, 0, Math.PI * 2, Math.PI / 2 + GAP, Math.PI / 2 - GAP);
  const rimY = Math.cos(Math.PI / 2 - GAP);

  // 上半球挂在后面的“铰链”上，打开时绕铰链掀起
  const hinge = new THREE.Group();
  hinge.position.set(0, rimY, -1);
  ball.add(hinge);
  const top = new THREE.Group();
  top.position.set(0, -rimY, 1);
  hinge.add(top);
  top.add(new THREE.Mesh(topGeo, topMat), new THREE.Mesh(topGeo, inner));
  const topRim = new THREE.Mesh(new THREE.TorusGeometry(0.999, 0.01, 16, 160), trim);
  topRim.rotation.x = Math.PI / 2;
  topRim.position.y = rimY;
  top.add(topRim);

  ball.add(new THREE.Mesh(botGeo, bottomMat), new THREE.Mesh(botGeo, inner));
  const botRim = topRim.clone();
  botRim.position.y = -rimY;
  ball.add(botRim);
  ball.add(new THREE.Mesh(new THREE.CylinderGeometry(0.985, 0.985, 0.085, 160, 1, true), band));

  // 球里的光：一个朝向镜头的光斑 + 点光源（照亮内壁）
  const glowMat = new THREE.SpriteMaterial({ map: glowTexture(T.glow), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const glow = new THREE.Sprite(glowMat);
  glow.scale.setScalar(0.4);
  glow.position.y = 0.02; // 光从球口透出来，掀盖后才看得见
  ball.add(glow);
  // 打开时从球口迸出的光束：长短、粗细、亮度、角度都随机，像强光四散，而不是一个圆
  const rayTex = rayTexture();
  const rays = [];
  let rs = 11;
  const rr = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 34; i++) {
    const m = new THREE.SpriteMaterial({ map: rayTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const sp = new THREE.Sprite(m);
    sp.center.set(0.5, 0); // 以底部为锚点，旋转和伸长都从球口出发
    sp.position.set(0, 0.04, 0);
    // 角度多数朝上方扇形散开，少数斜向两侧
    const spread = rr() < 0.75 ? (rr() - 0.5) * 2.4 : (rr() < 0.5 ? -1 : 1) * (1.2 + rr() * 0.9);
    rays.push({ sp, m, angle: spread, len: 1.2 + Math.pow(rr(), 1.7) * 4.5, w: 0.04 + Math.pow(rr(), 2) * 0.26, bright: 0.35 + rr() * 0.65, delay: rr() * 0.25, wob: rr() * 6.28 });
    ball.add(sp);
  }
  // 飞散的光点
  const N = 140;
  const sparkPos = new Float32Array(N * 3);
  const sparkVel = [];
  for (let i = 0; i < N; i++) {
    const a = (rr() - 0.5) * 2.6;
    const sp = 0.8 + rr() * 2.4;
    const ph = rr() * Math.PI * 2;
    sparkVel.push([Math.sin(a) * Math.cos(ph) * sp, Math.cos(a) * sp * (0.6 + rr() * 0.6), Math.sin(a) * Math.sin(ph) * sp, rr() * 0.3]);
  }
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  const sparkMat = new THREE.PointsMaterial({ map: glowTexture(T.glow), size: 0.07, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  ball.add(sparks);

  const coreLight = new THREE.PointLight(0xfff4e6, 0, 3, 2);
  coreLight.position.y = -0.3;
  ball.add(coreLight);

  // 正面按钮：黑色底座 + 金圈 + 圆顶
  const btn = new THREE.Group();
  btn.position.z = 0.93;
  ball.add(btn);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.16, 96), band);
  base.rotation.x = Math.PI / 2;
  btn.add(base);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.03, 24, 96), trim);
  ring.position.z = 0.085;
  btn.add(ring);
  const domeMat = new THREE.MeshPhysicalMaterial({ color: T.dome, metalness: 0.9, roughness: 0.12, clearcoat: 1, emissive: 0x000000 });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.17, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
  dome.rotation.x = Math.PI / 2;
  dome.scale.set(1, 0.45, 1);
  dome.position.z = 0.08;
  btn.add(dome);

  let spin = true;
  const t0 = performance.now();
  let raf = 0;
  let opening = null;
  const home = new THREE.Vector3();
  function resize() {
    const w = canvas.clientWidth || innerWidth;
    const h = canvas.clientHeight || innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // 球的直径：横屏约占画面高度的 46%，竖屏约占宽度的 62%
    const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const z = Math.max(1 / (0.46 * tanV), 1 / (0.62 * tanV * camera.aspect));
    home.set(0, 0.25, z);
    if (!opening) {
      camera.position.copy(home);
      camera.lookAt(look);
    }
    camera.updateProjectionMatrix();
  }
  resize();
  addEventListener('resize', resize);

  const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const clamp = (x) => Math.max(0, Math.min(1, x));
  function frame(now) {
    const t = (now - t0) / 1000;
    if (spin) {
      ball.rotation.y = t * 0.55;
      ball.position.y = Math.sin(t * 1.3) * 0.04;
      key.position.x = 2.2 + Math.sin(t * 0.7) * 0.8; // 高光缓慢移动，金属反光更真实
    }
    if (opening) opening(now);
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);

  // 打开动画是一条按时间算的连续曲线：同一时刻的样子只由 s（秒）决定，各段相互重叠，没有停顿
  const DUR = 1.9;
  const easeOut = (x) => 1 - Math.pow(1 - x, 3);
  const easeIn = (x) => x * x * x;
  const seg = (s, a, b) => clamp((s - a) / (b - a));
  let from = null;
  const camMid = new THREE.Vector3(0, 1.7, 1.6); // 镜头先抬高越过球口
  const camEnd = new THREE.Vector3(0, 1.0, 0.3); // 再俯冲到球口正上方，光束从镜头两侧掠过
  const camTmp = new THREE.Vector3();
  const lookEnd = new THREE.Vector3(0, -0.35, 0);
  const lookNow = new THREE.Vector3();
  function pose(s, dive = true) {
    // 0–0.55s：转回正面、轻轻上浮，按钮亮起
    const a = ease(seg(s, 0, 0.55));
    ball.rotation.y = from.rot + (from.target - from.rot) * a;
    ball.position.y = from.y * (1 - a) + 0.05 * a;
    domeMat.emissive.setRGB(0.85 * a, 0.82 * a, 0.78 * a);
    // 0.35–1.2s：上半球绕后面的铰链掀开（先快后慢）
    const b = easeOut(seg(s, 0.35, 1.2));
    hinge.rotation.x = -1.7 * b;
    // 0.55–1.4s：球里的白光慢慢亮起
    const g = ease(seg(s, 0.55, 1.4));
    // 0.95–1.9s：镜头加速探进球里，光斑跟着放大铺满画面
    const c = dive ? seg(s, 0.95, DUR) : 0;
    const ci = ease(c);
    coreLight.intensity = 9 * g * (1 - 0.5 * c);
    // 二次贝塞尔曲线：起点 → 高处 → 球里，转弯平滑
    camTmp.lerpVectors(from.cam, camMid, ci);
    camera.position.lerpVectors(from.cam, camMid, ci).lerp(camTmp.lerpVectors(camMid, camEnd, ci), ci);
    lookNow.lerpVectors(look, lookEnd, ci);
    camera.lookAt(lookNow);
    glowMat.opacity = 0.8 * g * (1 - 0.4 * c);
    glow.scale.setScalar(0.3 + 0.5 * g + 0.6 * easeIn(c));
    // 光束：0.6s 起陆续迸出，1.0–1.4s 最亮，随后随镜头冲进去变得更长更亮
    for (const r of rays) {
      const k = easeOut(seg(s, 0.6 + r.delay, 1.15 + r.delay));
      const pulse = 0.85 + 0.15 * Math.sin(s * 9 + r.wob);
      r.m.opacity = r.bright * k * pulse * (1 - 0.35 * c);
      r.m.rotation = r.angle + Math.sin(s * 1.5 + r.wob) * 0.03;
      r.sp.scale.set(r.w * (1 + 0.5 * c), r.len * (0.15 + 0.85 * k) * (1 + 0.5 * c), 1);
    }
    // 光点：0.65s 起从球口向外飞散，越飞越暗
    const ps = sparkGeo.attributes.position.array;
    let alive = 0;
    for (let i = 0; i < N; i++) {
      const v = sparkVel[i];
      const t = Math.max(0, s - 0.65 - v[3]);
      ps[i * 3] = v[0] * t;
      ps[i * 3 + 1] = 0.04 + v[1] * t - 0.25 * t * t;
      ps[i * 3 + 2] = v[2] * t;
      if (t > 0) alive++;
    }
    sparkGeo.attributes.position.needsUpdate = true;
    sparkMat.opacity = alive ? Math.max(0, 1 - seg(s, 1.1, 1.9)) : 0;
  }
  function begin() {
    spin = false;
    const rot = ball.rotation.y;
    from = { rot, target: Math.ceil(rot / (Math.PI * 2)) * Math.PI * 2, y: ball.position.y, cam: camera.position.clone() };
  }

  /** onFlash：镜头快进到球里、该让页面的柔光接上时调用一次 */
  function open(onFlash) {
    return new Promise((resolve) => {
      begin();
      const start = performance.now();
      let flashed = false;
      opening = (now) => {
        const s = (now - start) / 1000;
        pose(Math.min(s, DUR));
        if (!flashed && s > 1.3) {
          flashed = true;
          onFlash?.();
        }
        if (s >= DUR) {
          opening = null;
          resolve();
        }
      };
    });
  }

  /**
   * 另一种开场：球打开、光束迸发，镜头不动。到 0.8s 时调用 onCards（让卡牌从球口飞出来），1.3s 时结束。
   * 结束后停在最后一帧，由页面把画布淡出。
   */
  function burst(onCards) {
    return new Promise((resolve) => {
      begin();
      const start = performance.now();
      let fired = false;
      opening = (now) => {
        const s = (now - start) / 1000;
        pose(Math.min(s, 1.6), false);
        if (!fired && s > 0.8) {
          fired = true;
          onCards?.();
        }
        if (s >= 1.3) resolve();
      };
    });
  }

  /** 球心在画面上的位置（像素），卡牌从这里飞出 */
  function screenPos() {
    const v = new THREE.Vector3();
    ball.getWorldPosition(v);
    v.project(camera);
    const w = canvas.clientWidth || innerWidth;
    const h = canvas.clientHeight || innerHeight;
    return { x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h };
  }

  /** 测试用：停掉自动播放，直接渲染打开动画第 s 秒的画面 */
  function renderAt(s) {
    cancelAnimationFrame(raf);
    if (!from) begin();
    pose(s, renderAt.dive !== false);
    renderer.render(scene, camera);
  }

  function dispose() {
    cancelAnimationFrame(raf);
    removeEventListener('resize', resize);
    renderer.dispose();
    pmrem.dispose();
  }
  return { open, burst, screenPos, dispose, renderAt };
}
