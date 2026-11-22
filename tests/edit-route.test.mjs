import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

import {
  EDIT_ROUTE,
  DRAFT_SCENARIOS,
  createEditHandler,
  registerEditRoute,
  resolveCredentials,
  buildMessages,
  buildDraftMessages,
  echoDraft,
  echoTransform,
  parseSseDataLine,
  redact,
  validateEditPayload,
  validateDraftPayload,
  isEditEnabled,
  sseFrame,
} from '../lib/edit.mjs';

const TMP = fileURLToPath(new URL('./.tmp-edit/', import.meta.url));

function tmpFile(name, content) {
  mkdirSync(TMP, { recursive: true });
  const file = join(TMP, name);
  writeFileSync(file, content, 'utf8');
  return file;
}

function cleanupTmp() {
  try { rmSync(TMP, { recursive: true, force: true }); } catch { /* 已清理 */ }
}

/** 起一个真实的本地 http 服务来打——测的是真路由，不是桩。 */
async function withServer(options, fn) {
  const handler = createEditHandler(options);
  const server = http.createServer((req, res) => {
    Promise.resolve(handler(req, res)).catch(() => {
      if (!res.headersSent) { res.statusCode = 500; res.end('internal'); }
      else { try { res.end(); } catch { /* 已结束 */ } }
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}${EDIT_ROUTE}`;
  try {
    return await fn(base);
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
}

const HEADERS = { 'content-type': 'application/json', 'x-lunheng-edit': '1' };

function post(base, body, extraHeaders = {}) {
  return fetch(base + '/edit', {
    method: 'POST',
    headers: { ...HEADERS, ...extraHeaders },
    body: JSON.stringify(body),
  });
}

function postDraft(base, body, extraHeaders = {}) {
  return fetch(base + '/draft', {
    method: 'POST',
    headers: { ...HEADERS, ...extraHeaders },
    body: JSON.stringify(body),
  });
}

function parseSse(text) {
  return text
    .split('\n\n')
    .filter((block) => block.trim())
    .map((block) => {
      const lines = block.split('\n');
      const event = lines.find((l) => l.startsWith('event: '))?.slice(7).trim();
      const data = lines.filter((l) => l.startsWith('data: ')).map((l) => l.slice(6)).join('\n');
      return { event, data: data ? JSON.parse(data) : null };
    });
}

test('status：echo 模式下如实报告 provider / 无 Key / 四种操作', async () => {
  await withServer({ cfg: { editProvider: 'echo' }, env: {} }, async (base) => {
    const res = await fetch(base + '/status', { headers: { 'x-lunheng-edit': '1' } });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.provider, 'echo');
    assert.equal(body.hasKey, false);
    assert.deepEqual(body.ops.sort(), ['academic', 'condense', 'expand', 'rewrite']);
    assert.equal(body.route, EDIT_ROUTE);
  });
});

test('护栏：缺自定义头 / 跨站 Origin / sec-fetch-site=cross-site 都 403', async () => {
  await withServer({ cfg: { editProvider: 'echo' }, env: {} }, async (base) => {
    const noHeader = await fetch(base + '/status');
    assert.equal(noHeader.status, 403);

    const evil = await fetch(base + '/status', {
      headers: { 'x-lunheng-edit': '1', origin: 'http://evil.example' },
    });
    assert.equal(evil.status, 403);

    const crossSite = await fetch(base + '/status', {
      headers: { 'x-lunheng-edit': '1', 'sec-fetch-site': 'cross-site' },
    });
    assert.equal(crossSite.status, 403);
  });
});

test('SSE：echo 流给出 start / delta / done，拼起来等于 echoTransform', async () => {
  await withServer({ cfg: { editProvider: 'echo' }, echoDelayMs: 0, env: {} }, async (base) => {
    const text = '短视频正在重塑大学生的注意力结构。';
    const res = await post(base, { blockId: 'b1-2', op: 'expand', text });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/event-stream/);

    const events = parseSse(await res.text());
    assert.equal(events[0].event, 'start');
    assert.equal(events[0].data.provider, 'echo');
    assert.equal(events[0].data.blockId, 'b1-2');

    const deltas = events.filter((e) => e.event === 'delta').map((e) => e.data.text);
    const done = events.find((e) => e.event === 'done');
    assert.ok(done, '必须有 done 事件');
    assert.equal(deltas.join(''), echoTransform('expand', text));
    assert.equal(done.data.text, echoTransform('expand', text));
    assert.equal(done.data.provider, 'echo');
  });
});

test('校验：非法 op / 空文本 / 非法 blockId / 坏 JSON 都 400', async () => {
  await withServer({ cfg: { editProvider: 'echo' }, env: {} }, async (base) => {
    assert.equal((await post(base, { blockId: 'b1-2', op: 'shout', text: 'x' })).status, 400);
    assert.equal((await post(base, { blockId: 'b1-2', op: 'expand', text: '   ' })).status, 400);
    assert.equal((await post(base, { blockId: '../etc', op: 'expand', text: 'x' })).status, 400);

    const badJson = await fetch(base + '/edit', {
      method: 'POST',
      headers: HEADERS,
      body: '{not json',
    });
    assert.equal(badJson.status, 400);
  });
});

test('体积：超过 512 KB 的请求体返回 413', async () => {
  await withServer({ cfg: { editProvider: 'echo' }, env: {} }, async (base) => {
    const huge = 'x'.repeat(600 * 1024);
    const res = await post(base, { blockId: 'b1-2', op: 'expand', text: huge });
    assert.equal(res.status, 413);
  });
});

test('并发与限流字段：status 暴露上限；未知端点 404', async () => {
  await withServer({ cfg: { editProvider: 'echo' }, env: {} }, async (base) => {
    const body = await (await fetch(base + '/status', { headers: { 'x-lunheng-edit': '1' } })).json();
    assert.equal(body.limits.maxConcurrent, 2);
    assert.equal(body.limits.maxChars, 20000);

    const nf = await fetch(base + '/nope', { headers: { 'x-lunheng-edit': '1' } });
    assert.equal(nf.status, 404);
  });
});

test('deepseek：缺 Key 时 409 no-key，不静默回落 echo', async () => {
  await withServer({ cfg: { editProvider: 'deepseek' }, env: {}, keyFile: join(TMP, 'missing.json') }, async (base) => {
    const res = await post(base, { blockId: 'b1-2', op: 'expand', text: '测试段落' });
    assert.equal(res.status, 409);
    const body = await res.json();
    assert.equal(body.error.code, 'no-key');
  });
});

test('deepseek：真上游协议用假 fetch 验证（URL / Bearer / 流式增量）', async () => {
  const keyFile = tmpFile('creds-ok.json', JSON.stringify({
    apiKey: 'sk-test-1234567890',
    baseUrl: 'https://api.deepseek.com',
    model: 'deepseek-chat',
  }));
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, auth: init.headers.authorization, body: JSON.parse(init.body) });
    const sse =
      'data: {"choices":[{"delta":{"content":"你"}}]}\n\n' +
      'data: {"choices":[{"delta":{"content":"好"}}]}\n\n' +
      'data: [DONE]\n\n';
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(sse));
        controller.close();
      },
    });
    return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } });
  };

  try {
    await withServer({ cfg: { editProvider: 'deepseek' }, env: {}, keyFile, fetchImpl }, async (base) => {
      const res = await post(base, { blockId: 'b1-2', op: 'academic', text: '这个结论很重要' });
      assert.equal(res.status, 200);
      const events = parseSse(await res.text());
      const done = events.find((e) => e.event === 'done');
      assert.equal(done.data.text, '你好');

      assert.equal(calls.length, 1);
      assert.equal(calls[0].url, 'https://api.deepseek.com/chat/completions');
      assert.equal(calls[0].auth, 'Bearer sk-test-1234567890');
      assert.equal(calls[0].body.stream, true);
      assert.equal(calls[0].body.model, 'deepseek-chat');
      assert.equal(calls[0].body.messages[0].role, 'system');
      assert.match(calls[0].body.messages[0].content, /引用标记/);
    });
  } finally {
    cleanupTmp();
  }
});

test('凭据：文件优先 / 缺失 / 坏 JSON / 环境变量兜底', () => {
  try {
    const okFile = tmpFile('c1.json', '{"apiKey":"sk-file-12345678","baseUrl":"https://api.deepseek.com/","model":"deepseek-chat"}');
    const ok = resolveCredentials(okFile, {});
    assert.equal(ok.ok, true);
    assert.equal(ok.source, 'file');
    assert.equal(ok.baseUrl, 'https://api.deepseek.com');

    const missing = resolveCredentials(join(TMP, 'nope.json'), {});
    assert.equal(missing.ok, false);
    assert.equal(missing.fileError, 'missing');

    const brokenFile = tmpFile('c2.json', '{oops');
    const broken = resolveCredentials(brokenFile, {});
    assert.equal(broken.ok, false);
    assert.equal(broken.fileError, 'invalid-json');

    const envOnly = resolveCredentials(join(TMP, 'nope2.json'), { DEEPSEEK_API_KEY: 'sk-env-12345678' });
    assert.equal(envOnly.ok, true);
    assert.equal(envOnly.source, 'env');
  } finally {
    cleanupTmp();
  }
});

test('提示词：四种操作各自带指令，原文与引用约束都在', () => {
  for (const op of ['expand', 'condense', 'academic', 'rewrite']) {
    const msgs = buildMessages({ op, text: '原文[1]', style: '' });
    assert.equal(msgs.length, 2);
    assert.equal(msgs[0].role, 'system');
    assert.match(msgs[1].content, /原文\[1\]/);
    assert.match(msgs[1].content, /保持原风格/);
  }
  assert.throws(() => buildMessages({ op: 'nope', text: 'x' }), /未知操作/);
});

test('SSE 行解析：delta / done / 注释行 / 坏行 / 上游错误', () => {
  assert.deepEqual(parseSseDataLine('data: {"choices":[{"delta":{"content":"好"}}]}'), { kind: 'delta', text: '好' });
  assert.deepEqual(parseSseDataLine('data: [DONE]'), { kind: 'done' });
  assert.equal(parseSseDataLine(': ping'), null);
  assert.deepEqual(parseSseDataLine('data: {broken'), { kind: 'ignore' });
  assert.equal(parseSseDataLine('data: {"choices":[{"delta":{}}]}').kind, 'ignore');
  const err = parseSseDataLine('data: {"error":{"message":"sk-secret-12345678 失效"}}');
  assert.equal(err.kind, 'error');
  assert.ok(!err.message.includes('sk-secret'));
});

test('脱敏：Key 形状打码并截断', () => {
  const out = redact('Authorization: Bearer sk-abcdefgh12345678 ' + 'x'.repeat(400));
  assert.ok(!out.includes('sk-abcdefgh'));
  assert.ok(out.length <= 240);
});

test('echo 变换：四种操作都有确定性差异', () => {
  assert.ok(echoTransform('expand', '段落').length > '段落'.length);
  assert.ok(echoTransform('condense', '这是一个足够长的段落用来测试压缩比例是否生效').length < '这是一个足够长的段落用来测试压缩比例是否生效'.length);
  assert.match(echoTransform('academic', '这个结论很常见，但是也很有争议'), /较为|然而/);
  assert.ok(echoTransform('rewrite', '段落').startsWith('换言之'));
});

test('校验函数：合法载荷通过，超长与非法字段拦下', () => {
  const ok = validateEditPayload({ blockId: 'b1-2', op: 'expand', text: '段落', style: '学术' });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.style, '学术');

  assert.equal(validateEditPayload({ blockId: 'b1-2', op: 'expand', text: 'x'.repeat(20001) }).ok, false);
  assert.equal(validateEditPayload({ blockId: 'a b', op: 'expand', text: 'x' }).ok, false);
});

test('SSE 帧形状稳定（客户端按 event/data 解析）', () => {
  assert.equal(sseFrame('delta', { text: 'a' }), 'event: delta\ndata: {"text":"a"}\n\n');
});

test('开关：Config.edit 默认开，env 可强制关', () => {
  const prev = process.env.LUNHENG_EDIT;
  try {
    delete process.env.LUNHENG_EDIT;
    assert.equal(isEditEnabled({}), true);
    assert.equal(isEditEnabled({ edit: false }), false);
    process.env.LUNHENG_EDIT = '1';
    assert.equal(isEditEnabled({ edit: false }), true);
    process.env.LUNHENG_EDIT = '0';
    assert.equal(isEditEnabled({ edit: true }), false);
  } finally {
    if (prev === undefined) delete process.env.LUNHENG_EDIT;
    else process.env.LUNHENG_EDIT = prev;
  }
});

test('挂载：拿到 webServer 就注册 prefix 路由，并返回可调用的 disposer', () => {
  const prev = process.env.LUNHENG_EDIT;
  try {
    delete process.env.LUNHENG_EDIT;
    const routes = [];
    const ctx = {
      get(name) {
        if (name !== 'webServer') return undefined;
        return {
          register(route) {
            routes.push(route);
            return () => { route.disposed = true; };
          },
        };
      },
    };
    const dispose = registerEditRoute(ctx, { edit: true, editProvider: 'echo' }, () => {});
    assert.equal(routes.length, 1);
    assert.equal(routes[0].kind, 'prefix');
    assert.equal(routes[0].path, EDIT_ROUTE);
    assert.equal(typeof routes[0].handler, 'function');
    assert.equal(typeof dispose, 'function');
    dispose();
    assert.equal(routes[0].disposed, true);
  } finally {
    if (prev === undefined) delete process.env.LUNHENG_EDIT;
    else process.env.LUNHENG_EDIT = prev;
  }
});

test('挂载：Config.edit=false 时不注册任何路由', () => {
  const prev = process.env.LUNHENG_EDIT;
  try {
    delete process.env.LUNHENG_EDIT;
    let called = 0;
    const ctx = { get: () => ({ register: () => { called++; return () => {}; } }) };
    assert.equal(registerEditRoute(ctx, { edit: false }, () => {}), null);
    assert.equal(called, 0);
  } finally {
    if (prev === undefined) delete process.env.LUNHENG_EDIT;
    else process.env.LUNHENG_EDIT = prev;
  }
});

// ── Level 1：快速初稿（/draft）────────────────────────────────────────────────

test('status：披露 /draft 与五个场景', async () => {
  await withServer({ cfg: { editProvider: 'echo' }, env: {} }, async (base) => {
    const body = await (await fetch(base + '/status', { headers: { 'x-lunheng-edit': '1' } })).json();
    assert.ok(body.endpoints.includes('/draft'));
    assert.deepEqual(body.draft.scenarios.sort(), Object.keys(DRAFT_SCENARIOS).sort());
    assert.equal(body.draft.minWords, 300);
    assert.equal(body.draft.maxWords, 20000);
  });
});

test('draft：echo 流给出 Markdown 初稿，start.kind = draft', async () => {
  await withServer({ cfg: { editProvider: 'echo' }, echoDelayMs: 0, env: {} }, async (base) => {
    const res = await postDraft(base, { scenario: 'course', topic: '短视频与深度阅读', words: 3000 });
    assert.equal(res.status, 200);

    const events = parseSse(await res.text());
    assert.equal(events[0].event, 'start');
    assert.equal(events[0].data.kind, 'draft');
    assert.equal(events[0].data.scenario, 'course');

    const done = events.find((e) => e.event === 'done');
    assert.ok(done, '必须有 done 事件');
    assert.match(done.data.text, /^# 短视频与深度阅读/);
    assert.ok(done.data.chars > 20);
  });
});

test('draft：非法场景 / 短题目 / 越界字数都 400', async () => {
  await withServer({ cfg: { editProvider: 'echo' }, env: {} }, async (base) => {
    assert.equal((await postDraft(base, { scenario: 'nope', topic: '题目', words: 3000 })).status, 400);
    assert.equal((await postDraft(base, { scenario: 'course', topic: 'x', words: 3000 })).status, 400);
    assert.equal((await postDraft(base, { scenario: 'course', topic: '题目', words: 100 })).status, 400);
    assert.equal((await postDraft(base, { scenario: 'course', topic: '题目', words: 3000.5 })).status, 400);
  });
});

test('draft：DeepSeek 协议用假 fetch 验证（提示词 / 目标字数 / 防编造）', async () => {
  const keyFile = tmpFile('creds-draft.json', JSON.stringify({
    apiKey: 'sk-draft-1234567890',
    baseUrl: 'https://api.deepseek.com',
    model: 'deepseek-chat',
  }));
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, auth: init.headers.authorization, body: JSON.parse(init.body) });
    const sse = 'data: {"choices":[{"delta":{"content":"# 生成结果"}}]}\n\ndata: [DONE]\n\n';
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(sse));
        controller.close();
      },
    });
    return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } });
  };

  try {
    await withServer({ cfg: { editProvider: 'deepseek' }, env: {}, keyFile, fetchImpl }, async (base) => {
      const res = await postDraft(base, {
        scenario: 'review',
        topic: '短视频与深度阅读',
        words: 4000,
        requirements: '必须包含研究方法',
      });
      assert.equal(res.status, 200);
      const events = parseSse(await res.text());
      assert.equal(events.find((e) => e.event === 'done').data.text, '# 生成结果');

      assert.equal(calls.length, 1);
      assert.equal(calls[0].url, 'https://api.deepseek.com/chat/completions');
      assert.equal(calls[0].body.stream, true);
      const system = calls[0].body.messages[0].content;
      const user = calls[0].body.messages[1].content;
      assert.match(system, /不得编造/);
      assert.match(user, /文献综述/);
      assert.match(user, /目标字数：4000/);
      assert.match(user, /必须包含研究方法/);
    });
  } finally {
    cleanupTmp();
  }
});

test('draft 纯函数：校验 / 提示词 / echo 样本', () => {
  const ok = validateDraftPayload({ scenario: 'course', topic: '题目', words: 3000, requirements: '要求' });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.requirements, '要求');

  assert.equal(validateDraftPayload({ scenario: 'course', topic: '题目', words: 299 }).ok, false);
  assert.equal(validateDraftPayload({ scenario: 'course', topic: '题目', words: 20001 }).ok, false);
  assert.equal(validateDraftPayload({ scenario: 'course', topic: '  ', words: 3000 }).ok, false);

  const msgs = buildDraftMessages({ scenario: 'wechat', topic: '标题', words: 1200, requirements: '' });
  assert.match(msgs[0].content, /不得编造/);
  assert.match(msgs[1].content, /公众号长文/);
  assert.match(msgs[1].content, /1200 字/);

  const sample = echoDraft({ scenario: 'course', topic: '标题', words: 3000 });
  assert.match(sample, /^# 标题/);
  assert.match(sample, /课程论文/);
  assert.equal(Object.keys(DRAFT_SCENARIOS).length, 5);
});
