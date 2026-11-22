import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { DRAFT_SCENARIOS } from '../lib/edit.mjs';

// 和发布完全相同的源码：构建时是原样拼接，这里也是原样 eval。
const docSrc = readFileSync(new URL('../src/parts/10-doc-model.js', import.meta.url), 'utf8');
const l1Src = readFileSync(new URL('../src/parts/20-l1-core.js', import.meta.url), 'utf8');
const { LH_DOC, LH_L1 } = new Function(docSrc + '\n' + l1Src + '\nreturn { LH_DOC, LH_L1 };')();

function resetCfg() {
  LH_L1.saveCfg(LH_L1.defaults());
}

test('L1 场景码表与宿主 /draft 校验表完全一致', () => {
  assert.deepEqual(
    LH_L1.SCENARIOS.map((s) => s.code).sort(),
    Object.keys(DRAFT_SCENARIOS).sort(),
  );
  for (const s of LH_L1.SCENARIOS) {
    assert.equal(s.label, DRAFT_SCENARIOS[s.code].label, `${s.code} 标签不一致`);
    assert.equal(s.words, DRAFT_SCENARIOS[s.code].defaultWords, `${s.code} 默认字数不一致`);
  }
});

test('配置：默认值 / 保存后读回 / 坏存档回落', () => {
  const base = LH_L1.defaults();
  assert.equal(base.scenario, 'course');
  assert.equal(base.words, 3000);

  resetCfg();
  LH_L1.saveCfg({ scenario: 'review', topic: '题目', words: 4000, requirements: '要求' });
  const loaded = LH_L1.loadCfg();
  assert.deepEqual(loaded, { scenario: 'review', topic: '题目', words: 4000, requirements: '要求' });
});

test('校验：空题 / 短题 / 越界字数 / 未知场景都被拦下', () => {
  assert.equal(LH_L1.validate({ scenario: 'course', topic: '', words: 3000 }), '题目至少 2 个字');
  assert.equal(LH_L1.validate({ scenario: 'course', topic: 'x', words: 3000 }), '题目至少 2 个字');
  assert.equal(LH_L1.validate({ scenario: 'nope', topic: '题目', words: 3000 }), '请选择写作场景');
  assert.equal(LH_L1.validate({ scenario: 'course', topic: '题目', words: 799 }), '字数需在 800–20000 之间');
  assert.equal(LH_L1.validate({ scenario: 'course', topic: '题目', words: 20001 }), '字数需在 800–20000 之间');
  assert.equal(LH_L1.validate({ scenario: 'course', topic: '题目', words: 3000 }), null);
});

test('请求体：题目与补充要求会 trim，字数转数字', () => {
  const req = LH_L1.buildDraftRequest({ scenario: 'course', topic: '  题目  ', words: '3000', requirements: '  要求  ' });
  assert.deepEqual(req, { scenario: 'course', topic: '题目', words: 3000, requirements: '要求' });
});

test('Markdown 清洗：去掉前言 / 补 H1 / 压缩空行 / 归一换行', () => {
  const clean = LH_L1.sanitizeDraftMarkdown('以下是初稿：\r\n\r\n# 标题\r\n\r\n\r\n正文', '题目');
  assert.ok(clean.startsWith('# 标题'));
  assert.ok(!clean.includes('以下是初稿'));
  assert.ok(!clean.includes('\n\n\n'));

  const withH2 = LH_L1.sanitizeDraftMarkdown('## 小节\n\n正文', '题目');
  assert.ok(withH2.startsWith('# 题目\n\n## 小节'));

  assert.equal(LH_L1.sanitizeDraftMarkdown('   ', '题目'), '');
});

test('落地：Markdown → Block 文档，标题取 H1，meta 带场景', () => {
  const doc = LH_L1.makeDoc(
    '# 短视频与深度阅读\n\n## 一、引言\n\n第一段。\n\n第二段。',
    { topic: '用户题目', scenario: 'course', words: 3000 },
  );
  assert.equal(doc.title, '短视频与深度阅读');
  assert.equal(doc.meta.scenario, 'course');
  assert.equal(doc.meta.words, 3000);
  assert.ok(doc.blocks.length >= 4);
  assert.ok(doc.outline.length >= 1);

  const noH1 = LH_L1.makeDoc('## 小节\n\n正文', { topic: '用户题目', scenario: 'course', words: 1000 });
  assert.equal(noH1.title, '用户题目');

  assert.throws(() => LH_L1.makeDoc('   ', { topic: '题目' }), /生成结果为空/);
});

