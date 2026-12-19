// 页面主逻辑：加载数据和模型 → 开始识别后按 SCAN_FPS 连续取帧 → 连续帧确认 → 按目标卡组给出四色提示。
import { CONFIG } from './config.js';
import { Camera } from './camera.js';
import { Embedder } from './embedder.js';
import { Matcher, parseEmbeddings } from './matcher.js';
import { Stabilizer, State } from './stabilizer.js';
import { Deck } from './deck.js';
import { toSquareImageData } from './preprocess.js';

const $ = (id) => document.getElementById(id);
const ui = {
  video: $('video'),
  guide: $('guide'),
  status: $('status'),
  startBtn: $('startBtn'),
  switchBtn: $('switchBtn'),
  uploadInput: $('uploadInput'),
  result: $('result'),
  resultImg: $('resultImg'),
  resultName: $('resultName'),
  resultMeta: $('resultMeta'),
  resultVerdict: $('resultVerdict'),
  collectBtn: $('collectBtn'),
  deckName: $('deckName'),
  deckCount: $('deckCount'),
  deckBar: $('deckBar'),
  deckList: $('deckList'),
  undoBtn: $('undoBtn'),
  resetBtn: $('resetBtn'),
  debug: $('debug'),
};

const VERDICT_TEXT = {
  need: (c) => `需要！请保留（已有 ${c.have} / ${c.need}）`,
  complete: (c) => `已集齐（${c.have} / ${c.need}），不用再留`,
  skip: () => '不在目标卡组里',
  unknown: () => '认不出，请把卡牌摆正、避开反光再试',
};

const camera = new Camera(ui.video);
const embedder = new Embedder();
const stabilizer = new Stabilizer({
  window: CONFIG.STABLE_WINDOW,
  agree: CONFIG.STABLE_AGREE,
  minScore: CONFIG.MIN_SCORE,
  minMargin: CONFIG.MIN_MARGIN,
  release: CONFIG.RELEASE_FRAMES,
});
let matcher = null;
let deck = null;
let cardById = new Map();
let current = null; // 当前显示的识别结果 {card, score}
let scanning = false;
let busy = false;
let timer = null;
let seeingFrames = 0;
let audioCtx = null;

function setStatus(text, tone = 'idle') {
  ui.status.textContent = text;
  ui.status.dataset.tone = tone;
}

async function fetchOk(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`加载失败：${url}（${res.status}）`);
  return res;
}

async function loadAll() {
  setStatus('正在加载卡牌库…');
  const [cardsJson, embBuf, deckJson] = await Promise.all([
    fetchOk(CONFIG.DATA.cards).then((r) => r.json()),
    fetchOk(CONFIG.DATA.embeddings).then((r) => r.arrayBuffer()),
    fetchOk(CONFIG.DATA.deck).then((r) => r.json()),
  ]);
  matcher = new Matcher(cardsJson.cards, parseEmbeddings(embBuf));
  cardById = new Map(cardsJson.cards.map((c) => [c.id, c]));
  deck = new Deck(deckJson);
  renderDeck();

  setStatus('正在加载识别模型（首次约 40 MB，请稍候）…');
  embedder.onProgress = ({ progress }) => {
    if (progress != null) setStatus(`正在加载识别模型… ${Math.round(progress)}%`);
  };
  await embedder.init();
  setStatus(`准备就绪：卡牌库 ${matcher.cards.length} 张。点「开始识别」`, 'ready');
  ui.startBtn.disabled = false;
}

function beep() {
  try {
    audioCtx = audioCtx || new AudioContext();
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.2, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.25);
    o.connect(g).connect(audioCtx.destination);
    o.start();
    o.stop(audioCtx.currentTime + 0.25);
  } catch {
    /* 没有声音不影响识别 */
  }
}

/** hit: {card, score} 或 'unknown' 或 null（清空） */
function showResult(hit) {
  current = hit && hit !== 'unknown' ? hit : null;
  if (!hit) {
    ui.result.hidden = true;
    return;
  }
  ui.result.hidden = false;
  if (hit === 'unknown') {
    ui.result.dataset.verdict = 'unknown';
    ui.resultImg.hidden = true;
    ui.resultVerdict.textContent = VERDICT_TEXT.unknown();
    ui.resultName.textContent = '';
    ui.resultMeta.textContent = '';
    ui.collectBtn.hidden = true;
    return;
  }
  const { card, score } = hit;
  const c = deck.check(card.id);
  ui.result.dataset.verdict = c.status;
  ui.resultImg.hidden = false;
  ui.resultImg.src = card.image;
  ui.resultImg.alt = card.name;
  ui.resultName.textContent = card.name;
  ui.resultMeta.textContent = `${card.set} · No.${card.number} · 匹配度 ${score.toFixed(2)}`;
  ui.resultVerdict.textContent = VERDICT_TEXT[c.status](c);
  ui.collectBtn.hidden = c.status !== 'need';
}

function renderDeck() {
  const { rows, need, have } = deck.summary();
  ui.deckName.textContent = deck.name;
  ui.deckCount.textContent = `已集 ${have} / ${need} 张`;
  ui.deckBar.style.width = `${need ? (have / need) * 100 : 0}%`;
  ui.deckList.replaceChildren(
    ...rows.map((r) => {
      const card = cardById.get(r.id);
      const li = document.createElement('li');
      li.dataset.verdict = r.have >= r.need ? 'complete' : 'need';
      const img = document.createElement('img');
      img.src = card ? card.image : '';
      img.alt = '';
      img.loading = 'lazy';
      const name = document.createElement('span');
      name.className = 'deck-name';
      name.textContent = card ? `${card.name}  No.${card.number}` : r.id;
      const count = document.createElement('span');
      count.className = 'deck-have';
      count.textContent = `${r.have} / ${r.need}`;
      li.append(img, name, count);
      return li;
    }),
  );
  ui.undoBtn.disabled = deck.history.length === 0;
}

