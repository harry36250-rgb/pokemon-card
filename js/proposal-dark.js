// CARD SCANNER 主页面：开场精灵球动画、卡牌墙主页、卡牌介绍（原文 / 中文）、牌库筛选和示例阵容。
// 卡牌资料来自 TCGdex（data/cards-detail.json），中文为非官方翻译（data/cards-zh.json）。

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* ---------------- 开场：3D 金色精灵球 ---------------- */
const intro = $('intro');
let ball = null;
let entering = false;
// 精灵球配色：默认红银；网址加 ?ball=gold 可切回全金版本
const QS = new URLSearchParams(location.search);
const BALL_THEME = QS.get('ball') === 'gold' ? 'gold' : 'redsilver';
// 开场方式：默认“卡牌从球里飞出来组成卡牌墙”；网址加 ?intro=zoom 切回“镜头冲进球里”的版本
const INTRO_MODE = QS.get('intro') === 'zoom' ? 'zoom' : 'burst';
const SKIP = /skip/.test(location.search);
if (!SKIP && INTRO_MODE === 'burst') document.body.classList.add('preintro', 'pretiles');

function flash() {
  intro.classList.add('flashing');
}
function finishIntro() {
  flash();
  setTimeout(() => {
    document.body.classList.add('entering');
    document.body.classList.remove('preintro', 'pretiles');
    intro.classList.add('done');
  }, 120);
  setTimeout(() => {
    ball?.dispose();
    intro.remove();
  }, 800);
}

/** 卡牌墙里看得见的卡，从球心飞到自己在墙上的位置 */
function flyCards(from) {
  intro.classList.add('clear'); // 开场的深色底淡出，露出后面的卡牌墙
  const rows = $('rows');
  // 卡牌墙整体有倾斜和 1.12 倍缩放，把屏幕上的位移换算回卡牌自己的坐标
  const m = new DOMMatrix(getComputedStyle(rows).transform);
  const k = Math.hypot(m.a, m.b) || 1;
  const ang = Math.atan2(m.b, m.a);
  const cos = Math.cos(-ang);
  const sin = Math.sin(-ang);
  const tiles = [...rows.querySelectorAll('.tile')];
  let n = 0;
  for (const t of tiles) {
    const r = t.getBoundingClientRect();
    if (r.right < 0 || r.left > innerWidth || r.bottom < 0 || r.top > innerHeight) continue;
    const dx = (from.x - (r.left + r.width / 2)) / k;
    const dy = (from.y - (r.top + r.height / 2)) / k;
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;
    const spin = (Math.random() - 0.5) * 70;
    const delay = Math.random() * 380 + n * 6;
    t.animate(
      [
        { transform: `translate(${lx}px, ${ly}px) scale(.12) rotate(${spin}deg)`, opacity: 0 },
        { opacity: 1, offset: 0.15 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 1000 + Math.random() * 350, delay, easing: 'cubic-bezier(.16,.84,.24,1)', fill: 'backwards' },
    );
    n++;
  }
  document.body.classList.remove('pretiles');
  document.body.classList.add('flying');
  setTimeout(() => intro.classList.add('done'), 650); // 精灵球和光淡出
  setTimeout(() => document.body.classList.remove('preintro'), 1250); // 卡牌落定后菜单从左侧滑出，标题淡入
  setTimeout(() => {
    ball?.dispose();
    intro.remove();
    document.body.classList.remove('flying');
  }, 2400);
}

async function enter(fast) {
  if (entering) return;
  entering = true;
  intro.classList.add('open');
  if (fast || !ball) return finishIntro();
  if (INTRO_MODE === 'burst') {
    await ball.burst(() => flyCards(ball.screenPos()));
    return;
  }
  await ball.open(flash); // 按钮亮起 → 上半球掀开 → 镜头探进球里
  finishIntro();
}
intro.addEventListener('click', () => enter(false));
if (SKIP) enter(true);
else
  import('./ball3d.js?v=11')
    .then((m) => {
      ball = m.createBall($('ballCanvas'), { theme: BALL_THEME });
      if (/[?&]test/.test(location.search)) Object.assign(window, { __ball: ball, __fly: () => flyCards(ball.screenPos()) }); // 自动化测试逐帧检查用
    })
    .catch((err) => console.warn('3D 精灵球加载失败', err));

/* ---------------- 菜单和页面切换 ---------------- */
const VIEWS = ['home', 'scan', 'library', 'rank', 'trade', 'badge'];
let onView = () => {};
const side = $('side');
const scrim = $('scrim');
function menu(open) {
  side.classList.toggle('open', open);
  scrim.hidden = !open;
}
$('menuBtn').addEventListener('click', () => menu(true));
scrim.addEventListener('click', () => menu(false));
function go(view) {
  if (!VIEWS.includes(view)) view = 'home';
  for (const v of VIEWS) $('v-' + v).hidden = v !== view;
  for (const a of side.querySelectorAll('[data-go]')) a.classList.toggle('on', a.dataset.go === view && a.closest('.side-nav'));
  menu(false);
  scrollTo(0, 0);
  onView(view);
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-go]');
  if (!a) return;
  e.preventDefault();
  history.replaceState(null, '', '#' + a.dataset.go);
  go(a.dataset.go);
});

