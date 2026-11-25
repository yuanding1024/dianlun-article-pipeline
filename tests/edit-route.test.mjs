import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

import {
  EDIT_ROUTE,
  DRAFT_SCENARIOS,
  DRAFT_TONES,
  DRAFT_MAX_REQUIREMENTS,
  DRAFT_MAX_RAW_MATERIAL,
  MODELS,
  PROVIDERS,
  OP_SPEC,
  createEditHandler,
  registerEditRoute,
  resolveCredentials,
  resolveProvider,
  buildMessages,
  buildDraftMessages,
  requestTemperature,
  HUMANIZE_TEMPERATURE,
  DEFAULT_EDIT_TEMPERATURE,
  draftWordBudget,
  DRAFT_WORD_CAP_SLACK,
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

test('status：echo 模式下如实报告 provider / 无 Key / 五种操作', async () => {
  await withServer({ cfg: { editProvider: 'echo' }, env: {}, keyFile: join(TMP, 'missing-status.json') }, async (base) => {
    const res = await fetch(base + '/status', { headers: { 'x-lunheng-edit': '1' } });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.provider, 'echo');
    assert.equal(body.hasKey, false);
    assert.deepEqual(body.ops.sort(), ['academic', 'condense', 'expand', 'humanize', 'rewrite']);
    assert.equal(body.route, EDIT_ROUTE);
    assert.equal(body.providers.deepseek.configured, false);
    assert.equal(body.providers.kimi.configured, false);
    assert.deepEqual(body.models.map((m) => m.id).sort(), ['deepseek', 'kimi']);
    assert.deepEqual(body.draft.tones.sort(), Object.keys(DRAFT_TONES).sort());
    assert.equal(body.draft.maxRequirements, DRAFT_MAX_REQUIREMENTS);
    assert.equal(body.draft.maxRawMaterial, DRAFT_MAX_RAW_MATERIAL);
    assert.equal(DRAFT_MAX_RAW_MATERIAL, 10000);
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

    const keysNoHeader = await fetch(base + '/keys', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    assert.equal(keysNoHeader.status, 403, '/keys 也必须过自定义头护栏');
  });
});

test('provider 解析：auto 按 model 选，缺选中 provider 的 Key 不静默换，完全无 Key 才 echo', () => {
  const both = { providers: { deepseek: { apiKey: 'sk-ds' }, kimi: { apiKey: 'sk-kimi' } } };
  assert.equal(resolveProvider({ editProvider: 'auto' }, both, 'kimi'), 'kimi');
  assert.equal(resolveProvider({ editProvider: 'auto' }, both, 'deepseek'), 'deepseek');
  assert.equal(resolveProvider({ editProvider: 'echo' }, both, 'kimi'), 'echo');
  assert.equal(resolveProvider({ editProvider: 'kimi' }, both, 'deepseek'), 'kimi');

  const dsOnly = { providers: { deepseek: { apiKey: 'sk-ds' }, kimi: { apiKey: '' } } };
  assert.equal(resolveProvider({ editProvider: 'auto' }, dsOnly, 'kimi'), 'kimi', '有别的 Key 时缺这个 → 交给 409');

  const none = { providers: { deepseek: { apiKey: '' }, kimi: { apiKey: '' } } };
  assert.equal(resolveProvider({ editProvider: 'auto' }, none, 'kimi'), 'echo');
  assert.equal(resolveProvider({ editProvider: 'auto' }, none, null), 'echo');

  const kimiOnly = { providers: { deepseek: { apiKey: '' }, kimi: { apiKey: 'sk-kimi' } } };
  assert.equal(resolveProvider({ editProvider: 'auto' }, kimiOnly, null), 'kimi');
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

test('多模型路由：model=deepseek 走 DeepSeek，model=kimi 走 Moonshot（URL/Bearer/模型名）', async () => {
  const keyFile = tmpFile('creds-multi.json', JSON.stringify({
    deepseek: { apiKey: 'sk-ds-1234567890', baseUrl: 'https://api.deepseek.com', model: 'deepseek-chat' },
    kimi: { apiKey: 'sk-kimi-1234567890', baseUrl: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k' },
  }));
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, auth: init.headers.authorization, body: JSON.parse(init.body) });
    const sse = 'data: {"choices":[{"delta":{"content":"好"}}]}\n\ndata: [DONE]\n\n';
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(sse));
        controller.close();
      },
    });
    return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } });
  };

  try {
    await withServer({ cfg: { editProvider: 'auto' }, env: {}, keyFile, fetchImpl }, async (base) => {
      const draft = await postDraft(base, {
        scenario: 'course',
        topic: '题目',
        words: 3000,
        tone: 'humorous',
        model: 'kimi',
        requirements: '必须包含研究局限',
        rawMaterial: '访谈对象 A 提到：每天刷短视频约 2 小时。',
      });
      assert.equal(draft.status, 200);
      const draftDone = parseSse(await draft.text()).find((e) => e.event === 'done');
      assert.equal(draftDone.data.provider, 'kimi');
      assert.equal(draftDone.data.model, 'moonshot-v1-8k');

      const edit = await post(base, { blockId: 'b1-2', op: 'expand', text: '原文', model: 'deepseek' });
      assert.equal(edit.status, 200);
      const editDone = parseSse(await edit.text()).find((e) => e.event === 'done');
      assert.equal(editDone.data.provider, 'deepseek');
      assert.equal(editDone.data.model, 'deepseek-chat');

      const editKimi = await post(base, { blockId: 'b1-3', op: 'rewrite', text: '原文', model: 'kimi' });
      assert.equal(editKimi.status, 200);
      const editKimiDone = parseSse(await editKimi.text()).find((e) => e.event === 'done');
      assert.equal(editKimiDone.data.provider, 'kimi');
      assert.equal(editKimiDone.data.model, 'moonshot-v1-8k');

      const draftDs = await postDraft(base, { scenario: 'course', topic: '题目', words: 3000, model: 'deepseek' });
      assert.equal(draftDs.status, 200);
      const draftDsDone = parseSse(await draftDs.text()).find((e) => e.event === 'done');
      assert.equal(draftDsDone.data.provider, 'deepseek');
      assert.equal(draftDsDone.data.model, 'deepseek-chat');
    });
  } finally {
    cleanupTmp();
  }

  assert.equal(calls.length, 4);
  assert.equal(calls[0].url, 'https://api.moonshot.cn/v1/chat/completions');
  assert.equal(calls[0].auth, 'Bearer sk-kimi-1234567890');
  assert.equal(calls[0].body.model, 'moonshot-v1-8k');
  assert.match(calls[0].body.messages[1].content, /幽默风趣/);
  assert.match(calls[0].body.messages[1].content, /必须包含研究局限/);
  assert.match(calls[0].body.messages[1].content, /访谈对象 A 提到：每天刷短视频约 2 小时。/, '素材必须真的送到上游');

  assert.equal(calls[1].url, 'https://api.deepseek.com/chat/completions');
  assert.equal(calls[1].auth, 'Bearer sk-ds-1234567890');
  assert.equal(calls[1].body.model, 'deepseek-chat');

  assert.equal(calls[2].url, 'https://api.moonshot.cn/v1/chat/completions');
  assert.equal(calls[2].auth, 'Bearer sk-kimi-1234567890');
  assert.equal(calls[2].body.model, 'moonshot-v1-8k');

  assert.equal(calls[3].url, 'https://api.deepseek.com/chat/completions');
  assert.equal(calls[3].body.model, 'deepseek-chat');
});

