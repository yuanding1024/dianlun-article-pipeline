/**
 * 本地演示服务：只挂「模型桥」一条路由，不依赖 DSH。
 *
 * 用途：在把宿主代码装进 DSH 之前，先用真路由验证 SSE / 护栏 / 错误码。
 * 运行：node dev/serve-edit-echo.mjs
 * 另开终端：node dev/probe-edit.mjs
 * 停止：Ctrl+C
 *
 * 注意：这是开发演示，固定 echo provider（不联网、不读 Key）。
 */
import http from 'node:http';
import { createEditHandler, EDIT_ROUTE } from '../lib/edit.mjs';

const port = Number(process.env.LUNHENG_DEMO_PORT || 4010);
const handler = createEditHandler({ cfg: { editProvider: 'echo' }, echoDelayMs: 10 });

const server = http.createServer((req, res) => {
  Promise.resolve(handler(req, res)).catch((e) => {
    if (!res.headersSent) {
      res.statusCode = 500;
      res.end('internal error: ' + String(e?.message || e));
    } else {
      try { res.end(); } catch { /* 已结束 */ }
    }
  });
});

server.listen(port, '127.0.0.1', () => {
  console.log(`[demo] 模型桥已启动: http://127.0.0.1:${port}${EDIT_ROUTE}`);
  console.log('[demo] 端点: /status（GET） /edit（POST, SSE）');
  console.log('[demo] 另开一个终端运行: node dev/probe-edit.mjs');
  console.log('[demo] Ctrl+C 停止');
});

server.on('error', (e) => {
  console.error('[demo] 启动失败:', e?.message || e);
  process.exit(1);
});
