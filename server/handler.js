// 云端识别转发：网页把拉正后的卡面图发过来，这里加上 API 密钥转给视觉大模型，
// 让模型读出卡名、编号、系列，整理成 JSON 返回。密钥只存在服务端环境变量里，不进网页。
//
// API_BASE 是 anthropic.com 时用 Claude 原生接口，其他用 OpenAI 兼容格式（/chat/completions）：
//   通义千问 VL（国际版/新加坡）：API_BASE=https://dashscope-intl.aliyuncs.com/compatible-mode/v1  MODEL=qwen3-vl-flash
//   通义千问 VL（国内版百炼）：  API_BASE=https://dashscope.aliyuncs.com/compatible-mode/v1       MODEL=qwen3-vl-flash
//   Claude：     API_BASE=https://api.anthropic.com/v1                          MODEL=claude-haiku-5-5
// 其他兼容 OpenAI 格式、支持看图的模型也可以。

const PROMPT = `这是一张宝可梦集换式卡牌（Pokémon TCG）的照片，可能是英文、日文或中文版。
请读出卡面信息，只返回一个 JSON 对象，不要任何其他文字：
{
  "is_card": true/false,          // 画面里是不是一张宝可梦卡牌正面（卡背、其他东西都算 false）
  "name": "卡面上印的名字，原文",
  "name_en": "对应的英文官方卡名，例如 Mega Lucario ex、Lillie's Determination；不确定就给最可能的",
  "number": "左下角或右下角的编号，例如 077/132 或 210/063；看不清就 null",
  "set_code": "系列代号，例如 M1L、me01、SV10；看不清就 null",
  "set_name": "系列名，例如 Mega Brave / Mega Evolution；不确定就 null",
  "language": "en / ja / zh / ko / 其他",
  "confidence": 0 到 1 之间的数字，表示你对卡名的把握
}`;

const MAX_IMAGE_BYTES = 600 * 1024; // data URL 长度上限，防止被拿来传大图

export function corsHeaders(origin, allowed) {
  const ok = !allowed || allowed === '*' || allowed.split(',').map((s) => s.trim()).includes(origin);
  return {
    'Access-Control-Allow-Origin': ok ? origin || '*' : 'null',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

/** 从模型回复里取出 JSON（有的模型会包一层 ```json） */
export function parseModelJson(text) {
  const m = String(text).match(/\{[\s\S]*\}/);
  if (!m) throw new Error('模型没有返回 JSON');
  const j = JSON.parse(m[0]);
  const str = (v) => (v == null || v === '' || v === 'null' ? null : String(v).trim());
  return {
    is_card: j.is_card !== false,
    name: str(j.name),
    name_en: str(j.name_en),
    number: str(j.number),
    set_code: str(j.set_code),
    set_name: str(j.set_name),
    language: str(j.language),
    confidence: Number.isFinite(+j.confidence) ? +j.confidence : null,
  };
}

/**
 * @param {{image:string}} body  image 是 data:image/jpeg;base64,... 
 * @param {{API_BASE:string, API_KEY:string, MODEL:string}} env
 * @param {typeof fetch} fetchImpl
 */
export async function recognize(body, env, fetchImpl = fetch) {
  const image = body && body.image;
  if (typeof image !== 'string' || !/^data:image\/(jpeg|png|webp);base64,/.test(image)) {
    return { status: 400, json: { error: '缺少 image（data URL）' } };
  }
  if (image.length > MAX_IMAGE_BYTES) return { status: 413, json: { error: '图片太大' } };
  if (!env.API_KEY || !env.API_BASE || !env.MODEL) return { status: 500, json: { error: '服务端没有配置 API_BASE / API_KEY / MODEL' } };

  const t0 = Date.now();
  const anthropic = /anthropic\.com/.test(env.API_BASE);
  // MODEL 可以写多个（逗号分隔），前一个报“模型不存在/没开通”就自动换下一个
  const models = String(env.MODEL).split(',').map((m) => m.trim()).filter(Boolean);
  let res, model;
  const attempts = [];
  for (model of models) {
    const e = { ...env, MODEL: model };
    res = anthropic ? await callAnthropic(image, e, fetchImpl) : await callOpenAI(image, e, fetchImpl);
    if (res.ok || ![400, 403, 404].includes(res.status) || model === models[models.length - 1]) break;
    const peek = await res.clone().text();
    attempts.push(`${model}: ${res.status} ${peek.slice(0, 120)}`);
    if (!/model_not_found|not.?exist|not found|Unpurchased/i.test(peek)) break;
  }
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300);
    return { status: 502, json: { error: `模型接口返回 ${res.status}`, model, detail, attempts } };
  }
  const data = await res.json();
  let content;
  if (anthropic) {
    content = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  } else {
    const msg = data.choices && data.choices[0] && data.choices[0].message;
    const c = msg && msg.content;
    content = Array.isArray(c) ? c.map((p) => p.text || '').join('') : c;
  }
  try {
    return { status: 200, json: { ...parseModelJson(content), model, ms: Date.now() - t0, usage: data.usage || null } };
  } catch (err) {
    const stop = data.stop_reason || (data.choices && data.choices[0] && data.choices[0].finish_reason) || null;
    return { status: 502, json: { error: err.message, stop, raw: String(content || '').slice(0, 300) } };
  }
}