test('多模型：有 DeepSeek Key 但缺 Kimi Key 时，选 Kimi 返回 409 而不是静默换模型', async () => {
  const keyFile = tmpFile('creds-only-ds.json', JSON.stringify({
    deepseek: { apiKey: 'sk-ds-1234567890' },
  }));
  try {
    await withServer({ cfg: { editProvider: 'auto' }, env: {}, keyFile }, async (base) => {
      const res = await postDraft(base, { scenario: 'course', topic: '题目', words: 3000, model: 'kimi' });
      assert.equal(res.status, 409);
      const body = await res.json();
      assert.equal(body.error.code, 'no-key');
      assert.match(body.error.message, /Kimi/);
    });
  } finally {
    cleanupTmp();
  }
});

test('/keys：安全写入凭据文件，响应不回显 Key，/status 立即反映', async () => {
  const keyFile = join(TMP, 'keys-route.json');
  try { rmSync(keyFile, { force: true }); } catch { /* noop */ }
  try {
    await withServer({ cfg: { editProvider: 'auto' }, env: {}, keyFile }, async (base) => {
      const res = await fetch(base + '/keys', {
        method: 'POST',
        headers: HEADERS,
        body: JSON.stringify({ deepseek: 'sk-new-ds-12345678', kimi: 'sk-new-kimi-12345678' }),
      });
      assert.equal(res.status, 200);
      const text = await res.text();
      assert.ok(!text.includes('sk-new-ds'), '响应不得回显 DeepSeek Key');
      assert.ok(!text.includes('sk-new-kimi'), '响应不得回显 Kimi Key');
      const body = JSON.parse(text);
      assert.deepEqual(body.configured, { deepseek: true, kimi: true });

      const raw = readFileSync(keyFile, 'utf8');
      assert.match(raw, /sk-new-ds-12345678/);
      assert.match(raw, /sk-new-kimi-12345678/);
      const parsed = JSON.parse(raw);
      assert.equal(parsed.deepseek.apiKey, 'sk-new-ds-12345678');
      assert.equal(parsed.kimi.apiKey, 'sk-new-kimi-12345678');

      const status = await (await fetch(base + '/status', { headers: { 'x-lunheng-edit': '1' } })).json();
      assert.equal(status.providers.deepseek.configured, true);
      assert.equal(status.providers.kimi.configured, true);

      // 再写一次只更新 Kimi：DeepSeek 必须保留（验证合并 + 覆盖写）。
      const second = await fetch(base + '/keys', {
        method: 'POST', headers: HEADERS, body: JSON.stringify({ kimi: 'sk-new-kimi-2-12345678' }),
      });
      assert.equal(second.status, 200);
      const merged = JSON.parse(readFileSync(keyFile, 'utf8'));
      assert.equal(merged.deepseek.apiKey, 'sk-new-ds-12345678');
      assert.equal(merged.kimi.apiKey, 'sk-new-kimi-2-12345678');

      const empty = await fetch(base + '/keys', {
        method: 'POST', headers: HEADERS, body: JSON.stringify({}),
      });
      assert.equal(empty.status, 400);
      const bad = await fetch(base + '/keys', {
        method: 'POST', headers: HEADERS, body: JSON.stringify({ deepseek: 'bad key with spaces' }),
      });
      assert.equal(bad.status, 400);
    });
  } finally {
    cleanupTmp();
  }
});

