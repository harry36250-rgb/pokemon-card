// 云端兜底：卡牌对回卡库、转发服务的请求和解析
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchCloud } from '../js/cloud.js';
import { recognize, parseModelJson, handle } from '../server/handler.js';

const cards = [
  { id: 'me01-077', name: 'Mega Lucario ex', number: '077' },
  { id: 'me01-160', name: 'Mega Lucario ex', number: '160' },
  { id: 'me01-119', name: "Lillie's Determination", number: '119' },
  { id: 'card-back', name: '卡背', number: '', reject: true },
];

test('云端结果对回卡库：卡名 + 编号，日文卡按英文名，同名多张时参考本地排名', () => {
  assert.equal(matchCloud({ is_card: true, name_en: 'Mega Lucario ex', number: '160/132' }, cards).id, 'me01-160');
  assert.equal(matchCloud({ is_card: true, name: 'メガルカリオex', name_en: 'MEGA LUCARIO EX', number: '210/063' }, cards).id, 'me01-077');
  const localTop = [{ card: cards[2] }, { card: cards[1] }];
  assert.equal(matchCloud({ is_card: true, name_en: 'Mega Lucario ex', number: null }, cards, localTop).id, 'me01-160');
  assert.equal(matchCloud({ is_card: true, name_en: 'Lillie’s Determination', number: '119/132' }, cards).id, 'me01-119');
  assert.equal(matchCloud({ is_card: true, name_en: "N's Plan", number: '170/086' }, cards), null);
  assert.equal(matchCloud({ is_card: false, name_en: 'Mega Lucario ex' }, cards), null);
});

test('模型回复解析：包在 ```json 里、字段缺失、字符串 null', () => {
  const r = parseModelJson('好的：\n```json\n{"is_card":true,"name":"N\'s Plan","number":"null","confidence":"0.8"}\n```');
  assert.equal(r.name, "N's Plan");
  assert.equal(r.number, null);
  assert.equal(r.confidence, 0.8);
  assert.throws(() => parseModelJson('看不清'));
});

test('转发服务：带密钥按 OpenAI 兼容格式请求，校验输入，处理跨域', async () => {
  const env = { API_BASE: 'https://x.example/v1/', API_KEY: 'k', MODEL: 'm', ALLOWED_ORIGINS: 'https://ok.example' };
  let sent;
  const fakeFetch = async (url, init) => {
    sent = { url, init: { ...init, body: JSON.parse(init.body) } };
    return new Response(JSON.stringify({ choices: [{ message: { content: '{"is_card":true,"name_en":"Mega Lucario ex"}' } }] }));
  };
  const img = 'data:image/jpeg;base64,AAAA';
  const ok = await recognize({ image: img }, env, fakeFetch);
  assert.equal(ok.status, 200);
  assert.equal(ok.json.name_en, 'Mega Lucario ex');
  assert.equal(sent.url, 'https://x.example/v1/chat/completions');
  assert.equal(sent.init.headers.Authorization, 'Bearer k');
  assert.equal(sent.init.body.messages[0].content[0].image_url.url, img);
  assert.equal((await recognize({ image: 'http://evil/x.png' }, env, fakeFetch)).status, 400);
  assert.equal((await recognize({ image: img }, { ...env, API_KEY: '' }, fakeFetch)).status, 500);

  const req = (origin) => new Request('https://w/recognize', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ image: img }) });
  const good = await handle(req('https://ok.example'), env, fakeFetch);
  assert.equal(good.status, 200);
  assert.equal(good.headers.get('Access-Control-Allow-Origin'), 'https://ok.example');
  assert.equal((await handle(req('https://other.example'), env, fakeFetch)).status, 403);
});

test('转发服务：Claude 走原生 Messages 接口', async () => {
  let sent;
  const fakeFetch = async (url, init) => {
    sent = { url, headers: init.headers, body: JSON.parse(init.body) };
    return new Response(JSON.stringify({ content: [{ type: 'text', text: '{"is_card":true,"name_en":"N\'s Plan"}' }] }));
  };
  const r = await recognize({ image: 'data:image/jpeg;base64,AAAA' }, { API_BASE: 'https://api.anthropic.com/v1', API_KEY: 'k', MODEL: 'claude-haiku-5-5' }, fakeFetch);
  assert.equal(r.status, 200);
  assert.equal(r.json.name_en, "N's Plan");
  assert.equal(sent.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(sent.headers['x-api-key'], 'k');
  assert.deepEqual(sent.body.messages[0].content[0].source, { type: 'base64', media_type: 'image/jpeg', data: 'AAAA' });
});

test('转发服务：模型不存在时按 MODEL 列表自动换下一个', async () => {
  const tried = [];
  const fakeFetch = async (url, init) => {
    const model = JSON.parse(init.body).model;
    tried.push(model);
    if (model === 'a') return new Response('{"error":{"code":"model_not_found","message":"Model not exist."}}', { status: 404 });
    return new Response(JSON.stringify({ choices: [{ message: { content: '{"is_card":true,"name_en":"X","confidence":0.9}' } }] }));
  };
  const env = { API_BASE: 'https://x.example/v1', API_KEY: 'k', MODEL: 'a, b, c' };
  const out = await recognize({ image: 'data:image/jpeg;base64,AAAA' }, env, fakeFetch);
  assert.equal(out.status, 200);
  assert.equal(out.json.model, 'b');
  assert.deepEqual(tried, ['a', 'b']);
  // 千问 3 系列关掉思考
  let sent;
  await recognize({ image: 'data:image/jpeg;base64,AAAA' }, { ...env, MODEL: 'qwen3.7-flash' }, async (u, i) => ((sent = JSON.parse(i.body)), new Response('{}', { status: 500 })));
  assert.equal(sent.enable_thinking, false);
  // 其他错误（如 401）不换模型，直接报错
  const out2 = await recognize({ image: 'data:image/jpeg;base64,AAAA' }, env, async () => new Response('bad key', { status: 401 }));
  assert.equal(out2.status, 502);
});
