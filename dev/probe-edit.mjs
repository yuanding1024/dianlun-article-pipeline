/**
 * 模型桥客户端探针：向本地 demo 服务发一次真实请求，把 SSE 事件打印出来。
 *
 * 运行：node dev/probe-edit.mjs
 * 前置：另一个终端已运行 node dev/serve-edit-echo.mjs
 * 换地址：LUNHENG_DEMO_URL=http://127.0.0.1:4010/lunheng-edit
 *
 * 它同时是客户端实现的参考：自定义头、POST、逐帧读流、按 event 分流。
 */
const base = process.env.LUNHENG_DEMO_URL || 'http://127.0.0.1:4010/lunheng-edit';
const headers = { 'x-lunheng-edit': '1' };

async function main() {
  const statusRes = await fetch(base + '/status', { headers });
  console.log('[status]', statusRes.status, (await statusRes.json()).provider);

  const res = await fetch(base + '/edit', {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify({
      blockId: 'b1-2',
      op: 'expand',
      text: '短视频正在重塑大学生的注意力结构。',
    }),
  });
  if (!res.ok) {
    console.error('[probe] HTTP', res.status, await res.text());
    process.exit(1);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let deltas = 0;

  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let idx;
    while ((idx = buffer.indexOf('\n\n')) >= 0) {
      const frame = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      const event = frame.split('\n').find((l) => l.startsWith('event: '))?.slice(7).trim();
      const dataLine = frame.split('\n').find((l) => l.startsWith('data: '));
      const data = dataLine ? JSON.parse(dataLine.slice(6)) : null;

      if (event === 'start') console.log('[start]', data.provider, data.blockId, data.op);
      else if (event === 'delta') { deltas += 1; process.stdout.write(data.text); }
      else if (event === 'done') console.log('\n[done]', data.chars, 'chars ·', data.ms, 'ms ·', deltas, 'deltas');
      else if (event === 'error') console.log('\n[error]', data.code, data.message);
    }
  }
}

main().catch((e) => {
  console.error('[probe] 失败:', e?.message || e);
  console.error('[probe] 是否忘了先运行 node dev/serve-edit-echo.mjs ?');
  process.exit(1);
});
