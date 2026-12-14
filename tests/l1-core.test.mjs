import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { DRAFT_SCENARIOS, DRAFT_TONES, OP_SPEC, DRAFT_MAX_RAW_MATERIAL, PROVIDERS, MODELS as HOST_MODELS, validateUpstreamBaseUrl } from '../lib/edit.mjs';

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
  assert.ok(LH_L1.SCENARIOS.length >= 25, '场景库应扩容');
  // 分组里的每个 code 都必须是真实场景，且所有场景都被某个分组覆盖。
  const grouped = [];
  for (const group of LH_L1.SCENARIO_GROUPS) {
    for (const code of group.codes) {
      assert.ok(LH_L1.scenarioByCode(code), `分组 ${group.label} 指向未知场景 ${code}`);
      grouped.push(code);
    }
  }
  assert.deepEqual(grouped.sort(), LH_L1.SCENARIOS.map((s) => s.code).sort());
  assert.equal(LH_L1.TONES.length, 9);
  assert.deepEqual(LH_L1.MODELS.map((m) => m.code), ['deepseek', 'kimi', 'qwen', 'glm', 'openai', 'custom']);
});

test('模型表：客户端 MODELS 与宿主 PROVIDERS / MODELS 同序同码同标签同地址（阶段 14）', () => {
  // 冻结契约 §1 的整张表；顺序即下拉顺序，custom 永远最后。
  const expected = [
    ['deepseek', 'DeepSeek', 'deepseek-chat', 'https://api.deepseek.com'],
    ['kimi', 'Kimi', 'moonshot-v1-8k', 'https://api.moonshot.cn/v1'],
    ['qwen', '通义千问', 'qwen-plus', 'https://dashscope.aliyuncs.com/compatible-mode/v1'],
    ['glm', '智谱 GLM', 'glm-4-plus', 'https://open.bigmodel.cn/api/paas/v4'],
    ['openai', 'OpenAI', 'gpt-4o-mini', 'https://api.openai.com/v1'],
    ['custom', '自定义模型', '', ''],
  ];
  assert.deepEqual(
    LH_L1.MODELS.map((m) => [m.code, m.label, m.model, m.baseUrl]),
    expected,
    '客户端模型表必须与契约 §1 逐项一致（含顺序）',
  );

  // 与宿主两侧同源：PROVIDERS 是宿主真源，MODELS 是宿主导出给 /status 的视图。
  const hostProviders = Object.values(PROVIDERS);
  assert.deepEqual(LH_L1.MODELS.map((m) => m.code), hostProviders.map((p) => p.id), 'provider 顺序不一致');
  assert.deepEqual(LH_L1.MODELS.map((m) => m.code), HOST_MODELS.map((m) => m.id), '宿主 MODELS 顺序不一致');
  for (const model of LH_L1.MODELS) {
    const host = PROVIDERS[model.code];
    assert.ok(host, `宿主缺少 provider：${model.code}`);
    assert.equal(model.label, host.label, `${model.code} label 不一致`);
    assert.equal(model.model, host.model, `${model.code} 默认模型不一致`);
    assert.equal(model.baseUrl, host.baseUrl, `${model.code} baseUrl 不一致`);
  }

  // custom 只在客户端带 custom:true；预设模型不能有这个标记（UI 靠它决定是否展开输入框）。
  assert.equal(LH_L1.MODELS.filter((m) => m.custom === true).length, 1);
  assert.equal(LH_L1.MODELS[LH_L1.MODELS.length - 1].code, 'custom');
  assert.equal(LH_L1.modelByCode('custom').model, '');
  assert.equal(LH_L1.DEFAULT_MODEL, 'deepseek');
});

test('语气库：9 档，客户端与宿主同序同码同标签（扩到 v20 的 9 档）', () => {
  const hostCodes = Object.keys(DRAFT_TONES);
  const clientCodes = LH_L1.TONES.map((t) => t.code);
  assert.deepEqual(clientCodes, hostCodes, '客户端语气表必须与宿主 DRAFT_TONES 完全一致（含顺序）');
  assert.equal(clientCodes.length, 9);
  // 新增的 4 档必须在；并且是用户点名的那几个代号。
  for (const code of ['staid', 'positive', 'critical', 'viral']) {
    assert.ok(clientCodes.includes(code), `缺少语气档：${code}`);
  }
  // 旧代号 official 已更名为 formal，不能两边各留一份。
  assert.ok(!clientCodes.includes('official'));
  assert.ok(clientCodes.includes('formal'));
  // 标签也要一致（用户看到的下拉文案 = 提示词里的 toneSpec.label）。
  for (const tone of LH_L1.TONES) {
    assert.equal(tone.label, DRAFT_TONES[tone.code].label, `${tone.code} 标签不一致`);
    assert.ok(String(DRAFT_TONES[tone.code].instruction || '').length >= 8, `${tone.code} 的指令不能为空`);
  }
  assert.equal(LH_L1.DEFAULT_TONE, 'plain');
});

test('配置：默认值 / 保存后读回 / 坏存档回落', () => {
  const base = LH_L1.defaults();
  assert.equal(base.scenario, 'course');
  assert.equal(base.tone, 'plain');
  assert.equal(base.model, 'deepseek');
  assert.equal(base.words, 3000);

  resetCfg();
  LH_L1.saveCfg({ scenario: 'review', tone: 'humorous', model: 'kimi', topic: '题目', words: 4000, requirements: '要求', rawMaterial: '真实素材' });
  const loaded = LH_L1.loadCfg();
  assert.deepEqual(loaded, {
    scenario: 'review',
    tone: 'humorous',
    model: 'kimi',
    topic: '题目',
    words: 4000,
    requirements: '要求',
    rawMaterial: '真实素材',
    customBaseUrl: '',
    customModel: '',
  });
  assert.equal(LH_L1.defaults().rawMaterial, '', '默认无素材');
  assert.equal(LH_L1.defaults().customBaseUrl, '', '默认无自定义 URL');
  assert.equal(LH_L1.defaults().customModel, '', '默认无自定义 Model ID');
  assert.equal(LH_L1.MAX_RAW_MATERIAL, DRAFT_MAX_RAW_MATERIAL, '客户端与宿主的素材上限必须同值');
  assert.equal(LH_L1.MAX_RAW_MATERIAL, 10000);
});

test('配置：自定义模型两字段随 saveCfg/loadCfg 往返，超长截断（阶段 14）', () => {
  resetCfg();
  assert.equal(LH_L1.MAX_CUSTOM_BASE_URL, 300);
  assert.equal(LH_L1.MAX_CUSTOM_MODEL, 120);

  LH_L1.saveCfg(Object.assign(LH_L1.defaults(), {
    model: 'custom',
    customBaseUrl: '  https://api.example.com/v1  ',
    customModel: 'my-model',
  }));
  const loaded = LH_L1.loadCfg();
  assert.equal(loaded.model, 'custom');
  assert.equal(loaded.customBaseUrl, '  https://api.example.com/v1  ', '读回原样，trim 交给请求体构建');
  assert.equal(loaded.customModel, 'my-model');

  // 坏存档超长：按上限截断，不炸 UI。
  LH_L1.saveCfg(Object.assign(LH_L1.defaults(), {
    customBaseUrl: 'https://example.com/' + 'a'.repeat(400),
    customModel: 'm'.repeat(200),
  }));
  const cut = LH_L1.loadCfg();
  assert.equal(cut.customBaseUrl.length, LH_L1.MAX_CUSTOM_BASE_URL);
  assert.equal(cut.customModel.length, LH_L1.MAX_CUSTOM_MODEL);
  resetCfg();
});

test('新手引导：键名固定为 lunheng_has_seen_guide，未看过 → 标记后变已看过', () => {
  assert.equal(LH_L1.LS_GUIDE, 'lunheng_has_seen_guide', '键名由产品侧指定，别跟随其它键的点号风格');
  assert.equal(LH_L1.hasSeenGuide(), false, '首次运行应先弹引导');
  LH_L1.markGuideSeen();
  assert.equal(LH_L1.hasSeenGuide(), true, '标记后写 localStorage，下次不再弹');
});

