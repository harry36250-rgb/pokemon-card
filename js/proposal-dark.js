// 改版提案页：开场精灵球动画、卡牌墙主页、卡牌介绍（原文 / 中文）、牌库筛选和示例阵容。
// 卡牌资料来自 TCGdex（data/cards-detail.json），中文为非官方翻译（data/cards-zh.json）。

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* ---------------- 开场：黑金精灵球硬币 ---------------- */
const BALL = `<svg viewBox="0 0 200 200" aria-hidden="true">
  <defs>
    <linearGradient id="gd" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff1c4"/><stop offset=".3" stop-color="#d9b46a"/><stop offset=".55" stop-color="#7a5a20"/><stop offset=".8" stop-color="#e9cd86"/><stop offset="1" stop-color="#9c7530"/></linearGradient>
    <radialGradient id="bk" cx=".38" cy=".3" r=".85"><stop offset="0" stop-color="#3b3427"/><stop offset=".45" stop-color="#14110c"/><stop offset="1" stop-color="#000"/></radialGradient>
    <linearGradient id="tp" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a2318"/><stop offset="1" stop-color="#0b0906"/></linearGradient>
  </defs>
  <circle cx="100" cy="100" r="97" fill="url(#bk)"/>
  <path d="M5 100a95 95 0 0 1 190 0z" fill="url(#tp)"/>
  <circle cx="100" cy="100" r="95" fill="none" stroke="url(#gd)" stroke-width="5"/>
  <circle cx="100" cy="100" r="86" fill="none" stroke="url(#gd)" stroke-width="1.2" stroke-dasharray="1.5 4.5" opacity=".9"/>
  <path d="M22 72a82 82 0 0 1 52-50" fill="none" stroke="#fff6d6" stroke-width="4" stroke-linecap="round" opacity=".35"/>
  <rect x="4" y="94" width="192" height="12" fill="#050403" stroke="url(#gd)" stroke-width="2.5"/>
  <circle cx="100" cy="100" r="30" fill="#050403" stroke="url(#gd)" stroke-width="5"/>
  <circle cx="100" cy="100" r="17" fill="url(#bk)" stroke="url(#gd)" stroke-width="3"/>
  <circle cx="94" cy="94" r="4" fill="#fff6d6" opacity=".5"/>
</svg>`;

const intro = $('intro');
for (const n of intro.querySelectorAll('.half, .face.back')) n.innerHTML = BALL;
const edge = intro.querySelector('.edge');
for (let z = -8; z <= 8; z += 1) {
  const i = el('i');
  i.style.transform = `translateZ(${z}px)`;
  edge.appendChild(i);
}
function sparks() {
  const wrap = intro.querySelector('.coinwrap');
  for (let i = 0; i < 26; i++) {
    const s = el('i', 'spark');
    wrap.appendChild(s);
    const a = (i / 26) * Math.PI * 2;
    const d = 140 + Math.random() * 200;
    s.animate(
      [{ transform: 'translate(-50%,-50%)', opacity: 1 }, { transform: `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d}px) scale(.2)`, opacity: 0 }],
      { duration: 700 + Math.random() * 500, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'forwards' },
    );
  }
}
function enter(fast) {
  if (intro.classList.contains('open') || intro.classList.contains('shake')) return;
  if (fast) {
    intro.classList.add('open', 'done');
    document.body.classList.add('entering');
    return setTimeout(() => intro.remove(), 500);
  }
  intro.classList.add('shake'); // 先抖一下，再裂开
  setTimeout(() => {
    intro.classList.remove('shake');
    intro.classList.add('open');
    sparks();
  }, 220);
  setTimeout(() => {
    document.body.classList.add('entering');
    intro.classList.add('done');
  }, 1150);
  setTimeout(() => intro.remove(), 1800);
}
intro.addEventListener('click', () => enter(false));
intro.querySelector('.skip').addEventListener('click', (e) => {
  e.stopPropagation();
  enter(true);
});
if (/skip/.test(location.search)) enter(true);

