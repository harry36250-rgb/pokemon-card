# 云端识别转发服务（云端增强版用）

网页（`index.html` 的扫卡页）在本地认不出、或拍照识别没把握时，把拉正后的卡面图发到这里。这个服务加上 API 密钥，
转给视觉大模型读出卡名、编号、系列，再返回给网页。**密钥只放在服务端，不会出现在网页里。**


## 选哪个模型

接口按 OpenAI 兼容格式写，改三个环境变量就能换模型：

| 用途 | API_BASE | MODEL |
| --- | --- | --- |
| 通义千问·国际版 Model Studio（用控制台「按量付费 Base URL」里的业务空间专属域名） | `https://dashscope-intl.aliyuncs.com/compatible-mode/v1` | `qwen3-vl-flash`（更准可换 `qwen3-vl-plus`） |
| 通义千问·国内版百炼 | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen3-vl-flash` |
| Claude（当前默认） | `https://api.anthropic.com/v1` | `claude-haiku-5-5` |

`MODEL` 可以写多个，用逗号隔开，前一个在账号里不存在会自动换下一个。

API 密钥分区域，国际版的密钥只能配国际版地址，国内版同理。

每次识别约发一张 400×560 的图，加上回复，约 2,000 token，成本约每千次 1–2 元人民币。

## 部署方式一：Cloudflare Workers（免费额度够演示用，国内访问不稳定）

```bash
cd server
npx wrangler login
npx wrangler secret put API_KEY       # 粘贴模型的 API 密钥
npx wrangler deploy                    # 输出类似 https://pokemon-card-cloud.<你的账号>.workers.dev
```

`wrangler.toml` 里改 `API_BASE`、`MODEL`，`ALLOWED_ORIGINS` 填网页所在的网址（逗号分隔）。

## 部署方式二：任意服务器 / 阿里云函数计算（Node 18+）

```bash
API_BASE=... API_KEY=... MODEL=... ALLOWED_ORIGINS=https://你的网页域名 PORT=8787 node server/dev-server.mjs
```

需要 HTTPS（网页是 HTTPS，浏览器不允许它请求 HTTP 地址）。

## 接到网页上

把服务地址（末尾加 `/recognize`，Workers 上任意路径都行）填进 `index.html` 里的 `<meta name="cloud-url">`：

```html
<meta name="cloud-url" content="https://pokemon-card-cloud.xxx.workers.dev/recognize">
```

没填时云端增强版和本地版表现一样，页面会提示“云端服务还没配置”。

## 本地测试

`npm test` 里有转发服务的单元测试（用假的模型接口，不花钱）。
