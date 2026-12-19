// 目标卡组：预设卡组来自 data/deck.json，收集进度存在浏览器本地（刷新不丢）。
// 每张识别出的卡有三种状态：need 需要（还缺）、complete 已集齐、skip 不在卡组里。
// deck.json 格式：{ "name": "...", "cards": [ { "id": "me01-077", "need": 2, "have": 0 }, ... ] }

const KEY = 'pokemon-demo-deck-v1';

export class Deck {
  constructor(deck, storage = globalThis.localStorage) {
    this.name = deck.name || '目标卡组';
    this.preset = deck.cards.map((c) => ({ id: c.id, need: c.need ?? c.count ?? 1, have: c.have ?? 0 }));
    this.storage = storage;
    this.history = []; // 收下过的卡 id，用于撤销
    this.have = new Map(this.preset.map((c) => [c.id, c.have]));
    try {
      const saved = JSON.parse(this.storage?.getItem(KEY) || 'null');
      if (saved && saved.name === this.name) for (const [id, n] of Object.entries(saved.have)) if (this.have.has(id)) this.have.set(id, n);
    } catch {
      /* 本地存储不可用时只是不保存进度 */
    }
  }

  _save() {
    try {
      this.storage?.setItem(KEY, JSON.stringify({ name: this.name, have: Object.fromEntries(this.have) }));
    } catch {
      /* 忽略 */
    }
  }

  /** @returns {{status: 'need'|'complete'|'skip', need: number, have: number}} */
  check(cardId) {
    const entry = this.preset.find((c) => c.id === cardId);
    if (!entry) return { status: 'skip', need: 0, have: 0 };
    const have = this.have.get(cardId);
    return { status: have >= entry.need ? 'complete' : 'need', need: entry.need, have };
  }

  collect(cardId) {
    if (!this.have.has(cardId)) return;
    this.have.set(cardId, this.have.get(cardId) + 1);
    this.history.push(cardId);
    this._save();
  }

  undo() {
    const id = this.history.pop();
    if (!id) return null;
    this.have.set(id, Math.max(0, this.have.get(id) - 1));
    this._save();
    return id;
  }

  reset() {
    this.preset.forEach((c) => this.have.set(c.id, c.have));
    this.history = [];
    this._save();
  }

  /** 卡组列表与总进度（按张数计） */
  summary() {
    const rows = this.preset.map((c) => ({ ...c, have: this.have.get(c.id) }));
    const need = rows.reduce((s, r) => s + r.need, 0);
    const have = rows.reduce((s, r) => s + Math.min(r.have, r.need), 0);
    return { rows, need, have };
  }
}