test('校验：空题 / 短题 / 越界字数 / 未知场景 / 语气与模型都被拦下', () => {
  assert.equal(LH_L1.validate({ scenario: 'course', topic: '', words: 3000 }), '题目至少 2 个字');
  assert.equal(LH_L1.validate({ scenario: 'course', topic: 'x', words: 3000 }), '题目至少 2 个字');
  assert.equal(LH_L1.validate({ scenario: 'nope', topic: '题目', words: 3000 }), '请选择写作场景');
  assert.equal(LH_L1.validate({ scenario: 'course', topic: '题目', words: 299 }), '字数需在 300–20000 之间');
  assert.equal(LH_L1.validate({ scenario: 'course', topic: '题目', words: 20001 }), '字数需在 300–20000 之间');
  assert.equal(LH_L1.validate({ scenario: 'course', topic: '题目', words: 3000 }), null);
  assert.equal(LH_L1.validate({ scenario: 'course', tone: 'nope', topic: '题目', words: 3000 }), '请选择语气');
  assert.equal(LH_L1.validate({ scenario: 'course', model: 'nope', topic: '题目', words: 3000 }), '请选择模型');
  assert.equal(
    LH_L1.validate({ scenario: 'course', topic: '题目', words: 3000, requirements: 'x'.repeat(LH_L1.MAX_REQUIREMENTS + 1) }),
    '详细要求不要超过 5000 字',
  );
  assert.equal(
    LH_L1.validate({ scenario: 'course', topic: '题目', words: 3000, rawMaterial: 'x'.repeat(LH_L1.MAX_RAW_MATERIAL + 1) }),
    '真实背景素材不要超过 10000 字',
  );
  assert.equal(LH_L1.validate({ scenario: 'course', topic: '题目', words: 3000, rawMaterial: 'x'.repeat(LH_L1.MAX_RAW_MATERIAL) }), null);
});

test('校验：自定义模型必须同时有合规的 baseUrl 与 modelId（阶段 14）', () => {
  const base = { scenario: 'course', model: 'custom', topic: '题目', words: 3000 };
  assert.equal(LH_L1.validate(base), '请填写自定义模型的 Base URL');
  assert.equal(
    LH_L1.validate(Object.assign({}, base, { customBaseUrl: 'http://example.com/v1', customModel: 'x' })),
    '公网地址必须使用 https（否则 Key 会明文过网）',
    'URL 不合规时要把策略原因原样给用户',
  );
  assert.equal(
    LH_L1.validate(Object.assign({}, base, { customBaseUrl: 'http://127.0.0.1:11434/v1' })),
    '请填写自定义模型的 Model ID',
  );
  assert.equal(
    LH_L1.validate(Object.assign({}, base, { customBaseUrl: 'http://127.0.0.1:11434/v1', customModel: 'bad model!' })),
    'Model ID 只能包含字母、数字与 . _ : / @ -（最多 120 字符）',
  );
  assert.equal(
    LH_L1.validate(Object.assign({}, base, { customBaseUrl: 'http://127.0.0.1:11434/v1', customModel: 'llama3.2' })),
    null,
  );
  // 私网 URL 客户端放行（宿主是否接受由 LUNHENG_ALLOW_PRIVATE_UPSTREAM 决定），不能在前端挡死。
  assert.equal(
    LH_L1.validate(Object.assign({}, base, { customBaseUrl: 'https://10.0.0.5/v1', customModel: 'my-model' })),
    null,
    '私网地址不是校验失败：本地模型服务的真实用途需要它',
  );
  // 非 custom 模型忽略这两个字段：切回预设后残留的旧值既不参与校验，也不上行。
  assert.equal(
    LH_L1.validate({ scenario: 'course', model: 'deepseek', topic: '题目', words: 3000, customBaseUrl: 'garbage', customModel: 'bad model!' }),
    null,
  );
});

test('自定义 URL 预检：公网 / 协议 / userinfo / query / 元数据 / IPv6 字面量与宿主同矩阵（阶段 14/15）', () => {
  // 两边共用同一组样例：客户端 ok 必须与宿主 validateUpstreamBaseUrl(raw).ok 一致。
  const shared = [
    'https://api.example.com/v1',
    'https://api.example.com/v1/', // 末尾斜杠由宿主归一，客户端放行
    'https://api.example.com/v1/chat/completions', // 用户粘整条接口地址也放行
    'https://api.example.com:8443/v1',
    'https://[3fff::1]/v1', // 2000::/3 内的全局单播（3xxx 也必须放行）
    'https://[::7f00:1]/v1', // IPv4-compatible 回环：IPv6 字面量白名单之外，两边都得拒
    'http://example.com/v1',
    'ftp://api.example.com',
    'file:///etc/passwd',
    'not a url',
    'https://user:pass@api.example.com',
    'https://api.example.com/v1?key=x',
    'https://api.example.com/v1#frag',
    'https://169.254.169.254/latest/meta-data/',
    'https://100.100.100.200/latest',
    'https://metadata.google.internal',
    'https://metadata',
    'https://0.0.0.0/v1',
    'https://224.0.0.1',
    'https://255.255.255.255',
    'https://[fe80::1]/v1',
    'https://[ff02::1]/v1',
    'https://[::]/v1',
    'https://' + 'a'.repeat(320),
    '   ',
  ];
  for (const raw of shared) {
    const client = LH_L1.checkCustomBaseUrl(raw);
    const host = validateUpstreamBaseUrl(raw);
    assert.equal(
      client.ok,
      host.ok,
      `${raw}：客户端与宿主判定必须一致（宿主 ${host.code || 'ok'} / 客户端 ${client.message || 'ok'}）`,
    );
    if (!client.ok) assert.ok(client.message.length > 0, `${raw} 拒绝时必须给中文原因`);
  }
  // 非字符串按空串处理，两边都不炸。
  assert.equal(LH_L1.checkCustomBaseUrl(null).ok, false);
  assert.equal(LH_L1.checkCustomBaseUrl(undefined).ok, false);
});

test('自定义 URL 预检：本机回环 / 私网是**有意的差异** —— 客户端 ok + warning，宿主默认拒、allowPrivate 才放行', () => {
  // 为什么故意不一致：客户端读不到 env，若在 validate() 里硬拦，
  // 宿主 LUNHENG_ALLOW_PRIVATE_UPSTREAM=1（本机 Ollama / LM Studio、局域网自建服务）在 UI 里就永远用不上。
  // 客户端放行并给 warning，最终是否可用由宿主判定。
  const privateUrls = [
    // 阶段 15 加固：回环也不再默认放行（SSRF 常见目标），与私网共用同一个环境变量。
    'http://127.0.0.1:11434/v1',
    'http://localhost:11434/v1',
    'http://localhost.:11434/v1', // FQDN 末尾点不能成为绕过写法
    'http://[::1]:11434/v1',
    'https://127.0.0.1:8443/v1',
    'https://[::ffff:7f00:1]/v1', // IPv4-mapped 回环
    // 私网 / ULA / 局域网后缀
    'https://10.0.0.5/v1',
    'https://172.16.3.4/v1',
    'https://172.20.0.1/v1',
    'https://192.168.0.10/v1',
    'http://192.168.1.5/v1', // 私网 http：宿主放开私网时才接受，客户端只能放行 + warning
    'https://10.0.0.5./v1', // FQDN 末尾点不能成为绕过写法
    'https://100.64.0.1/v1',
    'https://[fd00::1]/v1',
    'https://[::ffff:c0a8:105]/v1', // IPv4-mapped 192.168.1.5
    'https://ollama.local/v1',
    'https://router.local./v1',
    'https://model.internal/v1',
    'https://nas.lan/v1',
    'https://printer.home.arpa/v1',
  ];
  for (const raw of privateUrls) {
    const client = LH_L1.checkCustomBaseUrl(raw);
    assert.equal(client.ok, true, `客户端应放行本机/私网：${raw}`);
    assert.equal(client.message, '');
    assert.match(client.warning || '', /LUNHENG_ALLOW_PRIVATE_UPSTREAM/, `本机/私网必须给 env 提示：${raw}`);

    const hostDefault = validateUpstreamBaseUrl(raw);
    assert.equal(hostDefault.ok, false, `宿主默认应拒：${raw}`);
    assert.equal(hostDefault.code, 'url-private-host', `宿主默认拒绝码：${raw}`);

    const hostAllowed = validateUpstreamBaseUrl(raw, { allowPrivate: true });
    assert.equal(hostAllowed.ok, true, `宿主 allowPrivate 应放行：${raw}`);
  }
});

