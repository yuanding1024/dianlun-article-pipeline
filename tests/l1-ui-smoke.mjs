import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 没有浏览器环境，就用一个「只认 createElement/useState/useEffect/useRef」的假 React，
// 把组件**真的调用一次**。它能抓住「引用不存在的变量」「返回结构写错」这类
// 只能在运行时炸的错；抓不住 CSS 与交互手感，那部分靠 DSH 里真机验收。
const effectCleanups = [];
const reactStub = {
  createElement(type, props) {
    const children = Array.prototype.slice.call(arguments, 2);
    return { type, props: props || {}, children };
  },
  useState(init) {
    return [typeof init === 'function' ? init() : init, function () {}];
  },
  useEffect(fn) {
    // 记录 cleanup，让测试可以模拟「组件卸载」——默认的 no-op 会让清理逻辑永远测不到。
    const cleanup = fn();
    if (typeof cleanup === 'function') effectCleanups.push(cleanup);
  },
  useRef(value) { return { current: value }; },
  useMemo(fn) { return fn(); },
  useCallback(fn) { return fn; },
  memo(c) { return c; },
};

const prelude = `
  var T = function (name, fallback) { return 'var(' + name + ',' + fallback + ')'; };
  var react = __reactStub;
  var h = react.createElement;
  function Panel() { return null; }
`;
const docSrc = readFileSync(new URL('../src/parts/10-doc-model.js', import.meta.url), 'utf8');
const l1Src = readFileSync(new URL('../src/parts/20-l1-core.js', import.meta.url), 'utf8');
const consoleSrc = readFileSync(new URL('../src/parts/30-l1-console.js', import.meta.url), 'utf8');
const viewSrc = readFileSync(new URL('../src/parts/40-doc-view.js', import.meta.url), 'utf8');
// 阶段 7：导出模块也是原样拼进 factory 的片段，冒烟测试按构建顺序排在最后。
const exportSrc = readFileSync(new URL('../src/parts/50-export.js', import.meta.url), 'utf8');

const api = new Function(
  '__reactStub',
  prelude + '\n' + docSrc + '\n' + l1Src + '\n' + consoleSrc + '\n' + viewSrc + '\n' + exportSrc +
    '\nreturn { LH_DOC: LH_DOC, LH_L1: LH_L1, LH_EXPORT: LH_EXPORT, LHConsole: LHConsole, LHMainView: LHMainView, LHLanding: LHLanding, LHDocView: LHDocView, LHBlock: LHBlock, LHHistoryItem: LHHistoryItem, historyMetaText: historyMetaText, lhToolsVisible: lhToolsVisible, lhIsSaveShortcut: lhIsSaveShortcut, lhIsTextEntryTarget: lhIsTextEntryTarget, lhCopyText: lhCopyText, outlineForNav: outlineForNav, wordOverState: wordOverState, Panel: Panel };',
)(reactStub);

/** 递归展开函数组件（假 React 不会替我们渲染），只用于断言与取文本。 */
function texts(node, out = []) {
  if (node === null || node === undefined || node === false) return out;
  if (typeof node === 'string' || typeof node === 'number') { out.push(String(node)); return out; }
  if (Array.isArray(node)) { for (const item of node) texts(item, out); return out; }
  if (typeof node.type === 'function') return texts(node.type(node.props), out);
  if (node.children) for (const child of node.children) texts(child, out);
  return out;
}

function walk(node, visit) {
  if (node === null || node === undefined) return;
  if (Array.isArray(node)) { for (const item of node) walk(item, visit); return; }
  if (typeof node !== 'object') return;
  if (typeof node.type === 'function') { walk(node.type(node.props), visit); return; }
  visit(node);
  if (node.children) for (const child of node.children) walk(child, visit);
}

function findNodes(node, predicate) {
  const out = [];
  walk(node, (n) => { if (predicate(n)) out.push(n); });
  return out;
}

function textOf(node) {
  return texts(node).join('');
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

/** 在树里找某个**函数组件元素**（不展开它，只取 props）。 */
function findComponent(node, type) {
  if (!node) return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const hit = findComponent(item, type);
      if (hit) return hit;
    }
    return null;
  }
  if (typeof node !== 'object') return null;
  if (node.type === type) return node;
  if (typeof node.type === 'function') return null;
  if (node.children) {
    for (const child of node.children) {
      const hit = findComponent(child, type);
      if (hit) return hit;
    }
  }
  return null;
}

/** 最小「可写 + 可重渲染」的 useState：只用来测 LHMainView 的 auto/form/run 三态。 */
function makeStatefulMainRenderer() {
  const store = [];
  return function render() {
    let idx = 0;
    const original = reactStub.useState;
    reactStub.useState = function (init) {
      const i = idx++;
      if (!(i in store)) store[i] = typeof init === 'function' ? init() : init;
      return [store[i], function (value) {
        store[i] = typeof value === 'function' ? value(store[i]) : value;
      }];
    };
    try {
      return api.LHMainView({ ctx: {} });
    } finally {
      reactStub.useState = original;
    }
  };
}

/** 同一套最小 state 运行时，用于测 L1 控制台的设置弹窗。 */
function makeStatefulConsoleRenderer(props) {
  const store = [];
  return function render() {
    let idx = 0;
    const original = reactStub.useState;
    reactStub.useState = function (init) {
      const i = idx++;
      if (!(i in store)) store[i] = typeof init === 'function' ? init() : init;
      return [store[i], function (value) {
        store[i] = typeof value === 'function' ? value(store[i]) : value;
      }];
    };
    try {
      return api.LHConsole(props || {});
    } finally {
      reactStub.useState = original;
    }
  };
}

/** 同一套最小 state 运行时，用于测 L2 预览台的导出菜单与 Ctrl+S 提示。 */
function makeStatefulDocViewRenderer(doc, props) {
  const store = [];
  return function render() {
    let idx = 0;
    const originalState = reactStub.useState;
    const originalRef = reactStub.useRef;
    reactStub.useState = function (init) {
      const i = idx++;
      if (!(i in store)) store[i] = typeof init === 'function' ? init() : init;
      return [store[i], function (value) {
        store[i] = typeof value === 'function' ? value(store[i]) : value;
      }];
    };
    // 标题直改（阶段 10）用 useRef 保存输入；必须跨渲染保持同一对象。
    reactStub.useRef = function (value) {
      const i = idx++;
      if (!(i in store)) store[i] = { current: value };
      return store[i];
    };
    try {
      return api.LHDocView(Object.assign({ doc }, props || {}));
    } finally {
      reactStub.useState = originalState;
      reactStub.useRef = originalRef;
    }
  };
}

/** 同一套最小 state 运行时，用于测 L2 单块的双击直改（LHBlock 自带多个 useState/useRef）。 */
function makeStatefulBlockRenderer(block) {
  const store = [];
  return function render() {
    let idx = 0;
    const originalState = reactStub.useState;
    const originalRef = reactStub.useRef;
    reactStub.useState = function (init) {
      const i = idx++;
      if (!(i in store)) store[i] = typeof init === 'function' ? init() : init;
      return [store[i], function (value) {
        store[i] = typeof value === 'function' ? value(store[i]) : value;
      }];
    };
    // 关键：useRef 必须像真 React 一样跨渲染保持同一个对象。
    // 否则 draftRef 每次渲染都被重置成 prop 里的旧文本，输入内容会在提交前丢失。
    reactStub.useRef = function (value) {
      const i = idx++;
      if (!(i in store)) store[i] = { current: value };
      return store[i];
    };
    try {
      return api.LHBlock({ block });
    } finally {
      reactStub.useState = originalState;
      reactStub.useRef = originalRef;
    }
  };
}

function findButton(tree, text) {
  return findNodes(tree, (n) => n.type === 'button' && textOf(n) === text)[0];
}

test('L1 控制台：首次渲染包含场景 / 语气 / 模型 / 长要求 / 真实素材 / 设置入口', () => {
  const tree = api.LHConsole({});
  assert.equal(tree.type, 'div');
  const words = texts(tree).join('|');
  assert.match(words, /快速初稿/);
  assert.match(words, /生成初稿/);
  assert.match(words, /详细要求（可选，支持长文本）/);
  assert.match(words, /真实背景\/素材（可选）/, '详细要求下方应有真实素材输入框');
  assert.match(words, /课程论文/);
  assert.match(words, /思想汇报/);
  assert.ok(findNodes(tree, (n) => n.type === 'optgroup' && n.props.label === '思政思想类').length >= 1, '场景应分组展示');
  assert.ok(findNodes(tree, (n) => n.type === 'optgroup' && n.props.label === '其他/通用').length >= 1, '应有其他/通用分组');
  assert.match(words, /其他\/通用/);
  assert.match(words, /学术严谨/);
  assert.match(words, /通俗易懂/);
  assert.match(words, /DeepSeek/);
  assert.match(words, /Kimi/);
  assert.match(words, /⚙️ 设置/);
  assert.match(words, /切换工作台/);
  assert.match(words, /0 \/ 5000 字/);
  assert.match(words, /0 \/ 10000 字/);
  const area = findNodes(tree, (n) => n.type === 'textarea' && n.props['aria-label'] === '详细要求')[0];
  assert.ok(area, '详细要求应是多行 textarea');
  assert.equal(area.props.maxLength, 5000);
  const material = findNodes(tree, (n) => n.type === 'textarea' && n.props['aria-label'] === '真实背景素材')[0];
  assert.ok(material, '真实素材应是多行 textarea');
  assert.equal(material.props.maxLength, api.LH_L1.MAX_RAW_MATERIAL);
  assert.equal(material.props['data-lh-raw-material'], '1');
  // DOM 顺序：素材框必须排在详细要求之后（用户是先写要求、后补事实）。
  const textareas = findNodes(tree, (n) => n.type === 'textarea');
  assert.ok(textareas.indexOf(material) > textareas.indexOf(area));
});

test('新手引导：首次打开弹三步卡片，点「开始使用」后写 localStorage 不再弹', () => {
  assert.equal(api.LH_L1.hasSeenGuide(), false, '新装/新会话应先弹引导');
  const render = makeStatefulConsoleRenderer({ mode: 'main' });
  let tree = render();
  const overlay = findNodes(tree, (n) => n.props && n.props['data-lh-guide'])[0];
  assert.ok(overlay, '首次打开应弹出引导遮罩');
  assert.equal(overlay.props['aria-modal'], 'true');
  assert.equal(overlay.props.style.position, 'fixed', '必须是居中遮罩（fixed inset），不是内联块');
  assert.equal(overlay.props.style.zIndex, 9999, '遮罩要盖住整个表单');

  const steps = findNodes(overlay, (n) => n.props && n.props['data-lh-guide-step']);
  assert.equal(steps.length, 3, '只讲三步，不做说明书');
  const words = texts(overlay).join('|');
  assert.match(words, /欢迎使用论衡/);
  assert.match(words, /快速开局/);
  assert.match(words, /段落手术/);
  assert.match(words, /安全与导出/);
  assert.match(words, /导入文本/, '第一步应提到粘贴外部草稿');
  assert.match(words, /精简/, '第二步应提到工具条');
  assert.match(words, /导出/, '第三步应提到导出');

  const start = findNodes(overlay, (n) => n.props && n.props['data-lh-guide-start'])[0];
  assert.equal(textOf(start), '开始使用');
  start.props.onClick();
  assert.equal(api.LH_L1.hasSeenGuide(), true, '点「开始使用」后必须记 localStorage（lunheng_has_seen_guide）');

  tree = render();
  assert.equal(findNodes(tree, (n) => n.props && n.props['data-lh-guide']).length, 0, '下次打开不再弹');
});

test('L1 设置弹窗：⚙️ 设置打开 6 张卡（各一个 Key 输入框），只读状态不回显 Key', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  try {
    globalThis.fetch = async (url, init) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({
        ok: true,
        providers: {
          deepseek: { configured: true, source: 'file', model: 'deepseek-chat' },
          kimi: { configured: false, source: null, model: 'moonshot-v1-8k' },
        },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    };
    effectCleanups.length = 0;
    const render = makeStatefulConsoleRenderer({});
    let tree = render();
    const settingsBtn = findNodes(tree, (n) => n.type === 'button' && textOf(n) === '⚙️ 设置')[0];
    assert.ok(settingsBtn, '应有 ⚙️ 设置按钮');
    settingsBtn.props.onClick();
    await waitFor(() => calls.length >= 1, 'status 请求');
    await new Promise((r) => setTimeout(r, 0));
    tree = render();

    const words = texts(tree).join('|');
    assert.match(words, /模型与 Key 设置/);
    assert.match(words, /已配置/);
    const cards = findNodes(tree, (n) => n.props && n.props['data-lh-provider-card']);
    assert.equal(cards.length, 6, '阶段 14：DeepSeek / Kimi / 通义千问 / 智谱 GLM / OpenAI / 自定义 共 6 张卡');
    assert.deepEqual(cards.map((c) => c.props['data-lh-provider-card']), ['deepseek', 'kimi', 'qwen', 'glm', 'openai', 'custom']);
    const keyInputs = findNodes(tree, (n) => n.type === 'input' && n.props.type === 'password');
    assert.equal(keyInputs.length, 6, '每张卡各一个密码框（自定义那张另有 URL / Model ID 两个明文输入）');
    assert.equal(keyInputs[0].props.value, '', '不能回显已保存的 Key');
    assert.equal(calls[0].url, '/lunheng-edit/status');
  } finally {
    globalThis.fetch = originalFetch;
    for (const cleanup of effectCleanups.splice(0)) { try { cleanup(); } catch { /* noop */ } }
  }
});

