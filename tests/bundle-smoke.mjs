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
assert.equal(mod.__v20.LH_L1.SCENARIOS.length, 5);
assert.equal(typeof mod.__v20.LHConsole, 'function');
assert.equal(typeof mod.__v20.LHMainView, 'function');

console.log('bundle smoke OK:', loaded.id, '· apply:', typeof mod.apply, '· 面板导出:', Object.keys(mod.__panel).length, '项', '· v20 导出:', Object.keys(mod.__v20).length, '项');
