import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 没有浏览器环境，就用一个「只认 createElement/useState/useEffect/useRef」的假 React，
// 把组件**真的调用一次**。它能抓住「引用不存在的变量」「返回结构写错」这类
// 只能在运行时炸的错；抓不住 CSS 与交互手感，那部分靠 DSH 里真机验收。
const reactStub = {
  createElement(type, props) {
    const children = Array.prototype.slice.call(arguments, 2);
    return { type, props: props || {}, children };
  },
  useState(init) {
    return [typeof init === 'function' ? init() : init, function () {}];
  },
  useEffect() {},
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
    '\nreturn { LH_L1: LH_L1, LHConsole: LHConsole, LHMainView: LHMainView, LHDocView: LHDocView, Panel: Panel };',
)(reactStub);

function texts(node, out = []) {
  if (node === null || node === undefined) return out;
  if (typeof node === 'string' || typeof node === 'number') { out.push(String(node)); return out; }
  if (Array.isArray(node)) { for (const item of node) texts(item, out); return out; }
  if (node.children) for (const child of node.children) texts(child, out);
  return out;
}

test('L1 控制台：首次渲染包含场景 / 字数 / 题目 / 生成按钮', () => {
  const tree = api.LHConsole({});
  assert.equal(tree.type, 'div');
  const words = texts(tree).join('|');
  assert.match(words, /快速初稿/);
  assert.match(words, /生成初稿/);
  assert.match(words, /写作要求/);
  assert.match(words, /课程论文/);
});

test('L2 预览：有文档时渲染标题、大纲、正文块与只读徽标', () => {
  const doc = api.LH_L1.makeDoc(
    '# 短视频与深度阅读\n\n## 一、引言\n\n第一段。\n\n第二段。',
    { topic: '题目', scenario: 'course', words: 3000 },
  );
  const tree = api.LHDocView({ doc });
  const words = texts(tree).join('|');
  assert.match(words, /短视频与深度阅读/);
  assert.match(words, /只读预览/);
  assert.match(words, /一、引言/);
  assert.match(words, /第一段/);
  assert.match(words, /导出 Markdown/);
});

test('主面板：没有初稿时回落原运行面板，有初稿时进手术台', () => {
  api.LH_L1.clearDoc();
  const fallback = api.LHMainView({ ctx: {} });
  assert.equal(fallback.type, api.Panel);

  const doc = api.LH_L1.makeDoc('# 标题\n\n正文', { topic: '题目' });
  api.LH_L1.setDoc(doc);
  const view = api.LHMainView({ ctx: {} });
  assert.equal(view.type, api.LHDocView);
  api.LH_L1.clearDoc();
});