// Claude 用原生 Messages 接口（比 OpenAI 兼容层稳定）
function callAnthropic(image, env, fetchImpl) {
  const [, mediaType, data] = image.match(/^data:(image\/[a-z]+);base64,(.*)$/);
  return fetchImpl(env.API_BASE.replace(/\/$/, '') + '/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': env.API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: env.MODEL,
      max_tokens: 2048,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: mediaType, data } },
            { type: 'text', text: PROMPT },
          ],
        },
      ],
    }),
  });
}

// 通义千问等 OpenAI 兼容接口
function callOpenAI(image, env, fetchImpl) {
  return fetchImpl(env.API_BASE.replace(/\/$/, '') + '/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.API_KEY}` },
    body: JSON.stringify({
      model: env.MODEL,
      max_tokens: 2048,
      // 千问 3 系列默认可能开“思考”，读卡名用不着，关掉更快更省
      ...(/^qwen3/i.test(env.MODEL) ? { enable_thinking: false } : {}),
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image_url', image_url: { url: image } },
            { type: 'text', text: PROMPT },
          ],
        },
      ],
    }),
  });
}

/** 通用的 Request → Response 处理（Cloudflare Workers、Deno、Node 18+ 都能用） */
export async function handle(request, env, fetchImpl = fetch) {
  const origin = request.headers.get('Origin') || '';
  const cors = corsHeaders(origin, env.ALLOWED_ORIGINS);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  // GET /models：列出账号能用的模型名（只有模型名，不含密钥），方便排查
  if (request.method === 'GET' && new URL(request.url).pathname.endsWith('/models') && env.API_BASE && !/anthropic\.com/.test(env.API_BASE)) {
    const r = await fetchImpl(env.API_BASE.replace(/\/$/, '') + '/models', { headers: { Authorization: `Bearer ${env.API_KEY}` } });
    const j = await r.json().catch(() => ({}));
    const ids = (j.data || []).map((m) => m.id).sort();
    return new Response(JSON.stringify({ status: r.status, using: env.MODEL, models: ids, error: ids.length ? undefined : j }), {
      status: 200,
      headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' },
    });
  }
  if (request.method !== 'POST') return new Response('POST /recognize', { status: 405, headers: cors });
  if (cors['Access-Control-Allow-Origin'] === 'null') {
    return new Response(JSON.stringify({ error: '来源网站不在 ALLOWED_ORIGINS 里' }), { status: 403, headers: cors });
  }
  let body;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  let out;
  try {
    out = await recognize(body, env, fetchImpl);
  } catch (err) {
    out = { status: 502, json: { error: '调用模型失败：' + (err.message || err) } };
  }
  return new Response(JSON.stringify(out.json), {
    status: out.status,
    headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' },
  });
}
