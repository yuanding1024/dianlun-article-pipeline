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

const api = new Function(
  '__reactStub',
  prelude + '\n' + docSrc + '\n' + l1Src + '\n' + consoleSrc + '\n' + viewSrc +
    '\nreturn { LH_DOC: LH_DOC, LH_L1: LH_L1, LHConsole: LHConsole, LHMainView: LHMainView, LHLanding: LHLanding, LHDocView: LHDocView, LHBlock: LHBlock, LHHistoryItem: LHHistoryItem, historyMetaText: historyMetaText, lhToolsVisible: lhToolsVisible, outlineForNav: outlineForNav, Panel: Panel };',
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

test('L1 控制台：首次渲染包含场景 / 语气 / 模型 / 长要求 / 设置入口', () => {
  const tree = api.LHConsole({});
  assert.equal(tree.type, 'div');
  const words = texts(tree).join('|');
  assert.match(words, /快速初稿/);
  assert.match(words, /生成初稿/);
  assert.match(words, /详细要求（可选，支持长文本）/);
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
  const area = findNodes(tree, (n) => n.type === 'textarea' && n.props['aria-label'] === '详细要求')[0];
  assert.ok(area, '详细要求应是多行 textarea');
  assert.equal(area.props.maxLength, 5000);
});

test('L1 设置弹窗：⚙️ 设置打开两个 Key 输入框，只读状态不回显 Key', async () => {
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
    const keyInputs = findNodes(tree, (n) => n.type === 'input' && n.props.type === 'password');
    assert.equal(keyInputs.length, 2, 'DeepSeek / Kimi 各一个密码框');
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

test('L1 切换工作台：有稿时回调，无稿时留在表单', () => {
  let called = 0;
  const doc = api.LH_L1.makeDoc('# 标题\n\n正文', { topic: '题目' });
  api.LH_L1.setDoc(doc);
  let tree = api.LHConsole({ onSwitchWorkbench() { called += 1; } });
  const btn = findNodes(tree, (n) => n.type === 'button' && textOf(n) === '切换工作台')[0];
  btn.props.onClick();
  assert.equal(called, 1);

  api.LH_L1.clearDoc();
  tree = api.LHConsole({ onSwitchWorkbench() { called += 1; } });
  const btn2 = findNodes(tree, (n) => n.type === 'button' && textOf(n) === '切换工作台')[0];
  btn2.props.onClick();
  assert.equal(called, 1, '没有初稿时不应切走');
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
  assert.match(words, /导出 Markdown/);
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

test('L2 悬停工具条：每块都有【扩写/精简/学术化/重写】按钮且键盘可达', () => {
  const doc = api.LH_L1.makeDoc('# 标题\n\n第一段。\n\n第二段。', { topic: '题目' });
  const tree = api.LHDocView({ doc });

  const ops = ['扩写', '精简', '学术化', '重写'];
  for (const label of ops) {
    const buttons = findNodes(tree, (n) => n.type === 'button' && textOf(n) === label);
    assert.ok(buttons.length >= 1, `缺少工具条按钮：${label}`);
    assert.equal(typeof buttons[0].props.onClick, 'function');
  }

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
    assert.match(words, /接受后写回正文/);
    assert.match(words, /\+\d+ \/ −\d+ 字/);

    const dels = findNodes(tree, (n) => n.type === 'span' && n.props.title === '删除');
    const inss = findNodes(tree, (n) => n.type === 'span' && n.props.title === '新增');
    assert.ok(dels.length >= 1, '应渲染删除段');
    assert.ok(inss.length >= 1, '应渲染新增段');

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