/* ---------------- 词汇 ---------------- */
const TYPE_ZH = { Grass: '草', Fire: '火', Water: '水', Lightning: '雷', Psychic: '超', Fighting: '斗', Darkness: '恶', Metal: '钢', Dragon: '龙', Colorless: '无', Fairy: '妖' };
const SYM = { G: 'Grass', R: 'Fire', W: 'Water', L: 'Lightning', P: 'Psychic', F: 'Fighting', D: 'Darkness', M: 'Metal', N: 'Dragon', C: 'Colorless', Y: 'Fairy' };
const STAGE_ZH = { Basic: '基础', Stage1: '1 阶进化', Stage2: '2 阶进化' };
const TRAINER_ZH = { Item: '物品', Supporter: '支援者', Stadium: '竞技场', Tool: '宝可梦道具' };
const RARITY_ZH = {
  Common: '普通', Uncommon: '非普通', Rare: '稀有', 'Double rare': '双星稀有', 'Ultra Rare': '超稀有',
  'Illustration rare': '插画稀有', 'Special illustration rare': '特别插画稀有', 'Mega Hyper Rare': '超级进化 Hyper 稀有',
};
const isMega = (c) => /^Mega /.test(c.name) && c.suffix === 'ex';

function energy(type) {
  const s = el('span', 'e e-' + type, TYPE_ZH[type] || '?');
  s.title = TYPE_ZH[type] ? TYPE_ZH[type] + '属性' : type;
  return s;
}
/** 把 {G}{C} 这类能量符号换成小图标 */
function richText(node, text) {
  const parts = String(text).split(/(\{[A-Z]\})/);
  for (const p of parts) {
    const m = p.match(/^\{([A-Z])\}$/);
    if (m && SYM[m[1]]) node.appendChild(energy(SYM[m[1]]));
    else if (p) node.appendChild(document.createTextNode(p));
  }
  return node;
}

/* ---------------- 数据 ---------------- */
let CARDS = []; // 合并后的卡牌
let ZH = {};
const byId = new Map();

const [base, detail, zh] = await Promise.all(
  ['data/cards.json', 'data/cards-detail.json', 'data/cards-zh.json'].map((u) => fetch(u).then((r) => r.json())),
);
ZH = zh.cards;
for (const c of base.cards) {
  if (c.reject) continue;
  const d = detail.cards[c.id] || {};
  const card = { ...d, id: c.id, image: c.image, set: c.set, number: c.number, name: d.name || c.name };
  CARDS.push(card);
  byId.set(card.id, card);
}
$('homeSub').textContent = `${CARDS.length} 张 · ${[...new Set(CARDS.map((c) => c.set))].join('、')} · 英文原版`;

