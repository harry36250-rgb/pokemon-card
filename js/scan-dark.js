// 新版扫卡页的识别逻辑：和增强版（cloud.html）同一套流程——
// 本地找卡、拉正、比对，连续几帧一致就锁定；本地认不出时请云端视觉模型读卡；锁定后再让云端复核一次。
// 结果通过 onResult 交给页面显示：{card, cloud?} / {outside: 云端信息} / 'unknown' / null（清空）。
import { CONFIG } from './config.js';
import { Camera } from './camera.js';
import { Embedder } from './embedder.js';
import { Matcher, parseEmbeddings, isConfident, pickBest } from './matcher.js';
import { Detector } from './detector.js';
import { Stabilizer, State } from './stabilizer.js';
import { toSquareImageData, grabFrame, rectToQuad } from './preprocess.js';
import { cloudUrl, askCloud, matchCloud } from './cloud.js';

export function createScanner({ video, guide, status, button, onResult, onCheck, onScanning }) {
  const CLOUD = cloudUrl();
  const camera = new Camera(video);
  const embedder = new Embedder();
  const detector = new Detector();
  const stabilizer = new Stabilizer({
    window: CONFIG.STABLE_WINDOW,
    agree: CONFIG.STABLE_AGREE,
    minScore: CONFIG.MIN_SCORE,
    minMargin: CONFIG.MIN_MARGIN,
    release: CONFIG.RELEASE_FRAMES,
  });
  let matcher = null;
  let loading = null;
  let scanning = false;
  let busy = false;
  let timer = null;
  let shown = null; // 当前显示的结果
  let presentSince = 0;
  let emptyFrames = 0;
  let episode = 0;
  let cloudAsking = false;
  let lockSeq = 0;
  let lastRun = null;

  // 提示条只在需要用户注意时出现：加载中、识别中、未识别到、出错；待机和识别完成时隐藏
  const setStatus = (text, tone = 'idle') => {
    status.textContent = text;
    status.dataset.tone = tone;
    status.hidden = tone === 'idle' || tone === 'ready';
  };
  const show = (hit) => {
    shown = hit;
    onResult(hit);
  };

  /** 把识别框（视频像素坐标）对到画面上：视频是 object-fit: cover 铺满的 */
  function placeGuide() {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const box = video.getBoundingClientRect();
    if (!vw || !box.width) return;
    const s = Math.max(box.width / vw, box.height / vh);
    const ox = (box.width - vw * s) / 2;
    const oy = (box.height - vh * s) / 2;
    const g = camera.guideRect();
    Object.assign(guide.style, {
      left: ox + g.x * s + 'px',
      top: oy + g.y * s + 'px',
      width: g.w * s + 'px',
      height: g.h * s + 'px',
    });
  }
  addEventListener('resize', placeGuide);
  video.addEventListener('loadedmetadata', placeGuide);

  async function load() {
    setStatus('正在加载卡牌库…', 'busy');
    const [cardsJson, embBuf] = await Promise.all([
      fetch(CONFIG.DATA.cards).then((r) => r.json()),
      fetch(CONFIG.DATA.embeddings).then((r) => r.arrayBuffer()),
    ]);
    matcher = new Matcher(cardsJson.cards, parseEmbeddings(embBuf), { globalWeight: CONFIG.SCORE_GLOBAL_WEIGHT });
    setStatus('正在加载识别模型（首次约 40 MB）…', 'busy');
    embedder.onProgress = ({ progress }) => {
      if (progress != null) setStatus(`正在加载识别模型… ${Math.round(progress)}%`, 'busy');
    };
    await embedder.init();
    detector.init().catch((err) => console.warn('找卡模块加载失败，只用识别框识别：', err));
    setStatus('准备就绪，点「开始识别」', 'ready');
    button.disabled = false;
  }
  /** 第一次进扫卡页才加载模型，主页不受影响 */
  function prepare() {
    loading = loading || load().catch((err) => setStatus('加载失败：' + err.message, 'error'));
    return loading;
  }

  async function frameInputs() {
    const g0 = camera.guideRect();
    if (!detector.ready) return [{ image: toSquareImageData(video, g0), source: 'guide' }];
    const { frame, scale } = grabFrame(video, CONFIG.FRAME_SIDE);
    const g = { x: g0.x * scale, y: g0.y * scale, w: g0.w * scale, h: g0.h * scale };
    const { items } = await detector.detect(frame, { maxQuads: 3, extra: [rectToQuad(g)] });
    const pick = items.find((it) => {
      if (it.kind !== 'detected') return false;
      const xs = it.quad.map((p) => p[0]);
      const ys = it.quad.map((p) => p[1]);
      const cx = xs.reduce((a, b) => a + b, 0) / 4;
      const cy = ys.reduce((a, b) => a + b, 0) / 4;
      const area = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
      return cx > g.x && cx < g.x + g.w && cy > g.y && cy < g.y + g.h && area > 0.25 * g.w * g.h;
    });
    return [pick, items[items.length - 1]].filter(Boolean).map((it) => ({ image: it.image, source: it.kind }));
  }

  async function recognize(inputs) {
    const runs = [];
    for (const input of inputs) {
      const { vec } = await embedder.embed(toSquareImageData(input.image));
      const top = matcher.topK(vec, 3);
      runs.push({ top, source: input.source, image: input.image, vec });
      if (isConfident(top, CONFIG.MIN_SCORE, CONFIG.MIN_MARGIN)) break;
    }
    return pickBest(runs, CONFIG.MIN_SCORE, CONFIG.MIN_MARGIN);
  }

  async function tick() {
    if (!scanning || busy || video.readyState < 2) return;
    busy = true;
    try {
      const run = await recognize(await frameInputs());
      const wasLocked = stabilizer.state === State.LOCKED;
      const { state, result, changed } = stabilizer.push(run.top);
      if (wasLocked && state !== State.LOCKED) show(null);
      if (changed) {
        show({ card: result.card });
        if (CLOUD) recheck(++lockSeq, run, result);
      }
      const present = run.source === 'detected' || state !== State.IDLE;
      const now = performance.now();
      if (state === State.LOCKED) {
        presentSince = 0;
        emptyFrames = 0;
      } else if (present) {
        emptyFrames = 0;
        if (!presentSince) {
          presentSince = now;
          episode++;
        }
        if (run.source === 'detected' || !lastRun) lastRun = run;
        if (now - presentSince >= CONFIG.UNKNOWN_MS && shown === null && !cloudAsking) {
          if (CLOUD) askFor(episode, lastRun);
          else show('unknown');
        }
      } else if (++emptyFrames >= CONFIG.RELEASE_FRAMES) {
        presentSince = 0;
        lastRun = null;
        if (shown) show(null);
      }
      guide.dataset.state = state;
      if (state === State.LOCKED) setStatus('已识别，换下一张卡即可', 'ready');
      else if (cloudAsking) setStatus('正在请云端识别…', 'busy');
      else if (shown === 'unknown') setStatus('未识别到卡牌', 'busy');
      else if (shown) setStatus('识别完成，换下一张卡即可', 'ready');
      else if (present) setStatus('识别中，请保持卡牌静止…', 'busy');
      else setStatus('请把卡牌放进金框里', 'idle');
    } catch (err) {
      setStatus(err.message, 'error');
    } finally {
      busy = false;
    }
  }

  async function askFor(ep, run) {
    cloudAsking = true;
    try {
      const info = await askCloud(CLOUD, run.image);
      if (ep !== episode || !presentSince) return;
      if (!info.is_card) return show('unknown');
      const card = matchCloud(info, matcher.cards, run.vec ? matcher.topK(run.vec, matcher.cards.length) : run.top);
      show(card ? { card, cloud: info } : (info.confidence ?? 0) >= 0.7 ? { outside: info } : 'unknown');
    } catch (err) {
      if (ep === episode && presentSince) show('unknown');
      console.warn('云端识别失败', err);
    } finally {
      cloudAsking = false;
    }
  }

  async function recheck(seq, run, local) {
    onCheck?.('云端核对中…', 'busy');
    let info;
    try {
      info = await askCloud(CLOUD, run.image);
    } catch {
      if (seq === lockSeq) onCheck?.('云端没连上，以本地结果为准', 'warn');
      return;
    }
    if (seq !== lockSeq || stabilizer.state !== State.LOCKED) return;
    if (!info.is_card || !(info.name_en || info.name)) return onCheck?.('云端没看清，以本地结果为准', 'warn');
    const card = matchCloud(info, matcher.cards, run.vec ? matcher.topK(run.vec, matcher.cards.length) : run.top);
    if (card && card.id === local.card.id) return onCheck?.('云端已确认', 'ok');
    if (card) {
      show({ card, cloud: info });
      return onCheck?.('云端已更正', 'fixed');
    }
    if ((info.confidence ?? 0) >= 0.7) {
      show({ outside: info });
      onCheck?.('云端已更正', 'fixed');
    } else onCheck?.('云端结果不确定，以本地结果为准', 'warn');
  }

  async function start() {
    await prepare();
    if (!matcher) return;
    try {
      if (!camera.running) await camera.start();
      placeGuide();
      stabilizer.reset();
      show(null);
      presentSince = 0;
      emptyFrames = 0;
      lastRun = null;
      scanning = true;
      timer = setInterval(tick, 1000 / CONFIG.SCAN_FPS);
      onScanning?.(true);
      button.textContent = '停止识别';
      button.dataset.scanning = '1';
      guide.dataset.state = State.IDLE;
      setStatus('请把卡牌放进金框里');
    } catch (err) {
      setStatus('无法打开摄像头：' + err.message, 'error');
    }
  }
  function stop(text = '已停止') {
    scanning = false;
    clearInterval(timer);
    camera.stop();
    onScanning?.(false);
    button.textContent = '开始识别';
    button.dataset.scanning = '';
    guide.dataset.state = 'idle';
    setStatus(text, 'idle');
  }
  button.addEventListener('click', () => (scanning ? stop() : start()));

  return { prepare, stop, get scanning() { return scanning; } };
}
