// 云端兜底识别（云端增强版才启用）：本地认不出或没把握时，把拉正后的卡面发给云端视觉大模型，
// 读出卡名、编号、系列，再对回本地卡牌库。
import { CONFIG } from './config.js';
import { imageDataToCanvas } from './preprocess.js';

/** 页面用 <meta name="cloud-url" content="..."> 打开云端兜底；没有这个标签就是纯本地版 */
export function cloudUrl() {
  if (typeof document === 'undefined') return '';
  const m = document.querySelector('meta[name="cloud-url"]');
  return (m && m.content.trim()) || '';
}

/** @param {ImageData} image 拉正后的卡面 @returns {Promise<object>} 模型读到的卡牌信息 */
export async function askCloud(url, image) {
  const canvas = imageDataToCanvas(image);
  const blob = canvas.convertToBlob
    ? await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 })
    : await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
  const dataUrl = await new Promise((resolve) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.readAsDataURL(blob);
  });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), CONFIG.CLOUD_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: dataUrl }),
      signal: ctrl.signal,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || `云端返回 ${res.status}`);
    return json;
  } catch (err) {
    if (err.name === 'AbortError') throw new Error('云端识别超时');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’`]/g, "'")
    .replace(/[^a-z0-9']+/g, ' ')
    .trim();
const num = (s) => {
  const m = String(s || '').match(/\d+/);
  return m ? String(+m[0]) : null;
};

/**
 * 把云端读到的卡对回卡牌库。
 * 先按英文卡名找；同名有多张（普通版、闪卡版）时，编号一致的优先，其次取本地打分靠前的那张。
 * @param {object} info 云端结果 @param {object[]} cards 卡牌库 @param {Array<{card:object}>} localTop 本地 topK
 * @returns {object|null} 卡库里的卡；不在卡库里返回 null
 */
export function matchCloud(info, cards, localTop = []) {
  if (!info || !info.is_card) return null;
  const names = [info.name_en, info.name].map(norm).filter(Boolean);
  const same = cards.filter((c) => !c.reject && names.includes(norm(c.name)));
  if (!same.length) return null;
  const n = num(info.number);
  const byNumber = n && same.find((c) => num(c.number) === n);
  if (byNumber) return byNumber;
  const ranked = localTop.map((t) => t.card).find((c) => same.includes(c));
  return ranked || same[0];
}