test('请求体：题目与补充要求会 trim，字数转数字，带语气与模型', () => {
  const req = LH_L1.buildDraftRequest({
    scenario: 'course',
    tone: 'humorous',
    model: 'kimi',
    topic: '  题目  ',
    words: '3000',
    requirements: '  要求  ',
    rawMaterial: '  3 月 5 日在一教 302 举办了团日活动，到场 42 人。  ',
  });
  assert.deepEqual(req, {
    scenario: 'course',
    tone: 'humorous',
    model: 'kimi',
    topic: '题目',
    words: 3000,
    requirements: '要求',
    rawMaterial: '3 月 5 日在一教 302 举办了团日活动，到场 42 人。',
  });
});

test('请求体：custom 带 trim 后的 baseUrl/modelId，预设模型一律不带（阶段 14）', () => {
  const custom = LH_L1.buildDraftRequest({
    scenario: 'course',
    tone: 'plain',
    model: 'custom',
    topic: '题目',
    words: 1000,
    customBaseUrl: '  https://api.example.com/v1  ',
    customModel: '  my-model  ',
  });
  assert.equal(custom.model, 'custom');
  assert.equal(custom.baseUrl, 'https://api.example.com/v1');
  assert.equal(custom.modelId, 'my-model');

  for (const model of ['deepseek', 'kimi', 'qwen', 'glm', 'openai']) {
    const req = LH_L1.buildDraftRequest({
      scenario: 'course', tone: 'plain', model, topic: '题目', words: 1000,
      customBaseUrl: 'https://api.example.com/v1', customModel: 'my-model',
    });
    assert.equal(req.model, model);
    assert.equal(Object.prototype.hasOwnProperty.call(req, 'baseUrl'), false, `${model} 不得带 baseUrl`);
    assert.equal(Object.prototype.hasOwnProperty.call(req, 'modelId'), false, `${model} 不得带 modelId`);
  }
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

test('落地：Markdown → Block 文档，标题取 H1，meta 带场景/语气/模型/要求', () => {
  const doc = LH_L1.makeDoc(
    '# 短视频与深度阅读\n\n## 一、引言\n\n第一段。\n\n第二段。',
    {
      topic: '用户题目',
      scenario: 'course',
      tone: 'academic',
      model: 'kimi',
      requirements: '必须包含研究方法',
      rawMaterial: '3 月 5 日在一教 302 举办团日活动，到场 42 人。',
      words: 3000,
    },
  );
  assert.equal(doc.title, '短视频与深度阅读');
  assert.equal(doc.meta.scenario, 'course');
  assert.equal(doc.meta.tone, 'academic');
  assert.equal(doc.meta.model, 'kimi');
  assert.equal(doc.meta.requirements, '必须包含研究方法');
  assert.equal(doc.meta.rawMaterial, '3 月 5 日在一教 302 举办团日活动，到场 42 人。', '素材必须随稿落进 meta，历史稿也要能带回来');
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
    tone: 'plain',
    model: 'deepseek',
    topic: '题目',
    words: 3000,
    requirements: '要求',
    rawMaterial: '',
  });
  assert.deepEqual(events, [
    ['start', 'draft'],
    ['delta', '# 标题'],
    ['done', '# 标题'],
  ]);
});

test('本地文稿：projectId 格式、save/list/read/delete 请求与 autosave 状态', async () => {
  const id = LH_L1.makeProjectId();
  // 阶段 7：精度从分钟升到秒（YYYYMMDD-HHmmss）——同一分钟连点两次生成不再覆盖同一个 run/<id>/doc.json。
  assert.match(id, /^\d{8}-\d{6}$/);

  const calls = [];
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url, init) => {
      calls.push({ url, init });
      const payload = String(url).indexOf('/list') >= 0
        ? { ok: true, docs: [{ id, title: '稿' }] }
        : String(url).indexOf('/read') >= 0
          ? { ok: true, id, doc: { schema: 1, project: id, title: '稿', blocks: [], outline: [], meta: {} } }
          : { ok: true, id };
      return new Response(JSON.stringify(payload), { status: 200, headers: { 'content-type': 'application/json' } });
    };

    LH_L1.setDoc({ title: '稿', project: id, blocks: [], meta: {} }, { autosave: false });
    const list = await LH_L1.listDocs();
    assert.deepEqual(list, [{ id, title: '稿' }]);
    const doc = await LH_L1.readDoc(id);
    assert.equal(doc.project, id);
    await LH_L1.deleteDoc(id);
    const res = await LH_L1.flushAutosave();
    assert.equal(res.ok, true);
    assert.equal(LH_L1.getSaveState().state, 'saved');
  } finally {
    globalThis.fetch = originalFetch;
    LH_L1.clearDoc();
  }

  assert.equal(calls.length, 4);
  assert.equal(calls[0].url, '/lunheng-doc/list');
  assert.equal(calls[0].init.headers['x-lunheng-doc'], '1');
  assert.equal(calls[1].url, '/lunheng-doc/read?id=' + encodeURIComponent(id));
  assert.equal(calls[2].url, '/lunheng-doc/delete?id=' + encodeURIComponent(id));
  assert.equal(calls[2].init.method, 'POST');
  assert.equal(calls[3].url, '/lunheng-doc/save');
  assert.equal(calls[3].init.method, 'POST');
  assert.equal(calls[3].init.headers['x-lunheng-doc'], '1');
  assert.equal(calls[3].init.headers['content-type'], 'application/json');
  const body = JSON.parse(calls[3].init.body);
  assert.equal(body.id, id);
  assert.equal(body.doc.project, id);
});

test('autosave：修改后 2 秒防抖', async () => {
  const id = LH_L1.makeProjectId();
  const originalFetch = globalThis.fetch;
  const originalSetTimeout = globalThis.setTimeout;
  const originalClearTimeout = globalThis.clearTimeout;
  const originalWindow = globalThis.window;
  let scheduled = null;
  let saved = 0;
  try {
    globalThis.window = {
      addEventListener() {},
      localStorage: undefined,
    };
    globalThis.setTimeout = function (fn, ms) { scheduled = { fn, ms }; return 1; };
    globalThis.clearTimeout = function () {};
    globalThis.fetch = async () => {
      saved += 1;
      return new Response(JSON.stringify({ ok: true, id }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };

    LH_L1.setDoc({ title: '防抖稿', project: id, blocks: [], meta: {} }, { autosave: false });
    LH_L1.setDoc({ title: '防抖稿', project: id, blocks: [], meta: {} });
    assert.ok(scheduled, 'setDoc 应排一个 autosave 定时器');
    assert.equal(scheduled.ms, LH_L1.AUTOSAVE_MS);
    assert.equal(saved, 0, '2 秒内不应立即发请求');
    scheduled.fn();
    await new Promise((r) => originalSetTimeout(r, 10));
    assert.equal(saved, 1);
    assert.equal(LH_L1.getSaveState().state, 'saved');
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.setTimeout = originalSetTimeout;
    globalThis.clearTimeout = originalClearTimeout;
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
    LH_L1.clearDoc();
  }
});

test('设置：fetchStatus / saveKeys 的路径、头与请求体正确', async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url, init) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ ok: true, providers: { deepseek: { configured: true } } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    const status = await LH_L1.fetchStatus();
    assert.equal(status.ok, true);
    const saved = await LH_L1.saveKeys({ deepseek: '  sk-test-12345678  ', kimi: '', ignored: 'x' });
    assert.equal(saved.ok, true);
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, '/lunheng-edit/status');
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[0].init.headers['x-lunheng-edit'], '1');
  assert.equal(calls[1].url, '/lunheng-edit/keys');
  assert.equal(calls[1].init.method, 'POST');
  assert.equal(calls[1].init.headers['x-lunheng-edit'], '1');
  assert.equal(calls[1].init.headers['content-type'], 'application/json');
  // 阶段 14：体固定为 { keys: updates }，空值 / 未收录键名跳过。
  assert.deepEqual(JSON.parse(calls[1].init.body), { keys: { deepseek: 'sk-test-12345678' } });
});