test('提示词：语气与长详细要求完整拼入，超长被拦下', () => {
  const long = '详细要求'.repeat(750); // 3000 字
  const ok = validateDraftPayload({
    scenario: 'course',
    topic: '题目',
    words: 3000,
    tone: 'humorous',
    model: 'kimi',
    requirements: long,
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.tone, 'humorous');
  assert.equal(ok.value.model, 'kimi');
  assert.equal(ok.value.requirements, long);

  const msgs = buildDraftMessages({
    scenario: 'course',
    topic: '题目',
    words: 3000,
    tone: 'humorous',
    requirements: long,
  });
  assert.match(msgs[1].content, /幽默风趣/);
  assert.ok(msgs[1].content.includes(long), '长要求必须原样拼进 prompt');

  const tooLong = 'x'.repeat(DRAFT_MAX_REQUIREMENTS + 1);
  const bad = validateDraftPayload({ scenario: 'course', topic: '题目', words: 3000, requirements: tooLong });
  assert.equal(bad.ok, false);
  assert.match(bad.message, /详细要求超长/);

  const badModel = validateDraftPayload({ scenario: 'course', topic: '题目', words: 3000, model: 'nope' });
  assert.equal(badModel.ok, false);
  const badTone = validateDraftPayload({ scenario: 'course', topic: '题目', words: 3000, tone: 'nope' });
  assert.equal(badTone.ok, false);
  const badEditModel = validateEditPayload({ blockId: 'b1-2', op: 'expand', text: '原文', model: 'nope' });
  assert.equal(badEditModel.ok, false);
});

test('真实背景素材：独立成段拼入 prompt、强调不捏造，空值不产生空段，超长被拦下', () => {
  const material = '3 月 5 日在一教 302 举办团日活动，到场 42 人；班长发言提到「参与感比奖品重要」。';
  const msgs = buildDraftMessages({
    scenario: 'event_summary',
    topic: '团日活动总结',
    words: 1200,
    tone: 'plain',
    requirements: '结尾加一段改进方向',
    rawMaterial: material,
  });
  const user = msgs[1].content;
  assert.ok(user.includes(material), '素材必须原样拼进 user prompt');
  assert.match(user, /请基于以下真实的背景素材进行写作，不要凭空捏造事实/);
  assert.match(msgs[0].content, /不得凭空捏造事件、数据、人物或评价/, 'system 也要声明素材是事实底稿');
  // 素材段必须在「详细要求」之前：先事实、后写法。
  const iMaterial = user.indexOf(material);
  const iReq = user.indexOf('用户详细要求');
  assert.ok(iMaterial >= 0 && iReq > iMaterial, '素材段应排在用户详细要求之前');

  // 空素材 / 纯空白：不产生一个空的「真实背景素材」段落。
  const empty = buildDraftMessages({
    scenario: 'event_summary', topic: '题目', words: 1200, tone: 'plain', requirements: '', rawMaterial: '   \n  ',
  })[1].content;
  assert.doesNotMatch(empty, /真实背景素材/);

  // 宿主校验：trim 后保存；超长如实拒绝。
  const ok = validateDraftPayload({
    scenario: 'event_summary', topic: '题目', words: 1200, rawMaterial: '  ' + material + '  ',
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.rawMaterial, material);
  const tooLong = 'x'.repeat(DRAFT_MAX_RAW_MATERIAL + 1);
  const bad = validateDraftPayload({ scenario: 'event_summary', topic: '题目', words: 1200, rawMaterial: tooLong });
  assert.equal(bad.ok, false);
  assert.match(bad.message, /真实背景素材超长/);
});

test('字数严苛要求：硬上限写进 prompt，结构按总字数反推（600 字不再被结构逼到 1350 字）', () => {
  assert.equal(DRAFT_WORD_CAP_SLACK, 100);

  const small = buildDraftMessages({ scenario: 'course', topic: '题目', words: 600, requirements: '', tone: 'plain' });
  const u = small[1].content;
  assert.match(u, /【字数严苛要求】/);
  assert.match(u, /控制在 600 字左右/);
  assert.match(u, /绝对不能超过 700 字/);
  assert.match(u, /内容必须精炼，不要啰嗦/);
  // 结构必须跟着预算缩。旧版写死「3–5 节 × 每节 3–6 段 × 每段 150–300 字」，
  // 三乘下限 1350 字——那才是 600 字目标写成 900+ 的根因，不是模型「不听话」。
  assert.match(u, /2 个二级章节/);
  assert.doesNotMatch(u, /3–5 个二级章节/);
  assert.doesNotMatch(u, /每段 150–300 字/);
  // 字数纪律也要进 system：指令越靠前越有分量。
  assert.match(small[0].content, /篇幅必须服从目标字数与硬上限/);

  const thesis = buildDraftMessages({ scenario: 'thesis', topic: '题目', words: 12000, requirements: '', tone: 'plain' });
  assert.match(thesis[1].content, /绝对不能超过 12100 字/);
  assert.match(thesis[1].content, /5 个二级章节/);

  // 上限必须夹在宿主允许的最大值内，不能出现「上限 20100 > 允许 20000」的自相矛盾。
  const max = buildDraftMessages({ scenario: 'thesis', topic: '题目', words: 20000, requirements: '', tone: 'plain' });
  assert.match(max[1].content, /绝对不能超过 20000 字/);

  // 预算函数自洽：段数 × 每段字数带要能容纳目标，否则结构本身又在逼超写。
  const b = draftWordBudget(600);
  assert.equal(b.cap, 700);
  assert.equal(b.sections, 2);
  assert.ok(b.parasTotal * b.paraLo <= b.target, '段落下限总量不该高于目标');
  assert.ok(b.parasTotal * b.paraHi >= b.target, '段落上限总量应能容纳目标');
  assert.ok(draftWordBudget(3000).sections >= 3, '长文仍要有足够章节');
  assert.equal(draftWordBudget(undefined).target, 300, '缺字数时回落最小合法值，不生成 undefined 字');

  // 全区间扫描：任何合法字数下，「每段都写到最满 × 段数」都不该越过硬上限，
  // 否则结构本身就还留着一条超写的路（这正是 600→900 的根因）。
  for (const w of [300, 600, 800, 1200, 1500, 3000, 4000, 6000, 8000, 12000, 20000]) {
    const bud = draftWordBudget(w);
    assert.ok(bud.parasTotal * bud.paraHi <= bud.cap, `${w} 字：结构上限 ${bud.parasTotal * bud.paraHi} 超过了硬上限 ${bud.cap}`);
    assert.ok(bud.parasTotal * bud.paraLo <= bud.target, `${w} 字：结构下限 ${bud.parasTotal * bud.paraLo} 已经高于目标 ${bud.target}`);
    assert.ok(bud.paraHi >= bud.paraLo, `${w} 字：段落字数带倒挂了`);
    assert.ok(bud.cap <= 20000, `${w} 字：硬上限越过宿主允许的最大值`);
  }
});

test('语气库：9 档全部进 prompt，中规中矩/积极向上/犀利深刻/活泼网感各带自己的指令', () => {
  assert.deepEqual(Object.keys(DRAFT_TONES), [
    'staid', 'academic', 'plain', 'formal', 'emotional', 'positive', 'critical', 'viral', 'humorous',
  ]);
  assert.equal(DRAFT_TONES.staid.label, '中规中矩');
  assert.equal(DRAFT_TONES.formal.label, '官方正式');

  const build = (tone) => buildDraftMessages({ scenario: 'course', topic: '题目', words: 1200, requirements: '', tone });

  // 每一档都要真的拼进 user prompt（label + instruction），不能只有下拉框有。
  for (const [code, spec] of Object.entries(DRAFT_TONES)) {
    const u = build(code)[1].content;
    assert.ok(u.includes(spec.label), `${code} 的标签没进 prompt`);
    assert.ok(u.includes(spec.instruction), `${code} 的指令没进 prompt`);
  }

  // 新增档的关键约束必须能被断言命中（防止以后把指令改空）。
  assert.match(build('staid')[1].content, /不堆砌生僻词/);
  assert.match(build('staid')[1].content, /不显露极端观点/);
  assert.match(build('staid')[1].content, /及格要求/);
  assert.match(build('positive')[1].content, /收获与展望/);
  assert.match(build('critical')[1].content, /不为人身攻击/);
  assert.match(build('viral')[1].content, /信息密度优先于段子/);

  // 旧代号 official 已废弃：必须被校验拦下，客户端不可能把它送上来。
  assert.equal(validateDraftPayload({ scenario: 'course', topic: '题目', words: 1200, tone: 'official' }).ok, false);
  assert.equal(validateDraftPayload({ scenario: 'course', topic: '题目', words: 1200, tone: 'staid' }).ok, true);
});

test('凭据：文件优先 / 缺失 / 坏 JSON / 环境变量兜底 / 嵌套双 provider', () => {
  try {
    const okFile = tmpFile('c1.json', '{"apiKey":"sk-file-12345678","baseUrl":"https://api.deepseek.com/","model":"deepseek-chat"}');
    const ok = resolveCredentials(okFile, {});
    assert.equal(ok.ok, true);
    assert.equal(ok.source, 'file');
    assert.equal(ok.baseUrl, 'https://api.deepseek.com');
    assert.equal(ok.providers.deepseek.apiKey, 'sk-file-12345678');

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

    const nestedFile = tmpFile('c3.json', JSON.stringify({
      deepseek: { apiKey: 'sk-ds-12345678' },
      kimi: { apiKey: 'sk-kimi-12345678', baseUrl: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k' },
    }));
    const nested = resolveCredentials(nestedFile, {});
    assert.equal(nested.providers.deepseek.source, 'file');
    assert.equal(nested.providers.kimi.source, 'file');
    assert.equal(nested.providers.kimi.baseUrl, 'https://api.moonshot.cn/v1');
    assert.equal(nested.providers.kimi.model, 'moonshot-v1-8k');
    assert.equal(nested.providers.kimi.apiKey, 'sk-kimi-12345678');

    const kimiEnv = resolveCredentials(join(TMP, 'nope3.json'), { MOONSHOT_API_KEY: 'sk-kimi-env-12345678' });
    assert.equal(kimiEnv.ok, false, '顶层 ok 仍只代表 DeepSeek');
    assert.equal(kimiEnv.providers.kimi.source, 'env');
    assert.equal(kimiEnv.providers.kimi.apiKey, 'sk-kimi-env-12345678');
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

test('人类风格润色：白名单 + Prompt 含反检测 / 随机性指令，默认风格不写死「保持原风格」', () => {
  assert.equal(OP_SPEC.humanize.label, '人类风格润色');
  assert.equal(Object.keys(OP_SPEC).length, 5);

  const msgs = buildMessages({
    op: 'humanize',
    text: '因此，综上所述，这个方案值得推广[1]。然而它也有一些局限。',
  });
  const user = msgs[1].content;
  const system = msgs[0].content;

  // ① Burstiness / ② Perplexity / ③ 随机性与人性化：三条指令必须真的进 prompt。
  assert.match(user, /Burstiness/);
  assert.match(user, /长短句交错/);
  assert.match(user, /极短的短句/);
  assert.match(user, /Perplexity/);
  assert.match(user, /因此、综上所述/);
  assert.match(user, /倒装/);
  assert.match(user, /破折号/);
  assert.match(user, /每次改写的风格有差异/);
  assert.match(user, /真实思考的痕迹/);
  // 硬边界不能丢。
  assert.match(user, /不得改变原意/);
  assert.match(user, /引用标记必须原样保留/);
  assert.match(system, /像人写的/);
  assert.match(user, /自然的人类写作风格/);
  assert.doesNotMatch(user, /风格：保持原风格/);

  // 宿主校验必须放行 humanize，并保持 op 原样。
  const ok = validateEditPayload({ blockId: 'b1-2', op: 'humanize', text: '原文' });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.op, 'humanize');
  assert.equal(ok.value.model, 'deepseek');

  // 采样层随机性：humanize 用更高温度，普通操作保持 0.7。
  assert.equal(requestTemperature('humanize'), HUMANIZE_TEMPERATURE);
  assert.equal(requestTemperature('expand'), DEFAULT_EDIT_TEMPERATURE);
  assert.ok(HUMANIZE_TEMPERATURE > DEFAULT_EDIT_TEMPERATURE);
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

test('echo 变换：五种操作都有确定性差异', () => {
  assert.ok(echoTransform('expand', '段落').length > '段落'.length);
  assert.ok(echoTransform('condense', '这是一个足够长的段落用来测试压缩比例是否生效').length < '这是一个足够长的段落用来测试压缩比例是否生效'.length);
  assert.match(echoTransform('academic', '这个结论很常见，但是也很有争议'), /较为|然而/);
  assert.ok(echoTransform('rewrite', '段落').startsWith('换言之'));
  assert.match(echoTransform('humanize', '因此，综上所述，这个方案值得推广'), /所以|说到底/);
  assert.ok(echoTransform('humanize', '一段没有高频连接词的原文').length > '一段没有高频连接词的原文'.length);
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

test('status：披露 /draft、完整场景库、语气与模型', async () => {
  await withServer({ cfg: { editProvider: 'echo' }, env: {}, keyFile: join(TMP, 'missing-draft-status.json') }, async (base) => {
    const body = await (await fetch(base + '/status', { headers: { 'x-lunheng-edit': '1' } })).json();
    assert.ok(body.endpoints.includes('/draft'));
    assert.deepEqual(body.draft.scenarios.sort(), Object.keys(DRAFT_SCENARIOS).sort());
    assert.ok(body.draft.scenarios.length >= 25);
    assert.deepEqual(body.draft.tones.sort(), Object.keys(DRAFT_TONES).sort());
    assert.deepEqual(body.draft.models.sort(), MODELS.map((m) => m.id).sort());
    assert.equal(body.draft.minWords, 300);
    assert.equal(body.draft.maxWords, 20000);
    assert.equal(body.draft.maxRequirements, DRAFT_MAX_REQUIREMENTS);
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

  const msgs = buildDraftMessages({ scenario: 'wechat', topic: '标题', words: 1200, requirements: '', tone: 'plain' });
  assert.match(msgs[0].content, /不得编造/);
  assert.match(msgs[1].content, /公众号长文/);
  assert.match(msgs[1].content, /1200 字/);
  assert.match(msgs[1].content, /通俗易懂/);

  const sample = echoDraft({ scenario: 'course', topic: '标题', words: 3000, tone: 'plain' });
  assert.match(sample, /^# 标题/);
  assert.match(sample, /课程论文/);
  assert.match(sample, /通俗易懂/);
  assert.equal(Object.keys(DRAFT_SCENARIOS).length, 30);
});