test('L1 中央入口：标题 + 大表单 + 旧运行面板入口', () => {
  const tree = api.LHLanding({ onOpenRun() {} });
  const words = texts(tree).join('|');
  assert.match(words, /快速初稿/);
  assert.match(words, /生成初稿/);
  assert.match(words, /运行面板（只读）/);

  const buttons = findNodes(tree, (n) => n.type === 'button');
  assert.ok(buttons.some((b) => textOf(b) === '运行面板（只读）' && typeof b.props.onClick === 'function'));
});

test('历史文稿条目：标题/场景/时间可见，删除与点击回调正确', () => {
  const item = {
    id: '20261123-2100',
    title: '历史初稿',
    scenario: 'course',
    tone: 'plain',
    model: 'deepseek',
    updatedAt: Date.now(),
  };
  let opened = null;
  let deleted = null;
  const tree = api.LHHistoryItem({
    item,
    onOpen(x) { opened = x; },
    onDelete(x) { deleted = x; },
  });
  const words = texts(tree).join('|');
  assert.match(words, /历史初稿/);
  assert.match(words, /课程论文/);
  assert.match(words, /DeepSeek/);
  assert.match(words, /删除/);

  const delBtn = findNodes(tree, (n) => n.type === 'button' && textOf(n) === '删除')[0];
  delBtn.props.onClick({ stopPropagation() {} });
  assert.equal(deleted, item);

  const row = findNodes(tree, (n) => n.props && n.props.role === 'button' && n.props.tabIndex === 0)[0];
  row.props.onClick();
  assert.equal(opened, item);
});

test('L1 切换工作台：任何时候都可点（无稿也要能进 L2 翻历史文稿）', () => {
  let called = 0;
  const doc = api.LH_L1.makeDoc('# 标题\n\n正文', { topic: '题目' });
  api.LH_L1.setDoc(doc);
  let tree = api.LHConsole({ onSwitchWorkbench() { called += 1; } });
  const btn = findNodes(tree, (n) => n.type === 'button' && textOf(n) === '切换工作台')[0];
  assert.equal(btn.props.disabled, undefined, '有稿时按钮不应置灰');
  btn.props.onClick();
  assert.equal(called, 1);

  // v20 需求二：没有初稿也必须能切走 —— 用户只是想看「历史文稿」。
  api.LH_L1.clearDoc();
  tree = api.LHConsole({ onSwitchWorkbench() { called += 1; } });
  const btn2 = findNodes(tree, (n) => n.type === 'button' && textOf(n) === '切换工作台')[0];
  assert.equal(btn2.props.disabled, undefined, '无稿时按钮同样不能置灰');
  btn2.props.onClick();
  assert.equal(called, 2, '没有初稿时也要放行到 L2');
});

test('L2 空工作台：无稿时仍显示历史文稿与大綱，正文区给空状态卡片', () => {
  api.LH_L1.clearDoc();
  const tree = api.LHDocView({ doc: null, onOpenForm() {} });
  const words = texts(tree).join('|');
  // 头部：不再是「未命名初稿」，而是明确的空工作台态。
  assert.match(words, /未选择文稿/);
  assert.match(words, /空工作台/);
  assert.doesNotMatch(words, /未命名初稿/);
  // 左侧栏照常：大纲占位 + 历史文稿列表（这是「进 L2 看历史」的正当理由）。
  assert.match(words, /大纲/);
  assert.match(words, /历史文稿/);
  // 正文区：空状态卡片，且带可被选择器命中的标记。
  const card = findNodes(tree, (n) => n.props && n.props['data-lh-empty-doc'])[0];
  assert.ok(card, '无稿时应渲染空状态卡片');
  assert.match(textOf(card), /暂无正在编辑的正文/);
  assert.match(textOf(card), /历史文稿/, '文案要指路到左侧历史列表');
  assert.match(textOf(card), /返回 L1/, '文案要指路回 L1');
  // 没有正文可导/可清时，这两个按钮不该出现。
  assert.equal(findNodes(tree, (n) => n.type === 'button' && textOf(n) === '导出 ▾').length, 0);
  assert.equal(findNodes(tree, (n) => n.type === 'button' && textOf(n) === '清空').length, 0);
});

test('L2 空工作台：选中历史文稿后空状态消失、正文出现', () => {
  // 用户从 L1 切进来（doc=null）→ 空状态；点左侧历史文稿后 doc 到位 → 正文出现。
  // 这里直接喂两个 doc 值验证渲染分支；「点历史 → setDoc」的仓库链路由 l1-core 的订阅测试覆盖。
  const empty = api.LHDocView({ doc: null });
  assert.equal(findNodes(empty, (n) => n.props && n.props['data-lh-empty-doc']).length, 1);

  const loaded = api.LH_L1.makeDoc('# 历史稿\n\n历史段落。', { topic: '历史稿', words: 1200 });
  const tree = api.LHDocView({ doc: loaded });
  assert.equal(findNodes(tree, (n) => n.props && n.props['data-lh-empty-doc']).length, 0, '有稿后空状态应消失');
  const words = texts(tree).join('|');
  assert.match(words, /历史稿/);
  assert.match(words, /历史段落/);
});

