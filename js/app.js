// 页面主逻辑：加载数据和模型 → 开始识别后按 SCAN_FPS 连续取帧 → 自动找卡并拉正 → 连续帧确认 → 按目标卡组给出四色提示。
import { CONFIG } from './config.js';
import { Camera } from './camera.js';
import { Embedder } from './embedder.js';
import { Matcher, parseEmbeddings, isConfident, pickBest } from './matcher.js';
import { Detector } from './detector.js';
import { Stabilizer, State } from './stabilizer.js';
import { Deck } from './deck.js';
import { toSquareImageData, grabFrame, rectToQuad, centerCardRects } from './preprocess.js';
import { cloudUrl, askCloud, matchCloud } from './cloud.js';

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
  resultCheck: $('resultCheck'), // 只有云端增强版有：显示云端复核状态
};

const VERDICT_TEXT = {
  need: (c) => `需要！请保留（已有 ${c.have} / ${c.need}）`,
  complete: (c) => `已集齐（${c.have} / ${c.need}），不用再留`,
  skip: () => (document.body.classList.contains('cartoon') ? '不在收集清单里，不用留' : '不在目标卡组里'),
  unknown: () => '认不出，请把卡牌摆正、避开反光再试',
  outside: () => '不在卡牌库里',
};

// 云端增强版：页面带 <meta name="cloud-url"> 时，本地认不出就请云端视觉模型读卡
const CLOUD = cloudUrl();
// 基础版（index.html）：点一下识别一张，出结果就停；增强版（cloud.html）连续识别 + 云端复核
const BASIC = document.body.classList.contains('basic');
const START_TEXT = BASIC ? '识别一张' : '开始识别';

const camera = new Camera(ui.video);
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
let deck = null;
let cardById = new Map();
let current = null; // 当前显示的识别结果 {card, score}
let scanning = false;
let busy = false;
let timer = null;
let presentSince = 0; // 框里开始有卡的时间（毫秒），0 表示没有
let emptyFrames = 0; // 连续几帧框里没东西
let episode = 0; // 第几次有卡进框（每次只问一次云端）
let cloudAsking = false;
let lockSeq = 0; // 第几次锁定结果（云端复核回来时用来判断是不是还在看同一张）
let lastRun = null; // 本次进框以来最近一帧的识别结果（含拉正后的卡面图），给云端用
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
  matcher = new Matcher(cardsJson.cards, parseEmbeddings(embBuf), { globalWeight: CONFIG.SCORE_GLOBAL_WEIGHT });
  cardById = new Map(cardsJson.cards.map((c) => [c.id, c]));
  deck = new Deck(deckJson);
  renderDeck();

  setStatus('正在加载识别模型（首次约 40 MB，请稍候）…');
  embedder.onProgress = ({ progress }) => {
    if (progress != null) setStatus(`正在加载识别模型… ${Math.round(progress)}%`);
  };
  await embedder.init();
  const cloudNote = document.querySelector('meta[name="cloud-url"]') && !CLOUD ? '（云端服务还没配置，目前和本地版一样）' : '';
  setStatus(`准备就绪：卡牌库 ${matcher.cards.length} 张。点「${START_TEXT}」${cloudNote}`, 'ready');
  ui.startBtn.disabled = false;
  // 找卡模块在后台加载；加载完之前只看识别框里的画面
  detector.init().catch((err) => console.warn('找卡模块加载失败，只用识别框识别：', err));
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

/** hit: {card, score, cloud?} 或 {outside: 云端信息} 或 'unknown' 或 null（清空） */
function setCheck(text, tone = '') {
  if (!ui.resultCheck) return;
  ui.resultCheck.textContent = text;
  ui.resultCheck.dataset.tone = tone;
  ui.resultCheck.hidden = !text;
}