test('设置：saveKeys 形状 B —— 对象值可只改 baseUrl/model，custom 三字段一起上行（阶段 14）', async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url, init) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ ok: true, configured: {} }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    await LH_L1.saveKeys({
      custom: { apiKey: '  sk-custom-12345678  ', baseUrl: '  https://api.example.com/v1  ', model: '  my-model  ' },
      deepseek: { baseUrl: 'https://my-proxy.example.com' },
      openai: {},
      kimi: '   ',
      nope: 'sk-ignored-12345678',
    });
    // 全空时也如实发一次（宿主会 400，客户端不替它做最终判定）。
    await LH_L1.saveKeys({ deepseek: '' });
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, '/lunheng-edit/keys');
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    keys: {
      custom: { apiKey: 'sk-custom-12345678', baseUrl: 'https://api.example.com/v1', model: 'my-model' },
      deepseek: { baseUrl: 'https://my-proxy.example.com' },
    },
  });
  assert.deepEqual(JSON.parse(calls[1].init.body), { keys: {} });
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

// ── 阶段 4：分块改写 ──────────────────────────────────────────────────────────

function resetEdits() {
  LH_L1.resetAllEdits();
  resetCfg();
}

function sseResponse(frames) {
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(frames.join('')));
      controller.close();
    },
  });
  return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}

async function waitFor(predicate, label, timeoutMs = 1500) {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > timeoutMs) throw new Error('等待超时：' + label);
    await new Promise((r) => setTimeout(r, 5));
  }
}

test('改写：客户端操作表与宿主 OP_SPEC 完全一致', () => {
  assert.deepEqual(LH_L1.EDIT_OPS.map((o) => o.op), Object.keys(OP_SPEC));
  assert.equal(LH_L1.EDIT_OPS.length, 5);
  for (const item of LH_L1.EDIT_OPS) {
    assert.equal(item.label, OP_SPEC[item.op].label, `${item.op} 标签不一致`);
    assert.ok(item.hint && item.hint.length > 4, `${item.op} 缺少提示语`);
  }
  assert.equal(LH_L1.editOpByCode('academic').label, '学术化');
  assert.equal(LH_L1.editOpLabel('humanize'), '人类风格润色');
  assert.equal(
    LH_L1.editOpByCode('humanize').hint,
    '将尝试打破机器生成痕迹。注意：并非绝对免检，请结合红绿对比自行判断是否采用。',
    'UI title 必须与产品要求的预期管理文案一致',
  );
  assert.deepEqual(LH_L1.buildEditRequest('b1-2', 'humanize', '原文'), {
    blockId: 'b1-2',
    op: 'humanize',
    text: '原文',
    model: 'deepseek',
  });
  assert.equal(LH_L1.editOpByCode('nope'), null);
  assert.equal(LH_L1.editOpLabel('nope'), '改写');
});

test('改写：请求体 trim style，带 model，非法 op / blockId 被本地挡下', () => {
  assert.deepEqual(LH_L1.buildEditRequest('b1-2', 'expand', '原文'), {
    blockId: 'b1-2',
    op: 'expand',
    text: '原文',
    model: 'deepseek',
  });
  assert.deepEqual(LH_L1.buildEditRequest('b1-2', 'rewrite', '原文', '  简洁  ', 'kimi'), {
    blockId: 'b1-2',
    op: 'rewrite',
    text: '原文',
    style: '简洁',
    model: 'kimi',
  });

  assert.throws(() => LH_L1.buildEditRequest('b1-2', 'nope', '原文'), /未知改写操作/);
  assert.throws(() => LH_L1.buildEditRequest('bad id!', 'expand', '原文'), /blockId 非法/);
});

test('改写请求：解析出 custom 时从 loadCfg() 取 baseUrl/modelId，预设模型不带（阶段 14）', () => {
  resetCfg();
  LH_L1.saveCfg(Object.assign(LH_L1.defaults(), {
    model: 'custom',
    customBaseUrl: '  https://api.example.com/v1  ',
    customModel: '  my-model  ',
  }));
  const custom = LH_L1.buildEditRequest('b1-2', 'expand', '原文', '  简洁  ', 'custom');
  assert.deepEqual(custom, {
    blockId: 'b1-2',
    op: 'expand',
    text: '原文',
    model: 'custom',
    baseUrl: 'https://api.example.com/v1',
    modelId: 'my-model',
    style: '简洁',
  });

  const preset = LH_L1.buildEditRequest('b1-2', 'expand', '原文', '', 'glm');
  assert.equal(preset.model, 'glm');
  assert.equal(Object.prototype.hasOwnProperty.call(preset, 'baseUrl'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(preset, 'modelId'), false);

  // 未知模型代号回落到默认 deepseek，同样不能带自定义字段。
  const unknown = LH_L1.buildEditRequest('b1-2', 'expand', '原文', '', 'nope');
  assert.equal(unknown.model, 'deepseek');
  assert.equal(Object.prototype.hasOwnProperty.call(unknown, 'baseUrl'), false);
  resetCfg();
});

test('改写：SSE 状态机 idle→requesting→streaming→diff，请求与结果都对', async () => {
  resetEdits();
  // acceptEdit 需要真实 block 才能写回：b1-2 是第二段。
  const draft = LH_L1.makeDoc('# 标题\n\n甲段。\n\n乙段。', { topic: '题目' });
  LH_L1.setDoc(draft);
  assert.ok(draft.blocks.some((b) => b.id === 'b1-2'));

  const calls = [];
  const states = [];
  const off = LH_L1.subscribeEdits((s) => { if (s) states.push(s.state); });
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url, init) => {
      calls.push({ url, init });
      return sseResponse([
        'event: start\ndata: {"requestId":"r1","provider":"echo"}\n\n',
        'event: delta\ndata: {"text":"改写"}\n\n',
        'event: delta\ndata: {"text":"结果"}\n\n',
        'event: done\ndata: {"requestId":"r1","provider":"echo","text":"改写结果","ms":42}\n\n',
      ]);
    };
    const promise = LH_L1.streamEdit('b1-2', 'expand', '原文');
    assert.equal(LH_L1.getEditState('b1-2').state, 'requesting', '调用后应立即进入 requesting');
    await promise;
  } finally {
    globalThis.fetch = originalFetch;
    off();
  }

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/lunheng-edit/edit');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers['x-lunheng-edit'], '1');
  assert.deepEqual(JSON.parse(calls[0].init.body), { blockId: 'b1-2', op: 'expand', text: '原文', model: 'deepseek' });

  assert.equal(states[0], 'requesting');
  assert.ok(states.includes('streaming'));
  assert.equal(states[states.length - 1], 'diff');

  const st = LH_L1.getEditState('b1-2');
  assert.equal(st.state, 'diff');
  assert.equal(st.result, '改写结果');
  assert.equal(st.ms, 42);
  assert.equal(st.provider, 'echo');
  assert.equal(st.requestId, 'r1');
  assert.equal(st.deltas, 2);

  // 阶段 5：接受写回 doc、旧文本入 undo 栈、该块 edit 清空。
  const r = LH_L1.acceptEdit(LH_L1.getState(), 'b1-2');
  assert.equal(r.ok, true);
  LH_L1.setDoc(r.state.doc, { keepEdits: true });
  LH_L1.setUndo(r.state.undo);
  const after = LH_L1.getDoc().blocks.find((b) => b.id === 'b1-2');
  assert.equal(after.text, '改写结果');
  assert.equal(after.rev, 1);
  assert.equal(after.history.length, 1);
  assert.equal(after.history[0].op, 'expand');
  assert.equal(LH_L1.getEditState('b1-2').state, 'idle');
  assert.equal(LH_L1.getUndoStack('b1-2').length, 1);
  assert.equal(LH_L1.getUndoStack('b1-2')[0].text, '乙段。');

  // 换稿/清空必须让旧块的改写状态与撤销栈一起归零。
  LH_L1.setDoc(LH_L1.makeDoc('# 新稿\n\n新正文', { topic: '新题目' }));
  assert.deepEqual(LH_L1.listEdits(), {});
  assert.equal(LH_L1.getEditState('b1-2').state, 'idle');
  assert.equal(LH_L1.getUndoStack('b1-2').length, 0);
  resetEdits();
  LH_L1.clearDoc();
});

