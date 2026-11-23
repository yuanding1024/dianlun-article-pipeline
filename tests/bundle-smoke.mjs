/**
 * 冒烟：把构建产物当成宿主那样加载一次。
 * 目的不是测 UI，而是确认「注入代码之后，lazy-CJS 仍然能注册、factory 仍然能返回插件对象」。
 * 运行：node tests/bundle-smoke.mjs
 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const source = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8');

let loaded = null;
const fakeWindow = {
  __ModuleLoader__: {
    load(mod) {
      loaded = mod;
    },
  },
};

const fakeReact = {
  createElement() { return null; },
  Fragment: 'Fragment',
  useState(v) { return [v, () => {}]; },
  useEffect() {},
  useMemo(fn) { return fn(); },
  useCallback(fn) { return fn; },
  useRef(v) { return { current: v }; },
  memo(c) { return c; },
};

new Function('window', 'console', source)(fakeWindow, console);

assert.ok(loaded, '没有调用 window.__ModuleLoader__.load');
assert.equal(loaded.id, 'lunheng-article-pipeline');

const mod = loaded.factory((name) => {
  if (name === 'react') return fakeReact;
  throw new Error('意外的 require: ' + name);
});

assert.equal(typeof mod.apply, 'function', 'exports.apply 必须是函数');
assert.ok(mod.__panel && typeof mod.__panel === 'object', 'exports.__panel 应存在');
assert.match(source, /var LH_DOC = \(function/, '文档模型应被注入到 factory 作用域');
assert.ok(mod.__v20 && mod.__v20.LH_L1, 'L1 核心应被注入并导出');
assert.equal(mod.__v20.LH_L1.SCENARIOS.length, 30);
assert.equal(mod.__v20.LH_L1.TONES.length, 5);
assert.deepEqual(mod.__v20.LH_L1.MODELS.map((m) => m.code), ['deepseek', 'kimi']);
assert.equal(typeof mod.__v20.LH_L1.fetchStatus, 'function');
assert.equal(typeof mod.__v20.LH_L1.saveKeys, 'function');
assert.equal(typeof mod.__v20.LHConsole, 'function');
assert.equal(typeof mod.__v20.LHMainView, 'function');
assert.equal(typeof mod.__v20.LHLanding, 'function');
assert.equal(typeof mod.__v20.LHBlock, 'function');
assert.equal(mod.__v20.LH_L1.EDIT_OPS.length, 4, '阶段 4：四种改写操作应可用');
assert.equal(typeof mod.__v20.LH_L1.streamEdit, 'function', '阶段 4：streamEdit 应导出');
assert.equal(typeof mod.__v20.LH_L1.cancelEdit, 'function');
assert.equal(typeof mod.__v20.LH_L1.acceptEdit, 'function');
assert.equal(typeof mod.__v20.LH_L1.subscribeEdits, 'function');
assert.equal(mod.__v20.LH_L1.UNDO_LIMIT, 20, '阶段 5：撤销栈上限应导出');
assert.equal(typeof mod.__v20.LH_L1.undoBlock, 'function', '阶段 5：undoBlock 应导出');
assert.equal(typeof mod.__v20.LH_L1.undoLast, 'function', '阶段 5：undoLast 应导出');
assert.equal(typeof mod.__v20.LH_L1.getState, 'function');
assert.equal(typeof mod.__v20.LH_L1.setUndo, 'function');
assert.match(source, /var LH_EDITABLE_TYPES/, 'L2 分块改写 UI 应被注入');

// 阶段 4（UI 搬家）：dock 席位必须**零注册**；侧栏 + main 仍是唯一入口。
assert.ok(!/\.inject\(\s*['"]conversation\.input\.dock['"]/.test(source), '阶段 4 起不应再 inject conversation.input.dock');
assert.ok(!('dock' in mod.__panel.SEATS), 'SEATS 不应再有 dock 字段');
assert.ok(source.includes("name: 'sidebar.panellist'"), '侧栏入口应保留');
assert.ok(source.includes("name: 'main'"), '中央面板入口应保留');

// 真正跑一次 apply：确认注册面无 dock、侧栏 + main 都注册成功，且不抛异常。
const injected = [];
const fakeScope = {
  slots: {
    inject(name, cb) { injected.push(name); return cb(); },
    register(meta, component) { return component; },
  },
  get() { return null; },
};
const fakeCtx = {
  get() { return null; },
  inject(deps, cb) { if (deps.indexOf('slots') >= 0) cb(fakeScope); },
};
mod.apply(fakeCtx);
assert.ok(!injected.includes('conversation.input.dock'), 'apply 不应注入 dock');
assert.ok(injected.includes('sidebar.panellist'), 'apply 应注入侧栏');
assert.ok(injected.includes('main'), 'apply 应注入主面板');
assert.equal(mod.__panel.SEATS.main, true, '侧栏 + 主面板应标记为已注册');

console.log('bundle smoke OK:', loaded.id, '· apply:', typeof mod.apply, '· 面板导出:', Object.keys(mod.__panel).length, '项', '· v20 导出:', Object.keys(mod.__v20).length, '项');