function showResult(hit, check = '', checkTone = '') {
  current = hit && hit !== 'unknown' && !hit.outside ? hit : null;
  setCheck(hit ? check : '', checkTone);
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
  if (hit.outside) {
    const info = hit.outside;
    ui.result.dataset.verdict = 'outside';
    ui.resultImg.hidden = true;
    ui.resultVerdict.textContent = VERDICT_TEXT.outside();
    ui.resultName.textContent = info.name_en && info.name && info.name_en !== info.name ? `${info.name}（${info.name_en}）` : info.name_en || info.name || '未知卡牌';
    const set = info.set_name || info.set_code;
    ui.resultMeta.textContent = `${set ? '系列 ' + set : '系列未知'}${info.number ? ' · No.' + info.number : ''} · 云端识别`;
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
  ui.resultMeta.textContent = hit.cloud
    ? `${card.set} · No.${card.number} · 云端识别${hit.cloud.number && hit.cloud.number !== card.number ? `（卡面编号 ${hit.cloud.number}）` : ''}`
    : `${card.set} · No.${card.number} · 匹配度 ${score.toFixed(2)}`;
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

const SOURCE_TEXT = { detected: '自动找到的卡', guide: '识别框', whole: '整张图' };

function showDebug(top, ms, source) {
  ui.debug.textContent =
    top.map((t) => `${t.card.name} No.${t.card.number} ${t.score.toFixed(3)}`).join('  |  ') +
    `   (${Math.round(ms)} ms${source ? '，' + SOURCE_TEXT[source] : ''})`;
}

/**
 * 摄像头模式：取当前帧，在识别框附近找卡并拉正，返回要识别的候选图：
 * 找到卡时先给拉正后的卡，再给识别框本身（前一个不可信时才会用到）；找不到卡只给识别框。
 */
async function frameInputs() {
  const guide = camera.guideRect();
  if (!detector.ready) return [{ image: toSquareImageData(ui.video, guide), source: 'guide' }];
  const { frame, scale } = grabFrame(ui.video, CONFIG.FRAME_SIDE);
  const g = { x: guide.x * scale, y: guide.y * scale, w: guide.w * scale, h: guide.h * scale };
  const { items } = await detector.detect(frame, { maxQuads: 3, extra: [rectToQuad(g)] });
  // 取中心在识别框内、且大小不太小的四边形里最大的一个
  const pick = items.find((it) => {
    if (it.kind !== 'detected') return false;
    const cx = it.quad.reduce((a, p) => a + p[0], 0) / 4;
    const cy = it.quad.reduce((a, p) => a + p[1], 0) / 4;
    const xs = it.quad.map((p) => p[0]);
    const ys = it.quad.map((p) => p[1]);
    const area = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
    return cx > g.x && cx < g.x + g.w && cy > g.y && cy < g.y + g.h && area > 0.25 * g.w * g.h;
  });
  const guideItem = items[items.length - 1];
  return [pick, guideItem].filter(Boolean).map((it) => ({ image: it.image, source: it.kind }));
}

/** 依次识别候选图，遇到可信结果就停（多数帧只算一次模型）；都不可信时取分数最高的 */
async function recognizeInputs(inputs) {
  const runs = [];
  for (const input of inputs) {
    const { vec } = await embedder.embed(toSquareImageData(input.image));
    const top = matcher.topK(vec, 3);
    runs.push({ top, source: input.source, image: input.image, vec });
    if (isConfident(top, CONFIG.MIN_SCORE, CONFIG.MIN_MARGIN)) break;
  }
  return pickBest(runs, CONFIG.MIN_SCORE, CONFIG.MIN_MARGIN);
}

async function scanOnce() {
  if (!scanning || busy || ui.video.readyState < 2) return;
  busy = true; // 模型还在算上一帧时直接跳过这一帧，延迟不会越积越多
  try {
    const t0 = performance.now();
    const run = await recognizeInputs(await frameInputs());
    const { top, source } = run;
    showDebug(top, performance.now() - t0, source);
    const wasLocked = stabilizer.state === State.LOCKED;
    const { state, result, changed } = stabilizer.push(top);
    if (wasLocked && state !== State.LOCKED) showResult(null); // 卡移开或换卡了
    if (changed) {
      showResult(result);
      if (deck.check(result.card.id).status === 'need') beep();
      if (CLOUD) recheck(++lockSeq, run, result);
      if (BASIC) pauseScan('已识别。换一张卡后再点「识别下一张」');
    }
    // 框里有没有卡：找到了卡的边框，或有过可信的候选。不能只看稳定器状态——
    // 卡库里没有的卡几乎每帧都不可信，状态会在“识别中”和“空闲”之间来回跳，计时会被一直清零。
    const present = source === 'detected' || state !== State.IDLE;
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
      if (source === 'detected' || !lastRun) lastRun = run; // 优先留找到卡边框的那一帧
      if (now - presentSince >= CONFIG.UNKNOWN_MS && current === null && ui.result.hidden && !cloudAsking) {
        if (CLOUD) askCloudFor(episode, lastRun);
        else {
          showResult('unknown');
          if (BASIC) pauseScan('认不出这张卡。摆正、避开反光后再点一次');
        }
      }
    } else if (++emptyFrames >= CONFIG.RELEASE_FRAMES) {
      // 连续几帧框里都没东西：清空“认不出”或已移开的结果，等下一张
      presentSince = 0;
      lastRun = null;
      showResult(null);
    }
    if (!scanning) return; // 基础版出结果后已暂停，保留暂停时的提示
    ui.guide.dataset.state = state;
    if (state === State.LOCKED) setStatus('已识别。换下一张卡即可', 'ready');
    else if (cloudAsking) setStatus('本地没认出，正在请云端识别…', 'busy');
    else if (!ui.result.hidden && ui.result.dataset.verdict === 'outside') setStatus('云端认出来了，但这张卡不在卡牌库里', 'busy');
    else if (!ui.result.hidden && current && current.cloud) setStatus('云端识别完成。换下一张卡即可', 'ready');
    else if (ui.result.dataset.verdict === 'unknown' && !ui.result.hidden) setStatus('认不出这张卡，可能不在卡牌库里', 'busy');
    else if (present) setStatus('识别中，请保持卡牌静止…', 'busy');
    else setStatus('请把卡牌放进框内', 'idle');
  } catch (err) {
    setStatus(err.message, 'error');
  } finally {
    busy = false;
  }
}

/** 把本地没认出的卡面发给云端；结果回来时卡还在框里（同一次进框）才显示 */
async function askCloudFor(ep, run) {
  cloudAsking = true;
  const t0 = performance.now();
  try {
    const info = await askCloud(CLOUD, run.image);
    if (ep !== episode || !presentSince) return; // 卡已经拿走了
    showCloudResult(info, run.top, performance.now() - t0);
  } catch (err) {
    if (ep === episode && presentSince) showResult('unknown');
    ui.debug.textContent = '云端识别失败：' + err.message;
  } finally {
    cloudAsking = false;
  }
}

/**
 * 云端复核：本地已经给出结果后，同时让云端看一眼。
 * 一致就标“云端已确认”；不一致就改成云端的结果；云端看不清就保留本地结果。
 */
async function recheck(seq, run, local, photo = false) {
  setCheck('☁️ 云端核对中…', 'busy');
  const t0 = performance.now();
  let info;
  try {
    info = await askCloud(CLOUD, run.image);
  } catch (err) {
    if (seq === lockSeq) setCheck('云端没连上，以本地结果为准', 'warn');
    return;
  }
  if (seq !== lockSeq || (!photo && stabilizer.state !== State.LOCKED)) return; // 已经换卡了
  ui.debug.textContent = `云端复核：${info.name_en || info.name || '?'} · ${info.number || '?'} · ${info.set_code || '?'}（${Math.round(performance.now() - t0)} ms）`;
  if (!info.is_card || !(info.name_en || info.name)) return setCheck('云端没看清，以本地结果为准', 'warn');
  // 同名卡有好几张（普通版、闪卡、金卡）且云端没读到编号时，按本地对全库的打分挑最像的那张
  const ranking = run.vec ? matcher.topK(run.vec, matcher.cards.length) : run.top;
  const card = matchCloud(info, matcher.cards, ranking);
  if (card && card.id === local.card.id) return setCheck('☁️ 云端已确认', 'ok');
  if (card) {
    showResult({ card, score: 0, cloud: info }, `☁️ 云端已更正（本地原先认成 ${local.card.name}）`, 'fixed');
    if (deck.check(card.id).status === 'need') beep();
    return;
  }
  if ((info.confidence ?? 0) >= 0.7) {
    showResult({ outside: info }, `☁️ 云端已更正（本地原先认成 ${local.card.name}）`, 'fixed');
  } else {
    setCheck('云端结果不确定，以本地结果为准', 'warn');
  }
}

function showCloudResult(info, localTop, ms) {
  ui.debug.textContent = `云端：${info.name || '?'} / ${info.name_en || '?'} · ${info.number || '?'} · ${info.set_code || info.set_name || '?'} · ${info.language || '?'}（${Math.round(ms)} ms）`;
  if (!info.is_card) return showResult('unknown');
  const card = matchCloud(info, matcher.cards, localTop);
  if (!card) return showResult({ outside: info });
  showResult({ card, score: 0, cloud: info });
  if (deck.check(card.id).status === 'need') beep();
}

async function startScan() {
  try {
    if (!camera.running) await camera.start();
    stabilizer.reset();
    showResult(null);
    presentSince = 0;
    emptyFrames = 0;
    lastRun = null;
    scanning = true;
    timer = setInterval(scanOnce, 1000 / CONFIG.SCAN_FPS);
    ui.startBtn.textContent = BASIC ? '识别中…（点此取消）' : '停止识别';
    ui.startBtn.dataset.scanning = '1';
    setStatus('请把卡牌放进框内');
  } catch (err) {
    setStatus(`无法打开摄像头：${err.message}。可以用下面的「拍照 / 选图识别」`, 'error');
  }
}

/** 基础版：出结果后停止识别，摄像头保持打开，按钮变成“识别下一张” */
function pauseScan(text) {
  scanning = false;
  clearInterval(timer);
  ui.startBtn.textContent = '识别下一张';
  ui.startBtn.dataset.scanning = '';
  setStatus(text, 'ready');
}

function stopScan() {
  scanning = false;
  clearInterval(timer);
  camera.stop();
  ui.startBtn.textContent = START_TEXT;
  ui.startBtn.dataset.scanning = '';
  ui.guide.dataset.state = State.IDLE;
  setStatus('已停止', 'idle');
}

// 拍照或选图识别：先在照片里找卡（可能有几个候选框），再加上画面中央的几个卡牌比例框和整张图，
// 每个都识别一次，取最可信的结果。单张直接给结果（都不可信则提示认不出）。
async function recognizePhoto(file) {
  setStatus('正在识别照片…', 'busy');
  const t0 = performance.now();
  const bmp = await createImageBitmap(file);
  const inputs = [];
  if (detector.ready) {
    const { frame } = grabFrame(bmp, CONFIG.FRAME_SIDE);
    const extra = centerCardRects(frame.width, frame.height).map(rectToQuad);
    const { items } = await detector.detect(frame, { maxQuads: CONFIG.PHOTO_MAX_QUADS, extra });
    for (const it of items) inputs.push({ image: it.image, source: it.kind });
  }
  inputs.push({ image: grabFrame(bmp, CONFIG.FRAME_SIDE).frame, source: 'whole' });
  const runs = [];
  for (const input of inputs) {
    const { vec } = await embedder.embed(toSquareImageData(input.image));
    runs.push({ top: matcher.topK(vec, 3), source: input.source, image: input.image, vec });
  }
  const best = pickBest(runs, CONFIG.MIN_SCORE, CONFIG.MIN_MARGIN);
  const top = best.top;
  showDebug(top, performance.now() - t0, best.source);
  const ok = isConfident(top, CONFIG.MIN_SCORE, CONFIG.MIN_MARGIN);
  if (!ok && CLOUD) {
    // 本地没把握：优先发找到卡边框的那张，没有就发整张图
    const forCloud = runs.find((r) => r.source === 'detected') || runs[runs.length - 1];
    setStatus('本地没认出，正在请云端识别…', 'busy');
    try {
      const info = await askCloud(CLOUD, forCloud.image);
      showCloudResult(info, top, performance.now() - t0);
      setStatus('云端识别完成', 'ready');
    } catch (err) {
      showResult('unknown');
      setStatus('云端识别失败：' + err.message, 'error');
    }
    return;
  }
  showResult(ok ? top[0] : 'unknown');
  if (ok && deck.check(top[0].card.id).status === 'need') beep();
  if (ok && CLOUD) recheck(++lockSeq, best, top[0], true);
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
ui.startBtn.textContent = START_TEXT;
loadAll().catch((err) => setStatus(err.message, 'error'));
