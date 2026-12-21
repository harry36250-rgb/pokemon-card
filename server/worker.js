// Cloudflare Workers 入口。部署步骤见 server/README.md。
import { handle } from './handler.js';

export default {
  fetch: (request, env) => handle(request, env),
};