test('仓库：setDoc / subscribe / clearDoc 的单向通知', () => {
  LH_L1.clearDoc();
  const seen = [];
  const off = LH_L1.subscribe((doc) => seen.push(doc && doc.title));

  const doc = LH_L1.makeDoc('# 标题\n\n正文', { topic: '题目' });
  LH_L1.setDoc(doc);
  assert.equal(LH_L1.getDoc(), doc);
  assert.deepEqual(seen, ['标题']);

  LH_L1.clearDoc();
  assert.equal(LH_L1.getDoc(), null);
  assert.deepEqual(seen, ['标题', null]);

  off();
  LH_L1.setDoc(doc);
  assert.equal(seen.length, 2, '取消订阅后不应再收到通知');
  LH_L1.clearDoc();
});

test('layout：有 selectPanel 才打开手术台，没有则返回 false', () => {
  const calls = [];
  LH_L1.setLayout({ selectPanel: (id) => calls.push(id) });
  assert.equal(LH_L1.hasLayout(), true);
  assert.equal(LH_L1.openPanel(), true);
  assert.deepEqual(calls, [LH_L1.PANEL_KEY]);
  assert.equal(LH_L1.closePanel(), true);
  assert.deepEqual(calls, [LH_L1.PANEL_KEY, null]);

  LH_L1.setLayout(null);
  assert.equal(LH_L1.hasLayout(), false);
  assert.equal(LH_L1.openPanel(), false);
});

test('SSE：跨 chunk 的帧能正确拼回，ping 注释被忽略', async () => {
  const events = [];
  const encoder = new TextEncoder();
  const chunks = [
    ': ping\n\nevent: start\ndata: {"provider":"echo"}\n\nevent: del',
    'ta\ndata: {"text":"你"}\n\nevent: delta\ndata: {"text":"好"}\n\n',
    'event: done\ndata: {"text":"你好"}\n\n',
  ];
  const body = new ReadableStream({
    start(controller) {
      for (const c of chunks) controller.enqueue(encoder.encode(c));
      controller.close();
    },
  });

  await LH_L1.readSse(body, {
    start: (d) => events.push(['start', d.provider]),
    delta: (d) => events.push(['delta', d.text]),
    done: (d) => events.push(['done', d.text]),
  });

  assert.deepEqual(events, [
    ['start', 'echo'],
    ['delta', '你'],
    ['delta', '好'],
    ['done', '你好'],
  ]);
});

test('streamDraft：请求路径 / 头 / 体正确，并把事件分发给 UI', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  const events = [];
  try {
    globalThis.fetch = async (url, init) => {
      calls.push({ url, init });
      const sse = 'event: start\ndata: {"kind":"draft"}\n\nevent: delta\ndata: {"text":"# 标题"}\n\nevent: done\ndata: {"text":"# 标题"}\n\n';
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(sse));
          controller.close();
        },
      });
      return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } });
    };

    await LH_L1.streamDraft(
      { scenario: 'course', topic: '题目', words: 3000, requirements: '要求' },
      {
        start: (d) => events.push(['start', d.kind]),
        delta: (d) => events.push(['delta', d.text]),
        done: (d) => events.push(['done', d.text]),
      },
      undefined,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/lunheng-edit/draft');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers['x-lunheng-edit'], '1');
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    scenario: 'course',
    topic: '题目',
    words: 3000,
    requirements: '要求',
  });
  assert.deepEqual(events, [
    ['start', 'draft'],
    ['delta', '# 标题'],
    ['done', '# 标题'],
  ]);
});

test('streamDraft：HTTP 409 会抛出带 code 的错误', async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response(
      JSON.stringify({ error: { code: 'no-key', message: '未配置 Key' } }),
      { status: 409, headers: { 'content-type': 'application/json' } },
    );
    await assert.rejects(
      () => LH_L1.streamDraft({ scenario: 'course', topic: '题目', words: 3000 }, {}),
      (err) => err.code === 'no-key' && /未配置 Key/.test(err.message),
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
