// 开场 3D 精灵球（黑金金属质感）。源码：tools/ball3d.src.js，打包后：js/ball3d.js
// 打包：npx esbuild tools/ball3d.src.js --bundle --minify --format=esm --outfile=js/ball3d.js
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/**
 * 在 canvas 上画一个会转的金属精灵球。返回 { open(): Promise, dispose() }。
 * open()：按钮亮起 → 上半球像真球一样从后面掀开 → 镜头冲进球里的金光。
 */
export function createBall(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.035).texture;
  scene.environmentIntensity = 0.85;

  const camera = new THREE.PerspectiveCamera(27, 1, 0.01, 100);
  camera.position.set(0, 0.25, 5.2);
  const look = new THREE.Vector3(0, 0.22, 0); // 镜头略往上看，球在画面里偏下，给标题留位置
  camera.lookAt(look);

  // 灯光：暖色顶光 + 侧面轮廓光，做出金属的高光和反光
  const key = new THREE.SpotLight(0xffd59a, 26, 20, Math.PI / 5, 0.6, 1.2);
  key.position.set(2.2, 4, 3.5);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xffe7b8, 2.2);
  rim.position.set(-4, 1.5, -2);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0x8899aa, 0.35);
  fill.position.set(-2, -3, 3);
  scene.add(fill);

  const gold = new THREE.MeshPhysicalMaterial({ color: 0xd4ab55, metalness: 1, roughness: 0.24, clearcoat: 0.4, clearcoatRoughness: 0.2, side: THREE.DoubleSide });
  const goldBright = new THREE.MeshPhysicalMaterial({ color: 0xf1d488, metalness: 1, roughness: 0.12, clearcoat: 1, emissive: 0x000000 });
  const black = new THREE.MeshPhysicalMaterial({ color: 0x0c0b09, metalness: 0.85, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.08, side: THREE.DoubleSide });
  const band = new THREE.MeshPhysicalMaterial({ color: 0x050504, metalness: 0.6, roughness: 0.35 });

  const ball = new THREE.Group();
  ball.rotation.set(0.18, 0, 0.12);
  scene.add(ball);

  // 上半球（金）挂在后面的“铰链”上，打开时绕铰链掀起
  const hinge = new THREE.Group();
  hinge.position.set(0, 0.04, -1);
  ball.add(hinge);
  const top = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 64, 0, Math.PI * 2, 0, Math.PI / 2 - 0.045), gold);
  top.position.set(0, -0.04, 1);
  hinge.add(top);
  const topRim = new THREE.Mesh(new THREE.TorusGeometry(0.999, 0.012, 16, 160), goldBright);
  topRim.rotation.x = Math.PI / 2;
  topRim.position.set(0, Math.cos(Math.PI / 2 - 0.045) - 0.04, 1);
  hinge.add(topRim);

  // 下半球（黑金属）
  const bottom = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 64, 0, Math.PI * 2, Math.PI / 2 + 0.045, Math.PI / 2 - 0.045), black);
  ball.add(bottom);
  const botRim = new THREE.Mesh(new THREE.TorusGeometry(0.999, 0.012, 16, 160), goldBright);
  botRim.rotation.x = Math.PI / 2;
  botRim.position.y = -Math.cos(Math.PI / 2 - 0.045);
  ball.add(botRim);
  // 中间的黑色腰带
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.985, 0.985, 0.085, 160, 1, true), band);
  ball.add(belt);
  // 球里面的金光（打开时变亮）
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xffe6a8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.9, 48, 24), coreMat);
  ball.add(core);
  const coreLight = new THREE.PointLight(0xffe2a0, 0, 6, 1.5);
  ball.add(coreLight);

  // 正面按钮：黑色底座 + 金圈 + 金色圆顶
  const btn = new THREE.Group();
  btn.position.z = 0.93;
  ball.add(btn);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.16, 96), band);
  base.rotation.x = Math.PI / 2;
  btn.add(base);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.035, 24, 96), goldBright);
  ring.position.z = 0.085;
  btn.add(ring);
  const domeMat = new THREE.MeshPhysicalMaterial({ color: 0xf3dca0, metalness: 1, roughness: 0.1, clearcoat: 1, emissive: 0x000000 });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.17, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
  dome.rotation.x = Math.PI / 2;
  dome.scale.set(1, 0.45, 1);
  dome.position.z = 0.08;
  btn.add(dome);

  function resize() {
    const w = canvas.clientWidth || innerWidth;
    const h = canvas.clientHeight || innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // 竖屏按横向视角算距离，让球的宽度约占屏幕八成
    const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect;
    camera.position.z = Math.max(5.2, 1.3 / halfH);
    camera.updateProjectionMatrix();
    camera.lookAt(look);
  }
  resize();
  addEventListener('resize', resize);

  let spin = true;
  let t0 = performance.now();
  let raf = 0;
  let opening = null;
  const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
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

  function open() {
    return new Promise((resolve) => {
      spin = false;
      const startRot = ball.rotation.y % (Math.PI * 2);
      const start = performance.now();
      const camStart = camera.position.clone();
      opening = (now) => {
        const s = (now - start) / 1000;
        // 0–0.45s：转回正面，按钮亮起
        const a = Math.min(1, s / 0.45);
        ball.rotation.y = startRot + (Math.round(startRot / (Math.PI * 2)) * Math.PI * 2 - startRot) * ease(a);
        domeMat.emissive.setRGB(1 * a, 0.8 * a, 0.4 * a);
        // 0.4–1.1s：上半球从后面掀开，里面的金光变亮
        const b = Math.max(0, Math.min(1, (s - 0.4) / 0.7));
        hinge.rotation.x = -1.9 * ease(b);
        coreMat.opacity = b;
        coreLight.intensity = 30 * b;
        renderer.toneMappingExposure = 1.05 + 0.8 * Math.max(0, (s - 0.9) / 0.7);
        // 0.9–1.6s：镜头冲进球里
        const c = Math.max(0, Math.min(1, (s - 0.9) / 0.7));
        camera.position.lerpVectors(camStart, new THREE.Vector3(0, 0.3, 0.2), ease(c));
        camera.lookAt(look.clone().multiplyScalar(1 - ease(c)));
        if (s > 1.6) {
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