/* ---------------- 菜单和页面切换 ---------------- */
const VIEWS = ['home', 'scan', 'library', 'rank', 'trade', 'badge'];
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
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-go]');
  if (!a) return;
  e.preventDefault();
  history.replaceState(null, '', '#' + a.dataset.go);
  go(a.dataset.go);
});
go(location.hash.slice(1));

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

function renderInfo(c) {
  const z = ZH[c.id] || {};
  const zh = lang === 'zh';
  const info = $('mInfo');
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
    renderInfo(c);
  });
  info.appendChild(tr);
  if (zh) info.appendChild(el('p', 'tr-note', '宝可梦名称按官方简体中文译名；招式和效果为 Claude 翻译，非官方译文。'));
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

/* ---------------- 牌库：示例阵容 ---------------- */
const DECKS = [
  {
    title: '超级路卡利欧 ex · 格斗速攻',
    idea: '利欧路进化成超级路卡利欧 ex，用「波导刺拳」把弃牌区的斗能量贴到备战区，再用「超级勇气」打出 270 伤害；格斗锣找能量和宝可梦，高级力量专家让斗属性招式再加 30。',
    cards: [['me01-076', 4], ['me01-077', 3], ['me01-072', 2], ['me01-073', 2], ['me01-075', 2], ['me01-074', 2], ['me01-116', 4], ['me01-124', 3], ['me01-119', 4], ['me01-114', 2], ['me01-131', 4], ['me01-121', 2]],
    energy: ['基本斗能量', 12],
  },
  {
    title: '超级沙奈朵 ex · 超能控场',
    idea: '拉鲁拉丝 → 奇鲁莉安 → 超级沙奈朵 ex，神奇糖果可以跳过 1 阶直接进化；友好宝芬快速铺场，神秘花园帮超属性卡组补手牌。',
    cards: [['me01-058', 4], ['me01-059', 3], ['me01-060', 3], ['me01-125', 3], ['me01-122', 2], ['me01-119', 4], ['me01-131', 4], ['me01-167', 3], ['me01-173', 2], ['me01-114', 2]],
    energy: ['基本超能量', 10],
  },
  {
    title: '超级阿勃梭鲁 ex · 恶属性干扰',
    idea: '超级阿勃梭鲁 ex 是基础宝可梦，上场就能打；配合花岩怪和危险遗迹，让对手铺场时掉血，再用「终焉时刻」收掉正好 6 个伤害指示物的宝可梦。',
    cards: [['me01-086', 3], ['me01-087', 2], ['me01-127', 2], ['me01-119', 4], ['me01-114', 2], ['me01-131', 4], ['me01-130', 2], ['me01-123', 2]],
    energy: ['基本恶能量', 10],
  },
];
for (const d of DECKS) {
  // 校验：同名卡最多 4 张
  const perName = {};
  for (const [id, n] of d.cards) perName[byId.get(id).name] = (perName[byId.get(id).name] || 0) + n;
  console.assert(Object.values(perName).every((n) => n <= 4), d.title);
  const box = el('div', 'deck');
  box.append(el('h3', '', d.title), el('p', '', d.idea));
  const list = el('div', 'deck-list');
  for (const [id, n] of d.cards) {
    const c = byId.get(id);
    const row = el('div', 'dl');
    const img = el('img');
    img.src = c.image;
    img.alt = c.name;
    img.loading = 'lazy';
    const s = el('span');
    s.append(el('b', '', `×${n} `), c.name);
    row.append(img, s);
    row.addEventListener('click', () => openCard(id, img));
    list.appendChild(row);
  }
  const en = el('div', 'dl energy');
  en.append(el('b', '', `×${d.energy[1]} `), `${d.energy[0]}（不在卡库）`);
  list.appendChild(en);
  box.appendChild(list);
  const total = d.cards.reduce((s, [, n]) => s + n, 0) + d.energy[1];
  box.appendChild(el('p', 'deck-total', `已列出 ${total} 张，剩下 ${60 - total} 张可按喜好补充训练家卡，凑满 60 张。`));
  $('decks').appendChild(box);
}
$('libTabs').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  for (const x of $('libTabs').children) x.classList.toggle('on', x === b);
  $('libCards').hidden = b.dataset.t !== 'cards';
  $('libDecks').hidden = b.dataset.t !== 'decks';
});
