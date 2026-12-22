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
    glow: [255, 236, 214],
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
    const row = 128 + (rnd() - 0.5) * 90;
    let v = row;
    for (let i = 0; i < W; i++) {
      v += (row - v) * 0.02 + (rnd() - 0.5) * 6;
      const g = Math.max(0, Math.min(255, v + (rnd() - 0.5) * 18));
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
  const grain = { roughnessMap: brushed, bumpMap: brushed, bumpScale: 0.35, clearcoatRoughnessMap: brushed };
  const topMat = new THREE.MeshPhysicalMaterial({ ...T.top, ...grain });
  const bottomMat = new THREE.MeshPhysicalMaterial({ ...T.bottom, ...grain });
  const trim = new THREE.MeshPhysicalMaterial({ color: T.trim, metalness: 1, roughness: 0.14, clearcoat: 1 });
  const band = new THREE.MeshPhysicalMaterial({ color: 0x060606, metalness: 0.6, roughness: 0.35 });
  // 球壳内壁：深色，打开后被里面的光照亮
  const inner = new THREE.MeshStandardMaterial({ color: 0x2b1d10, metalness: 0.6, roughness: 0.55, side: THREE.BackSide, emissive: 0x000000, envMapIntensity: 0.15 });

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
  glow.position.y = -0.15;
  ball.add(glow);
  const coreLight = new THREE.PointLight(0xffd9a0, 0, 4, 2);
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

  /** onFlash：镜头快进到球里、该让页面的白光接上时调用一次 */
  function open(onFlash) {
    return new Promise((resolve) => {
      spin = false;
      const startRot = ball.rotation.y;
      const targetRot = Math.round(startRot / (Math.PI * 2)) * Math.PI * 2;
      const startY = ball.position.y;
      const start = performance.now();
      const camStart = camera.position.clone();
      const camEnd = new THREE.Vector3(0, 0.55, 0.15); // 从上前方探进打开的球口
      const lookEnd = new THREE.Vector3(0, -0.2, 0);
      const lookNow = new THREE.Vector3();
      let flashed = false;
      opening = (now) => {
        const s = (now - start) / 1000;
        // 0–0.45s：转回正面，按钮亮起
        const a = clamp(s / 0.45);
        ball.rotation.y = startRot + (targetRot - startRot) * ease(a);
        ball.position.y = startY * (1 - a);
        domeMat.emissive.setRGB(0.9 * a, 0.85 * a, 0.75 * a);
        // 0.4–1.1s：上半球从后面掀开，球里的光逐渐变亮
        const b = clamp((s - 0.4) / 0.7);
        hinge.rotation.x = -1.75 * ease(b);
        glowMat.opacity = b;
        coreLight.intensity = 6 * b;
        inner.emissive.setRGB(0.12 * b, 0.07 * b, 0.02 * b);
        // 0.95–1.65s：镜头探进球里，光斑放大铺满画面
        const c = clamp((s - 0.95) / 0.7);
        camera.position.lerpVectors(camStart, camEnd, ease(c));
        lookNow.lerpVectors(look, lookEnd, ease(c));
        camera.lookAt(lookNow);
        glow.scale.setScalar(0.4 + 0.8 * ease(b) + 1.2 * ease(c));
        if (!flashed && c > 0.45) {
          flashed = true;
          onFlash?.();
        }
        if (s > 1.65) {
          opening = null;
          resolve();
        }
      };
    });
  }

  function dispose() {
    cancelAnimationFrame(raf);
    removeEventListener('resize', resize);
    renderer.dispose();
    pmrem.dispose();
  }
  return { open, dispose };
}