test('改写：单块失败只污染该块，reject 能回到 idle', async () => {
  resetEdits();
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response(
      JSON.stringify({ error: { code: 'no-key', message: '未配置 DeepSeek Key' } }),
      { status: 409, headers: { 'content-type': 'application/json' } },
    );
    await assert.rejects(
      () => LH_L1.streamEdit('b1-2', 'condense', '文本'),
      (err) => err.code === 'no-key' && /未配置/.test(err.message),
    );
  } finally {
    globalThis.fetch = originalFetch;
  }

  const failed = LH_L1.getEditState('b1-2');
  assert.equal(failed.state, 'error');
  assert.equal(failed.code, 'no-key');
  assert.match(failed.error, /未配置/);

  // 隔壁块完全不受影响。
  assert.equal(LH_L1.getEditState('b1-3').state, 'idle');

  assert.equal(LH_L1.rejectEdit('b1-2'), true);
  assert.equal(LH_L1.getEditState('b1-2').state, 'idle');
  resetEdits();
});

test('改写：取消会 abort 上游并把该块清回 idle', async () => {
  resetEdits();
  const originalFetch = globalThis.fetch;
  let aborted = false;
  try {
    globalThis.fetch = async (url, init) => {
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('event: start\ndata: {"provider":"echo"}\n\n'));
          if (init.signal) {
            init.signal.addEventListener('abort', () => {
              aborted = true;
              try {
                const err = new Error('aborted');
                err.name = 'AbortError';
                controller.error(err);
              } catch { /* 流可能已关 */ }
            });
          }
        },
      });
      return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } });
    };

    const promise = LH_L1.streamEdit('b1-2', 'expand', '原文');
    await waitFor(() => LH_L1.getEditState('b1-2').state === 'streaming', '进入 streaming');
    assert.equal(LH_L1.cancelEdit('b1-2'), true);
    assert.equal(LH_L1.getEditState('b1-2').state, 'idle');
    const settled = await Promise.allSettled([promise]);
    assert.equal(settled[0].status, 'fulfilled', '取消按约定是 resolve（状态回 idle），不是 reject');
    assert.equal(aborted, true, '取消必须真的 abort 上游');
  } finally {
    globalThis.fetch = originalFetch;
  }
  resetEdits();
});

test('改写：done 带空文本判 empty-result，不进入 diff', async () => {
  resetEdits();
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => sseResponse([
      'event: start\ndata: {"provider":"echo"}\n\n',
      'event: done\ndata: {"provider":"echo","text":"   ","ms":5}\n\n',
    ]);
    await LH_L1.streamEdit('b1-2', 'condense', '原文');
  } finally {
    globalThis.fetch = originalFetch;
  }
  const st = LH_L1.getEditState('b1-2');
  assert.equal(st.state, 'error');
  assert.equal(st.code, 'empty-result');
  resetEdits();
});

test('改写：流结束但没有 done 判 stream-ended，不会永远停在 streaming', async () => {
  resetEdits();
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => sseResponse([
      'event: start\ndata: {"provider":"echo"}\n\n',
      'event: delta\ndata: {"text":"半截"}\n\n',
    ]);
    await LH_L1.streamEdit('b1-2', 'expand', '原文');
  } finally {
    globalThis.fetch = originalFetch;
  }
  const st = LH_L1.getEditState('b1-2');
  assert.equal(st.state, 'error');
  assert.equal(st.code, 'stream-ended');
  resetEdits();
});

test('改写：done 之后的迟到帧被丢弃（diff 不被改回 streaming/error）', async () => {
  resetEdits();
  const originalFetch = globalThis.fetch;
  try {
    // 同一 chunk 里 done 之后再塞 delta + error：真实服务端不会这么发，但传输层异常时要有兜底。
    globalThis.fetch = async () => sseResponse([
      'event: start\ndata: {"provider":"echo"}\n\n',
      'event: done\ndata: {"provider":"echo","text":"最终结果","ms":9}\n\n',
      'event: delta\ndata: {"text":"迟到"}\n\n',
      'event: error\ndata: {"code":"timeout","message":"迟到错误"}\n\n',
    ]);
    await LH_L1.streamEdit('b1-2', 'expand', '原文');
  } finally {
    globalThis.fetch = originalFetch;
  }
  const st = LH_L1.getEditState('b1-2');
  assert.equal(st.state, 'diff');
  assert.equal(st.result, '最终结果');
  resetEdits();
});

test('改写：SSE error 之后传输层再断，保留上游错误码', async () => {
  resetEdits();
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => {
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('event: error\ndata: {"code":"timeout","message":"上游超时"}\n\n'));
          setTimeout(() => {
            const err = new Error('socket hang up');
            err.code = 'network-error';
            try { controller.error(err); } catch { /* 已关闭 */ }
          }, 5);
        },
      });
      return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } });
    };
    await LH_L1.streamEdit('b1-2', 'expand', '原文');
  } finally {
    globalThis.fetch = originalFetch;
  }
  const st = LH_L1.getEditState('b1-2');
  assert.equal(st.state, 'error');
  assert.equal(st.code, 'timeout');
  assert.match(st.error, /上游超时/);
  resetEdits();
});

test('改写：换稿默认清空改写状态，keepEdits 则保留（阶段 5 写回入口）', async () => {
  resetEdits();
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => sseResponse([
      'event: start\ndata: {"provider":"echo"}\n\n',
      'event: done\ndata: {"provider":"echo","text":"改后","ms":3}\n\n',
    ]);
    await LH_L1.streamEdit('b1-2', 'expand', '原文');
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(LH_L1.getEditState('b1-2').state, 'diff');

  LH_L1.setDoc(LH_L1.makeDoc('# 同一稿\n\n正文', { topic: '题目' }), { keepEdits: true });
  assert.equal(LH_L1.getEditState('b1-2').state, 'diff', 'keepEdits 不应清掉其他块的 diff');

  LH_L1.setDoc(LH_L1.makeDoc('# 换稿\n\n正文', { topic: '题目' }));
  assert.equal(LH_L1.getEditState('b1-2').state, 'idle', '默认换稿应清空所有改写状态');
  resetEdits();
  LH_L1.clearDoc();
});

