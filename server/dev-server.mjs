// 本地或任意云服务器上运行：node server/dev-server.mjs
// 环境变量：API_BASE、API_KEY、MODEL、ALLOWED_ORIGINS（逗号分隔，默认 *）、PORT（默认 8787）
import http from 'node:http';
import { handle } from './handler.js';

const env = {
  API_BASE: process.env.API_BASE,
  API_KEY: process.env.API_KEY,
  MODEL: process.env.MODEL,
  ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS || '*',
};
const port = Number(process.env.PORT || 8787);

http
  .createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const request = new Request(`http://localhost${req.url}`, {
      method: req.method,
      headers: req.headers,
      body: ['GET', 'HEAD', 'OPTIONS'].includes(req.method) ? undefined : Buffer.concat(chunks),
    });
    const response = await handle(request, env);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  })
  .listen(port, () => console.log(`云端识别转发服务：http://localhost:${port}  模型 ${env.MODEL || '（未配置）'}`));