function showDebug(top, ms) {
  ui.debug.textContent =
    top.map((t) => `${t.card.name} No.${t.card.number} ${t.score.toFixed(3)}`).join('  |  ') + `   (${Math.round(ms)} ms)`;
}

async function scanOnce() {
  if (!scanning || busy || ui.video.readyState < 2) return;
  busy = true; // 模型还在算上一帧时直接跳过这一帧，延迟不会越积越多
  try {
    const imageData = toSquareImageData(ui.video, camera.guideRect());
    const { vec, ms } = await embedder.embed(imageData);
    const top = matcher.topK(vec, 3);
    showDebug(top, ms);
    const { state, result, changed } = stabilizer.push(top);
    if (changed) {
      seeingFrames = 0;
      showResult(result);
      if (deck.check(result.card.id).status === 'need') beep();
    }
    if (state === State.SEEING) {
      seeingFrames++;
      if (seeingFrames === CONFIG.UNKNOWN_FRAMES) showResult('unknown');
    } else if (state === State.IDLE) {
      seeingFrames = 0;
      showResult(null);
    }
    ui.guide.dataset.state = state;
    if (state === State.LOCKED) setStatus('已识别。换下一张卡即可', 'ready');
    else if (state === State.SEEING) setStatus('识别中，请保持卡牌静止…', 'busy');
    else setStatus('请把卡牌竖着放进框内', 'idle');
  } catch (err) {
    setStatus(err.message, 'error');
  } finally {
    busy = false;
  }
}

async function startScan() {
  try {
    if (!camera.running) await camera.start();
    stabilizer.reset();
    seeingFrames = 0;
    scanning = true;
    timer = setInterval(scanOnce, 1000 / CONFIG.SCAN_FPS);
    ui.startBtn.textContent = '停止识别';
    setStatus('请把卡牌竖着放进框内');
  } catch (err) {
    setStatus(`无法打开摄像头：${err.message}。可以用下面的「拍照 / 选图识别」`, 'error');
  }
}

function stopScan() {
  scanning = false;
  clearInterval(timer);
  camera.stop();
  ui.startBtn.textContent = '开始识别';
  ui.guide.dataset.state = State.IDLE;
  setStatus('已停止', 'idle');
}

// 拍照或选图识别：整张图当作卡牌，单张直接给结果（分数不够则提示认不出）
async function recognizePhoto(file) {
  setStatus('正在识别照片…', 'busy');
  const bmp = await createImageBitmap(file);
  const { vec, ms } = await embedder.embed(toSquareImageData(bmp));
  const top = matcher.topK(vec, 3);
  showDebug(top, ms);
  const ok = !top[0].card.reject && top[0].score >= CONFIG.MIN_SCORE && (top.length < 2 || top[0].score - top[1].score >= CONFIG.MIN_MARGIN);
  showResult(ok ? top[0] : 'unknown');
  if (ok && deck.check(top[0].card.id).status === 'need') beep();
  setStatus(ok ? '识别完成' : '认不出这张照片，请拍得近一些、正一些', ok ? 'ready' : 'busy');
}

// 让页面上的识别框和实际裁剪区域完全对齐（视频以 contain 方式显示）
function positionGuide() {
  const vw = ui.video.videoWidth;
  const vh = ui.video.videoHeight;
  if (!vw) return;
  const box = ui.video.getBoundingClientRect();
  const scale = Math.min(box.width / vw, box.height / vh);
  const offX = (box.width - vw * scale) / 2;
  const offY = (box.height - vh * scale) / 2;
  const r = camera.guideRect();
  Object.assign(ui.guide.style, {
    left: `${offX + r.x * scale}px`,
    top: `${offY + r.y * scale}px`,
    width: `${r.w * scale}px`,
    height: `${r.h * scale}px`,
  });
  ui.guide.hidden = false;
}

ui.video.addEventListener('loadedmetadata', positionGuide);
window.addEventListener('resize', positionGuide);
ui.startBtn.addEventListener('click', () => (scanning ? stopScan() : startScan()));
ui.switchBtn.addEventListener('click', () => camera.switch().catch((e) => setStatus(e.message, 'error')));
ui.uploadInput.addEventListener('change', (e) => {
  const f = e.target.files && e.target.files[0];
  if (f && matcher) recognizePhoto(f).catch((err) => setStatus(err.message, 'error'));
  e.target.value = '';
});
ui.collectBtn.addEventListener('click', () => {
  if (!current) return;
  deck.collect(current.card.id);
  renderDeck();
  showResult(current); // 刷新提示：可能从“需要”变成“已集齐”
  ui.collectBtn.hidden = true; // 同一张卡只收一次，换卡后再收
});
ui.undoBtn.addEventListener('click', () => {
  deck.undo();
  renderDeck();
  if (current) showResult(current);
});
ui.resetBtn.addEventListener('click', () => {
  deck.reset();
  renderDeck();
  if (current) showResult(current);
});

ui.startBtn.disabled = true;
loadAll().catch((err) => setStatus(err.message, 'error'));
