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
assert.equal(mod.__v20.LH_L1.TONES.length, 9);
assert.deepEqual(mod.__v20.LH_L1.MODELS.map((m) => m.code), ['deepseek', 'kimi', 'qwen', 'glm', 'openai', 'custom']);
assert.equal(mod.__v20.LH_L1.MODELS.filter((m) => m.custom).length, 1, '阶段 14：只有一个自定义模型项');
assert.equal(mod.__v20.LH_L1.MODELS[5].baseUrl, '', '自定义模型的地址只能由用户填');
assert.equal(typeof mod.__v20.LH_L1.checkCustomBaseUrl, 'function', '阶段 14：自定义模型 URL 预检应导出');
assert.equal(mod.__v20.LH_L1.MAX_CUSTOM_BASE_URL, 300);
assert.equal(mod.__v20.LH_L1.MAX_CUSTOM_MODEL, 120);
assert.equal(typeof mod.__v20.LH_L1.fetchStatus, 'function');
assert.equal(typeof mod.__v20.LH_L1.saveKeys, 'function');
assert.equal(typeof mod.__v20.LHConsole, 'function');
assert.equal(typeof mod.__v20.LHMainView, 'function');
assert.equal(typeof mod.__v20.LHLanding, 'function');
assert.equal(typeof mod.__v20.LHBlock, 'function');
assert.equal(mod.__v20.LH_L1.EDIT_OPS.length, 5, '阶段 4/11：五种改写操作应可用');
assert.deepEqual(mod.__v20.LH_L1.EDIT_OPS.map((o) => o.op), ['expand', 'condense', 'academic', 'rewrite', 'humanize']);
assert.equal(typeof mod.__v20.LH_L1.streamEdit, 'function', '阶段 4：streamEdit 应导出');
assert.equal(typeof mod.__v20.LH_DOC.diffRuns, 'function', '阶段 12：diffRuns 应导出');
assert.equal(typeof mod.__v20.LH_DOC.applyDiffAction, 'function', '阶段 12：applyDiffAction 应导出');
assert.equal(typeof mod.__v20.LH_L1.setEditDraft, 'function', '阶段 12：setEditDraft 应导出');
assert.equal(typeof mod.__v20.LH_L1.applyDiffClick, 'function', '阶段 12：applyDiffClick 应导出');
assert.equal(typeof mod.__v20.LH_L1.applyDiffEdit, 'function', '阶段 12：applyDiffEdit 应导出');
assert.equal(typeof mod.__v20.LH_L1.undoLastDraft, 'function', '阶段 12：undoLastDraft 应导出');
assert.equal(mod.__v20.LH_L1.DRAFT_UNDO_LIMIT, 20);
assert.equal(typeof mod.__v20.LH_DOC.toPlainText, 'function', '阶段 13：toPlainText 应导出');
assert.equal(typeof mod.__v20.LH_DOC.extractSectionText, 'function', '阶段 13：extractSectionText 应导出');
assert.equal(typeof mod.__v20.lhCopyText, 'function', '阶段 13：lhCopyText 应导出');
assert.equal(typeof mod.__v20.LH_L1.cancelEdit, 'function');
assert.equal(typeof mod.__v20.LH_L1.acceptEdit, 'function');
assert.equal(typeof mod.__v20.LH_L1.subscribeEdits, 'function');
assert.equal(mod.__v20.LH_L1.UNDO_LIMIT, 20, '阶段 5：撤销栈上限应导出');
assert.equal(typeof mod.__v20.LH_L1.undoBlock, 'function', '阶段 5：undoBlock 应导出');
assert.equal(typeof mod.__v20.LH_L1.undoLast, 'function', '阶段 5：undoLast 应导出');
assert.equal(typeof mod.__v20.LH_L1.getState, 'function');
assert.equal(typeof mod.__v20.LH_L1.setUndo, 'function');
assert.match(source, /var LH_EDITABLE_TYPES/, 'L2 分块改写 UI 应被注入');

// 阶段 7：多格式导出（Word/PDF/Markdown/TXT）、手动保存、秒级 projectId、自绘新建/覆盖弹窗。
assert.ok(mod.__v20.LH_EXPORT && typeof mod.__v20.LH_EXPORT.exportDoc === 'function', '导出模块应被注入并挂到 __v20');
assert.deepEqual(mod.__v20.LH_EXPORT.FORMATS.map((f) => f.code), ['doc', 'pdf', 'md', 'txt'], '导出格式与顺序固定');
assert.equal(typeof mod.__v20.LH_EXPORT.toWordHtml, 'function');
assert.equal(typeof mod.__v20.LH_EXPORT.toText, 'function');
assert.equal(typeof mod.__v20.LH_EXPORT.ensureStyle, 'function');
assert.equal(typeof mod.__v20.LH_L1.saveNow, 'function', '阶段 7：Ctrl+S 手动保存入口应导出');
assert.equal(typeof mod.__v20.LH_L1.importDoc, 'function', '阶段 7 追加：外部文本导入入口应导出');
assert.equal(mod.__v20.LH_L1.MAX_IMPORT_CHARS, 200000, '导入上限应为 200000 字');
const importedDoc = mod.__v20.LH_L1.importDoc('导入的标题\n\n导入的正文。', {});
assert.match(importedDoc.project, /^\d{8}-\d{6}$/, '导入文稿也要秒级 projectId');
assert.equal(importedDoc.meta.scenario, 'other', '导入文稿的场景固定为 other');
assert.match(mod.__v20.LH_L1.makeProjectId(), /^\d{8}-\d{6}$/, '阶段 7：projectId 精度到秒');
assert.equal(typeof mod.__v20.lhIsSaveShortcut, 'function', '阶段 7：Ctrl+S 判定应导出');
assert.match(source, /var LH_EXPORT = \(function/, '导出片段应被注入到 factory 作用域');
assert.ok(!/window\.confirm\([^)]*重新生成会覆盖/.test(source), '阶段 7 起不应再用原生 confirm 做覆盖确认');
assert.match(source, /body\.lh-printing/, '打印样式应随包注入');

// 阶段 14：自定义模型 UI 与一键清空表单（L1 控制台的 DOM 契约由 l1-ui-smoke 细化，这里只钉注入面）。
assert.ok(source.includes('data-lh-custom-base-url'), '阶段 14：自定义模型 Base URL 输入应随包注入');
assert.ok(source.includes('data-lh-custom-model'), '阶段 14：自定义模型 Model ID 输入应随包注入');
assert.ok(source.includes('data-lh-clear-form'), '阶段 14：L1 一键清空表单按钮应随包注入');
assert.ok(source.includes('确定要清空当前表单吗？（不会影响历史文稿）'), '阶段 14：清空确认文案应随包注入');
assert.ok(!/window\.confirm\([^)]*确定要清空当前表单/.test(source), '清空表单的确认必须是自绘弹窗，不得用原生 confirm');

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