test('改写：非法参数写 error 状态并 reject，不打扰其它块', async () => {
  resetEdits();
  await assert.rejects(() => LH_L1.streamEdit('b1-2', 'nope', '原文'), /未知改写操作/);
  assert.equal(LH_L1.getEditState('b1-2').state, 'error');
  assert.equal(LH_L1.getEditState('b1-2').code, 'bad-op');
  assert.equal(LH_L1.getEditState('b1-3').state, 'idle');

  await assert.rejects(() => LH_L1.streamEdit('b1-2', 'expand', '   '), /原文不能为空/);
  assert.equal(LH_L1.getEditState('b1-2').code, 'empty-text');

  await assert.rejects(() => LH_L1.streamEdit('bad id!', 'expand', '原文'), /blockId 非法/);
  assert.equal(LH_L1.getEditState('bad id!').code, 'bad-block-id');
  resetEdits();
});

// ── 阶段 10：正文块双击直改 ─────────────────────────────────────────────────

test('直改：manualEdit 写回 text/rev/history、旧文本入 undo、标题重建大纲、undoLast 可回退', () => {
  LH_L1.resetAllEdits();
  const doc = LH_L1.makeDoc('# 标题\n\n## 旧小节\n\n原文段落。', { topic: '题目' });
  LH_L1.setDoc(doc, { autosave: false });
  const p = doc.blocks.find((b) => b.type === 'paragraph');
  const h2 = doc.blocks.find((b) => b.type === 'heading' && b.level === 2);
  assert.ok(p && h2);

  // 段落直改：写回 + rev+1 + history 记 manual + 旧文本入 undo 栈。
  const r = LH_L1.manualEdit(LH_L1.getState(), p.id, '直接改过的文字。');
  assert.equal(r.ok, true);
  assert.equal(r.changed, true);
  assert.equal(r.state.doc.blocks.find((b) => b.id === p.id).text, '直接改过的文字。');
  LH_L1.setDoc(r.state.doc, { keepEdits: true });
  LH_L1.setUndo(r.state.undo);
  const after = LH_L1.getDoc().blocks.find((b) => b.id === p.id);
  assert.equal(after.rev, 1);
  assert.equal(after.history.length, 1);
  assert.equal(after.history[0].op, 'manual');
  assert.equal(after.src, 'user');
  assert.equal(LH_L1.getUndoStack(p.id).length, 1);
  assert.equal(LH_L1.getUndoStack(p.id)[0].text, '原文段落。');

  // 标题直改：outline.title 跟着变（左侧大纲的文字来源就是它）。
  const hr = LH_L1.manualEdit(LH_L1.getState(), h2.id, '新小节');
  assert.equal(hr.ok, true);
  LH_L1.setDoc(hr.state.doc, { keepEdits: true });
  LH_L1.setUndo(hr.state.undo);
  const outlineTexts = LH_DOC.flattenOutline(LH_L1.getDoc().outline).map((n) => n.title);
  assert.ok(outlineTexts.includes('新小节'), '标题直改后大纲必须同步，实际：' + outlineTexts.join('|'));
  assert.ok(!outlineTexts.includes('旧小节'));

  // 文本没变：changed:false，doc 不换引用、undo 不增长。
  const same = LH_L1.manualEdit(LH_L1.getState(), h2.id, '新小节');
  assert.equal(same.changed, false);
  assert.equal(same.state.doc, LH_L1.getDoc());
  assert.equal(LH_L1.getUndoStack(h2.id).length, 1);

  // Ctrl+Z 口径：undoLast 回退最近一次直改（标题）。
  const undo = LH_L1.undoLast(LH_L1.getState());
  assert.equal(undo.ok, true);
  LH_L1.setDoc(undo.state.doc, { keepEdits: true });
  LH_L1.setUndo(undo.state.undo);
  assert.equal(LH_L1.getDoc().blocks.find((b) => b.id === h2.id).text, '旧小节');

  // 找不到块：如实失败，不抛。
  const missing = LH_L1.manualEdit(LH_L1.getState(), 'b9-9', 'x');
  assert.equal(missing.ok, false);
  assert.equal(missing.reason, 'no-block');

  LH_L1.resetAllEdits();
  LH_L1.clearDoc();
});

test('直改：写回后 setDoc 立刻排队 2 秒防抖保存（不必等用户点按钮）', () => {
  const originalSetTimeout = globalThis.setTimeout;
  const originalClearTimeout = globalThis.clearTimeout;
  const originalWindow = globalThis.window;
  const id = LH_L1.makeProjectId();
  let scheduled = null;
  try {
    globalThis.window = { addEventListener() {}, localStorage: undefined };
    globalThis.setTimeout = function (fn, ms) { scheduled = { fn, ms }; return 1; };
    globalThis.clearTimeout = function () {};
    LH_L1.setDoc({ schema: 1, project: id, title: '直改稿', blocks: [], outline: [], meta: {} }, { autosave: false });

    const doc = LH_L1.makeDoc('# 标题\n\n原文。', { topic: '题目' });
    LH_L1.setDoc(doc, { autosave: false });
    const p = LH_L1.getDoc().blocks.find((b) => b.type === 'paragraph');
    const r = LH_L1.manualEdit(LH_L1.getState(), p.id, '改后。');
    LH_L1.setDoc(r.state.doc, { keepEdits: true });

    assert.ok(scheduled, '直改写回应触发防抖保存定时器');
    assert.equal(scheduled.ms, LH_L1.AUTOSAVE_MS);
    assert.equal(LH_L1.getSaveState().state, 'pending', '排队期间保存态应为 pending');
  } finally {
    globalThis.setTimeout = originalSetTimeout;
    globalThis.clearTimeout = originalClearTimeout;
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
    LH_L1.resetAllEdits();
    LH_L1.clearDoc();
  }
});

test('直改：写回会清掉该块残留的 diff，但不碰其它块的 diff/undo', () => {
  const doc = LH_L1.makeDoc('# 标题\n\n甲段。\n\n乙段。', { topic: '题目' });
  const [a, b] = doc.blocks.filter((x) => x.type === 'paragraph');
  const state = {
    doc,
    edits: {
      [a.id]: { blockId: a.id, state: 'diff', result: '模型结果' },
      [b.id]: { blockId: b.id, state: 'diff', result: '隔壁结果' },
    },
    undo: {},
  };
  const r = LH_L1.manualEdit(state, a.id, '用户直接改的甲段。');
  assert.equal(r.ok, true);
  assert.equal(state.edits[a.id], undefined, '被直改的块必须清掉旧 diff');
  assert.ok(state.edits[b.id], '隔壁块的 diff 不能被顺手清掉');
  assert.equal(state.undo[a.id].length, 1);
});

// ── 阶段 12：Diff 态局部微调（draft）────────────────────────────────────────