/* ---------------- 主页：几行卡牌，各自滚动、可拖动 ---------------- */
const ROWS = 5;
const SPEEDS = [0.028, -0.04, 0.02, -0.034, 0.024]; // 每毫秒移动的像素，正负表示方向
const rowsBox = $('rows');
const rowState = [];
// 打乱顺序，让每行混着不同的卡
const shuffled = [...CARDS].sort((a, b) => ((parseInt(a.number, 10) * 7919) % 188) - ((parseInt(b.number, 10) * 7919) % 188));
for (let r = 0; r < ROWS; r++) {
  const list = shuffled.filter((_, i) => i % ROWS === r);
  const row = el('div', 'row');
  const track = el('div', 'track');
  for (const c of [...list, ...list]) {
    const t = el('div', 'tile');
    t.dataset.id = c.id;
    const img = el('img');
    img.src = c.image;
    img.alt = c.name;
    img.loading = 'lazy';
    img.draggable = false;
    t.appendChild(img);
    track.appendChild(t);
  }
  row.appendChild(track);
  rowsBox.appendChild(row);
  const st = { row, track, pos: 0, v: SPEEDS[r % SPEEDS.length], hover: false, drag: null, touchUntil: 0, moved: 0 };
  rowState.push(st);

  row.addEventListener('mouseenter', () => {
    st.hover = true;
    row.classList.add('hot');
    rowsBox.classList.add('focus');
  });
  row.addEventListener('mouseleave', () => {
    st.hover = false;
    row.classList.remove('hot');
    rowsBox.classList.remove('focus');
    clearSel();
  });
  // 鼠标拖动（手机上用系统自带的横向滑动）
  row.addEventListener('pointerdown', (e) => {
    st.moved = 0;
    if (e.pointerType !== 'mouse') return;
    st.drag = { x: e.clientX, left: row.scrollLeft };
    row.classList.add('drag');
  });
  addEventListener('pointermove', (e) => {
    if (!st.drag) return;
    const dx = e.clientX - st.drag.x;
    st.moved = Math.max(st.moved, Math.abs(dx));
    row.scrollLeft = st.drag.left - dx;
    st.pos = row.scrollLeft;
  });
  addEventListener('pointerup', () => {
    st.drag = null;
    row.classList.remove('drag');
  });
  row.addEventListener('touchstart', () => (st.touchUntil = performance.now() + 2500), { passive: true });
  row.addEventListener('touchmove', () => (st.touchUntil = performance.now() + 2500), { passive: true });
  row.addEventListener('scroll', () => {
    // 用户自己滑动时，跟上实际位置
    if (Math.abs(row.scrollLeft - st.pos) > 3) st.pos = row.scrollLeft;
    wrap(st);
  });
  // 悬停的卡浮起来，跟着鼠标轻微倾斜
  row.addEventListener('mousemove', (e) => {
    const t = e.target.closest('.tile');
    if (!t) return;
    if (!t.classList.contains('sel')) {
      clearSel();
      t.classList.add('sel');
    }
    const b = t.getBoundingClientRect();
    t.style.setProperty('--ry', ((e.clientX - b.left) / b.width - 0.5) * 18 + 'deg');
    t.style.setProperty('--rx', (0.5 - (e.clientY - b.top) / b.height) * 18 + 'deg');
  });
  row.addEventListener('click', (e) => {
    const t = e.target.closest('.tile');
    if (!t || st.moved > 6) return;
    openCard(t.dataset.id, t.querySelector('img'));
  });
}
function clearSel() {
  for (const s of rowsBox.querySelectorAll('.tile.sel')) s.classList.remove('sel');
}
function wrap(st) {
  const half = st.track.scrollWidth / 2;
  if (half <= 0) return;
  if (st.pos >= half) st.pos -= half;
  else if (st.pos <= 0) st.pos += half;
  if (Math.abs(st.row.scrollLeft - st.pos) > 1) st.row.scrollLeft = st.pos;
}
// 初始位置放在中间，往哪个方向都能滚
requestAnimationFrame(() => {
  for (const st of rowState) {
    st.pos = st.track.scrollWidth / 4;
    st.row.scrollLeft = st.pos;
  }
});
let last = performance.now();
function tick(now) {
  const dt = Math.min(64, now - last);
  last = now;
  if (!$('v-home').hidden && $('modal').hidden) {
    for (const st of rowState) {
      if (st.hover || st.drag || now < st.touchUntil) continue;
      st.pos += st.v * dt;
      wrap(st);
      st.row.scrollLeft = st.pos;
    }
  }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

/* ---------------- 卡牌介绍 ---------------- */
let lang = 'orig';
let openId = null;
const modal = $('modal');

function renderInfo(c, info = $('mInfo'), extra) {
  const z = ZH[c.id] || {};
  const zh = lang === 'zh';
  info.textContent = '';

  const top = el('div', 'mi-top');
  const kind = c.category === 'Pokemon' ? (isMega(c) ? '超级进化宝可梦 ex' : `宝可梦 · ${STAGE_ZH[c.stage] || ''}${c.suffix === 'ex' ? ' · ex' : ''}`) : `训练家 · ${TRAINER_ZH[c.trainerType] || ''}`;
  top.appendChild(el('span', 'pill', kind));
  for (const t of c.types || []) {
    const s = el('span');
    s.append(energy(t), ` ${TYPE_ZH[t]}属性`);
    top.appendChild(s);
  }
  info.appendChild(top);

  const h = el('h2', '', zh ? z.name || c.name : c.name);
  info.appendChild(h);
  const decks = decksOf(c.id);
  const own = el('div', 'in-decks');
  own.appendChild(el('span', '', owned(c.id) ? `已收集 ×${owned(c.id)}` : '尚未收集'));
  for (const d of decks) own.appendChild(el('span', '', `${d.short} · 需要 ${d.need}`));
  info.appendChild(own);
  const sub = el('p', 'sub');
  sub.textContent = zh ? c.name : '';
  if (c.hp) sub.append(sub.textContent ? ' · ' : '', Object.assign(el('span', 'hp'), { textContent: `HP ${c.hp}` }));
  if (c.evolveFrom) sub.append(` · ${zh ? '由 ' + (z.evolveFrom || c.evolveFrom) + ' 进化' : 'Evolves from ' + c.evolveFrom}`);
  info.appendChild(sub);

  (c.abilities || []).forEach((a, i) => {
    const b = el('div', 'block');
    const h4 = el('h4');
    h4.append(el('span', 'ab', zh ? '特性' : 'Ability'), zh ? z.abilities?.[i]?.name || a.name : a.name);
    b.appendChild(h4);
    b.appendChild(richText(el('p'), zh ? z.abilities?.[i]?.effect || a.effect : a.effect));
    info.appendChild(b);
  });
  (c.attacks || []).forEach((a, i) => {
    const b = el('div', 'block');
    const h4 = el('h4');
    for (const t of a.cost || []) h4.appendChild(energy(t));
    h4.append(' ', zh ? z.attacks?.[i]?.name || a.name : a.name);
    if (a.damage != null) h4.appendChild(el('span', 'dmg', String(a.damage)));
    b.appendChild(h4);
    if (a.effect) b.appendChild(richText(el('p'), zh ? z.attacks?.[i]?.effect || a.effect : a.effect));
    info.appendChild(b);
  });
  if (c.effect) {
    const b = el('div', 'block');
    b.appendChild(richText(el('p'), zh ? z.effect || c.effect : c.effect));
    info.appendChild(b);
  }
  if (c.category === 'Pokemon') {
    const f = el('div', 'facts');
    const fact = (label, nodes) => {
      const d = el('div', '', label);
      const b = el('b');
      if (!nodes.length) b.textContent = '—';
      b.append(...nodes);
      d.appendChild(b);
      f.appendChild(d);
    };
    fact('弱点', (c.weaknesses || []).flatMap((w) => [energy(w.type), ' ' + w.value]));
    fact('抵抗力', (c.resistances || []).flatMap((w) => [energy(w.type), ' ' + w.value]));
    fact('撤退', c.retreat ? Array.from({ length: c.retreat }, () => energy('Colorless')) : ['0']);
    info.appendChild(f);
  }
  const meta = el('div', 'meta');
  const lines = [`${c.set} · No.${c.number}/132 · ${RARITY_ZH[c.rarity] || c.rarity || ''}`];
  if (c.illustrator) lines.push(`插画：${c.illustrator}`);
  if (c.price) lines.push(`TCGplayer 市场参考价：US$${c.price.usd.toFixed(2)}（${c.price.date}）`);
  meta.textContent = lines.join('\n');
  meta.style.whiteSpace = 'pre-line';
  info.appendChild(meta);

  const tr = el('button', 'tr-btn' + (zh ? ' on' : ''), zh ? '显示原文' : '翻译成中文');
  tr.type = 'button';
  tr.addEventListener('click', () => {
    lang = zh ? 'orig' : 'zh';
    renderInfo(c, info, extra);
  });
  info.appendChild(tr);
  if (zh) info.appendChild(el('p', 'tr-note', z.official ? '中文取自宝可梦官方中文卡牌资料（繁体转简体）。' : '这张卡暂未找到官方中文资料，中文为参考译文，未经官方核对。'));
  extra?.(info);
}

function openCard(id, fromImg) {
  const c = byId.get(id);
  if (!c) return;
  openId = id;
  const big = $('mImg');
  big.src = c.image;
  big.alt = c.name;
  renderInfo(c);
  modal.hidden = false;
  document.body.classList.add('lock');
  $('mInfo').scrollTop = 0;
  modal.querySelector('.modal-body').scrollTop = 0;
  // 卡片从原位置飞出来、翻转着放大到弹窗里
  requestAnimationFrame(() => {
    const to = big.getBoundingClientRect();
    if (fromImg && to.width) {
      const from = fromImg.getBoundingClientRect();
      const fly = el('img', 'flyer');
      fly.src = c.image;
      Object.assign(fly.style, { left: to.left + 'px', top: to.top + 'px', width: to.width + 'px' });
      document.body.appendChild(fly);
      const sx = from.width / to.width;
      fly.animate(
        [
          { transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${sx}) rotateY(0deg)`, transformOrigin: '0 0' },
          { transform: `translate(${(from.left - to.left) * 0.4}px, ${(from.top - to.top) * 0.4 - 30}px) scale(${(sx + 1) / 2}) rotateY(180deg)`, transformOrigin: '0 0', offset: 0.55 },
          { transform: 'translate(0,0) scale(1) rotateY(360deg)', transformOrigin: '0 0' },
        ],
        { duration: 650, easing: 'cubic-bezier(.3,.7,.2,1)' },
      ).onfinish = () => {
        fly.remove();
        modal.classList.add('show');
      };
      modal.classList.add('fly');
      requestAnimationFrame(() => modal.querySelector('.modal-bg').style.setProperty('opacity', '1'));
    } else {
      modal.classList.add('show');
    }
  });
}
function closeCard() {
  modal.classList.remove('show', 'fly');
  modal.querySelector('.modal-bg').style.removeProperty('opacity');
  modal.hidden = true;
  document.body.classList.remove('lock');
  openId = null;
}
modal.querySelector('.close').addEventListener('click', closeCard);
modal.querySelector('.modal-bg').addEventListener('click', closeCard);
addEventListener('keydown', (e) => e.key === 'Escape' && openId && closeCard());

/* ---------------- 牌库：筛选 ---------------- */
const FILTERS = [
  { key: 'cat', label: '类别', opts: [['all', '全部'], ['Pokemon', '宝可梦'], ['Trainer', '训练家']] },
  { key: 'type', label: '属性', opts: [['all', '全部'], ...Object.keys(TYPE_ZH).filter((t) => CARDS.some((c) => c.types?.includes(t))).map((t) => [t, TYPE_ZH[t]])] },
  { key: 'stage', label: '阶段', opts: [['all', '全部'], ['Basic', '基础'], ['Stage1', '1 阶'], ['Stage2', '2 阶'], ['ex', '宝可梦 ex'], ['mega', '超级进化']] },
  { key: 'trainer', label: '训练家', opts: [['all', '全部'], ['Item', '物品'], ['Supporter', '支援者'], ['Stadium', '竞技场'], ['Tool', '道具']] },
  { key: 'rarity', label: '稀有度', opts: [['all', '全部'], ...Object.keys(RARITY_ZH).filter((r) => CARDS.some((c) => c.rarity === r)).map((r) => [r, RARITY_ZH[r]])] },
];
const fv = Object.fromEntries(FILTERS.map((f) => [f.key, 'all']));
for (const f of FILTERS) {
  const row = el('div', 'frow');
  row.appendChild(el('b', '', f.label));
  for (const [v, label] of f.opts) {
    const b = el('button', 'chip' + (v === 'all' ? ' on' : ''));
    b.type = 'button';
    if (f.key === 'type' && v !== 'all') b.appendChild(energy(v));
    b.append(label);
    b.addEventListener('click', () => {
      fv[f.key] = v;
      if (f.key === 'trainer' && v !== 'all') setFilter('cat', 'Trainer');
      if ((f.key === 'type' || f.key === 'stage') && v !== 'all') setFilter('cat', 'Pokemon');
      for (const x of row.querySelectorAll('.chip')) x.classList.toggle('on', x === b);
      renderGrid();
    });
    row.appendChild(b);
  }
  row.dataset.key = f.key;
  $('filters').appendChild(row);
}
function setFilter(key, v) {
  fv[key] = v;
  const row = $('filters').querySelector(`[data-key="${key}"]`);
  const i = FILTERS.find((f) => f.key === key).opts.findIndex((o) => o[0] === v);
  [...row.querySelectorAll('.chip')].forEach((x, j) => x.classList.toggle('on', j === i));
}
function match(c) {
  if (fv.cat !== 'all' && c.category !== fv.cat) return false;
  if (fv.type !== 'all' && !c.types?.includes(fv.type)) return false;
  if (fv.stage === 'ex' && c.suffix !== 'ex') return false;
  if (fv.stage === 'mega' && !isMega(c)) return false;
  if (['Basic', 'Stage1', 'Stage2'].includes(fv.stage) && c.stage !== fv.stage) return false;
  if (fv.trainer !== 'all' && c.trainerType !== fv.trainer) return false;
  if (fv.rarity !== 'all' && c.rarity !== fv.rarity) return false;
  const q = $('q').value.trim().toLowerCase();
  if (q && !(c.name.toLowerCase().includes(q) || c.number.includes(q) || (ZH[c.id]?.name || '').includes(q))) return false;
  return true;
}
function renderGrid() {
  const list = CARDS.filter(match);
  $('count').textContent = `共 ${list.length} 张`;
  const grid = $('grid');
  grid.textContent = '';
  for (const c of list) {
    const t = el('div', 'gtile');
    const img = el('img');
    img.src = c.image;
    img.alt = c.name;
    img.loading = 'lazy';
    const p = el('p');
    p.append(el('b', '', c.name), el('span', '', `No.${c.number} · ${RARITY_ZH[c.rarity] || ''}`));
    t.append(img, p);
    t.addEventListener('click', () => openCard(c.id, img));
    grid.appendChild(t);
  }
}
$('q').addEventListener('input', renderGrid);
renderGrid();

/* ---------------- 收藏：localStorage 记住已收集的卡 ---------------- */
const KEY = 'cardscanner.collection.v1';
let COL = {};
try {
  COL = JSON.parse(localStorage.getItem(KEY)) || null;
} catch {
  COL = null;
}
if (!COL) {
  COL = {};
  let old = null;
  try {
    old = JSON.parse(localStorage.getItem('pokemon-demo-deck-v1'))?.have; // 旧版（基础版 / 增强版）记下的已有张数
  } catch {
    old = null;
  }
  if (old && Object.keys(old).length) {
    for (const [id, n] of Object.entries(old)) if (n > 0) COL[id] = n;
  } else {
    // 第一次打开：用示例卡组里“已有”的数量做起点
    const deck = await fetch('data/deck.json').then((r) => r.json()).catch(() => ({ cards: [] }));
    for (const c of deck.cards) if (c.have) COL[c.id] = c.have;
  }
  localStorage.setItem(KEY, JSON.stringify(COL));
}
const saveCol = () => localStorage.setItem(KEY, JSON.stringify(COL));
function owned(id) {
  return COL[id] || 0;
}
function addOwned(id) {
  COL[id] = owned(id) + 1;
  saveCol();
  renderMine();
}

/* ---------------- 阵容（牌组）：只用卡库里有的卡，同名最多 4 张 ---------------- */
const DECKS = [
  {
    title: '超级路卡利欧 ex · 格斗速攻',
    short: '路卡利欧阵容',
    idea: '利欧路进化成超级路卡利欧 ex，用「波动突刺」把弃牌区的斗能量附到备战宝可梦身上，再用「超级勇气」打出 270 伤害；战斗锣找斗属性宝可梦和能量，力量蛋白饮让斗属性招式再加 30。',
    cards: [['me01-076', 4], ['me01-077', 3], ['me01-072', 2], ['me01-073', 2], ['me01-075', 2], ['me01-074', 2], ['me01-116', 4], ['me01-124', 3], ['me01-119', 4], ['me01-114', 2], ['me01-131', 4], ['me01-121', 2]],
    energy: ['基本斗能量', 12],
  },
  {
    title: '超级沙奈朵 ex · 超能控场',
    short: '沙奈朵阵容',
    idea: '拉鲁拉丝 → 奇鲁莉安 → 超级沙奈朵 ex，神奇糖果可以跳过 1 阶直接进化；好友宝芬快速铺场，神秘花园帮超属性卡组补手牌。',
    cards: [['me01-058', 4], ['me01-059', 3], ['me01-060', 3], ['me01-125', 3], ['me01-122', 2], ['me01-119', 4], ['me01-131', 4], ['me01-167', 3], ['me01-173', 2], ['me01-114', 2]],
    energy: ['基本超能量', 10],
  },
  {
    title: '超级阿勃梭鲁 ex · 恶属性干扰',
    short: '阿勃梭鲁阵容',
    idea: '超级阿勃梭鲁 ex 是基础宝可梦，上场就能打；配合花岩怪和险恶废墟，让对手铺场时掉血，再用「死亡终局」收掉身上正好 6 个伤害指示物的宝可梦。',
    cards: [['me01-086', 3], ['me01-087', 2], ['me01-127', 2], ['me01-119', 4], ['me01-114', 2], ['me01-131', 4], ['me01-130', 2], ['me01-123', 2]],
    energy: ['基本恶能量', 10],
  },
];
for (const d of DECKS) {
  const perName = {};
  for (const [id, n] of d.cards) perName[byId.get(id).name] = (perName[byId.get(id).name] || 0) + n;
  console.assert(Object.values(perName).every((n) => n <= 4), d.title);
}
function decksOf(id) {
  return DECKS.filter((d) => d.cards.some(([x]) => x === id)).map((d) => ({ short: d.short, need: d.cards.find(([x]) => x === id)[1] }));
}

/* ---------------- 牌库 · 我的 ---------------- */
const cname = (c) => (lang === 'zh' ? ZH[c.id]?.name || c.name : c.name);
function renderMine() {
  const have = CARDS.filter((c) => owned(c.id)).length;
  const head = $('mineHead');
  head.textContent = '';
  const stat = (n, label) => {
    const d = el('div');
    d.append(el('b', '', String(n)), el('span', '', label));
    head.appendChild(d);
  };
  stat(`${have}/${CARDS.length}`, '已收集种类');
  stat(Object.values(COL).reduce((a, b) => a + b, 0), '收藏总张数');
  const done = DECKS.filter((d) => d.cards.every(([id, n]) => owned(id) >= n)).length;
  stat(`${done}/${DECKS.length}`, '已集齐阵容');

  const box = $('decks');
  box.textContent = '';
  for (const d of DECKS) {
    const need = d.cards.reduce((s, [, n]) => s + n, 0);
    const got = d.cards.reduce((s, [id, n]) => s + Math.min(owned(id), n), 0);
    const card = el('div', 'deck');
    card.append(el('h3', '', d.title), el('p', '', d.idea));
    const prog = el('div', 'prog');
    const bar = el('i');
    bar.style.width = (got / need) * 100 + '%';
    prog.appendChild(bar);
    card.append(el('p', 'deck-total', `已有 ${got} / ${need} 张（不含基本能量）`), prog);
    const list = el('div', 'deck-list');
    for (const [id, n] of d.cards) {
      const c = byId.get(id);
      const h = Math.min(owned(id), n);
      const row = el('div', 'dl ' + (h >= n ? 'have' : 'missing'));
      const img = el('img');
      img.src = c.image;
      img.alt = c.name;
      img.loading = 'lazy';
      const sp = el('span');
      sp.append(el('b', '', `×${n} `), cname(c));
      row.append(img, sp, el('em', '', h >= n ? '已齐' : `缺 ${n - h}`));
      row.addEventListener('click', () => openCard(id, img));
      list.appendChild(row);
    }
    const en = el('div', 'dl energy');
    en.append(el('b', '', `×${d.energy[1]} `), `${d.energy[0]}（不在卡库）`);
    list.appendChild(en);
    card.appendChild(list);
    box.appendChild(card);
  }

  const grid = $('mineGrid');
  grid.textContent = '';
  for (const c of CARDS) {
    const n = owned(c.id);
    const t = el('div', 'gtile' + (n ? '' : ' missing'));
    const img = el('img');
    img.src = c.image;
    img.alt = c.name;
    img.loading = 'lazy';
    const p = el('p');
    p.append(el('b', '', cname(c)), el('span', '', `No.${c.number}`));
    t.append(img, p);
    if (n) t.appendChild(el('span', 'own', '×' + n));
    t.addEventListener('click', () => openCard(c.id, img));
    grid.appendChild(t);
  }
}
renderMine();
$('libTabs').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  for (const x of $('libTabs').children) x.classList.toggle('on', x === b);
  $('libMine').hidden = b.dataset.t !== 'mine';
  $('libCards').hidden = b.dataset.t !== 'cards';
});

/* ---------------- 扫卡识别 ---------------- */
const scanBox = $('scanResult');
function scanMsg(title, text) {
  clearInterval(showTimer);
  scanBox.textContent = '';
  const d = el('div', 'miss-box');
  const w = el('div');
  w.append(el('b', '', title), el('p', '', text));
  d.appendChild(w);
  scanBox.appendChild(d);
}
/** 待机：慢慢转动的 3D 展示卡（背面是卡背），每转一圈换一张卡库里的卡 */
let showTimer = 0;
function scanIdle() {
  clearInterval(showTimer);
  scanBox.textContent = '';
  const box = el('div', 'showcase');
  const w = el('div');
  const card = el('div', 'show-card');
  const front = el('img');
  const back = el('div', 'back'); // 卡背用自己画的黑金图案
  back.appendChild(el('span', 'mini-coin big'));
  card.append(front, back);
  const cap = el('p', 'cap');
  const pickShow = () => {
    const c = CARDS[Math.floor(Math.random() * CARDS.length)];
    front.src = c.image;
    front.alt = c.name;
    // 卡名等正面转回来时再换
    setTimeout(() => {
      cap.textContent = '';
      cap.append(el('b', '', ZH[c.id]?.name || c.name), '把卡牌放进左边的金框里，识别到的卡会在这里显示完整介绍');
    }, first ? 0 : 1500);
    first = false;
  };
  let first = true;
  pickShow();
  // 每圈 6 秒，背面朝前时（转到一半）换卡，看不到换的瞬间
  setTimeout(() => {
    pickShow();
    showTimer = setInterval(pickShow, 6000);
  }, 3000);
  w.append(card, cap);
  box.appendChild(w);
  scanBox.appendChild(box);
}

/* 最近识别（最多 10 张，存在本机）和收藏进度 */
const RKEY = 'cardscanner.recent.v1';
let RECENT = [];
try {
  RECENT = JSON.parse(localStorage.getItem(RKEY)) || [];
} catch {
  RECENT = [];
}
function pushRecent(id) {
  RECENT = [id, ...RECENT.filter((x) => x !== id)].slice(0, 10);
  localStorage.setItem(RKEY, JSON.stringify(RECENT));
  renderRecent();
}
function renderRecent() {
  const box = $('recent');
  box.textContent = '';
  const list = RECENT.map((id) => byId.get(id)).filter(Boolean);
  if (!list.length) return box.appendChild(el('p', 'none', '还没有识别过卡牌。识别到的卡会出现在这里，点一下可以再看介绍。'));
  for (const c of list) {
    const img = el('img');
    img.src = c.image;
    img.alt = c.name;
    img.title = ZH[c.id]?.name || c.name;
    img.addEventListener('click', () => openCard(c.id, img));
    box.appendChild(img);
  }
}
function renderScanProgress() {
  const have = CARDS.filter((c) => owned(c.id)).length;
  const box = $('scanProgress');
  box.textContent = '';
  const ring = el('div', 'ring');
  ring.style.setProperty('--p', ((have / CARDS.length) * 100).toFixed(1));
  const inner = el('div');
  const t = el('b', '', String(have));
  t.appendChild(el('small', '', `/ ${CARDS.length}`));
  inner.appendChild(t);
  ring.appendChild(inner);
  const p = el('p', '', '已收集种类 · ');
  const a = el('a', '', '查看我的');
  a.href = '#library';
  a.dataset.go = 'library';
  p.appendChild(a);
  box.append(ring, p);
}
renderRecent();
renderScanProgress();

let checkLine = null;
function showScan(hit) {
  checkLine = null;
  if (!hit) return scanIdle();
  if (hit === 'unknown') return scanMsg('未识别到卡牌', '请把卡牌摆正、放满金框，避开反光后再试。');
  if (hit.outside) {
    const o = hit.outside;
    const name = o.name_en && o.name && o.name_en !== o.name ? `${o.name}（${o.name_en}）` : o.name_en || o.name || '未知卡牌';
    return scanMsg(name, `识别出来了，但这张卡不在当前卡牌库（超级进化 ME01）里。${o.set_name || o.set_code ? '系列：' + (o.set_name || o.set_code) : ''}`);
  }
  clearInterval(showTimer);
  const c = byId.get(hit.card.id);
  pushRecent(c.id);
  scanBox.textContent = '';
  const wrap = el('div', 'scan-card');
  const img = el('img');
  img.src = c.image;
  img.alt = c.name;
  img.addEventListener('click', () => openCard(c.id, img));
  const info = el('div', 'm-info');
  const ds = decksOf(c.id);
  const lacking = ds.filter((d) => owned(c.id) < d.need);
  const v = el('span', 'verdict ' + (!ds.length ? 'skip' : lacking.length ? '' : 'complete'), !ds.length ? '不在阵容里，可以收藏' : lacking.length ? '阵容需要，建议保留' : '阵容已集齐');
  checkLine = el('p', 'check', hit.cloud ? '云端识别' : '本地识别');
  info.append(v, checkLine);
  wrap.append(img, info);
  scanBox.appendChild(wrap);
  renderInfo(c, info, (box) => {
    box.prepend(v, checkLine);
    const btn = el('button', 'collect', '收进「我的」');
    btn.type = 'button';
    btn.addEventListener('click', () => {
      addOwned(c.id);
      renderScanProgress();
      btn.textContent = `已收藏（共 ${owned(c.id)} 张）`;
      btn.disabled = true;
    });
    box.appendChild(btn);
  });
}
scanIdle();
let scanner = null;
onView = async (view) => {
  if (view !== 'scan') return scanner?.scanning && scanner.stop('已暂停');
  if (!scanner) {
    const m = await import('./scan-dark.js');
    scanner = m.createScanner({
      video: $('video'),
      guide: $('guide'),
      status: $('status'),
      button: $('startBtn'),
      onResult: showScan,
      onScanning: (on) => $('v-scan').classList.toggle('live', on),
      onCheck: (text, tone) => {
        if (checkLine) {
          checkLine.textContent = text;
          checkLine.dataset.tone = tone;
        }
      },
    });
  }
  scanner.prepare();
};
// 刷新后只要播放开场（没带 ?skip），一律从主页进入，不停在刷新前的页面
if (!SKIP && location.hash && location.hash !== '#home') history.replaceState(null, '', location.pathname + location.search);
go(SKIP ? location.hash.slice(1) : 'home');