test('L2 预览：有文档时渲染标题、280px 大纲、正文块与分块徽标', () => {
  const doc = api.LH_L1.makeDoc(
    '# 短视频与深度阅读\n\n## 一、引言\n\n第一段。\n\n## 二、分析\n\n第二段。',
    { topic: '题目', scenario: 'course', words: 3000 },
  );
  let openedForm = false;
  const tree = api.LHDocView({ doc, onOpenForm() { openedForm = true; } });
  const words = texts(tree).join('|');
  assert.match(words, /短视频与深度阅读/);
  assert.match(words, /分块预览/);
  assert.match(words, /一、引言/);
  assert.match(words, /第一段/);
  assert.match(words, /导出 ▾/);
  assert.match(words, /切换工作台/);
  assert.match(words, /历史文稿/);

  const formBtn = findNodes(tree, (n) => n.type === 'button' && textOf(n) === '切换工作台')[0];
  assert.equal(typeof formBtn.props.onClick, 'function');
  formBtn.props.onClick();
  assert.equal(openedForm, true, '有稿时也必须能回到 L1 表单');

  const asides = findNodes(tree, (n) => n.type === 'aside');
  assert.equal(asides.length, 1);
  assert.equal(asides[0].props.style.width, '280px');

  const body = findNodes(tree, (n) => n.props && typeof n.props.style === 'object' && n.props.style.gridTemplateColumns);
  assert.ok(body.some((n) => n.props.style.gridTemplateColumns === '280px minmax(0, 1fr)'));

  // 大纲：两个 H2 → 两个按钮；H1 已被跳过（不重复出现）；首个章节默认高亮。
  const outlineButtons = findNodes(tree, (n) => n.type === 'button' && n.props['data-outline-for']);
  assert.equal(outlineButtons.length, 2);
  assert.equal(outlineButtons[0].props['aria-current'], 'true');
  assert.equal(outlineButtons[1].props['aria-current'], undefined);
  assert.ok(!outlineButtons.some((n) => textOf(n) === '短视频与深度阅读'), 'H1 不应重复出现在大纲');

  // 点第二个大纲项：真的调用 scrollIntoView 到对应块。
  const secondH2 = doc.blocks.filter((b) => b.type === 'heading' && b.level === 2)[1];
  const calls = [];
  const originalDocument = globalThis.document;
  globalThis.document = {
    getElementById(id) {
      return { id, scrollIntoView(opt) { calls.push({ id, opt }); } };
    },
  };
  try {
    outlineButtons[1].props.onClick();
  } finally {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
  assert.equal(calls.length, 1);
  assert.equal(calls[0].id, 'lh-blk-' + secondH2.id);

  const scrollers = findNodes(tree, (n) => n.props && typeof n.props.onScroll === 'function');
  assert.ok(scrollers.length >= 1, '正文滚动容器必须挂 onScroll 做高亮');
});

test('L2 头部字数：超目标 15% 标红并提示【精简】，边界与无目标不误报', () => {
  // 纯函数口径：整数交叉相乘判阈值，刚好 +15% 不算超。
  assert.equal(api.wordOverState({ meta: { words: 600 } }, { cjk: 690 }).over, false, '恰好 +15% 不告警');
  assert.equal(api.wordOverState({ meta: { words: 600 } }, { cjk: 691 }).over, true, '过线 1 字就告警');
  assert.equal(api.wordOverState({ meta: { words: 600 } }, { cjk: 400 }).over, false, '欠写不告警');
  assert.equal(api.wordOverState({ meta: { words: 0 } }, { cjk: 9999 }).over, false, '导入稿无目标字数不告警');
  assert.equal(api.wordOverState(null, { cjk: 100 }).target, 0);

  // 真渲染：300 目标 + 402 字 → 红字徽标 + 一条「去【精简】」提示。
  const overDoc = api.LH_L1.makeDoc('# 标题\n\n' + '字'.repeat(400), { topic: '题目', scenario: 'course', words: 300 });
  const overTree = api.LHDocView({ doc: overDoc });
  const overBadge = findNodes(overTree, (n) => n.props && n.props['data-lh-words'])[0];
  assert.ok(overBadge, '头部应有字数徽标');
  assert.equal(overBadge.props['data-lh-words-over'], '1');
  assert.match(String(overBadge.props.style.color), /state-error/, '超字数必须用错误色（红）');
  assert.match(String(overBadge.props.style.color), /#c53030/, '兜底色也要是红的');
  assert.match(textOf(overBadge), /402 \/ 300 字/, '徽标要同时给出当前/目标，否则 15% 无从判断');
  const hint = findNodes(overTree, (n) => n.props && n.props['data-lh-words-hint'])[0];
  assert.ok(hint, '超字数要给一条可操作提示');
  assert.match(textOf(hint), /精简/);
  assert.match(textOf(hint), /34%/, '超目标的比例要写出来（402 / 300 = +34%）');

  // 未超：同一个徽标回落普通样式，也不出现提示条。
  const okDoc = api.LH_L1.makeDoc('# 标题\n\n' + '字'.repeat(100), { topic: '题目', scenario: 'course', words: 300 });
  const okTree = api.LHDocView({ doc: okDoc });
  const okBadge = findNodes(okTree, (n) => n.props && n.props['data-lh-words'])[0];
  assert.equal(okBadge.props['data-lh-words-over'], '0');
  assert.doesNotMatch(String(okBadge.props.style.color), /state-error/);
  assert.equal(findNodes(okTree, (n) => n.props && n.props['data-lh-words-hint']).length, 0);
});

test('L2 悬停工具条：每块都有【扩写/精简/学术化/重写/人类风格润色】按钮且键盘可达', () => {
  const doc = api.LH_L1.makeDoc('# 标题\n\n第一段。\n\n第二段。', { topic: '题目' });
  const tree = api.LHDocView({ doc });

  const ops = ['扩写', '精简', '学术化', '重写', '人类风格润色'];
  for (const label of ops) {
    const buttons = findNodes(tree, (n) => n.type === 'button' && textOf(n) === label);
    assert.ok(buttons.length >= 1, `缺少工具条按钮：${label}`);
    assert.equal(typeof buttons[0].props.onClick, 'function');
  }
  const humanize = findNodes(tree, (n) => n.type === 'button' && textOf(n) === '人类风格润色')[0];
  assert.equal(
    humanize.props.title,
    '将尝试打破机器生成痕迹。注意：并非绝对免检，请结合红绿对比自行判断是否采用。',
    '人类风格润色必须带合规预期管理 title',
  );

  const toolbars = findNodes(tree, (n) => n.props && n.props.role === 'toolbar');
  assert.ok(toolbars.length >= 1);
  assert.equal(toolbars[0].props['aria-hidden'], 'true', '默认应收起但保留 DOM（悬停/聚焦时显示）');
  assert.equal(toolbars[0].props.style.visibility, 'hidden');
  assert.equal(api.lhToolsVisible(false, false, false), false);
  assert.equal(api.lhToolsVisible(false, true, false), true, '悬停应显示');
  assert.equal(api.lhToolsVisible(false, false, true), true, '聚焦应显示');
  assert.equal(api.lhToolsVisible(true, false, false), true, '改写中应显示');

  // 每块外层容器可聚焦（Tab 到达即显示工具条），且真的挂了 hover/focus 处理器。
  const blocks = findNodes(tree, (n) => n.props && n.props['data-block-id']);
  assert.ok(blocks.length >= 2);
  assert.equal(blocks[0].props.tabIndex, 0);
  assert.equal(typeof blocks[0].props.onFocus, 'function');
  assert.equal(typeof blocks[0].props.onMouseEnter, 'function');
  assert.equal(typeof blocks[0].props.onBlur, 'function');
});

test('L2 人类风格润色：点击按钮把 op=humanize 交给 streamEdit（不新增 L1 入口）', () => {
  const doc = api.LH_L1.makeDoc('# 标题\n\n因此，综上所述，这段文字有明显的机器味。', { topic: '题目' });
  const block = doc.blocks.find((b) => b.type === 'paragraph');
  const tree = api.LHDocView({ doc });
  const btn = findNodes(tree, (n) => n.type === 'button' && textOf(n) === '人类风格润色')[0];
  assert.ok(btn, 'L2 工具条应有「人类风格润色」');

  const calls = [];
  const original = api.LH_L1.streamEdit;
  api.LH_L1.streamEdit = function (blockId, op, text) {
    calls.push({ blockId, op, text });
    return Promise.resolve();
  };
  try {
    btn.props.onClick();
  } finally {
    api.LH_L1.streamEdit = original;
  }
  assert.equal(calls.length, 1, '点击应恰好发起一次流式改写');
  assert.equal(calls[0].blockId, block.id);
  assert.equal(calls[0].op, 'humanize', '必须复用 streamEdit 并传 humanize');
  assert.equal(calls[0].text, block.text);
  // L1 控制台不应出现该按钮（本功能只在 L2）。
  const landing = api.LHLanding({});
  assert.equal(findNodes(landing, (n) => n.type === 'button' && textOf(n) === '人类风格润色').length, 0);
});

test('L2 diff：红删/绿增，拒绝丢弃、接受写回，撤销按钮与 Ctrl+Z 可回退', async () => {
  api.LH_L1.clearDoc();
  api.LH_L1.resetAllEdits();
  const doc = api.LH_L1.makeDoc('# 标题\n\n今天是好天气', { topic: '题目' });
  const block = doc.blocks.find((b) => b.type === 'paragraph');
  api.LH_L1.setDoc(doc);

  const originalFetch = globalThis.fetch;
  const streamOnce = async (text) => {
    globalThis.fetch = async () => sseResponse([
      'event: start\ndata: {"provider":"echo"}\n\n',
      'event: done\ndata: ' + JSON.stringify({ provider: 'echo', text, ms: 8 }) + '\n\n',
    ]);
    await api.LH_L1.streamEdit(block.id, 'expand', block.text);
  };
  try {
    await streamOnce('今天真是晴朗天气');

    assert.equal(api.LH_L1.getEditState(block.id).state, 'diff');
    let tree = api.LHDocView({ doc });
    let words = texts(tree).join('|');
    assert.match(words, /接受/);
    assert.match(words, /拒绝/);
    assert.match(words, /接受写回最终合成文本/);
    assert.match(words, /\+\d+ \/ −\d+ 字/);

    const dels = findNodes(tree, (n) => n.props && n.props['data-lh-diff-del'] !== undefined);
    const inss = findNodes(tree, (n) => n.props && n.props['data-lh-diff-ins'] !== undefined);
    assert.ok(dels.length >= 1, '应渲染删除段');
    assert.ok(inss.length >= 1, '应渲染新增段');
    assert.equal(typeof dels[0].props.onClick, 'function', '红字应支持点击复活');
    assert.equal(typeof inss[0].props.onClick, 'function', '绿字应支持点击删除');

    // 拒绝：只清 diff，doc 不动。
    let reject = findNodes(tree, (n) => n.type === 'button' && textOf(n) === '拒绝')[0];
    assert.equal(typeof reject.props.onClick, 'function');
    reject.props.onClick();
    assert.equal(api.LH_L1.getEditState(block.id).state, 'idle');
    assert.equal(api.LH_L1.getDoc().blocks.find((b) => b.id === block.id).text, '今天是好天气');

    // 再来一次 diff，接受：写回 doc + 入 undo 栈。
    await streamOnce('今天真是晴朗天气');
    tree = api.LHDocView({ doc: api.LH_L1.getDoc() });
    const accept = findNodes(tree, (n) => n.type === 'button' && textOf(n) === '接受')[0];
    accept.props.onClick();
    assert.equal(api.LH_L1.getEditState(block.id).state, 'idle');
    const accepted = api.LH_L1.getDoc().blocks.find((b) => b.id === block.id);
    assert.equal(accepted.text, '今天真是晴朗天气');
    assert.equal(accepted.rev, 1);
    assert.equal(accepted.history.length, 1);
    assert.equal(api.LH_L1.getUndoStack(block.id).length, 1);

    // 重新渲染后：右上角出现「撤销」按钮，点击即可回退。
    tree = api.LHDocView({ doc: api.LH_L1.getDoc() });
    let undoBtn = findNodes(tree, (n) => n.type === 'button' && textOf(n) === '撤销')[0];
    assert.ok(undoBtn, 'undo 栈非空时应出现撤销按钮');
    undoBtn.props.onClick();
    assert.equal(api.LH_L1.getDoc().blocks.find((b) => b.id === block.id).text, '今天是好天气');
    assert.equal(api.LH_L1.getUndoStack(block.id).length, 0);

    // 再接受一次，验证根节点 Ctrl+Z 也能回退。
    await streamOnce('今天真是晴朗天气');
    tree = api.LHDocView({ doc: api.LH_L1.getDoc() });
    const accept2 = findNodes(tree, (n) => n.type === 'button' && textOf(n) === '接受')[0];
    accept2.props.onClick();
    assert.equal(api.LH_L1.getUndoStack(block.id).length, 1);

    tree = api.LHDocView({ doc: api.LH_L1.getDoc() });
    const root = findNodes(tree, (n) => n.props && typeof n.props.onKeyDown === 'function')[0];
    assert.ok(root, '面板根节点应挂 keydown 监听');
    let prevented = 0;
    root.props.onKeyDown({ ctrlKey: true, shiftKey: false, key: 'z', preventDefault() { prevented += 1; } });
    assert.equal(prevented, 1, 'Ctrl+Z 应 preventDefault');
    assert.equal(api.LH_L1.getDoc().blocks.find((b) => b.id === block.id).text, '今天是好天气');
    assert.equal(api.LH_L1.getUndoStack(block.id).length, 0);
  } finally {
    globalThis.fetch = originalFetch;
    api.LH_L1.resetAllEdits();
    api.LH_L1.clearDoc();
  }
});

test('L2 Diff 微调：红字复活 / 绿字删除 / 放弃微调内联提示 / 接受写回 draft', async () => {
  api.LH_L1.clearDoc();
  api.LH_L1.resetAllEdits();
  const doc = api.LH_L1.makeDoc('# 标题\n\n甲乙丙。', { topic: '题目' });
  const block = doc.blocks.find((b) => b.type === 'paragraph');
  api.LH_L1.setDoc(doc, { autosave: false });

  const originalFetch = globalThis.fetch;
  const streamOnce = async (text) => {
    globalThis.fetch = async () => sseResponse([
      'event: start\ndata: {"provider":"echo"}\n\n',
      'event: done\ndata: ' + JSON.stringify({ provider: 'echo', text, ms: 8 }) + '\n\n',
    ]);
    await api.LH_L1.streamEdit(block.id, 'expand', block.text);
  };
  try {
    await streamOnce('甲丙。');
    const render = makeStatefulBlockRenderer(block);
    let tree = render();

    // 红字：点击把被删的「乙」复活。
    let del = findNodes(tree, (n) => n.props && n.props['data-lh-diff-del'] !== undefined)[0];
    assert.ok(del, '应渲染可点击的红字');
    assert.equal(del.props.title, '点击恢复这段被 AI 删除的文字');
    del.props.onClick({ detail: 1, stopPropagation() {}, preventDefault() {} });
    tree = render();
    assert.equal(api.LH_L1.getEditState(block.id).draft, '甲乙丙。');
    assert.equal(findNodes(tree, (n) => n.props && n.props['data-lh-diff-del'] !== undefined).length, 0, '复活后红字应变白字');

    // 根节点 Ctrl+Z 优先撤销 Diff 内手动微调（不是“撤销接受”）。
    const view = api.LHDocView({ doc });
    const root = findNodes(view, (n) => n.props && typeof n.props.onKeyDown === 'function')[0];
    assert.ok(root, '预览台根节点应挂 keydown');
    root.props.onKeyDown({ ctrlKey: true, shiftKey: false, key: 'z', preventDefault() {} });
    assert.equal(api.LH_L1.getEditState(block.id).draft, '甲丙。', 'Ctrl+Z 应把红字复活撤回');
    tree = render();
    del = findNodes(tree, (n) => n.props && n.props['data-lh-diff-del'] !== undefined)[0];
    assert.ok(del, '撤销后红字重新出现');
    del.props.onClick({ detail: 1, stopPropagation() {}, preventDefault() {} });
    tree = render();
    assert.equal(api.LH_L1.getEditState(block.id).draft, '甲乙丙。');

    // 手动微调后出现「重新改写（放弃微调）」，点击后给内联提示（不弹窗）。
    const discard = findNodes(tree, (n) => n.props && n.props['data-lh-discard-manual'])[0];
    assert.ok(discard, 'manual=true 时应出现放弃微调入口');
    const originalStream = api.LH_L1.streamEdit;
    let rewriteCalls = 0;
    api.LH_L1.streamEdit = function () { rewriteCalls += 1; return Promise.resolve(); };
    try {
      discard.props.onClick();
    } finally {
      api.LH_L1.streamEdit = originalStream;
    }
    assert.equal(rewriteCalls, 1);
    tree = render();
    assert.match(texts(tree).join('|'), /已放弃手动微调，应用新的 AI 改写/);

    // 接受：写回的是手工合成后的 draft。
    let accept = findNodes(tree, (n) => n.type === 'button' && textOf(n) === '接受')[0];
    accept.props.onClick();
    assert.equal(api.LH_L1.getDoc().blocks.find((b) => b.id === block.id).text, '甲乙丙。');
    assert.equal(api.LH_L1.getEditState(block.id).state, 'idle');

    // 绿字：AI 新增「X」，点击把它删掉。
    await streamOnce('甲X乙丙。');
    tree = render();
    let ins = findNodes(tree, (n) => n.props && n.props['data-lh-diff-ins'] !== undefined)[0];
    assert.ok(ins, '应渲染可点击的绿字');
    assert.equal(ins.props.title, '点击删除这段 AI 新增的文字');
    ins.props.onClick({ detail: 1, stopPropagation() {}, preventDefault() {} });
    tree = render();
    assert.equal(api.LH_L1.getEditState(block.id).draft, '甲乙丙。');
    accept = findNodes(tree, (n) => n.type === 'button' && textOf(n) === '接受')[0];
    accept.props.onClick();
    assert.equal(api.LH_L1.getDoc().blocks.find((b) => b.id === block.id).text, '甲乙丙。');
  } finally {
    globalThis.fetch = originalFetch;
    api.LH_L1.resetAllEdits();
    api.LH_L1.clearDoc();
  }
});

test('L2 Diff 微调：白字就地 textarea + 微调全文兜底 + 接受合成文本', async () => {
  api.LH_L1.clearDoc();
  api.LH_L1.resetAllEdits();
  const doc = api.LH_L1.makeDoc('# 标题\n\n甲乙丙。', { topic: '题目' });
  const block = doc.blocks.find((b) => b.type === 'paragraph');
  api.LH_L1.setDoc(doc, { autosave: false });

  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => sseResponse([
      'event: start\ndata: {"provider":"echo"}\n\n',
      'event: done\ndata: ' + JSON.stringify({ provider: 'echo', text: '甲X乙丙。', ms: 8 }) + '\n\n',
    ]);
    await api.LH_L1.streamEdit(block.id, 'expand', block.text);

    const render = makeStatefulBlockRenderer(block);
    let tree = render();
    const eqs = findNodes(tree, (n) => n.props && n.props['data-lh-diff-eq'] !== undefined);
    assert.ok(eqs.length >= 1, '应渲染可点击的白字');
    const firstEqText = textOf(eqs[0]);
    eqs[0].props.onClick({ detail: 1, stopPropagation() {}, preventDefault() {} });
    tree = render();

    let inline = findNodes(tree, (n) => n.props && n.props['data-lh-diff-eq-input'] !== undefined)[0];
    assert.ok(inline, '白字点击后应就地变成 textarea');
    assert.equal(inline.type, 'textarea');
    assert.equal(inline.props.value, firstEqText);
    inline.props.onChange({ target: { value: firstEqText + 'A' } });
    tree = render();
    inline = findNodes(tree, (n) => n.props && n.props['data-lh-diff-eq-input'] !== undefined)[0];
    inline.props.onBlur();
    tree = render();
    assert.equal(api.LH_L1.getEditState(block.id).draft, firstEqText + 'AX乙丙。');

    // 微调全文兜底：任意补字，失焦应用到 draft。
    const fullBtn = findNodes(tree, (n) => n.type === 'button' && textOf(n) === '微调全文')[0];
    assert.ok(fullBtn, '应有微调全文入口');
    fullBtn.props.onClick();
    tree = render();
    let full = findNodes(tree, (n) => n.props && n.props['data-lh-full-edit-input'] !== undefined)[0];
    assert.ok(full, '应展开全文 textarea');
    assert.equal(full.props.value, firstEqText + 'AX乙丙。');
    full.props.onChange({ target: { value: '最终合成文本' } });
    tree = render();
    full = findNodes(tree, (n) => n.props && n.props['data-lh-full-edit-input'] !== undefined)[0];
    full.props.onBlur();
    tree = render();
    assert.equal(api.LH_L1.getEditState(block.id).draft, '最终合成文本');

    // 接受写回最终合成文本。
    const accept = findNodes(tree, (n) => n.type === 'button' && textOf(n) === '接受')[0];
    accept.props.onClick();
    assert.equal(api.LH_L1.getDoc().blocks.find((b) => b.id === block.id).text, '最终合成文本');
    assert.equal(api.LH_L1.getUndoStack(block.id)[0].to, '最终合成文本');
  } finally {
    globalThis.fetch = originalFetch;
    api.LH_L1.resetAllEdits();
    api.LH_L1.clearDoc();
  }
});

test('L2 双击直改：编辑态收起工具条，Ctrl+Enter / blur / Esc 都能写回，标题同步大纲', () => {
  api.LH_L1.clearDoc();
  api.LH_L1.resetAllEdits();
  const doc = api.LH_L1.makeDoc(
    '# 标题\n\n## 旧小节\n\n原文段落。\n\n第二段。',
    { topic: '题目' },
  );
  api.LH_L1.setDoc(doc, { autosave: false });
  const p = doc.blocks.find((b) => b.type === 'paragraph' && b.text === '原文段落。');
  const p2 = doc.blocks.find((b) => b.type === 'paragraph' && b.text === '第二段。');
  const h2 = doc.blocks.find((b) => b.type === 'heading' && b.level === 2);

  // 双击进入编辑：工具条/撤销让位，输入框出现且预填原文。
  const render = makeStatefulBlockRenderer(p);
  let tree = render();
  assert.equal(tree.props['data-lh-editing'], '0');
  assert.ok(findNodes(tree, (n) => n.props && n.props.role === 'toolbar').length >= 1, '平时工具条常驻 DOM（隐藏）');
  assert.equal(typeof tree.props.onDoubleClick, 'function', '每个块都应支持双击');
  tree.props.onDoubleClick({ preventDefault() {} });
  tree = render();
  assert.equal(tree.props['data-lh-editing'], '1', '双击后进入编辑态');
  assert.equal(findNodes(tree, (n) => n.props && n.props.role === 'toolbar').length, 0, '编辑态必须收起工具条');
  assert.equal(findNodes(tree, (n) => n.type === 'button' && textOf(n) === '撤销').length, 0, '编辑态收起撤销按钮');
  let input = findNodes(tree, (n) => n.props && n.props['data-lh-edit-input'] === p.id)[0];
  assert.ok(input, '编辑态应渲染 textarea');
  assert.equal(input.type, 'textarea');
  assert.equal(input.props.value, '原文段落。', '编辑框预填原文');
  assert.equal(input.props.autoFocus, true, '进入编辑态应把光标放进去');
  assert.equal(findNodes(tree, (n) => n.type === 'p').length, 0, '编辑态不应同时渲染原段落标签');

  // 改字 → Ctrl+Enter 提交：text/rev/history 更新，旧文本入 undo 栈。
  input.props.onChange({ target: { value: '直接改过的文字。' } });
  tree = render();
  input = findNodes(tree, (n) => n.props && n.props['data-lh-edit-input'] === p.id)[0];
  assert.equal(input.props.value, '直接改过的文字。');
  let prevented = 0;
  input.props.onKeyDown({
    key: 'Enter', ctrlKey: true,
    preventDefault() { prevented += 1; },
    stopPropagation() {},
  });
  assert.equal(prevented, 1, 'Ctrl+Enter 应 preventDefault');
  const after = api.LH_L1.getDoc().blocks.find((b) => b.id === p.id);
  assert.equal(after.text, '直接改过的文字。');
  assert.equal(after.rev, 1, '直改也要 rev+1');
  assert.equal(after.history.length, 1);
  assert.equal(after.history[0].op, 'manual');
  assert.equal(api.LH_L1.getUndoStack(p.id).length, 1);
  assert.equal(api.LH_L1.getUndoStack(p.id)[0].text, '原文段落。', '旧文本必须进撤销栈');

  // 重新渲染整页：正文是改后文字，工具条回归。
  let view = api.LHDocView({ doc: api.LH_L1.getDoc() });
  assert.match(texts(view).join('|'), /直接改过的文字/);
  assert.ok(findNodes(view, (n) => n.props && n.props.role === 'toolbar').length >= 1);

  // 标题直改：左侧大纲（doc.outline → navEntries）必须同步新文字。
  const h2Now = api.LH_L1.getDoc().blocks.find((b) => b.id === h2.id);
  const renderHeading = makeStatefulBlockRenderer(h2Now);
  let hTree = renderHeading();
  hTree.props.onDoubleClick({ preventDefault() {} });
  hTree = renderHeading();
  let hInput = findNodes(hTree, (n) => n.props && n.props['data-lh-edit-input'] === h2.id)[0];
  hInput.props.onChange({ target: { value: '新小节' } });
  hTree = renderHeading();
  hInput = findNodes(hTree, (n) => n.props && n.props['data-lh-edit-input'] === h2.id)[0];
  hInput.props.onKeyDown({ key: 'Enter', ctrlKey: true, preventDefault() {}, stopPropagation() {} });
  const outlineTitles = api.LH_DOC.flattenOutline(api.LH_L1.getDoc().outline).map((n) => n.title);
  assert.ok(outlineTitles.includes('新小节'), '标题直改后 outline 必须重建，实际：' + outlineTitles.join('|'));
  view = api.LHDocView({ doc: api.LH_L1.getDoc() });
  const outlineButtons = findNodes(view, (n) => n.type === 'button' && n.props['data-outline-for']);
  assert.ok(outlineButtons.some((b) => textOf(b) === '新小节'), '左侧大纲文字应同步更新');
  assert.ok(!outlineButtons.some((b) => textOf(b) === '旧小节'));

  // blur 提交：第二段改完直接失焦。
  const p2Now = api.LH_L1.getDoc().blocks.find((b) => b.id === p2.id);
  const renderP2 = makeStatefulBlockRenderer(p2Now);
  let p2Tree = renderP2();
  p2Tree.props.onDoubleClick({ preventDefault() {} });
  p2Tree = renderP2();
  let p2Input = findNodes(p2Tree, (n) => n.props && n.props['data-lh-edit-input'] === p2.id)[0];
  p2Input.props.onChange({ target: { value: '失焦写回的第二段。' } });
  p2Tree = renderP2();
  p2Input = findNodes(p2Tree, (n) => n.props && n.props['data-lh-edit-input'] === p2.id)[0];
  p2Input.props.onBlur();
  assert.equal(api.LH_L1.getDoc().blocks.find((b) => b.id === p2.id).text, '失焦写回的第二段。');
  assert.equal(api.LH_L1.getUndoStack(p2.id).length, 1);

  // Esc 退出同样提交（所有修改都可被 Ctrl+Z 回退，不存在「悄悄吞掉」）。
  const renderP2b = makeStatefulBlockRenderer(api.LH_L1.getDoc().blocks.find((b) => b.id === p2.id));
  let p2bTree = renderP2b();
  p2bTree.props.onDoubleClick({ preventDefault() {} });
  p2bTree = renderP2b();
  let p2bInput = findNodes(p2bTree, (n) => n.props && n.props['data-lh-edit-input'] === p2.id)[0];
  p2bInput.props.onChange({ target: { value: 'Esc 写回的第二段。' } });
  p2bTree = renderP2b();
  p2bInput = findNodes(p2bTree, (n) => n.props && n.props['data-lh-edit-input'] === p2.id)[0];
  p2bInput.props.onKeyDown({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.equal(api.LH_L1.getDoc().blocks.find((b) => b.id === p2.id).text, 'Esc 写回的第二段。');

  // 根节点 Ctrl+Z 能回退最近一次直改（复用阶段 5 的撤销栈）。
  const root = findNodes(view, (n) => n.props && typeof n.props.onKeyDown === 'function')[0];
  root.props.onKeyDown({ ctrlKey: true, shiftKey: false, key: 'z', preventDefault() {} });
  assert.equal(api.LH_L1.getDoc().blocks.find((b) => b.id === p2.id).text, '失焦写回的第二段。');

  // H1（头部标题）也能双击直改：doc.title、H1 块与 outline 三者同步。
  const titleRender = makeStatefulDocViewRenderer(api.LH_L1.getDoc());
  let titleTree = titleRender();
  const h1El = findNodes(titleTree, (n) => n.type === 'h1')[0];
  assert.ok(h1El, '头部应有 H1 标题');
  assert.equal(typeof h1El.props.onDoubleClick, 'function', '标题应可双击直改');
  h1El.props.onDoubleClick({ preventDefault() {} });
  titleTree = titleRender();
  let titleInput = findNodes(titleTree, (n) => n.props && n.props['data-lh-title-input'])[0];
  assert.ok(titleInput, '双击标题后应出现输入框');
  assert.equal(titleInput.props.value, '标题');
  titleInput.props.onChange({ target: { value: '改过的总标题' } });
  titleTree = titleRender();
  titleInput = findNodes(titleTree, (n) => n.props && n.props['data-lh-title-input'])[0];
  titleInput.props.onKeyDown({ key: 'Enter', preventDefault() {}, stopPropagation() {} });
  assert.equal(api.LH_L1.getDoc().title, '改过的总标题', 'H1 直改必须同步 doc.title');
  const h1Block = api.LH_L1.getDoc().blocks.find((b) => b.type === 'heading' && b.level === 1);
  assert.equal(h1Block.text, '改过的总标题');
  assert.ok(api.LH_DOC.flattenOutline(api.LH_L1.getDoc().outline).some((n) => n.title === '改过的总标题'));

  // 焦点在 textarea 里时根节点不抢 Ctrl+Z（否则会把整段换掉）。
  assert.equal(api.lhIsTextEntryTarget({ tagName: 'TEXTAREA' }), true);
  assert.equal(api.lhIsTextEntryTarget({ tagName: 'input' }), true);
  assert.equal(api.lhIsTextEntryTarget({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(api.lhIsTextEntryTarget({ tagName: 'DIV' }), false);

  api.LH_L1.resetAllEdits();
  api.LH_L1.clearDoc();
});

test('大纲口径：单 H1 只留子节；多 H1 跳过首个并把它的子节提升为根', () => {
  const single = [{ id: 'o1', blockId: 'b1-0', level: 1, title: '总题', children: [
    { id: 'o2', blockId: 'b2-0', level: 2, title: '一', children: [] },
  ] }];
  assert.deepEqual(api.outlineForNav(single, 'b1-0').map((n) => n.title), ['一']);

  const multi = [
    { id: 'o1', blockId: 'b1-0', level: 1, title: '甲', children: [
      { id: 'o2', blockId: 'b2-0', level: 2, title: '甲一', children: [] },
    ] },
    { id: 'o3', blockId: 'b3-0', level: 1, title: '乙', children: [
      { id: 'o4', blockId: 'b4-0', level: 2, title: '乙一', children: [] },
    ] },
  ];
  const nav = api.outlineForNav(multi, 'b1-0');
  assert.deepEqual(nav.map((n) => n.title), ['甲一', '乙']);
  const flat = api.LH_DOC.flattenOutline(nav);
  assert.deepEqual(flat.map((n) => [n.title, n.depth]), [['甲一', 0], ['乙', 0], ['乙一', 1]]);
});

test('L1 中央入口把 onGenerated / onOpenDoc 透传给控制台', () => {
  const onGenerated = () => {};
  const onOpenDoc = () => {};
  const tree = api.LHLanding({ onGenerated, onOpenDoc });
  const consoleEl = findComponent(tree, api.LHConsole);
  assert.ok(consoleEl, 'LHLanding 应包含 LHConsole');
  assert.equal(consoleEl.props.mode, 'main');
  assert.equal(consoleEl.props.onGenerated, onGenerated);
  assert.equal(consoleEl.props.onOpenDoc, onOpenDoc);
});

test('主面板三态：auto ↔ form ↔ run（点按钮真的换视图）', () => {
  api.LH_L1.clearDoc();
  const doc = api.LH_L1.makeDoc('# 标题\n\n正文', { topic: '题目' });
  api.LH_L1.setDoc(doc);
  effectCleanups.length = 0;
  const render = makeStatefulMainRenderer();

  let tree = render();
  assert.equal(tree.type, api.LHDocView, 'auto + 有稿 → 预览台');

  tree.props.onOpenForm();
  tree = render();
  assert.equal(tree.type, api.LHLanding, 'form → 表单（有稿也可回）');
  assert.equal(typeof tree.props.onGenerated, 'function');

  tree.props.onGenerated();
  tree = render();
  assert.equal(tree.type, api.LHDocView, 'form 里生成完成后回预览台');

  tree.props.onOpenForm();
  tree = render();
  tree.props.onOpenRun();
  tree = render();
  assert.match(texts(tree).join('|'), /只读运行面板/);

  for (const cleanup of effectCleanups.splice(0)) { try { cleanup(); } catch { /* noop */ } }
  api.LH_L1.clearDoc();
});

test('主面板：无稿点「切换工作台」也能进 L2（空状态 + 历史文稿），不是被弹回表单', () => {
  api.LH_L1.clearDoc();
  effectCleanups.length = 0;
  const render = makeStatefulMainRenderer();

  let tree = render();
  assert.equal(tree.type, api.LHLanding, 'auto + 无稿 → 表单');

  // 关键回归：以前这里会被 `if (LH_L1.getDoc())` 拦掉，点了等于没点。
  tree.props.onSwitchWorkbench();
  tree = render();
  assert.equal(tree.type, api.LHDocView, '无稿也必须能进预览台');
  assert.equal(tree.props.doc, null, '进来时确实没有 doc');
  assert.ok(findNodes(tree, (n) => n.props && n.props['data-lh-empty-doc']).length === 1, '应渲染空状态卡片');
  assert.match(texts(tree).join('|'), /历史文稿/, '左侧历史文稿列表必须可见');

  // 从空工作台切回 L1 表单，一切照常。
  tree.props.onOpenForm();
  tree = render();
  assert.equal(tree.type, api.LHLanding);

  for (const cleanup of effectCleanups.splice(0)) { try { cleanup(); } catch { /* noop */ } }
});

test('主面板：没有初稿时是 L1 表单（不再是旧运行面板），有初稿时进预览台', () => {
  api.LH_L1.clearDoc();
  const landing = api.LHMainView({ ctx: {} });
  assert.equal(landing.type, api.LHLanding);
  assert.match(texts(landing).join('|'), /快速初稿/);

  const doc = api.LH_L1.makeDoc('# 标题\n\n正文', { topic: '题目' });
  api.LH_L1.setDoc(doc);
  const view = api.LHMainView({ ctx: {} });
  assert.equal(view.type, api.LHDocView);
  assert.equal(typeof view.props.onOpenForm, 'function', '预览台要能回 L1 表单');
  api.LH_L1.clearDoc();
});

test('L1 中央形态：生成完成会通知父级切回预览台，并落 Block 文档', async () => {
  api.LH_L1.clearDoc();
  api.LH_L1.grantConsent();
  api.LH_L1.saveCfg({ scenario: 'course', topic: '题目', words: 3000, requirements: '' });

  const originalFetch = globalThis.fetch;
  let generated = 0;
  try {
    globalThis.fetch = async () => sseResponse([
      'event: start\ndata: {"kind":"draft"}\n\n',
      'event: delta\ndata: {"text":"# 标题\\n\\n正文"}\n\n',
      'event: done\ndata: {"kind":"draft","text":"# 标题\\n\\n正文"}\n\n',
    ]);
    effectCleanups.length = 0;
    const tree = api.LHConsole({ mode: 'main', onGenerated() { generated += 1; } });
    const genBtn = findNodes(tree, (n) => n.type === 'button' && textOf(n) === '生成初稿')[0];
    assert.ok(genBtn, '应有生成按钮');
    genBtn.props.onClick();
    await waitFor(() => generated === 1, 'onGenerated 回调');
    const doc = api.LH_L1.getDoc();
    assert.ok(doc, '生成完成必须落 Block 文档');
    assert.equal(doc.title, '标题');
  } finally {
    globalThis.fetch = originalFetch;
    for (const cleanup of effectCleanups.splice(0)) { try { cleanup(); } catch { /* noop */ } }
    api.LH_L1.clearDoc();
    api.LH_L1.saveCfg(api.LH_L1.defaults());
  }
});

test('L1 真实素材：输入写进 cfg 与 /draft 请求，落稿 meta.rawMaterial 保留', async () => {
  api.LH_L1.clearDoc();
  api.LH_L1.grantConsent();
  api.LH_L1.saveCfg(Object.assign(api.LH_L1.defaults(), { topic: '团日活动总结' }));
  const originalFetch = globalThis.fetch;
  const material = '3 月 5 日在一教 302 举办团日活动，到场 42 人；班长发言提到「参与感比奖品重要」。';
  let draftBody = null;
  try {
    globalThis.fetch = async (url, init) => {
      if (String(url).indexOf('/lunheng-edit/draft') >= 0) draftBody = JSON.parse(init.body);
      return sseResponse([
        'event: start\ndata: {"kind":"draft"}\n\n',
        'event: done\ndata: ' + JSON.stringify({ kind: 'draft', text: '# 团日活动总结\n\n正文。' }) + '\n\n',
      ]);
    };
    effectCleanups.length = 0;
    const render = makeStatefulConsoleRenderer({ mode: 'main' });
    let tree = render();
    const area = findNodes(tree, (n) => n.type === 'textarea' && n.props['aria-label'] === '真实背景素材')[0];
    assert.ok(area, '应有真实素材输入框');
    area.props.onChange({ target: { value: material } });

    // 输入立即写进 L1 配置（localStorage），刷新后表单还在。
    assert.equal(api.LH_L1.loadCfg().rawMaterial, material);
    tree = render();
    const area2 = findNodes(tree, (n) => n.type === 'textarea' && n.props['aria-label'] === '真实背景素材')[0];
    assert.equal(area2.props.value, material, '受控 textarea 必须回显');
    assert.match(texts(tree).join('|'), /10000 字/);

    findButton(tree, '生成初稿').props.onClick();
    await waitFor(() => draftBody !== null, 'draft 请求');
    assert.equal(draftBody.rawMaterial, material, '素材必须随 /draft 上行');
    await waitFor(() => api.LH_L1.getDoc() && api.LH_L1.getDoc().title === '团日活动总结', '生成完成');
    assert.equal(api.LH_L1.getDoc().meta.rawMaterial, material, '素材必须落在 doc.meta，历史稿才带得回来');
  } finally {
    globalThis.fetch = originalFetch;
    for (const cleanup of effectCleanups.splice(0)) { try { cleanup(); } catch { /* noop */ } }
    api.LH_L1.clearDoc();
    api.LH_L1.saveCfg(api.LH_L1.defaults());
  }
});

test('L1 形态：SSE error 终态后再次点生成能重新发起（守卫不滞后到连接关闭）', async () => {
  api.LH_L1.clearDoc();
  api.LH_L1.grantConsent();
  api.LH_L1.saveCfg({ scenario: 'course', topic: '题目', words: 3000, requirements: '' });

  const originalFetch = globalThis.fetch;
  let calls = 0;
  try {
    globalThis.fetch = async () => {
      calls += 1;
      return sseResponse([
        'event: start\ndata: {"kind":"draft"}\n\n',
        'event: error\ndata: {"code":"upstream-error","message":"模拟失败"}\n\n',
      ]);
    };
    effectCleanups.length = 0;
    const tree = api.LHConsole({ mode: 'main' });
    const genBtn = findNodes(tree, (n) => n.type === 'button' && textOf(n) === '生成初稿')[0];
    genBtn.props.onClick();
    await waitFor(() => calls === 1, '第一次请求');
    // 等 error 终态处理完（abortRef 应在 handler 里立刻释放，而不是等连接关闭）。
    await new Promise((r) => setTimeout(r, 10));
    genBtn.props.onClick();
    await waitFor(() => calls === 2, '第二次请求');
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = originalFetch;
    for (const cleanup of effectCleanups.splice(0)) { try { cleanup(); } catch { /* noop */ } }
    api.LH_L1.clearDoc();
    api.LH_L1.saveCfg(api.LH_L1.defaults());
  }
});

test('L1 形态：生成中卸载会 abort 上游（不会在卸载后 setDoc 顶回预览台）', async () => {
  api.LH_L1.clearDoc();
  api.LH_L1.grantConsent();
  api.LH_L1.saveCfg({ scenario: 'course', topic: '题目', words: 3000, requirements: '' });

  const originalFetch = globalThis.fetch;
  let aborted = false;
  try {
    globalThis.fetch = async (url, init) => {
      if (init.signal) init.signal.addEventListener('abort', () => { aborted = true; });
      return new Promise(() => {}); // 永不返回：只验证卸载清理
    };
    effectCleanups.length = 0;
    const tree = api.LHConsole({ mode: 'main' });
    const genBtn = findNodes(tree, (n) => n.type === 'button' && textOf(n) === '生成初稿')[0];
    genBtn.props.onClick();
    await waitFor(() => aborted === false && effectCleanups.length >= 2, 'effects 注册');
    // 模拟组件卸载：执行两个 useEffect 的 cleanup。
    for (const cleanup of effectCleanups.splice(0)) { try { cleanup(); } catch { /* noop */ } }
    assert.equal(aborted, true, '卸载时必须 abort 在途生成');
  } finally {
    globalThis.fetch = originalFetch;
    for (const cleanup of effectCleanups.splice(0)) { try { cleanup(); } catch { /* noop */ } }
    api.LH_L1.clearDoc();
    api.LH_L1.saveCfg(api.LH_L1.defaults());
  }
});

// ── 阶段 7：导出下拉 / Ctrl+S / 新建-覆盖弹窗 ────────────────────────────────

test('L2 导出下拉：四种格式常驻 DOM、可开合、Esc 收起', () => {
  const doc = api.LH_L1.makeDoc('# 导出测试\n\n正文。', { topic: '题目' });
  const render = makeStatefulDocViewRenderer(doc);
  let tree = render();

  const trigger = findNodes(tree, (n) => n.type === 'button' && n.props['aria-haspopup'] === 'menu')[0];
  assert.ok(trigger, '顶部应有「导出」下拉触发按钮');
  assert.equal(trigger.props['aria-expanded'], 'false', '默认收起');

  const menu = findNodes(tree, (n) => n.props && n.props.role === 'menu')[0];
  assert.ok(menu, '应有 role=menu 的菜单容器');
  assert.equal(menu.props.style.visibility, 'hidden', '收起时保留 DOM 但不可见');

  const items = findNodes(tree, (n) => n.type === 'button' && n.props.role === 'menuitem');
  assert.deepEqual(items.map((n) => n.props['data-export']), ['doc', 'pdf', 'md', 'txt']);
  assert.deepEqual(items.map((n) => textOf(n)), ['Word (.doc)', 'PDF (.pdf)', 'Markdown (.md)', 'TXT (.txt)']);
  for (const item of items) assert.equal(typeof item.props.onClick, 'function');

  // 展开
  trigger.props.onClick();
  tree = render();
  const openTrigger = findNodes(tree, (n) => n.type === 'button' && n.props['aria-haspopup'] === 'menu')[0];
  assert.equal(openTrigger.props['aria-expanded'], 'true');
  const openMenu = findNodes(tree, (n) => n.props && n.props.role === 'menu')[0];
  assert.equal(openMenu.props.style.visibility, 'visible');

  // Esc 收起
  const root = findNodes(tree, (n) => n.props && typeof n.props.onKeyDown === 'function')[0];
  root.props.onKeyDown({ key: 'Escape', preventDefault() {} });
  tree = render();
  const closedTrigger = findNodes(tree, (n) => n.type === 'button' && n.props['aria-haspopup'] === 'menu')[0];
  assert.equal(closedTrigger.props['aria-expanded'], 'false', 'Esc 应收起菜单');
});

test('L2 导出：四种格式分派到 exportDoc，成功/失败都走内联提示', () => {
  const doc = api.LH_L1.makeDoc('# 导出测试\n\n正文。', { topic: '题目' });
  const calls = [];
  const original = api.LH_EXPORT.exportDoc;
  const render = makeStatefulDocViewRenderer(doc);
  api.LH_EXPORT.exportDoc = function (d, code) {
    calls.push({ doc: d, code });
    if (code === 'pdf') return { ok: true, format: 'pdf', printed: true };
    return { ok: true, format: code, filename: '导出测试.' + code };
  };
  try {
    let tree = render();
    const open = () => {
      findNodes(tree, (n) => n.type === 'button' && n.props['aria-haspopup'] === 'menu')[0].props.onClick();
      tree = render();
    };
    const click = (code) => {
      findNodes(tree, (n) => n.props && n.props['data-export'] === code)[0].props.onClick();
      tree = render();
    };

    open(); click('doc');
    assert.deepEqual(calls.map((c) => c.code), ['doc']);
    assert.equal(calls[0].doc, doc, '必须把当前 doc 交给导出模块');
    let hint = findNodes(tree, (n) => n.props && n.props['data-lh-export-hint'])[0];
    assert.ok(hint, '成功后应出现导出提示');
    assert.match(textOf(hint), /已导出 导出测试\.doc/);
    // 导出后菜单自动收起
    assert.equal(findNodes(tree, (n) => n.type === 'button' && n.props['aria-haspopup'] === 'menu')[0].props['aria-expanded'], 'false');

    open(); click('md');
    open(); click('txt');
    assert.deepEqual(calls.map((c) => c.code), ['doc', 'md', 'txt']);

    open(); click('pdf');
    hint = findNodes(tree, (n) => n.props && n.props['data-lh-export-hint'])[0];
    assert.match(textOf(hint), /另存为 PDF/, 'PDF 要提示走打印对话框另存');

    api.LH_EXPORT.exportDoc = function () { return { ok: false, reason: 'no-dom' }; };
    open(); click('doc');
    hint = findNodes(tree, (n) => n.props && n.props['data-lh-export-hint'])[0];
    assert.match(textOf(hint), /导出失败：no-dom/);
  } finally {
    api.LH_EXPORT.exportDoc = original;
  }
});

test('L2 复制：段落复制 block.text、全文复制 toPlainText、Toast 提示', async () => {
  const doc = api.LH_L1.makeDoc('# 标题\n\n第一段。\n\n第二段。', { topic: '题目' });
  const block = doc.blocks.find((b) => b.type === 'paragraph');
  const copied = [];
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {
    value: { clipboard: { writeText(value) { copied.push(value); return Promise.resolve(); } } },
    configurable: true,
  });
  try {
    const render = makeStatefulDocViewRenderer(doc);
    let tree = render();

    const blockCopy = findNodes(tree, (n) => n.props && n.props['data-lh-copy-block'] === '1')[0];
    assert.ok(blockCopy, '段落工具条应有复制按钮');
    assert.match(blockCopy.props.title, /纯文本/);
    blockCopy.props.onClick();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(copied[0], block.text, '段落复制必须只写 block.text');

    tree = render();
    let toast = findNodes(tree, (n) => n.props && n.props['data-lh-toast'])[0];
    assert.ok(toast, '复制成功应出现 Toast');
    assert.equal(textOf(toast), '已复制到剪贴板');

    const allCopy = findNodes(tree, (n) => n.props && n.props['data-lh-copy-all'] === '1')[0];
    assert.ok(allCopy, '顶部应有复制全文按钮');
    allCopy.props.onClick();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(copied[1], api.LH_DOC.toPlainText(doc), '全文复制必须走纯文本拼接');
    assert.doesNotMatch(copied[1], /^#/m, '全文复制不能带 Markdown 标题标记');
    tree = render();
    toast = findNodes(tree, (n) => n.props && n.props['data-lh-toast'])[0];
    assert.equal(textOf(toast), '已复制到剪贴板');
  } finally {
    if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
    else delete globalThis.navigator;
  }
});

test('L2 复制：标题复制整节，到下一个同级标题前截断，title 文案正确', async () => {
  const doc = api.LH_L1.makeDoc(
    '# 总题\n\n开头\n\n## 第一节\n\n甲段\n\n### 子节\n\n乙段\n\n## 第二节\n\n丙段',
    { topic: '题目' },
  );
  const h2 = doc.blocks.find((b) => b.type === 'heading' && b.text === '第一节');
  api.LH_L1.setDoc(doc, { autosave: false });
  const copied = [];
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {
    value: { clipboard: { writeText(value) { copied.push(value); return Promise.resolve(); } } },
    configurable: true,
  });
  try {
    const render = makeStatefulDocViewRenderer(doc);
    const tree = render();
    const headingEl = findNodes(tree, (n) => n.props && n.props['data-block-id'] === h2.id)[0];
    assert.ok(headingEl, '应找到小标题块');
    const btn = findNodes(headingEl, (n) => n.props && n.props['data-lh-copy-block'] === '1')[0];
    assert.ok(btn, '标题工具条应有复制按钮');
    assert.equal(btn.props.title, '复制该标题及下方所有内容（纯文本）');

    btn.props.onClick();
    await new Promise((r) => setTimeout(r, 0));
    const expected = api.LH_DOC.extractSectionText(doc, h2.id);
    assert.equal(copied[0], expected);
    assert.match(copied[0], /^第一节\n/, '复制内容必须以标题开头');
    assert.match(copied[0], /甲段/);
    assert.match(copied[0], /子节/);
    assert.match(copied[0], /乙段/);
    assert.doesNotMatch(copied[0], /第二节|丙段/, '必须在下一个同级标题前截断');
  } finally {
    if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
    else delete globalThis.navigator;
    api.LH_L1.clearDoc();
  }
});

test('复制兜底：clipboard 不可用时 execCommand("copy")，无 document 如实失败', async () => {
  const calls = [];
  let area = null;
  const body = {
    appendChild(el) { area = el; el.parentNode = body; calls.push('append'); },
    removeChild() { calls.push('remove'); },
  };
  const fakeDoc = {
    createElement(tag) {
      assert.equal(tag, 'textarea');
      return {
        value: '',
        style: {},
        setAttribute() {},
        select() { calls.push('select'); },
        setSelectionRange() { calls.push('range'); },
        parentNode: null,
      };
    },
    body,
    execCommand(cmd) { calls.push(cmd); return true; },
  };
  const res = await api.lhCopyText('纯文本内容', { navigator: null, document: fakeDoc });
  assert.equal(res.ok, true);
  assert.equal(res.method, 'execCommand');
  assert.equal(area.value, '纯文本内容');
  assert.ok(calls.includes('copy'));
  assert.ok(calls.includes('remove'), '临时 textarea 必须移除');

  const failed = await api.lhCopyText('x', { navigator: null, document: null });
  assert.equal(failed.ok, false);
  assert.equal(failed.reason, 'no-clipboard');
});

test('L2 Ctrl+S：root 与全局 window 两路都能立刻手动保存并给提示', async () => {
  api.LH_L1.clearDoc();
  const id = api.LH_L1.makeProjectId();
  const doc = api.LH_L1.makeDoc('# 手存稿\n\n正文。', { topic: '题目' });
  doc.project = id;
  api.LH_L1.setDoc(doc, { autosave: false });

  // 快捷键真值表：Ctrl/S 与 Cmd/S 命中；Shift/Alt 组合、单按 s、Ctrl+Z 都不算。
  assert.equal(api.lhIsSaveShortcut({ ctrlKey: true, key: 's' }), true);
  assert.equal(api.lhIsSaveShortcut({ metaKey: true, key: 'S' }), true);
  assert.equal(api.lhIsSaveShortcut({ ctrlKey: true, key: 's', shiftKey: true }), false);
  assert.equal(api.lhIsSaveShortcut({ ctrlKey: true, key: 's', altKey: true }), false);
  assert.equal(api.lhIsSaveShortcut({ key: 's' }), false);
  assert.equal(api.lhIsSaveShortcut({ ctrlKey: true, key: 'z' }), false);
  assert.equal(api.lhIsSaveShortcut(null), false);

  const saved = [];
  const originalFetch = globalThis.fetch;
  const originalWindow = globalThis.window;
  const winListeners = {};
  try {
    globalThis.window = {
      addEventListener(type, fn) { winListeners[type] = fn; },
      removeEventListener(type) { delete winListeners[type]; },
    };
    globalThis.fetch = async (url, init) => {
      saved.push({ url, init });
      return new Response(JSON.stringify({ ok: true, id }), { status: 200, headers: { 'content-type': 'application/json' } });
    };
    effectCleanups.length = 0;
    const render = makeStatefulDocViewRenderer(doc);
    let tree = render();
    // 渲染时既有挂载逻辑会拉一次历史列表，saved 里会混进 /lunheng-doc/list；
    // 只按保存路由计数，否则「1 次保存」会被列表请求污染成 2 条而等不到。
    const saveCount = () => saved.filter((s) => s.url === '/lunheng-doc/save').length;

    const root = findNodes(tree, (n) => n.props && typeof n.props.onKeyDown === 'function')[0];
    assert.ok(root, '面板根节点应挂 keydown');
    let prevented = 0;
    root.props.onKeyDown({ ctrlKey: true, key: 's', preventDefault() { prevented += 1; } });
    assert.equal(prevented, 1, 'Ctrl+S 必须 preventDefault（否则会弹浏览器的另存为）');
    await waitFor(() => saveCount() === 1, 'root Ctrl+S 落盘');
    assert.equal(saved.filter((s) => s.url === '/lunheng-doc/save')[0].url, '/lunheng-doc/save');
    // fetch 的 push 早于 saveNow 的 then，先等状态落定再断言。
    await waitFor(() => api.LH_L1.getSaveState().state === 'saved', 'saved 状态');

    await new Promise((r) => setTimeout(r, 0));
    tree = render();
    const hint = findNodes(tree, (n) => n.props && n.props['data-lh-save-hint'])[0];
    assert.ok(hint, '保存后应出现提示');
    assert.match(textOf(hint), /已保存/);
    const badge = findNodes(tree, (n) => n.props && n.props['data-lh-save-state'])[0];
    assert.ok(badge, '头部应有保存状态徽标');
    assert.equal(badge.props['data-lh-save-state'], 'saved');

    // 全局 window 监听：焦点不在面板里也能保存。
    assert.equal(typeof winListeners.keydown, 'function', '挂载时应注册 window keydown');
    let prevented2 = 0;
    winListeners.keydown({ ctrlKey: true, key: 's', preventDefault() { prevented2 += 1; } });
    assert.equal(prevented2, 1);
    await waitFor(() => saveCount() === 2, 'window Ctrl+S 落盘');

    // 卸载清理：监听必须摘掉，否则关掉面板后 Ctrl+S 仍然被吞。
    for (const cleanup of effectCleanups.splice(0)) { try { cleanup(); } catch { /* noop */ } }
    assert.equal(winListeners.keydown, undefined, '卸载时应移除 window 监听');
  } finally {
    globalThis.fetch = originalFetch;
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
    api.LH_L1.clearDoc();
    api.LH_L1.saveCfg(api.LH_L1.defaults());
  }
});

test('L1 新建/覆盖：不再弹原生 confirm，二选一弹窗决定是否复用 projectId', async () => {
  api.LH_L1.clearDoc();
  api.LH_L1.grantConsent();
  // 本测试专用的 topic：fetch 桩只统计携带这个 topic 的草稿请求，避免被同文件残留监听器/
  // 其它用例的列表/状态/草稿请求污染（Node 22 上曾实测 draftCalls 被无关请求冲到 38）。
  const TOPIC = '新建覆盖专用题目';
  api.LH_L1.saveCfg({ scenario: 'course', topic: TOPIC, words: 3000, requirements: '' });

  const oldId = api.LH_L1.makeProjectId();
  const oldDoc = api.LH_L1.makeDoc('# 旧稿\n\n旧正文。', { topic: TOPIC });
  oldDoc.project = oldId;
  api.LH_L1.setDoc(oldDoc, { autosave: false });

  const originalFetch = globalThis.fetch;
  const originalWindow = globalThis.window;
  let confirmed = 0;
  const saveCalls = [];
  const draftCalls = [];
  try {
    globalThis.window = {
      confirm() { confirmed += 1; return true; },
      addEventListener() {},
      removeEventListener() {},
    };
    globalThis.fetch = async (url, init) => {
      const u = String(url);
      if (u.indexOf('/lunheng-doc/save') >= 0) {
        saveCalls.push({ url, init });
        return new Response(JSON.stringify({ ok: true, id: 'x' }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (u.indexOf('/lunheng-edit/draft') >= 0) {
        let bodyTopic = '';
        try { bodyTopic = JSON.parse(String(init && init.body)).topic; } catch { /* 非 JSON */ }
        if (bodyTopic === TOPIC) draftCalls.push({ url, init });
        return sseResponse([
          'event: start\ndata: {"kind":"draft"}\n\n',
          'event: done\ndata: ' + JSON.stringify({ kind: 'draft', text: '# 新稿\n\n新正文。' }) + '\n\n',
        ]);
      }
      // 其它请求（历史列表 / /status / 冲突查询等）与本测试断言无关，返回空 JSON 即可。
      return new Response(JSON.stringify({ ok: true, docs: [] }), { status: 200, headers: { 'content-type': 'application/json' } });
    };
    effectCleanups.length = 0;
    const render = makeStatefulConsoleRenderer({ mode: 'main' });
    let tree = render();

    // 有稿时点「生成初稿」→ 自绘弹窗，而不是 window.confirm。
    findButton(tree, '生成初稿').props.onClick();
    tree = render();
    const dialog = findNodes(tree, (n) => n.props && n.props.role === 'dialog')[0];
    assert.ok(dialog, '应出现自绘弹窗');
    assert.equal(dialog.props['aria-modal'], 'true');
    const words = texts(tree).join('|');
    assert.match(words, /已有初稿《旧稿》/);
    assert.match(words, /新建文稿（保留旧稿）/);
    assert.match(words, /覆盖当前稿/);
    assert.match(words, /取消/);
    assert.equal(confirmed, 0, '绝不能再弹原生 confirm');
    assert.equal(draftCalls.length, 0, '选之前不应发起生成');

    // 覆盖：沿用当前 projectId。
    findButton(tree, '覆盖当前稿').props.onClick();
    await waitFor(() => api.LH_L1.getDoc() && api.LH_L1.getDoc().title === '新稿', '覆盖式生成完成');
    assert.equal(draftCalls.length, 1, '覆盖只能发起 1 次本测试的草稿请求，实际 ' + draftCalls.length + '，URL=' + JSON.stringify(draftCalls.slice(0, 3).map((c) => String(c.url))));
    assert.equal(api.LH_L1.getDoc().project, oldId, '覆盖必须写回同一个 run/<id>/doc.json');

    // 新建：新 projectId，旧稿靠 flushAutosave 留在历史里。
    tree = render();
    findButton(tree, '生成初稿').props.onClick();
    tree = render();
    assert.ok(findNodes(tree, (n) => n.props && n.props.role === 'dialog')[0], '再次出现弹窗');
    findButton(tree, '新建文稿（保留旧稿）').props.onClick();
    await waitFor(() => api.LH_L1.getDoc() && api.LH_L1.getDoc().project !== oldId, '新建式生成完成');
    const newId = api.LH_L1.getDoc().project;
    assert.match(newId, /^\d{8}-\d{6}$/, '新稿必须用秒级 projectId');
    assert.notEqual(newId, oldId, '新建不得覆盖旧稿');
    assert.ok(saveCalls.length >= 1, '新建前应先落盘旧稿（flushAutosave）');
    assert.equal(saveCalls[0].url, '/lunheng-doc/save');
  } finally {
    globalThis.fetch = originalFetch;
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
    for (const cleanup of effectCleanups.splice(0)) { try { cleanup(); } catch { /* noop */ } }
    api.LH_L1.clearDoc();
    api.LH_L1.saveCfg(api.LH_L1.defaults());
  }
});

test('源码纪律：客户端不再用原生 confirm 做「重新生成覆盖」确认', () => {
  assert.ok(!/window\.confirm/.test(consoleSrc), '30-l1-console.js 不应再出现 window.confirm');
  assert.ok(!/重新生成会覆盖/.test(consoleSrc), '旧的覆盖文案应被删除');
  assert.ok(!/window\.alert/.test(viewSrc), '40-doc-view.js 的导出失败必须走内联提示，不用 alert');
});

test('L1 导入外部文本：粘贴即解析为 Block、立即落盘并直接进手术台', async () => {
  api.LH_L1.clearDoc();
  api.LH_L1.grantConsent();
  const originalFetch = globalThis.fetch;
  const calls = [];
  let generated = 0;
  try {
    globalThis.fetch = async (url) => {
      calls.push(String(url));
      return new Response(JSON.stringify({ ok: true, id: 'x' }), { status: 200, headers: { 'content-type': 'application/json' } });
    };
    effectCleanups.length = 0;
    const render = makeStatefulConsoleRenderer({ mode: 'main', onGenerated() { generated += 1; } });
    let tree = render();

    const openBtn = findButton(tree, '导入文本');
    assert.ok(openBtn, 'L1 应有「导入文本」入口');
    assert.equal(typeof openBtn.props.onClick, 'function');
    openBtn.props.onClick();
    tree = render();

    const dialog = findNodes(tree, (n) => n.props && n.props.role === 'dialog' && n.props['aria-label'] === '导入外部文本')[0];
    assert.ok(dialog, '应打开自绘导入弹窗');
    assert.equal(dialog.props['aria-modal'], 'true');

    const area = findNodes(tree, (n) => n.type === 'textarea' && n.props['aria-label'] === '待导入文本')[0];
    assert.ok(area, '应有粘贴区');
    assert.equal(area.props.maxLength, api.LH_L1.MAX_IMPORT_CHARS, '粘贴区上限与核心常量一致');

    // 空输入时不允许导入。
    assert.equal(findButton(tree, '导入并打开').props.disabled, true);

    // 输入：两段正文 + 一个二级标题 → 3 块。
    area.props.onChange({ target: { value: '外部第一段。\n\n## 外部小节\n\n外部第二段。' } });
    tree = render();
    assert.match(texts(tree).join(''), /将解析为\s*3\s*个块/, '应实时预览解析出的块数');
    assert.equal(findButton(tree, '导入并打开').props.disabled, false);

    findButton(tree, '导入并打开').props.onClick();
    await waitFor(() => generated === 1, '导入后跳转 L2');
    const doc = api.LH_L1.getDoc();
    assert.ok(doc, '导入必须落成 Block 文档');
    assert.match(doc.project, /^\d{8}-\d{6}$/, '导入也要秒级 projectId');
    assert.equal(doc.blocks.length, 3);
    assert.equal(doc.meta.scenario, 'other');
    assert.equal(doc.title, '外部第一段。', '没有 H1 时用首行当标题');
    assert.ok(calls.indexOf('/lunheng-doc/save') >= 0, '导入是显式动作，必须立即落盘（不等 2 s 防抖）');
    await waitFor(() => api.LH_L1.getSaveState().state === 'saved', '导入落盘完成');

    // 取消：关掉弹窗、不产生文稿。
    tree = render();
    findButton(tree, '导入文本').props.onClick();
    tree = render();
    assert.ok(findNodes(tree, (n) => n.props && n.props['aria-label'] === '导入外部文本')[0], '再次打开弹窗');
    findButton(tree, '取消').props.onClick();
    tree = render();
    assert.equal(findNodes(tree, (n) => n.props && n.props['aria-label'] === '导入外部文本').length, 0, '取消应关闭弹窗');
  } finally {
    globalThis.fetch = originalFetch;
    for (const cleanup of effectCleanups.splice(0)) { try { cleanup(); } catch { /* noop */ } }
    api.LH_L1.clearDoc();
    api.LH_L1.saveCfg(api.LH_L1.defaults());
  }
});

// ── 阶段 14：自定义模型 / 一键清空表单 ───────────────────────────────────────

test('L1 自定义模型：模型下拉 6 项，选中后展开 URL / Model ID 两个输入框', () => {
  api.LH_L1.markGuideSeen();
  api.LH_L1.saveCfg(api.LH_L1.defaults());
  const render = makeStatefulConsoleRenderer({});
  let tree = render();

  const select = findNodes(tree, (n) => n.type === 'select' && n.props['aria-label'] === '模型服务')[0];
  assert.ok(select, '应有模型下拉');
  const options = findNodes(select, (n) => n.type === 'option');
  assert.deepEqual(options.map((o) => o.props.value), ['deepseek', 'kimi', 'qwen', 'glm', 'openai', 'custom']);
  assert.match(textOf(options[4]), /OpenAI/);
  assert.match(textOf(options[5]), /自定义模型/);
  // 默认 deepseek：不展开自定义输入框。
  assert.equal(findNodes(tree, (n) => n.props && n.props['data-lh-custom-base-url']).length, 0);
  assert.equal(findNodes(tree, (n) => n.props && n.props['data-lh-custom-model']).length, 0);

  select.props.onChange({ target: { value: 'custom' } });
  tree = render();
  let urlInput = findNodes(tree, (n) => n.props && n.props['data-lh-custom-base-url'] === '1')[0];
  let modelInput = findNodes(tree, (n) => n.props && n.props['data-lh-custom-model'] === '1')[0];
  assert.ok(urlInput, '选中自定义模型后应展开 Base URL 输入框');
  assert.ok(modelInput, '选中自定义模型后应展开 Model ID 输入框');
  assert.equal(urlInput.type, 'input');
  assert.equal(modelInput.type, 'input');
  assert.equal(urlInput.props.maxLength, 300);
  assert.equal(modelInput.props.maxLength, 120);
  assert.equal(urlInput.props['aria-label'], '自定义模型 Base URL');
  assert.equal(modelInput.props['aria-label'], '自定义模型 Model ID');
  assert.equal(urlInput.props.value, '');
  assert.match(texts(tree).join('|'), /公网地址必须 https/);

  // 输入写进 cfg 并落 localStorage；写错的 http 公网地址立刻给策略原因。
  urlInput.props.onChange({ target: { value: 'http://example.com/v1' } });
  tree = render();
  assert.equal(api.LH_L1.loadCfg().customBaseUrl, 'http://example.com/v1');
  assert.match(texts(tree).join('|'), /公网地址必须使用 https/);
  assert.ok(findNodes(tree, (n) => n.props && n.props['data-lh-custom-url-err'] === '1').length >= 1, '写错应是错误提示');

  // 私网地址不是校验失败：客户端放行 + 中性提示（宿主未设 env 才拒）。
  urlInput = findNodes(tree, (n) => n.props && n.props['data-lh-custom-base-url'] === '1')[0];
  urlInput.props.onChange({ target: { value: 'https://10.0.0.5/v1' } });
  tree = render();
  assert.equal(api.LH_L1.loadCfg().customBaseUrl, 'https://10.0.0.5/v1');
  assert.equal(findNodes(tree, (n) => n.props && n.props['data-lh-custom-url-err']).length, 0, '私网不是错误');
  const warn = findNodes(tree, (n) => n.props && n.props['data-lh-custom-url-warn'] === '1')[0];
  assert.ok(warn, '私网地址应渲染中性提示');
  assert.match(textOf(warn), /LUNHENG_ALLOW_PRIVATE_UPSTREAM/);
  assert.equal(typeof warn.props.style, 'object');
  assert.notEqual(warn.props.style.color, undefined);

  modelInput = findNodes(tree, (n) => n.props && n.props['data-lh-custom-model'] === '1')[0];
  modelInput.props.onChange({ target: { value: 'my-model' } });
  tree = render();
  assert.equal(api.LH_L1.loadCfg().customModel, 'my-model');

  // 切回预设模型：两个输入框收起（旧值仍保留在 cfg 里，但不参与请求/校验）。
  findNodes(tree, (n) => n.type === 'select' && n.props['aria-label'] === '模型服务')[0]
    .props.onChange({ target: { value: 'deepseek' } });
  tree = render();
  assert.equal(findNodes(tree, (n) => n.props && n.props['data-lh-custom-base-url']).length, 0);
  assert.equal(findNodes(tree, (n) => n.props && n.props['data-lh-custom-model']).length, 0);
  api.LH_L1.saveCfg(api.LH_L1.defaults());
});

test('L1 一键清空表单：自绘确认层固定文案，确定后落默认值，取消不清空', () => {
  api.LH_L1.markGuideSeen();
  api.LH_L1.grantConsent();
  const doc = api.LH_L1.makeDoc('# 旧稿\n\n旧正文。', { topic: '旧题' });
  doc.project = '20261127-120000';
  api.LH_L1.setDoc(doc, { autosave: false });
  api.LH_L1.saveCfg(Object.assign(api.LH_L1.defaults(), {
    scenario: 'review',
    tone: 'humorous',
    model: 'custom',
    topic: '题目残留',
    words: 4000,
    requirements: '要求残留',
    rawMaterial: '素材残留',
    customBaseUrl: 'https://api.example.com/v1',
    customModel: 'my-model',
  }));
  const render = makeStatefulConsoleRenderer({ mode: 'main' });
  let tree = render();

  const clearBtn = findNodes(tree, (n) => n.type === 'button' && n.props['data-lh-clear-form'] === '1')[0];
  assert.ok(clearBtn, '「生成初稿」右侧应有【清空表单】');
  assert.equal(textOf(clearBtn), '清空表单');
  assert.equal(clearBtn.props.type, 'button');
  assert.equal(clearBtn.props.title, '清空题目、要求、素材等表单内容（不影响历史文稿）');
  assert.equal(clearBtn.props.disabled, false, '非生成中不禁用');

  // 点击不直接清空：先弹自绘确认层，文案与原型固定一致。
  clearBtn.props.onClick();
  tree = render();
  const dialog = findNodes(tree, (n) => n.props && n.props.role === 'dialog' && n.props['aria-label'] === '清空表单')[0];
  assert.ok(dialog, '应弹出自绘确认层');
  assert.equal(dialog.props['aria-modal'], 'true');
  assert.match(texts(dialog).join('|'), /确定要清空当前表单吗？（不会影响历史文稿）/);
  assert.equal(api.LH_L1.loadCfg().topic, '题目残留', '确认之前不得清空');

  // 取消：关层、表单原样。
  findButton(dialog, '取消').props.onClick();
  tree = render();
  assert.equal(findNodes(tree, (n) => n.props && n.props['aria-label'] === '清空表单').length, 0);
  assert.equal(api.LH_L1.loadCfg().topic, '题目残留');

  // 再点 → 确定清空：cfg 落回 defaults（含 custom 两字段），给内联提示。
  findNodes(tree, (n) => n.type === 'button' && n.props['data-lh-clear-form'] === '1')[0].props.onClick();
  tree = render();
  findNodes(tree, (n) => n.type === 'button' && n.props['data-lh-clear-confirm'] === '1')[0].props.onClick();
  tree = render();
  assert.deepEqual(api.LH_L1.loadCfg(), api.LH_L1.defaults(), '确定后落 localStorage（刷新仍是默认值）');
  assert.equal(api.LH_L1.loadCfg().customBaseUrl, '');
  assert.equal(api.LH_L1.loadCfg().customModel, '');
  assert.match(texts(tree).join('|'), /表单已清空/);
  // 不动的那些：当前 doc / consent / guide。
  assert.equal(api.LH_L1.getDoc(), doc, '清空表单不得动当前 doc');
  assert.equal(api.LH_L1.hasConsent(), true);
  assert.equal(api.LH_L1.hasSeenGuide(), true);
  api.LH_L1.clearDoc();
  api.LH_L1.saveCfg(api.LH_L1.defaults());
});

test('L1 一键清空：生成中按钮禁用，避免清掉正在用的输入', async () => {
  api.LH_L1.markGuideSeen();
  api.LH_L1.grantConsent();
  api.LH_L1.clearDoc();
  api.LH_L1.saveCfg(Object.assign(api.LH_L1.defaults(), { topic: '题目' }));
  const originalFetch = globalThis.fetch;
  const render = makeStatefulConsoleRenderer({ mode: 'main' });
  try {
    globalThis.fetch = () => new Promise(() => {}); // 永不返回：只验证 busy 态
    effectCleanups.length = 0;
    let tree = render();
    findButton(tree, '生成初稿').props.onClick();
    tree = render();
    const clearBtn = findNodes(tree, (n) => n.type === 'button' && n.props['data-lh-clear-form'] === '1')[0];
    assert.ok(clearBtn, '生成中按钮仍在 DOM（只是禁用）');
    assert.equal(clearBtn.props.disabled, true);
  } finally {
    globalThis.fetch = originalFetch;
    for (const cleanup of effectCleanups.splice(0)) { try { cleanup(); } catch { /* noop */ } }
    api.LH_L1.clearDoc();
    api.LH_L1.saveCfg(api.LH_L1.defaults());
  }
});

test('L1 设置弹窗：自定义三输入从 /status 回显 URL/Model，Key 永不回显，保存走形状 B', async () => {
  api.LH_L1.markGuideSeen();
  api.LH_L1.saveCfg(api.LH_L1.defaults());
  const originalFetch = globalThis.fetch;
  const calls = [];
  try {
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), init });
      if (String(url).indexOf('/status') >= 0) {
        return new Response(JSON.stringify({
          ok: true,
          providers: {
            deepseek: { configured: true, source: 'file', model: 'deepseek-chat' },
            custom: { configured: true, source: 'file', model: 'my-model', baseUrl: 'https://api.example.com/v1' },
          },
        }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return new Response(JSON.stringify({ ok: true, configured: { custom: true } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    effectCleanups.length = 0;
    const render = makeStatefulConsoleRenderer({});
    let tree = render();
    findButton(tree, '⚙️ 设置').props.onClick();
    await waitFor(() => calls.length >= 1, 'status 请求');
    await new Promise((r) => setTimeout(r, 0));
    tree = render();

    const customCard = findNodes(tree, (n) => n.props && n.props['data-lh-provider-card'] === 'custom')[0];
    assert.ok(customCard, '设置弹窗应有「自定义模型」卡');
    const inputs = findNodes(customCard, (n) => n.type === 'input');
    assert.equal(inputs.length, 3, '自定义模型卡：Base URL / Model ID / Key 三输入（契约 §7）');
    const urlInput = findNodes(customCard, (n) => n.props['data-lh-custom-base-url'] === '1')[0];
    const modelInput = findNodes(customCard, (n) => n.props['data-lh-custom-model'] === '1')[0];
    const keyInput = inputs.find((n) => n.props.type === 'password');
    assert.ok(urlInput && modelInput && keyInput);
    assert.equal(urlInput.props.value, 'https://api.example.com/v1', 'baseUrl 从 /status 回显（非密值）');
    assert.equal(modelInput.props.value, 'my-model', 'modelId 从 /status 回显');
    assert.equal(keyInput.props.value, '', 'Key 永不回显');
    // 打开设置就顺手预填 L1 表单：配好自定义模型后回 L1 不必再手抄。
    assert.equal(api.LH_L1.loadCfg().customBaseUrl, 'https://api.example.com/v1');
    assert.equal(api.LH_L1.loadCfg().customModel, 'my-model');

    // 私网地址在设置页只给中性提示，不当校验失败。
    urlInput.props.onChange({ target: { value: 'https://192.168.1.5/v1' } });
    tree = render();
    let warn = findNodes(tree, (n) => n.props && n.props['data-lh-custom-url-warn'] === '1')[0];
    assert.ok(warn, '设置页也应给私网中性提示');
    assert.match(textOf(warn), /LUNHENG_ALLOW_PRIVATE_UPSTREAM/);

    // 改 URL + 只填自定义 Key：形状 B 三个字段一起上行；没填 Key 的预设模型不上行。
    let customCardNow = findNodes(tree, (n) => n.props && n.props['data-lh-provider-card'] === 'custom')[0];
    const urlInputNow = findNodes(customCardNow, (n) => n.props['data-lh-custom-base-url'] === '1')[0];
    urlInputNow.props.onChange({ target: { value: 'https://proxy.example.com/v1' } });
    tree = render();
    customCardNow = findNodes(tree, (n) => n.props && n.props['data-lh-provider-card'] === 'custom')[0];
    const keyInputNow = findNodes(customCardNow, (n) => n.type === 'input' && n.props.type === 'password')[0];
    keyInputNow.props.onChange({ target: { value: 'sk-custom-12345678' } });
    tree = render();
    findButton(tree, '保存 Key').props.onClick();
    await waitFor(() => calls.some((c) => c.url === '/lunheng-edit/keys'), 'keys 请求');
    await new Promise((r) => setTimeout(r, 0));
    const keyCall = calls.find((c) => c.url === '/lunheng-edit/keys');
    assert.deepEqual(JSON.parse(keyCall.init.body), {
      keys: {
        custom: { apiKey: 'sk-custom-12345678', baseUrl: 'https://proxy.example.com/v1', model: 'my-model' },
      },
    });
    tree = render();
    assert.match(texts(tree).join('|'), /已保存到本机凭据文件/);
    // 保存后立即写进 L1 的 cfg（P1：不必回表单再抄一遍）。
    assert.equal(api.LH_L1.loadCfg().customBaseUrl, 'https://proxy.example.com/v1');
    assert.equal(api.LH_L1.loadCfg().customModel, 'my-model');
    const pwds = findNodes(tree, (n) => n.type === 'input' && n.props.type === 'password');
    assert.ok(pwds.length === 6 && pwds.every((n) => n.props.value === ''), '保存后清空所有 Key 输入框');
  } finally {
    globalThis.fetch = originalFetch;
    for (const cleanup of effectCleanups.splice(0)) { try { cleanup(); } catch { /* noop */ } }
    api.LH_L1.saveCfg(api.LH_L1.defaults());
  }
});

// ── 阶段 14/15 加固：双窗口保存冲突 / 渲染防毒 ──────────────────────────────

test('L2 保存冲突：徽标「另一窗口已更新」+ 内联提示 +【以本窗口覆盖】走 saveNow({force:true})', async () => {
  api.LH_L1.clearDoc();
  api.LH_L1.resetAllEdits();
  const doc = api.LH_L1.makeDoc('# 冲突稿\n\n正文。', { topic: '题目' });
  doc.project = api.LH_L1.makeProjectId();
  api.LH_L1.setDoc(doc, { autosave: false });

  const originalFetch = globalThis.fetch;
  const originalSaveNow = api.LH_L1.saveNow;
  const forceArgs = [];
  let forceMode = false;
  try {
    globalThis.fetch = async () => {
      if (forceMode) {
        return new Response(JSON.stringify({ ok: true, savedAt: 1700000000888 }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ error: { code: 'conflict', message: '另一个窗口已保存更新版本' } }), {
        status: 409,
        headers: { 'content-type': 'application/json' },
      });
    };

    // 先用真实 saveNow 撞出 conflict 态（这也是任务栏/后台自动保存会遇到的同一条路径）。
    await api.LH_L1.saveNow();
    assert.equal(api.LH_L1.getSaveState().state, 'conflict');

    effectCleanups.length = 0;
    const render = makeStatefulDocViewRenderer(doc);
    let tree = render();
    let badge = findNodes(tree, (n) => n.props && n.props['data-lh-save-state'])[0];
    assert.ok(badge, '头部应有保存状态徽标');
    assert.equal(badge.props['data-lh-save-state'], 'conflict');
    assert.equal(textOf(badge), '另一窗口已更新', '冲突徽标文案');
    const hint = findNodes(tree, (n) => n.props && n.props['data-lh-save-conflict'] === '1')[0];
    assert.ok(hint, '冲突时应有内联提示');
    assert.match(textOf(hint), /另一个窗口已保存了更新版本/);
    const forceBtn = findNodes(hint, (n) => n.type === 'button' && n.props['data-lh-force-save'] === '1')[0];
    assert.ok(forceBtn, '提示旁应有【以本窗口覆盖】按钮');
    assert.equal(textOf(forceBtn), '以本窗口覆盖');

    // 点击必须走 force，而不是普通保存（普通保存会再撞 409）。
    api.LH_L1.saveNow = function (opts) {
      forceArgs.push(opts);
      forceMode = true;
      return originalSaveNow.call(api.LH_L1, opts);
    };
    forceBtn.props.onClick();
    await waitFor(() => api.LH_L1.getSaveState().state === 'saved', 'force 覆盖保存完成');
    assert.equal(forceArgs.length, 1);
    assert.equal(forceArgs[0].force, true, '必须是 saveNow({force:true})');

    tree = render();
    assert.equal(findNodes(tree, (n) => n.props && n.props['data-lh-save-conflict']).length, 0, '覆盖成功后冲突提示应消失');
    badge = findNodes(tree, (n) => n.props && n.props['data-lh-save-state'])[0];
    assert.equal(badge.props['data-lh-save-state'], 'saved');
    assert.match(texts(tree).join('|'), /已强制覆盖保存|已保存/);
  } finally {
    globalThis.fetch = originalFetch;
    api.LH_L1.saveNow = originalSaveNow;
    for (const cleanup of effectCleanups.splice(0)) { try { cleanup(); } catch { /* noop */ } }
    api.LH_L1.clearDoc();
    api.LH_L1.resetAllEdits();
  }
});

test('L2 渲染防毒：正文 HTML 与 javascript: 链接只当纯文本，不产生 script/img/危险属性', () => {
  api.LH_L1.clearDoc();
  const evil = '# 恶意稿\n\n<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n[x](javascript:alert(1))';
  const doc = api.LH_L1.makeDoc(evil, { topic: '题目' });
  // 再手工塞一个含原始 HTML 的块：不依赖解析器是否替我们清洗，渲染层必须自己守住。
  doc.blocks.push({
    id: 'b9-9',
    type: 'paragraph',
    text: '<script>alert(2)</script><img src=x onerror=alert(2)>',
    rev: 0,
    src: 'model',
    history: [],
  });
  const tree = api.LHDocView({ doc });

  // 1) 树里不能出现任何可执行/可加载元素。
  const tags = [];
  walk(tree, (n) => { if (typeof n.type === 'string') tags.push(n.type); });
  for (const bad of ['script', 'img', 'iframe', 'object', 'embed', 'link', 'style', 'svg']) {
    assert.equal(tags.includes(bad), false, `不得渲染 <${bad}> 元素`);
  }
  assert.equal(findNodes(tree, (n) => n.type === 'a').length, 0, 'javascript: 链接不能变成可点 <a>');

  // 2) 文本必须是原样字符串（HTML 标签以文字出现）。
  const allText = texts(tree).join('|');
  assert.match(allText, /<script>alert\(1\)<\/script>/, 'script 标签只能作为文字出现');
  assert.match(allText, /<img src=x onerror=alert\(1\)>/, 'img 标签同样只能当文字');
  assert.match(allText, /\[x\]\(javascript:alert\(1\)\)/, 'Markdown 链接语法保持原样，不解析成链接');
  assert.match(allText, /<script>alert\(2\)<\/script>/, '手工构造的正文块同样按文本渲染');

  // 3) 全树不得出现 dangerouslySetInnerHTML。
  const dangerous = [];
  walk(tree, (n) => {
    if (n.props && Object.prototype.hasOwnProperty.call(n.props, 'dangerouslySetInnerHTML')) dangerous.push(n);
  });
  assert.equal(dangerous.length, 0, '渲染一律走 React 文本子节点');
  api.LH_L1.clearDoc();
});