test('Diff 微调：draft 初始化、红字复活 / 绿字删除 / 白字替换、接受写回合成文本', async () => {
  resetEdits();
  const originalFetch = globalThis.fetch;
  try {
    const doc = LH_L1.makeDoc('# 标题\n\n甲乙丙。', { topic: '题目' });
    LH_L1.setDoc(doc, { autosave: false });
    const block = doc.blocks.find((b) => b.type === 'paragraph');

    // 第一次 AI 改写：删掉「乙」。
    globalThis.fetch = async () => sseResponse([
      'event: start\ndata: {"provider":"echo"}\n\n',
      'event: done\ndata: ' + JSON.stringify({ provider: 'echo', text: '甲丙。', ms: 5 }) + '\n\n',
    ]);
    await LH_L1.streamEdit(block.id, 'expand', block.text);
    let st = LH_L1.getEditState(block.id);
    assert.equal(st.state, 'diff');
    assert.equal(st.result, '甲丙。');
    assert.equal(st.draft, '甲丙。', 'Diff 态必须初始化 draft');
    assert.equal(st.manual, false);

    // 点红字：把「乙」复活回 draft。
    let runs = LH_DOC.diffRuns(st.source, st.draft);
    const delIndex = runs.findIndex((r) => r.type === 'del');
    const revive = LH_L1.applyDiffClick(block.id, delIndex, 'revive-del');
    assert.equal(revive.ok, true);
    assert.equal(LH_L1.getEditState(block.id).draft, '甲乙丙。');

    // Ctrl+Z 语义：先撤销 Diff 内手动微调，回到 AI 原稿（红字重新出现）。
    const undraft = LH_L1.undoLastDraft();
    assert.equal(undraft.ok, true);
    assert.equal(LH_L1.getEditState(block.id).draft, '甲丙。');
    assert.equal(LH_L1.getEditState(block.id).manual, false);
    const reviveAgain = LH_L1.applyDiffClick(block.id, delIndex, 'revive-del');
    assert.equal(reviveAgain.ok, true);
    assert.equal(LH_L1.getEditState(block.id).draft, '甲乙丙。');

    // 第二次 AI 改写：新增「X」；新流必须重置 draft/manual。
    globalThis.fetch = async () => sseResponse([
      'event: start\ndata: {"provider":"echo"}\n\n',
      'event: done\ndata: ' + JSON.stringify({ provider: 'echo', text: '甲X乙丙。', ms: 5 }) + '\n\n',
    ]);
    await LH_L1.streamEdit(block.id, 'rewrite', block.text);
    st = LH_L1.getEditState(block.id);
    assert.equal(st.draft, '甲X乙丙。', '新改写必须丢掉上一轮手工 draft');
    assert.equal(st.manual, false);

    // 点绿字：删掉 AI 新增的「X」。
    runs = LH_DOC.diffRuns(st.source, st.draft);
    const insIndex = runs.findIndex((r) => r.type === 'ins');
    const drop = LH_L1.applyDiffClick(block.id, insIndex, 'drop-ins');
    assert.equal(drop.ok, true);
    assert.equal(LH_L1.getEditState(block.id).draft, '甲乙丙。');

    // 白字片段替换（UI 的就地 textarea 走同一入口）。
    runs = LH_DOC.diffRuns(st.source, LH_L1.getEditState(block.id).draft);
    const eqIndex = runs.findIndex((r) => r.type === 'eq');
    const replace = LH_L1.applyDiffEdit(block.id, eqIndex, 'replace-eq', '甲乙丙！！');
    assert.equal(replace.ok, true);
    assert.equal(LH_L1.getEditState(block.id).draft, '甲乙丙！！');
    assert.equal(LH_L1.getEditState(block.id).manual, true, '手动改过就必须标记 manual');

    // 接受：写回的是 draft，不是 AI 的 result。
    const accepted = LH_L1.acceptEdit(LH_L1.getState(), block.id);
    assert.equal(accepted.ok, true);
    LH_L1.setDoc(accepted.state.doc, { keepEdits: true });
    LH_L1.setUndo(accepted.state.undo);
    assert.equal(LH_L1.getDoc().blocks.find((b) => b.id === block.id).text, '甲乙丙！！');
    assert.equal(LH_L1.getUndoStack(block.id)[0].to, '甲乙丙！！');
    assert.equal(LH_L1.getUndoStack(block.id)[0].manual, true);
    assert.equal(LH_L1.getEditState(block.id).state, 'idle');
  } finally {
    globalThis.fetch = originalFetch;
    resetEdits();
    LH_L1.clearDoc();
  }
});

test('Diff 微调：非 Diff 态 setEditDraft / applyDiffEdit 如实失败', () => {
  resetEdits();
  assert.equal(LH_L1.setEditDraft('b1-2', 'x').ok, false);
  assert.equal(LH_L1.setEditDraft('b1-2', 'x').reason, 'not-diff');
  assert.equal(LH_L1.applyDiffEdit('b1-2', 0, 'revive-del').ok, false);
  assert.equal(LH_L1.undoLastDraft().ok, false);
  assert.equal(LH_L1.undoEditDraft('b1-2').reason, 'not-diff');
  resetEdits();
});

test('Diff 微调：显式传入 state 的 undoLastDraft 只改该 state，不碰模块 store', () => {
  resetEdits();
  const state = {
    doc: LH_L1.makeDoc('# 标题\n\n原文', { topic: '题目' }),
    edits: {
      'b1-2': {
        blockId: 'b1-2', state: 'diff', source: '原文', result: '新文',
        draft: '新文加笔', manual: true,
        draftHistory: [{ text: '新文', ts: 1 }],
      },
    },
    undo: {},
  };
  const r = LH_L1.undoLastDraft(state);
  assert.equal(r.ok, true);
  assert.equal(state.edits['b1-2'].draft, '新文');
  assert.equal(state.edits['b1-2'].manual, false);
  assert.deepEqual(state.edits['b1-2'].draftHistory, []);
  assert.equal(LH_L1.getEditState('b1-2').state, 'idle', '模块 store 不应被显式 state 的操作污染');
  resetEdits();
});

test('projectId：秒级精度，同一秒内连续调用顺延 1 秒，时钟回拨也保持单调', () => {
  // 用一个远期固定时间，避免与其它用例共享的单调游标互相干扰。
  const t = new Date(2099, 0, 2, 3, 4, 5);
  const a = LH_L1.makeProjectId(t);
  assert.equal(a, '20990102-030405', '格式必须是 YYYYMMDD-HHmmss（本地时间、两位补零）');

  const b = LH_L1.makeProjectId(t);
  assert.equal(b, '20990102-030406', '同一秒内第二次调用必须顺延 1 秒，绝不返回同一个 id');

  const c = LH_L1.makeProjectId(t);
  assert.equal(c, '20990102-030407');

  // 时钟回拨：传入更早的时间也不能撞已有 id（字符串比较即时间序）。
  const d = LH_L1.makeProjectId(new Date(2099, 0, 2, 3, 4, 4));
  assert.ok(d > c, '回拨时必须仍然单调递增，实际得到 ' + d);
  assert.match(d, /^\d{8}-\d{6}$/);
});

test('saveNow：立刻落盘（不等防抖）、返回结果、无稿时如实失败', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  LH_L1.clearDoc();
  try {
    globalThis.fetch = async (url, init) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ ok: true, id: 'x' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };

    const noDoc = await LH_L1.saveNow();
    assert.deepEqual(noDoc, { ok: false, reason: 'no-doc' });
    assert.equal(calls.length, 0, '没有稿子时不应发请求');

    const id = LH_L1.makeProjectId();
    LH_L1.setDoc({ schema: 1, project: id, title: '手存稿', blocks: [], outline: [], meta: {} }, { autosave: false });
    const res = await LH_L1.saveNow();
    assert.equal(res.ok, true);
    assert.equal(res.id, id);
    assert.ok(res.at > 0);
    assert.equal(LH_L1.getSaveState().state, 'saved');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, '/lunheng-doc/save');
    assert.equal(calls[0].init.method, 'POST');
    assert.equal(calls[0].init.headers['x-lunheng-doc'], '1');
    assert.equal(JSON.parse(calls[0].init.body).id, id);
  } finally {
    globalThis.fetch = originalFetch;
    LH_L1.clearDoc();
  }
});

test('saveNow：宿主拒绝时返回 ok:false 并把错误写进保存状态（不抛）', async () => {
  const originalFetch = globalThis.fetch;
  const id = LH_L1.makeProjectId();
  try {
    globalThis.fetch = async () => new Response(JSON.stringify({ ok: false, error: { code: 'bad-id', message: 'id 非法' } }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    });
    LH_L1.setDoc({ schema: 1, project: id, title: '失败稿', blocks: [], outline: [], meta: {} }, { autosave: false });
    const res = await LH_L1.saveNow();
    assert.equal(res.ok, false);
    assert.match(String(res.reason), /id 非法/);
    assert.equal(LH_L1.getSaveState().state, 'error');
  } finally {
    globalThis.fetch = originalFetch;
    LH_L1.clearDoc();
  }
});

// ── 阶段 14/15 加固：双窗口并发保存（baseSavedAt / 冲突 / force）────────────────

