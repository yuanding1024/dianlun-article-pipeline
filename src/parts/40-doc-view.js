/* 40-doc-view.js — Level 2 预览台（main 中央面板）
 *
 * 阶段 4 的四件事都在这一层：
 *   ① 悬停工具条：每块外包 hover 容器，右上角浮现【扩写/精简/学术化/重写】，键盘可达；
 *   ② 280px 大纲栏：点大纲滚到块，滚动时按「越过阈值线的最后一个标题」高亮当前章节；
 *   ③ 分块改写：每块独立的 idle/requesting/streaming/diff/error 状态（状态真源在 LH_L1）；
 *   ④ diff：用 LH_DOC.diffChars 渲染红删/绿增，带「接受/拒绝」——接受暂为阶段 5 占位。
 *
 * 无初稿时的 main 不再是旧运行面板，而是 L1 表单（LHLanding）；提交后同席位原地切到本文件。
 * 旧运行面板保留在「运行面板（只读）」入口里，避免 v19 的功能被 v20 顺手删掉。
 */
var DS = {
  landing: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'flex-start',
    minHeight: '100%',
    padding: '48px 24px 64px',
    boxSizing: 'border-box',
    overflow: 'auto',
    color: T('--dsw-alias-label-primary', '#1a202c'),
    background: T('--dsw-alias-bg-layer-1', '#ffffff'),
    font: '14px/1.6 "Segoe UI","Microsoft YaHei",system-ui,sans-serif',
  },
  landingInner: { width: '100%', maxWidth: '760px', display: 'flex', flexDirection: 'column', gap: '16px' },
  hero: { display: 'flex', flexDirection: 'column', gap: '6px' },
  heroTitle: { fontSize: '22px', lineHeight: 1.35, fontWeight: 700 },
  heroSub: { fontSize: '13px', lineHeight: 1.7, color: T('--dsw-alias-label-secondary', '#4a5568') },
  landingFoot: { display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap', paddingTop: '2px' },
  footNote: { fontSize: '11.5px', color: T('--dsw-alias-label-secondary', '#718096') },

  runWrap: {
    display: 'flex',
    flexDirection: 'column',
    height: '100%',
    minHeight: 0,
    background: T('--dsw-alias-bg-layer-1', '#ffffff'),
    color: T('--dsw-alias-label-primary', '#1a202c'),
  },
  runBar: {
    flex: '0 0 auto',
    display: 'flex',
    gap: '10px',
    alignItems: 'center',
    flexWrap: 'wrap',
    padding: '8px 14px',
    borderBottom: '0.5px solid ' + T('--dsw-alias-border-l1', '#e4e7ec'),
  },
  runHint: { fontSize: '11.5px', color: T('--dsw-alias-label-secondary', '#718096') },
  runBody: { flex: '1 1 auto', minHeight: 0, overflow: 'auto' },

  wrap: {
    display: 'flex',
    flexDirection: 'column',
    height: '100%',
    maxHeight: '100vh',
    minHeight: 0,
    overflow: 'hidden',
    color: T('--dsw-alias-label-primary', '#1a202c'),
    background: T('--dsw-alias-bg-layer-1', '#ffffff'),
    font: '14px/1.6 "Segoe UI","Microsoft YaHei",system-ui,sans-serif',
  },
  head: {
    flex: '0 0 auto',
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    flexWrap: 'wrap',
    padding: '12px 16px',
    borderBottom: '0.5px solid ' + T('--dsw-alias-border-l1', '#e4e7ec'),
  },
  headMain: { flex: '1 1 340px', minWidth: 0 },
  title: {
    margin: 0,
    fontSize: '18px',
    lineHeight: 1.35,
    fontWeight: 650,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  meta: { display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '4px' },
  badge: {
    fontSize: '11px',
    padding: '1px 8px',
    borderRadius: '999px',
    border: '0.5px solid ' + T('--dsw-alias-border-l2', '#d0d5dd'),
    color: T('--dsw-alias-label-secondary', '#4a5568'),
  },
  actions: { display: 'flex', gap: '6px', flexWrap: 'wrap', flex: '0 0 auto' },
  btn: {
    border: '0.5px solid ' + T('--dsw-alias-border-l2', '#cbd5e0'),
    background: T('--dsw-alias-bg-layer-2', '#f7fafc'),
    color: T('--dsw-alias-label-primary', '#1a202c'),
    borderRadius: '6px',
    padding: '4px 10px',
    fontSize: '12px',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  },
  btnPrimary: {
    border: '0.5px solid ' + T('--dsw-alias-brand-primary', '#4f6ef7'),
    background: T('--dsw-alias-brand-primary', '#4f6ef7'),
    color: '#ffffff',
    borderRadius: '6px',
    padding: '3px 12px',
    fontSize: '12px',
    fontWeight: 600,
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  },
  btnGhost: {
    border: '0.5px solid ' + T('--dsw-alias-border-l2', '#cbd5e0'),
    background: 'transparent',
    color: T('--dsw-alias-label-primary', '#1a202c'),
    borderRadius: '6px',
    padding: '3px 12px',
    fontSize: '12px',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  },
  btnDanger: {
    border: '0.5px solid ' + T('--dsw-alias-state-error-primary', '#c53030'),
    background: 'transparent',
    color: T('--dsw-alias-state-error-primary', '#c53030'),
    borderRadius: '6px',
    padding: '4px 10px',
    fontSize: '12px',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  },
  linkBtn: {
    border: 'none',
    background: 'transparent',
    color: T('--dsw-alias-brand-primary', '#4f6ef7'),
    padding: '0',
    fontSize: '12px',
    cursor: 'pointer',
    textDecoration: 'underline',
  },
  body: {
    flex: '1 1 auto',
    minHeight: 0,
    display: 'grid',
    // 主人点名：左侧大纲栏固定 280px；正文占满其余。
    gridTemplateColumns: '280px minmax(0, 1fr)',
  },
  outline: {
    width: '280px',
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    borderRight: '0.5px solid ' + T('--dsw-alias-border-l1', '#e4e7ec'),
    background: T('--dsw-alias-bg-layer-2', '#f7fafc'),
    overflow: 'hidden',
    minWidth: 0,
  },
  outlineScroll: {
    flex: '1 1 auto',
    minHeight: 0,
    overflow: 'auto',
    padding: '10px 8px',
  },
  outlineTitle: {
    fontSize: '10.5px',
    letterSpacing: '0.08em',
    textTransform: 'uppercase',
    color: T('--dsw-alias-label-secondary', '#718096'),
    padding: '0 6px 6px',
  },
  outlineEmpty: {
    padding: '4px 6px',
    fontSize: '11.5px',
    color: T('--dsw-alias-label-secondary', '#718096'),
  },
  oItem: {
    display: 'block',
    width: '100%',
    boxSizing: 'border-box',
    border: 'none',
    background: 'transparent',
    textAlign: 'left',
    fontSize: '12px',
    lineHeight: 1.5,
    padding: '4px 6px',
    borderRadius: '5px',
    cursor: 'pointer',
    color: T('--dsw-alias-label-primary', '#1a202c'),
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  oActive: {
    background: T('--dsw-alias-bg-layer-1', '#ffffff'),
    color: T('--dsw-alias-brand-primary', '#4f6ef7'),
    fontWeight: 650,
    boxShadow: 'inset 2px 0 0 ' + T('--dsw-alias-brand-primary', '#4f6ef7'),
  },
  historyBox: {
    flex: '0 0 auto',
    maxHeight: '42%',
    overflow: 'auto',
    borderTop: '0.5px solid ' + T('--dsw-alias-border-l1', '#e4e7ec'),
    padding: '8px',
    background: T('--dsw-alias-bg-layer-2', '#f7fafc'),
  },
  historyTitle: {
    fontSize: '10.5px',
    letterSpacing: '0.08em',
    textTransform: 'uppercase',
    color: T('--dsw-alias-label-secondary', '#718096'),
    padding: '0 6px 6px',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  historyEmpty: {
    padding: '2px 6px 4px',
    fontSize: '11.5px',
    color: T('--dsw-alias-label-secondary', '#718096'),
    lineHeight: 1.5,
  },
  historyItem: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '4px',
    padding: '5px 6px',
    borderRadius: '6px',
    cursor: 'pointer',
    outline: 'none',
  },
  historyItemMain: { flex: '1 1 auto', minWidth: 0 },
  historyItemTitle: {
    fontSize: '12px',
    lineHeight: 1.45,
    color: T('--dsw-alias-label-primary', '#1a202c'),
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  historyMeta: {
    fontSize: '10.5px',
    lineHeight: 1.4,
    color: T('--dsw-alias-label-secondary', '#718096'),
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  historyDel: {
    flex: '0 0 auto',
    border: 'none',
    background: 'transparent',
    color: T('--dsw-alias-state-error-primary', '#c53030'),
    fontSize: '11px',
    padding: '1px 3px',
    cursor: 'pointer',
    visibility: 'visible',
  },
  historyDelHidden: {
    flex: '0 0 auto',
    border: 'none',
    background: 'transparent',
    color: T('--dsw-alias-state-error-primary', '#c53030'),
    fontSize: '11px',
    padding: '1px 3px',
    cursor: 'pointer',
    visibility: 'hidden',
  },
  historyErr: {
    fontSize: '11px',
    lineHeight: 1.5,
    color: T('--dsw-alias-state-error-primary', '#c53030'),
    padding: '2px 6px',
  },
  content: {
    overflow: 'auto',
    minWidth: 0,
    // 顶部留出工具条上浮的空间，避免首个块的工具条被容器裁掉。
    padding: '16px 24px 80px',
  },
  article: {
    maxWidth: '780px',
    margin: '0 auto',
  },
  // 每块的悬停容器：工具条绝对定位在这层右上角，块元素本身仍按原样式排版。
  blk: {
    position: 'relative',
    borderRadius: '6px',
    outline: 'none',
  },
  blkFocus: {
    boxShadow: '0 0 0 2px color-mix(in srgb, ' + T('--dsw-alias-brand-primary', '#4f6ef7') + ' 35%, transparent)',
  },
  tools: {
    position: 'absolute',
    top: '-12px',
    right: '0',
    zIndex: 3,
    display: 'flex',
    gap: '2px',
    alignItems: 'center',
    padding: '2px 4px',
    borderRadius: '7px',
    border: '0.5px solid ' + T('--dsw-alias-border-l2', '#d0d5dd'),
    background: T('--dsw-alias-bg-layer-1', '#ffffff'),
    boxShadow: '0 2px 10px color-mix(in srgb, ' + T('--dsw-alias-label-primary', '#1a202c') + ' 18%, transparent)',
  },
  undoBtn: {
    position: 'absolute',
    top: '-12px',
    right: '0',
    zIndex: 4,
    border: '0.5px solid ' + T('--dsw-alias-border-l2', '#cbd5e0'),
    background: T('--dsw-alias-bg-layer-1', '#ffffff'),
    color: T('--dsw-alias-label-primary', '#1a202c'),
    borderRadius: '7px',
    padding: '2px 8px',
    fontSize: '11.5px',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    boxShadow: '0 2px 10px color-mix(in srgb, ' + T('--dsw-alias-label-primary', '#1a202c') + ' 18%, transparent)',
  },
  toolBtn: {
    border: 'none',
    background: 'transparent',
    color: T('--dsw-alias-label-primary', '#1a202c'),
    padding: '2px 6px',
    borderRadius: '5px',
    fontSize: '11.5px',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  },
  toolStatus: {
    fontSize: '11.5px',
    color: T('--dsw-alias-label-secondary', '#4a5568'),
    padding: '2px 6px',
    whiteSpace: 'nowrap',
  },
  streamBox: {
    margin: '2px 0 14px',
    padding: '8px 10px',
    borderRadius: '7px',
    border: '0.5px dashed ' + T('--dsw-alias-brand-primary', '#4f6ef7'),
    background: T('--dsw-alias-bg-layer-2', '#f7fafc'),
  },
  streamHead: {
    fontSize: '11px',
    color: T('--dsw-alias-label-secondary', '#718096'),
    marginBottom: '4px',
  },
  streamText: {
    fontSize: '13px',
    lineHeight: 1.75,
    whiteSpace: 'pre-wrap',
    color: T('--dsw-alias-label-primary', '#1a202c'),
  },
  del: {
    color: T('--dsw-alias-state-error-primary', '#c53030'),
    background: 'color-mix(in srgb, ' + T('--dsw-alias-state-error-primary', '#c53030') + ' 13%, transparent)',
    textDecoration: 'line-through',
    borderRadius: '2px',
  },
  ins: {
    color: T('--dsw-alias-state-success-primary', '#2f855a'),
    background: 'color-mix(in srgb, ' + T('--dsw-alias-state-success-primary', '#2f855a') + ' 16%, transparent)',
    borderRadius: '2px',
  },
  diffBar: {
    display: 'flex',
    gap: '6px',
    alignItems: 'center',
    flexWrap: 'wrap',
    margin: '2px 0 14px',
    padding: '6px 8px',
    borderRadius: '7px',
    border: '0.5px solid ' + T('--dsw-alias-border-l1', '#e4e7ec'),
    background: T('--dsw-alias-bg-layer-2', '#f7fafc'),
  },
  diffMeta: {
    fontSize: '11.5px',
    color: T('--dsw-alias-label-secondary', '#4a5568'),
    marginRight: 'auto',
    whiteSpace: 'nowrap',
  },
  diffHint: {
    fontSize: '11px',
    color: T('--dsw-alias-label-secondary', '#718096'),
  },
  errBox: {
    display: 'flex',
    gap: '8px',
    alignItems: 'center',
    flexWrap: 'wrap',
    margin: '2px 0 14px',
    padding: '6px 8px',
    borderRadius: '7px',
    border: '0.5px solid ' + T('--dsw-alias-state-error-primary', '#c53030'),
    background: 'color-mix(in srgb, ' + T('--dsw-alias-state-error-primary', '#c53030') + ' 7%, transparent)',
  },
  errText: { fontSize: '11.5px', color: T('--dsw-alias-state-error-primary', '#c53030'), lineHeight: 1.5 },
  tip: {
    fontSize: '11px',
    color: T('--dsw-alias-label-secondary', '#4a5568'),
    lineHeight: 1.5,
    margin: '-8px 0 14px',
  },
  h2: {
    fontSize: '17px',
    lineHeight: 1.5,
    fontWeight: 650,
    margin: '24px 0 10px',
    paddingBottom: '4px',
    borderBottom: '0.5px solid ' + T('--dsw-alias-border-l1', '#edf2f7'),
  },
  h3: {
    fontSize: '15px',
    lineHeight: 1.5,
    fontWeight: 650,
    margin: '18px 0 8px',
  },
  h4: {
    fontSize: '14px',
    lineHeight: 1.5,
    fontWeight: 650,
    margin: '14px 0 6px',
  },
  h1: {
    fontSize: '20px',
    lineHeight: 1.4,
    fontWeight: 700,
    margin: '10px 0 12px',
  },
  p: {
    margin: '0 0 12px',
    fontSize: '14.5px',
    lineHeight: 1.9,
    textIndent: '2em',
  },
  li: {
    display: 'flex',
    gap: '8px',
    alignItems: 'flex-start',
    margin: '0 0 6px',
    fontSize: '14.5px',
    lineHeight: 1.85,
  },
  liMark: {
    flex: '0 0 auto',
    minWidth: '16px',
    color: T('--dsw-alias-label-secondary', '#4a5568'),
  },
  liBody: { flex: '1 1 auto', minWidth: 0 },
  quote: {
    margin: '0 0 14px',
    padding: '6px 12px',
    borderLeft: '3px solid ' + T('--dsw-alias-border-l2', '#cbd5e0'),
    background: T('--dsw-alias-bg-layer-2', '#f7fafc'),
    color: T('--dsw-alias-label-secondary', '#4a5568'),
    whiteSpace: 'pre-wrap',
    fontSize: '13.5px',
    lineHeight: 1.8,
  },
  pre: {
    margin: '0 0 14px',
    padding: '8px 10px',
    background: T('--dsw-alias-bg-layer-2', '#f7fafc'),
    borderRadius: '6px',
    fontSize: '12px',
    lineHeight: 1.6,
    whiteSpace: 'pre-wrap',
    overflowX: 'auto',
  },
  hr: {
    border: 'none',
    borderTop: '0.5px solid ' + T('--dsw-alias-border-l1', '#e4e7ec'),
    margin: '18px 0',
  },
  empty: {
    padding: '40px 16px',
    textAlign: 'center',
    color: T('--dsw-alias-label-secondary', '#718096'),
    fontSize: '13px',
  },
};

var LH_EDITABLE_TYPES = { heading: true, paragraph: true, list: true, quote: true, code: true, table: true, raw: true };

/** 工具条显隐口径（纯函数，组件与测试共用）：忙、悬停、聚焦任一成立即显示。 */
function lhToolsVisible(busy, hovered, focused) {
  return !!(busy || hovered || focused);
}

/**
 * 阶段 5：accept / undo 返回同一个 state 对象，UI 只负责把它同步回模块仓库。
 * `keepEdits:true` 是关键——不能把其它块的 diff / 在途流/撤销栈一起清掉。
 */
function applySessionResult(res) {
  if (!res || !res.ok || !res.state) return false;
  LH_L1.setDoc(res.state.doc, { keepEdits: true });
  LH_L1.setUndo(res.state.undo);
  return true;
}

// 工具条默认留在 DOM 里但 `visibility:hidden`（不可聚焦、读屏跳过），
// 悬停或块获得焦点时再显示——比「只在 hover 时才创建」稳定，也不会留下隐藏却可 Tab 的按钮。
DS.toolsHidden = Object.assign({}, DS.tools, { opacity: 0, visibility: 'hidden', pointerEvents: 'none' });

function LHMainView(props) {
  var pair = react.useState(0);
  react.useEffect(function () {
    return LH_L1.subscribe(function () {
      pair[1](function (n) { return n + 1; });
    });
  }, []);

  // auto：有稿看预览、没稿看表单；form：强制看表单（有稿时用于重新生成）；run：旧只读运行面板。
  var modePair = react.useState('auto');
  var mode = modePair[0];
  var setMode = modePair[1];
  var doc = LH_L1.getDoc();

  var landingProps = {
    onOpenRun: function () { setMode('run'); },
    onGenerated: function () { setMode('auto'); },
    onOpenDoc: function () { setMode('auto'); },
    onSwitchWorkbench: function () { if (LH_L1.getDoc()) setMode('auto'); },
  };

  if (mode === 'run') {
    return h('div', { style: DS.runWrap },
      h('div', { style: DS.runBar },
        h('button', { style: DS.btn, type: 'button', onClick: function () { setMode('auto'); } }, '← 返回'),
        h('span', { style: DS.runHint }, '只读运行面板：看 run/<项目> 的阶段、角色、门与产物')),
      h('div', { style: DS.runBody }, h(Panel, Object.assign({}, props || {}, { ctx: props && props.ctx }))));
  }

  if (doc && mode !== 'form') {
    return h(LHDocView, { doc: doc, onOpenForm: function () { setMode('form'); } });
  }

  return h(LHLanding, landingProps);
}

/** L1 中央入口：标题 + 大表单 + 旧运行面板入口。 */
function LHLanding(props) {
  props = props || {};
  return h('div', { style: DS.landing },
    h('div', { style: DS.landingInner },
      h('div', { style: DS.hero },
        h('div', { style: DS.heroTitle }, '◈ 论衡 · 快速初稿'),
        h('div', { style: DS.heroSub }, '选场景、填题目、拉字数。生成后原地进入分块预览台，逐段扩写 / 精简 / 学术化 / 重写。')),
      h(LHConsole, {
        mode: 'main',
        onGenerated: props.onGenerated,
        onOpenDoc: props.onOpenDoc,
        onSwitchWorkbench: props.onSwitchWorkbench,
      }),
      h('div', { style: DS.landingFoot },
        h('button', { style: DS.linkBtn, type: 'button', onClick: props.onOpenRun }, '运行面板（只读）'),
        h('span', { style: DS.footNote }, '初稿只保存在本机浏览器；改写结果需在阶段 5 才会写回正文。'))));
}

function LHDocView(props) {
  var doc = props.doc;
  var stats = LH_DOC.docStats(doc);
  var scenario = LH_L1.scenarioByCode(doc.meta && doc.meta.scenario);

  // 正文跳过第一个 H1（标题已在头部显示），大纲也不能留一个点不到的首项。
  var firstH1Id = null;
  for (var hi = 0; hi < doc.blocks.length; hi++) {
    var hb = doc.blocks[hi];
    if (hb.type === 'heading' && hb.level === 1) { firstH1Id = hb.id; break; }
  }
  var navEntries = LH_DOC.flattenOutline(outlineForNav(doc.outline, firstH1Id));
  var activePair = react.useState(function () {
    return navEntries.length ? navEntries[0].blockId : null;
  });
  var active = activePair[0];
  var setActive = activePair[1];
  var rafRef = react.useRef(0);

  // 改写状态按块存在 LH_L1；整页订阅一次，单块失败/取消只影响那一块。
  var editPair = react.useState(0);
  react.useEffect(function () {
    return LH_L1.subscribeEdits(function () {
      editPair[1](function (n) { return n + 1; });
    });
  }, []);

  // 阶段 6：历史文稿列表（宿主 /lunheng-doc/list）。
  var historyPair = react.useState([]);
  var history = historyPair[0];
  var setHistory = historyPair[1];
  var historyErrPair = react.useState(null);
  var historyErr = historyErrPair[0];
  var setHistoryErr = historyErrPair[1];
  var historyBusyPair = react.useState(false);
  var historyBusy = historyBusyPair[0];
  var setHistoryBusy = historyBusyPair[1];
  var mountedRef = react.useRef(true);

  function refreshHistory() {
    return LH_L1.listDocs().then(function (list) {
      if (!mountedRef.current) return;
      setHistory(list);
      setHistoryErr(null);
    }).catch(function (e) {
      if (!mountedRef.current) return;
      setHistoryErr(e && e.message ? e.message : String(e));
    });
  }

  react.useEffect(function () {
    mountedRef.current = true;
    if (typeof window !== 'undefined') refreshHistory();
    return function () { mountedRef.current = false; };
  }, []);

  react.useEffect(function () {
    return LH_L1.subscribeSave(function (state) {
      if (state && state.state === 'saved' && mountedRef.current) refreshHistory();
    });
  }, []);

  react.useEffect(function () {
    // 换稿后旧 blockId 可能已不存在：把高亮拉回第一个章节，而不是留一个点不亮的大纲。
    var stillValid = false;
    for (var i = 0; i < navEntries.length; i++) {
      if (navEntries[i].blockId === active) { stillValid = true; break; }
    }
    var next = navEntries.length ? navEntries[0].blockId : null;
    if (!stillValid && next !== active) setActive(next);
    return function () {
      try {
        if (rafRef.current && typeof window !== 'undefined' && window.cancelAnimationFrame) {
          window.cancelAnimationFrame(rafRef.current);
        }
      } catch { /* noop */ }
    };
  }, [doc]);

  function goto(blockId) {
    setActive(blockId);
    try {
      var el = document.getElementById('lh-blk-' + blockId);
      if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch { /* noop */ }
  }

  function measure(container) {
    try {
      // 滚到底时最后一节可能短于视口、永远越不过阈值线：直接钳到最后一项。
      if (navEntries.length &&
        container.scrollHeight > container.clientHeight + 2 &&
        container.scrollTop + container.clientHeight >= container.scrollHeight - 2) {
        setActive(navEntries[navEntries.length - 1].blockId);
        return;
      }
      var base = container.getBoundingClientRect().top;
      var tops = navEntries.map(function (entry) {
        var el = document.getElementById('lh-blk-' + entry.blockId);
        return el ? el.getBoundingClientRect().top - base : Infinity;
      });
      var next = LH_DOC.pickActiveHeading(navEntries, tops, 24);
      if (next) setActive(next);
    } catch { /* noop */ }
  }

  function onScroll(e) {
    var container = e && e.currentTarget;
    if (!container) return;
    if (rafRef.current) return;
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      rafRef.current = window.requestAnimationFrame(function () {
        rafRef.current = 0;
        measure(container);
      });
    } else {
      measure(container);
    }
  }

  function back() {
    LH_L1.closePanel();
  }

  function openHistory(item) {
    if (historyBusy) return;
    setHistoryBusy(true);
    setHistoryErr(null);
    // 先落盘当前稿，避免切走时丢掉未保存修改。
    LH_L1.flushAutosave().then(function () {
      return LH_L1.readDoc(item.id);
    }).then(function (loaded) {
      if (!mountedRef.current) return;
      LH_L1.setDoc(loaded, { autosave: false });
      setHistoryBusy(false);
    }).catch(function (e) {
      if (!mountedRef.current) return;
      setHistoryBusy(false);
      setHistoryErr('打开失败：' + (e && e.message ? e.message : String(e)));
    });
  }

  function deleteHistory(item) {
    if (typeof window !== 'undefined' && window.confirm && !window.confirm('删除《' + (item.title || item.id) + '》？')) return;
    LH_L1.deleteDoc(item.id).then(function () {
      if (!mountedRef.current) return;
      var current = LH_L1.getDoc();
      if (current && current.project === item.id) {
        LH_L1.clearDoc(); // 当前稿被删 → 回 L1 表单
        return;
      }
      return refreshHistory();
    }).catch(function (e) {
      if (mountedRef.current) setHistoryErr('删除失败：' + (e && e.message ? e.message : String(e)));
    });
  }

  function exportMarkdown() {
    try {
      var markdown = LH_DOC.serializeDoc(doc);
      var blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = (doc.title || '论衡初稿') + '.md';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    } catch (e) {
      if (typeof window !== 'undefined' && window.alert) window.alert('导出失败：' + (e && e.message ? e.message : e));
    }
  }

  function clearDoc() {
    if (typeof window !== 'undefined' && window.confirm && !window.confirm('清空当前初稿？此操作不可撤销。')) return;
    LH_L1.clearDoc();
  }

  function handleUndoLast() {
    var res = LH_L1.undoLast(LH_L1.getState());
    applySessionResult(res);
  }

  function onKeyDown(e) {
    if (!e) return;
    var mod = e.ctrlKey || e.metaKey;
    if (mod && !e.shiftKey && (e.key === 'z' || e.key === 'Z')) {
      if (typeof e.preventDefault === 'function') e.preventDefault();
      handleUndoLast();
    }
  }

  var actions = [];
  if (typeof props.onOpenForm === 'function') {
    actions.push(h('button', { style: DS.btn, onClick: props.onOpenForm, key: 'form', type: 'button', title: '切回 L1 表单' }, '切换工作台'));
  }
  if (LH_L1.hasLayout()) {
    actions.push(h('button', { style: DS.btn, onClick: back, key: 'back', type: 'button' }, '返回对话'));
  }
  actions.push(h('button', { style: DS.btn, onClick: exportMarkdown, key: 'export', type: 'button' }, '导出 Markdown'));
  actions.push(h('button', { style: DS.btnDanger, onClick: clearDoc, key: 'clear', type: 'button' }, '清空'));

  // 正文里跳过 H1（标题已经在头部显示一次）
  var blocks = [];
  var skippedH1 = false;
  for (var i = 0; i < doc.blocks.length; i++) {
    var b = doc.blocks[i];
    if (!skippedH1 && b.type === 'heading' && b.level === 1) { skippedH1 = true; continue; }
    blocks.push(b);
  }

  return h('div', { style: DS.wrap, tabIndex: 0, onKeyDown: onKeyDown },
    h('div', { style: DS.head },
      h('div', { style: DS.headMain },
        h('h1', { style: DS.title, title: doc.title || '' }, doc.title || '未命名初稿'),
        h('div', { style: DS.meta },
          h('span', { style: DS.badge }, scenario ? scenario.label : '初稿'),
          h('span', { style: DS.badge }, stats.cjk + ' 字'),
          h('span', { style: DS.badge }, '分块预览'))),
      h('div', { style: DS.actions }, actions)),
    h('div', { style: DS.body },
      h('aside', { style: DS.outline, 'aria-label': '大纲与历史文稿' },
        h('div', { style: DS.outlineScroll },
          h('div', { style: DS.outlineTitle }, '大纲'),
          navEntries.length
            ? navEntries.map(function (node) {
              return h('button', {
                key: node.blockId,
                type: 'button',
                'data-outline-for': node.blockId,
                style: Object.assign({}, DS.oItem, { paddingLeft: (10 + node.depth * 12) + 'px' }, node.blockId === active ? DS.oActive : null),
                title: node.title,
                'aria-current': node.blockId === active ? 'true' : undefined,
                onClick: function () { goto(node.blockId); },
              }, node.title);
            })
            : h('div', { style: DS.outlineEmpty }, '还没有标题')),
        h('div', { style: DS.historyBox, 'aria-label': '历史文稿' },
          h('div', { style: DS.historyTitle }, h('span', null, '历史文稿'), historyBusy ? h('span', null, '加载中…') : null),
          historyErr ? h('div', { style: DS.historyErr }, historyErr) : null,
          history.length
            ? history.map(function (item) {
              return h(LHHistoryItem, { key: item.id, item: item, onOpen: openHistory, onDelete: deleteHistory });
            })
            : h('div', { style: DS.historyEmpty }, '还没有本地文稿'))),
      h('div', { style: DS.content, onScroll: onScroll },
        h('article', { style: DS.article },
          blocks.length ? blocks.map(renderBlock) : h('div', { style: DS.empty }, '正文为空')))));
}

/**
 * 大纲去重口径：只有一个 H1 时用它的子节点（与正文跳过 H1 保持一致）。
 * 多个 H1（模型偶发）时把**被跳过的那一个**的子节点提升为根，避免留下缩进悬空的孤儿项。
 */
function outlineForNav(outline, skipBlockId) {
  outline = outline || [];
  if (outline.length === 1 && outline[0].level === 1) return outline[0].children || [];
  if (!skipBlockId) return outline;
  var out = [];
  for (var i = 0; i < outline.length; i++) {
    var node = outline[i];
    if (node && node.blockId === skipBlockId) {
      var children = node.children || [];
      for (var j = 0; j < children.length; j++) out.push(children[j]);
    } else if (node) {
      out.push(node);
    }
  }
  return out;
}

function renderBlock(block) {
  if (block.type === 'hr') {
    return h('hr', { key: block.id, id: 'lh-blk-' + block.id, 'data-block-id': block.id, style: DS.hr });
  }
  // 其余块类型理论上都可改写；未来若新增只读块，只改 LH_EDITABLE_TYPES 一处即可。
  if (!LH_EDITABLE_TYPES[block.type]) {
    return h('div', { key: block.id, id: 'lh-blk-' + block.id, 'data-block-id': block.id, style: DS.blk },
      blockShell(block, block.text || ''));
  }
  return h(LHBlock, { key: block.id, block: block });
}

function blockTypeLabel(block) {
  if (block.type === 'heading') return '标题';
  if (block.type === 'list') return '列表项';
  if (block.type === 'quote') return '引用';
  if (block.type === 'code') return '代码块';
  if (block.type === 'table') return '表格';
  if (block.type === 'raw') return '原始文本';
  return '段落';
}

function formatDocTime(ms) {
  var n = Number(ms);
  if (!Number.isFinite(n) || n <= 0) return '';
  var d = new Date(n);
  if (Number.isNaN(d.getTime())) return '';
  function p(x) { return (x < 10 ? '0' : '') + x; }
  return (d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}

function historyMetaText(item) {
  var scenario = LH_L1.scenarioByCode(item.scenario);
  var parts = [];
  if (scenario) parts.push(scenario.label);
  if (item.tone) {
    var tone = null;
    for (var i = 0; i < LH_L1.TONES.length; i++) if (LH_L1.TONES[i].code === item.tone) tone = LH_L1.TONES[i];
    if (tone) parts.push(tone.label);
  }
  if (item.model) {
    var m = LH_L1.modelByCode(item.model);
    parts.push(m ? m.label : item.model);
  }
  var t = formatDocTime(item.updatedAt);
  if (t) parts.push(t);
  return parts.join(' · ') || item.id;
}

/** 历史文稿单行：悬停/键盘聚焦时显示「删除」；点击标题加载。 */
function LHHistoryItem(props) {
  var item = props.item;
  var pair = react.useState(false);
  var hovered = pair[0];
  var setHovered = pair[1];

  function open() {
    if (typeof props.onOpen === 'function') props.onOpen(item);
  }

  return h('div', {
    style: Object.assign({}, DS.historyItem, hovered ? { background: T('--dsw-alias-bg-layer-1', '#ffffff') } : null),
    tabIndex: 0,
    role: 'button',
    title: item.title || item.id,
    onMouseEnter: function () { setHovered(true); },
    onMouseLeave: function () { setHovered(false); },
    onFocus: function () { setHovered(true); },
    onBlur: function () { setHovered(false); },
    onClick: open,
    onKeyDown: function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        if (typeof e.preventDefault === 'function') e.preventDefault();
        open();
      }
    },
  },
    h('div', { style: DS.historyItemMain },
      h('div', { style: DS.historyItemTitle }, item.title || item.id),
      h('div', { style: DS.historyMeta }, historyMetaText(item))),
    h('button', {
      type: 'button',
      style: hovered ? DS.historyDel : DS.historyDelHidden,
      title: '删除该历史文稿',
      'aria-label': '删除 ' + (item.title || item.id),
      onClick: function (e) {
        if (typeof e.stopPropagation === 'function') e.stopPropagation();
        if (typeof props.onDelete === 'function') props.onDelete(item);
      },
    }, '删除'));
}

function blockTag(block) {
  if (block.type === 'heading') {
    var level = Math.min(6, Math.max(1, block.level));
    return 'h' + level;
  }
  if (block.type === 'quote') return 'blockquote';
  if (block.type === 'code' || block.type === 'table' || block.type === 'raw') return 'pre';
  return 'p';
}

function blockTagStyle(block) {
  if (block.type === 'heading') {
    var level = Math.min(6, Math.max(1, block.level));
    return level === 1 ? DS.h1 : level === 2 ? DS.h2 : level === 3 ? DS.h3 : DS.h4;
  }
  if (block.type === 'quote') return DS.quote;
  if (block.type === 'code' || block.type === 'table' || block.type === 'raw') return DS.pre;
  return DS.p;
}

/** 用块自己的标签渲染内容；diff 时 children 是红删/绿增的 span 序列。 */
function blockShell(block, children) {
  if (block.type === 'list') {
    return h('div', { style: DS.li },
      h('span', { style: DS.liMark }, block.marker || (block.ordered ? '1.' : '•')),
      h('span', { style: DS.liBody }, children));
  }
  return h(blockTag(block), { style: blockTagStyle(block) }, children);
}

function LHBlock(props) {
  var block = props.block;
  var hoverPair = react.useState(false);
  var hovered = hoverPair[0];
  var setHovered = hoverPair[1];
  var focusPair = react.useState(false);
  var focused = focusPair[0];
  var setFocused = focusPair[1];
  var hintPair = react.useState(null);
  var hint = hintPair[0];
  var setHint = hintPair[1];

  var edit = LH_L1.getEditState(block.id);
  var busy = edit.state === LH_L1.EDIT_STATE.REQUESTING || edit.state === LH_L1.EDIT_STATE.STREAMING;
  var toolsVisible = lhToolsVisible(busy, hovered, focused);
  var undoCount = LH_L1.getUndoStack(block.id).length;
  // diff / error 时工具条让位给「接受/拒绝」或「重试/关闭」，避免同一块两套按钮打架。
  var showTools = edit.state === LH_L1.EDIT_STATE.IDLE || busy;

  function begin(op) {
    setHint(null);
    // 失败已经落在块状态（error）里，这里只吞掉 Promise，避免浏览器控制台刷未处理拒绝。
    var p = LH_L1.streamEdit(block.id, op, block.text || '');
    if (p && typeof p.catch === 'function') p.catch(function () { /* noop */ });
  }

  function accept() {
    var res = LH_L1.acceptEdit(LH_L1.getState(), block.id);
    if (applySessionResult(res)) setHint(null);
    else setHint((res && res.message) || '接受失败');
  }

  function reject() {
    var res = LH_L1.rejectEdit(LH_L1.getState(), block.id);
    if (res && res.ok) setHint(null);
    else setHint((res && res.message) || '拒绝失败');
  }

  function undoOne() {
    var res = LH_L1.undoBlock(LH_L1.getState(), block.id);
    if (!applySessionResult(res)) setHint((res && res.message) || '没有可撤销的记录');
    else setHint(null);
  }

  var kids = [];

  // 撤销按钮独立于改写工具条：只要该块还有快照就常驻右上角，悬停与否都能点。
  if (undoCount > 0) {
    kids.push(h('button', {
      key: 'undo',
      type: 'button',
      style: DS.undoBtn,
      title: '撤销该块最近一次接受（还可撤销 ' + undoCount + ' 次）',
      onClick: undoOne,
    }, '撤销'));
  }

  if (showTools) {
    // 忙态**保留**四个操作按钮（点击可切换操作，streamEdit 会先 abort 上一单）：
    // 否则被点中的按钮从 DOM 消失，键盘焦点掉到 body。取消按钮追加在末尾。
    var tools = LH_L1.EDIT_OPS.map(function (spec) {
      return h('button', {
        key: spec.op,
        type: 'button',
        style: DS.toolBtn,
        title: spec.hint,
        onClick: function () { begin(spec.op); },
      }, spec.label);
    });
    if (busy) {
      tools.push(h('span', { key: 'status', style: DS.toolStatus }, LH_L1.editOpLabel(edit.op) + '中…'));
      tools.push(h('button', {
        key: 'cancel', type: 'button', style: DS.toolBtn,
        onClick: function () { LH_L1.cancelEdit(block.id); },
      }, '取消'));
    }
    kids.push(h('div', {
      key: 'tools',
      style: Object.assign({}, toolsVisible ? DS.tools : DS.toolsHidden, undoCount > 0 ? { right: '58px' } : null),
      role: 'toolbar',
      'aria-label': '改写操作',
      'aria-hidden': toolsVisible ? undefined : 'true',
    }, tools));
  }

  if (edit.state === LH_L1.EDIT_STATE.DIFF) {
    var ops = LH_DOC.diffChars(block.text || '', edit.result);
    var diffStats = LH_DOC.diffStats(ops);
    kids.push(blockShell(block, ops.map(function (op, idx) {
      if (op.type === 'del') return h('span', { key: 'd' + idx, style: DS.del, title: '删除' }, op.text);
      if (op.type === 'ins') return h('span', { key: 'i' + idx, style: DS.ins, title: '新增' }, op.text);
      return h('span', { key: 'e' + idx }, op.text);
    })));
    kids.push(h('div', { key: 'bar', style: DS.diffBar },
      h('span', { style: DS.diffMeta }, LH_L1.editOpLabel(edit.op) + ' · +' + diffStats.added + ' / −' + diffStats.removed + ' 字'),
      h('button', {
        type: 'button', style: DS.btnPrimary,
        onClick: accept,
      }, '接受'),
      h('button', {
        type: 'button', style: DS.btnGhost,
        onClick: reject,
      }, '拒绝'),
      h('span', { style: DS.diffHint }, '接受后写回正文；右上角「撤销」可回退（上限 20）')));
    if (hint) kids.push(h('div', { key: 'hint', style: DS.tip }, hint));
  } else if (edit.state === LH_L1.EDIT_STATE.ERROR) {
    kids.push(blockShell(block, block.text || ''));
    kids.push(h('div', { key: 'err', style: DS.errBox },
      h('span', { style: DS.errText }, '改写失败：' + (edit.error || '未知错误')),
      h('button', { type: 'button', style: DS.toolBtn, onClick: function () { begin(edit.op || 'rewrite'); } }, '重试'),
      h('button', { type: 'button', style: DS.toolBtn, onClick: function () { setHint(null); LH_L1.resetEdit(block.id); } }, '关闭')));
  } else if (busy) {
    kids.push(blockShell(block, block.text || ''));
    kids.push(h('div', { key: 'stream', style: DS.streamBox },
      h('div', { style: DS.streamHead },
        LH_L1.editOpLabel(edit.op) + (edit.state === LH_L1.EDIT_STATE.REQUESTING
          ? ' · 等待首段…'
          : ' · 已接收 ' + LH_DOC.countText(edit.result).cjk + ' 字')),
      h('div', { style: DS.streamText }, edit.result || '（等待模型返回）')));
  } else {
    kids.push(blockShell(block, block.text || ''));
  }

  return h('div', {
    id: 'lh-blk-' + block.id,
    'data-block-id': block.id,
    className: 'lh-blk',
    style: Object.assign({}, DS.blk, focused ? DS.blkFocus : null),
    tabIndex: 0,
    role: 'group',
    'aria-label': '可改写' + blockTypeLabel(block),
    onMouseEnter: function () { setHovered(true); },
    onMouseLeave: function () { setHovered(false); },
    onFocus: function () { setFocused(true); },
    onBlur: function (e) {
      try {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false);
      } catch { setFocused(false); }
    },
  }, kids);
}

// 冒烟测试与后续阶段从这里取句柄；不改变任何 UI 行为。
if (typeof exports !== 'undefined' && exports) {
  exports.__v20 = {
    LH_L1: LH_L1,
    LHConsole: LHConsole,
    LHMainView: LHMainView,
    LHLanding: LHLanding,
    LHDocView: LHDocView,
    LHBlock: LHBlock,
    LHHistoryItem: LHHistoryItem,
    historyMetaText: historyMetaText,
    renderBlock: renderBlock,
    outlineForNav: outlineForNav,
    lhToolsVisible: lhToolsVisible,
    LH_EDITABLE_TYPES: LH_EDITABLE_TYPES,
  };
}