test('保存加固：请求带 baseSavedAt，成功后 savedAt 回写 doc 与本地备份', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  LH_L1.clearDoc();
  try {
    let n = 0;
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), init });
      n += 1;
      return new Response(JSON.stringify({ ok: true, id: 'x', savedAt: 1700000000000 + n }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    const doc = LH_L1.makeDoc('# 稿\n\n正文。', { topic: '题目' });
    doc.project = LH_L1.makeProjectId();
    LH_L1.setDoc(doc, { autosave: false });
    assert.equal(doc.savedAt, undefined, '新稿还没有服务端时间戳');

    const first = await LH_L1.saveNow();
    assert.equal(first.ok, true);
    assert.equal(first.savedAt, 1700000000001);
    assert.equal(doc.savedAt, 1700000000001, '成功响应必须回写进当前 doc');
    assert.equal(LH_L1.loadDoc().savedAt, 1700000000001, '本地降级备份也要带 savedAt（刷新后仍能识别冲突）');
    assert.equal(JSON.parse(calls[0].init.body).baseSavedAt, 0, '首次保存基线是 0（宿主不做冲突检查）');

    const second = await LH_L1.saveNow();
    assert.equal(second.ok, true);
    assert.equal(JSON.parse(calls[1].init.body).baseSavedAt, 1700000000001, '第二次保存必须带上次 savedAt 做基线');
    assert.equal(doc.savedAt, 1700000000002);
  } finally {
    globalThis.fetch = originalFetch;
    LH_L1.clearDoc();
  }
});

test('保存冲突：409 → conflict 态且自动保存停手，force 覆盖后回到 saved', async () => {
  const originalFetch = globalThis.fetch;
  const originalSetTimeout = globalThis.setTimeout;
  const originalClearTimeout = globalThis.clearTimeout;
  const originalWindow = globalThis.window;
  const calls = [];
  let scheduled = 0;
  LH_L1.clearDoc();
  try {
    globalThis.window = { addEventListener() {}, localStorage: undefined };
    globalThis.setTimeout = function () { scheduled += 1; return 1; };
    globalThis.clearTimeout = function () {};
    globalThis.fetch = async (url, init) => {
      const body = JSON.parse(init.body);
      calls.push({ url: String(url), init, body });
      if (body.force) {
        return new Response(JSON.stringify({ ok: true, savedAt: 1700000000777 }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({
        error: { code: 'conflict', message: '另一个窗口已保存更新版本' },
        conflict: { id: body.id, savedAt: 1700000000666 },
      }), { status: 409, headers: { 'content-type': 'application/json' } });
    };
    const doc = LH_L1.makeDoc('# 冲突稿\n\n正文。', { topic: '题目' });
    doc.project = LH_L1.makeProjectId();
    LH_L1.setDoc(doc, { autosave: false });
    scheduled = 0;

    const conflict = await LH_L1.saveNow();
    assert.equal(conflict.ok, false);
    assert.equal(conflict.conflict, true);
    assert.match(String(conflict.reason), /另一个窗口/);
    assert.equal(LH_L1.getSaveState().state, 'conflict');
    assert.equal(calls.length, 1);

    // conflict 态下自动保存必须停手：flush 直接短路，schedule 不再排定时器。
    const afterConflict = await LH_L1.flushAutosave();
    assert.equal(afterConflict, null);
    assert.equal(calls.length, 1, 'conflict 态下 flushAutosave 不得再发请求');
    LH_L1.scheduleAutosave();
    assert.equal(scheduled, 0, 'conflict 态下不得再排自动保存定时器');
    assert.equal(LH_L1.getSaveState().state, 'conflict', '冲突态不能被自动重试改写');

    // 显式 force 覆盖：请求带 force，成功后回到 saved 且 savedAt 回写。
    const forced = await LH_L1.saveNow({ force: true });
    assert.equal(forced.ok, true);
    assert.equal(calls.length, 2);
    assert.equal(calls[1].body.force, true);
    assert.equal(calls[1].body.baseSavedAt, 0);
    assert.equal(LH_L1.getSaveState().state, 'saved');
    assert.equal(doc.savedAt, 1700000000777);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.setTimeout = originalSetTimeout;
    globalThis.clearTimeout = originalClearTimeout;
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
    LH_L1.clearDoc();
  }
});

test('保存冲突：换稿 setDoc / readDoc 把 conflict 清回 idle', async () => {
  const originalFetch = globalThis.fetch;
  LH_L1.clearDoc();
  try {
    let mode = 'conflict';
    globalThis.fetch = async (url) => {
      if (mode === 'read') {
        const doc = LH_L1.makeDoc('# 读回的稿\n\n正文。', { topic: '题目' });
        doc.project = '20261127-120000';
        return new Response(JSON.stringify({ ok: true, id: doc.project, doc }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ error: { code: 'conflict', message: '冲突' } }), {
        status: 409,
        headers: { 'content-type': 'application/json' },
      });
    };
    const doc = LH_L1.makeDoc('# 稿\n\n正文。', { topic: '题目' });
    doc.project = LH_L1.makeProjectId();
    LH_L1.setDoc(doc, { autosave: false });
    await LH_L1.saveNow();
    assert.equal(LH_L1.getSaveState().state, 'conflict');

    // 换稿：新稿的自动保存不能被上一份稿的冲突掐死。
    const next = LH_L1.makeDoc('# 新稿\n\n正文。', { topic: '题目' });
    next.project = LH_L1.makeProjectId();
    LH_L1.setDoc(next, { autosave: false });
    assert.equal(LH_L1.getSaveState().state, 'idle');

    // 再撞一次冲突，然后 readDoc 也要把状态清掉。
    await LH_L1.saveNow();
    assert.equal(LH_L1.getSaveState().state, 'conflict');
    mode = 'read';
    const loaded = await LH_L1.readDoc('20261127-120000');
    assert.equal(loaded.project, '20261127-120000');
    assert.equal(LH_L1.getSaveState().state, 'idle');
  } finally {
    globalThis.fetch = originalFetch;
    LH_L1.clearDoc();
  }
});

// ── 阶段 7 追加需求：导入外部文本 ───────────────────────────────────────────

test('importDoc：外部文本按 parseMarkdown 口径落 Block，分配秒级 projectId，不改写正文', () => {
  const text = '第一章 导言\n\n这是一段外部文本。\n\n## 小节\n\n- 要点一\n- 要点二';
  const before = LH_L1.getDoc();
  const doc = LH_L1.importDoc(text, { model: 'kimi' });

  // 解析口径与文档模型完全一致：导入不另写第二套解析器。
  assert.equal(doc.blocks.length, LH_DOC.parseMarkdown(text).length);
  assert.equal(doc.blocks.length, 5);
  assert.deepEqual(doc.blocks.map((b) => b.type), ['paragraph', 'paragraph', 'heading', 'list', 'list']);
  assert.match(doc.project, /^\d{8}-\d{6}$/);
  assert.equal(doc.meta.scenario, 'other');
  assert.equal(doc.meta.tone, 'plain');
  assert.equal(doc.meta.model, 'kimi');
  // 没有 H1：只回落标题，不往正文里塞标题块。
  assert.equal(doc.title, '第一章 导言');
  assert.equal(LH_DOC.validateDoc(doc).ok, true);
  // 纯函数：不碰仓库。
  assert.equal(LH_L1.getDoc(), before);
});

test('importDoc：标题回落去掉 Markdown 标记；空文本与超限如实抛错', () => {
  const listDoc = LH_L1.importDoc('- 第一行是列表\n- 第二行', { model: 'deepseek' });
  assert.equal(listDoc.title, '第一行是列表', '标题应去掉列表标记');
  assert.equal(listDoc.blocks[0].type, 'list');

  const quoteDoc = LH_L1.importDoc('> 引用开头的一段\n\n正文。', {});
  assert.equal(quoteDoc.title, '引用开头的一段');

  assert.throws(() => LH_L1.importDoc('   \n\n  ', {}), /导入文本为空/);
  assert.throws(() => LH_L1.importDoc('字'.repeat(LH_L1.MAX_IMPORT_CHARS + 1), {}), /导入文本过大/);
});


