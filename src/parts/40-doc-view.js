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
  // H1 就是文档标题：头部这行也支持双击改名（与正文块同一套 manualEdit 口径）。
  titleInput: {
    width: '100%',
    margin: 0,
    padding: '2px 6px',
    boxSizing: 'border-box',
    border: '0.5px solid ' + T('--dsw-alias-brand-primary', '#4f6ef7'),
    borderRadius: '6px',
    background: T('--dsw-alias-bg-layer-2', '#f7fafc'),
    color: T('--dsw-alias-label-primary', '#1a202c'),
    fontSize: '18px',
    lineHeight: 1.35,
    fontWeight: 650,
    fontFamily: 'inherit',
    outline: 'none',
  },
  // 阶段 13：复制成功的轻量 Toast；不拦截点击，不改变任何布局。
  toast: {
    position: 'fixed',
    left: '50%',
    bottom: '24px',
    transform: 'translateX(-50%)',
    zIndex: 9999,
    padding: '7px 16px',
    borderRadius: '999px',
    background: T('--dsw-alias-label-primary', '#1a202c'),
    color: '#ffffff',
    fontSize: '12.5px',
    lineHeight: 1.4,
    boxShadow: '0 6px 20px color-mix(in srgb, ' + T('--dsw-alias-label-primary', '#1a202c') + ' 28%, transparent)',
    pointerEvents: 'none',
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
  // 字数超目标 15%：同一个徽标的红色态。只换边框/字色，不改尺寸——避免头部因告警而跳动。
  badgeOver: {
    fontSize: '11px',
    padding: '1px 8px',
    borderRadius: '999px',
    border: '0.5px solid ' + T('--dsw-alias-state-error-primary', '#c53030'),
    color: T('--dsw-alias-state-error-primary', '#c53030'),
    fontWeight: 600,
  },
  wordsHint: {
    fontSize: '11px',
    color: T('--dsw-alias-state-error-primary', '#c53030'),
    whiteSpace: 'nowrap',
  },
  actions: { display: 'flex', gap: '6px', flexWrap: 'wrap', flex: '0 0 auto' },
  // 阶段 7：导出入是「按钮 + 浮层」；浮层常驻 DOM，收起时只藏不可点，
  // 与工具条同一口径（隐藏但仍能 Tab 到的按钮比「销毁再建」更伤键盘）。
  exportWrap: { position: 'relative', display: 'inline-flex' },
  exportList: {
    position: 'absolute',
    top: '100%',
    right: 0,
    zIndex: 20,
    minWidth: '140px',
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
    padding: '4px',
    borderRadius: '8px',
    border: '0.5px solid ' + T('--dsw-alias-border-l2', '#d0d5dd'),
    background: T('--dsw-alias-bg-layer-1', '#ffffff'),
    boxShadow: '0 4px 16px color-mix(in srgb, ' + T('--dsw-alias-label-primary', '#1a202c') + ' 18%, transparent)',
    // 展开态显式写 visible：DS.exportListHidden 只在收起时覆盖这三个属性。
    opacity: 1,
    visibility: 'visible',
    pointerEvents: 'auto',
  },
  exportItem: {
    textAlign: 'left',
    border: 'none',
    background: 'transparent',
    color: T('--dsw-alias-label-primary', '#1a202c'),
    borderRadius: '5px',
    padding: '5px 8px',
    fontSize: '12px',
    lineHeight: 1.4,
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  },
  saveBadge: {
    fontSize: '11px',
    padding: '1px 8px',
    borderRadius: '999px',
    border: '0.5px solid ' + T('--dsw-alias-border-l2', '#d0d5dd'),
    color: T('--dsw-alias-label-secondary', '#4a5568'),
    whiteSpace: 'nowrap',
  },
  saveHint: { fontSize: '11px', lineHeight: 1.5, color: T('--dsw-alias-label-secondary', '#718096') },
  saveHintErr: { fontSize: '11px', lineHeight: 1.5, color: T('--dsw-alias-state-error-primary', '#c53030') },
  exportHint: { fontSize: '11px', lineHeight: 1.5, color: T('--dsw-alias-label-secondary', '#718096') },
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
    // 阶段 7：42% → 46%，多露出一行历史，滚轮不必总在窄缝里找目标。
    maxHeight: '46%',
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
    padding: '6px',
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
  // 空工作台卡片（v20 需求二）：没有 doc 时占据正文区，风格与设置弹窗一脉相承。
  emptyCard: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
    alignItems: 'center',
    justifyContent: 'center',
    textAlign: 'center',
    margin: '48px auto 0',
    padding: '28px 24px',
    maxWidth: '480px',
    borderRadius: '14px',
    border: '0.5px dashed ' + T('--dsw-alias-border-l2', '#cbd5e0'),
    background: T('--dsw-alias-bg-layer-2', '#f7fafc'),
  },
  emptyCardTitle: {
    fontSize: '15px',
    fontWeight: 650,
    color: T('--dsw-alias-label-primary', '#1a202c'),
  },
  emptyCardText: {
    fontSize: '12.5px',
    lineHeight: 1.7,
    color: T('--dsw-alias-label-secondary', '#4a5568'),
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
  // 阶段 10：双击直改。编辑态用一个与块同样字体档位的 textarea（contentEditable 的
  // plaintext-only 在部分 WebView 里不支持，textarea 换行/中文输入法/撤销都更稳）。
  editBox: {
    display: 'block',
    width: '100%',
    boxSizing: 'border-box',
    margin: '0 0 12px',
    padding: '6px 9px',
    border: '0.5px solid ' + T('--dsw-alias-brand-primary', '#4f6ef7'),
    borderRadius: '7px',
    background: T('--dsw-alias-bg-layer-2', '#f7fafc'),
    color: T('--dsw-alias-label-primary', '#1a202c'),
    fontFamily: 'inherit',
    lineHeight: 1.8,
    resize: 'vertical',
    outline: 'none',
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

// 字数告警线：实际汉字数超过目标 15% 就标红，提示逐段【精简】。
// 与宿主提示词的硬上限（目标 +100 字）刻意分开：那是「写作时的约束」，这是「写完后的体检」。
var WORD_OVER_WARN_PCT = 15;

/**
 * 头部字数徽标的告警口径（纯函数，组件与测试共用）。
 *
 * 用整数交叉相乘（actual×100 vs target×115）判阈值，不做 0.15 的浮点比较——
 * 「刚好 15%」这种边界值最容易在二进制浮点里翻车。
 * 导入稿没有目标字数（meta.words=0）时一律不告警，否则每个导入件都会红。
 */
function wordOverState(doc, stats) {
  var target = Math.max(0, Math.round(Number(doc && doc.meta && doc.meta.words) || 0));
  var actual = Math.max(0, Math.round(Number(stats && stats.cjk) || 0));
  if (target <= 0) return { target: 0, actual: actual, over: false, ratio: 0, diff: 0, warnPct: WORD_OVER_WARN_PCT };
  var diff = actual - target;
  return {
    target: target,
    actual: actual,
    over: actual * 100 > target * (100 + WORD_OVER_WARN_PCT),
    ratio: diff / target,
    diff: diff,
    warnPct: WORD_OVER_WARN_PCT,
  };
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
// 导出菜单同一套：收起时仍占位（不引起工具条跳动），但完全不可点、不可聚焦。
DS.exportListHidden = Object.assign({}, DS.exportList, { opacity: 0, visibility: 'hidden', pointerEvents: 'none' });
// 阶段 12：红/绿/白字都是可交互片段。红绿保留原 diff 样式，只加指针与键盘焦点。
DS.diffDelClick = Object.assign({}, DS.del, { cursor: 'pointer', outline: 'none' });
DS.diffInsClick = Object.assign({}, DS.ins, { cursor: 'pointer', outline: 'none' });
DS.diffEqClick = { cursor: 'text', outline: 'none', borderRadius: '2px' };
// 白字就地编辑：保持行内尺寸，不把段落撑成大表单。
DS.diffInlineEdit = {
  width: '100%',
  boxSizing: 'border-box',
  margin: '2px 0',
  padding: '1px 4px',
  border: '1px solid ' + T('--dsw-alias-brand-primary', '#4f6ef7'),
  borderRadius: '4px',
  background: T('--dsw-alias-bg-layer-2', '#f7fafc'),
  color: T('--dsw-alias-label-primary', '#1a202c'),
  fontFamily: 'inherit',
  fontSize: 'inherit',
  lineHeight: 'inherit',
  resize: 'vertical',
  outline: 'none',
};
DS.fullEditBox = {
  display: 'flex',
  flexDirection: 'column',
  gap: '4px',
  margin: '2px 0 12px',
  padding: '8px 10px',
  borderRadius: '7px',
  border: '0.5px solid ' + T('--dsw-alias-border-l1', '#e4e7ec'),
  background: T('--dsw-alias-bg-layer-2', '#f7fafc'),
};
DS.fullEditArea = {
  width: '100%',
  minHeight: '88px',
  boxSizing: 'border-box',
  padding: '6px 8px',
  border: '0.5px solid ' + T('--dsw-alias-border-l2', '#cbd5e0'),
  borderRadius: '6px',
  background: T('--dsw-alias-bg-layer-1', '#ffffff'),
  color: T('--dsw-alias-label-primary', '#1a202c'),
  fontFamily: 'inherit',
  fontSize: '13px',
  lineHeight: 1.8,
  resize: 'vertical',
  outline: 'none',
};

// 阶段 7：50-export.js 里才是导出能力真源，但 part 40 先求值、且冒烟测试可能只加载到 40。
// 这里留一份**同口径**兜底，让「没有导出模块」的构建至少还有一个不崩的菜单；
// 一旦 LH_EXPORT 到位，文案与顺序一律以 LH_EXPORT.FORMATS 为准（不在两处各写一套状态）。
var LH_FALLBACK_FORMATS = [
  { code: 'doc', label: 'Word (.doc)' },
  { code: 'pdf', label: 'PDF (.pdf)' },
  { code: 'md', label: 'Markdown (.md)' },
  { code: 'txt', label: 'TXT (.txt)' },
];

/** 导出项列表：能拿到 LH_EXPORT.FORMATS 就用它，否则用上面的兜底（顺序固定）。 */
function lhExportFormats() {
  if (typeof LH_EXPORT !== 'undefined' && LH_EXPORT && Array.isArray(LH_EXPORT.FORMATS) && LH_EXPORT.FORMATS.length) {
    return LH_EXPORT.FORMATS;
  }
  return LH_FALLBACK_FORMATS;
}

/** 保存态 → 徽标文案（state 真源在 LH_L1.saveState.state）。 */
function lhSaveStateLabel(state) {
  if (state === 'pending' || state === 'saving') return '保存中…';
  if (state === 'saved') return '已保存';
  if (state === 'conflict') return '另一窗口已更新';
  if (state === 'error') return '保存失败';
  return '未保存';
}

/** 本地 HH:MM:SS：手动保存的成功提示只关心「几点几分几秒」，不用带日期。 */
function lhNowHms() {
  var d = new Date();
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
}

/**
 * 阶段 7 的 Ctrl/Cmd+S 判定（顶层纯函数，UI 与窗口监听共用）。
 * 只认「Ctrl/Cmd + s、不带 Shift/Alt」：带 Shift 的组合留给宿主/浏览器，避免抢快捷键。
 * 外层 !! 保证严格布尔（契约片段的 && 链在缺 Ctrl/Meta 时会返回 undefined，调用方不该依赖它）。
 */
function lhIsSaveShortcut(e) {
  return !!(e && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && String(e.key || '').toLowerCase() === 's');
}

/**
 * 阶段 10：焦点在输入控件里时，面板根节点的 Ctrl+Z / Ctrl+S 不应抢先处理——
 * 否则用户正在块内改字，Ctrl+Z 会变成「撤销上一次接受」，把正文整段换掉。
 * 同时服务两个入口：根节点键盘处理与窗口级 Ctrl+S。
 */
function lhIsTextEntryTarget(target) {
  if (!target) return false;
  var tag = String(target.tagName || '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable === true;
}

/**
 * 阶段 13：只写纯文本的剪贴板工具。
 * 优先 navigator.clipboard.writeText；不可用/被拒绝时退回 execCommand('copy')。
 * 返回 Promise<{ok, method?, reason?}>，永不 reject——UI 只需要看结果。
 * env 仅用于单测注入（navigator / document）。
 */
function lhCopyText(text, env) {
  var value = String(text == null ? '' : text);
  var e = env || {};
  var nav = e.navigator !== undefined
    ? e.navigator
    : (typeof navigator !== 'undefined' ? navigator : null);
  var doc = e.document !== undefined
    ? e.document
    : (typeof document !== 'undefined' ? document : null);
  var clipboard = nav && nav.clipboard;
  if (clipboard && typeof clipboard.writeText === 'function') {
    try {
      return Promise.resolve(clipboard.writeText(value)).then(
        function () { return { ok: true, method: 'clipboard' }; },
        function () { return lhLegacyCopy(value, doc); },
      );
    } catch (err) {
      return lhLegacyCopy(value, doc);
    }
  }
  return lhLegacyCopy(value, doc);
}

function lhLegacyCopy(text, doc) {
  if (!doc || typeof doc.createElement !== 'function' || !doc.body) {
    return Promise.resolve({ ok: false, reason: 'no-clipboard' });
  }
  var area = null;
  try {
    area = doc.createElement('textarea');
    area.value = text;
    if (typeof area.setAttribute === 'function') area.setAttribute('readonly', '');
    if (area.style) {
      area.style.position = 'fixed';
      area.style.top = '-1000px';
      area.style.opacity = '0';
    }
    doc.body.appendChild(area);
    if (typeof area.select === 'function') area.select();
    if (typeof area.setSelectionRange === 'function') area.setSelectionRange(0, text.length);
    var ok = typeof doc.execCommand === 'function' ? !!doc.execCommand('copy') : false;
    return Promise.resolve(ok
      ? { ok: true, method: 'execCommand' }
      : { ok: false, reason: 'exec-command-failed' });
  } catch (err) {
    return Promise.resolve({ ok: false, reason: err && err.message ? err.message : 'copy-failed' });
  } finally {
    try {
      if (area && area.parentNode && typeof area.parentNode.removeChild === 'function') {
        area.parentNode.removeChild(area);
      } else if (area && doc.body && typeof doc.body.removeChild === 'function') {
        doc.body.removeChild(area);
      }
    } catch { /* noop */ }
  }
}

function LHMainView(props) {
  var pair = react.useState(0);
  react.useEffect(function () {
    return LH_L1.subscribe(function () {
      pair[1](function (n) { return n + 1; });
    });
  }, []);

  // auto：有稿看预览、没稿看表单；workbench：强制看预览台（**允许没有稿**——空状态 + 历史文稿）；
  // form：强制看表单（有稿时用于重新生成）；run：旧只读运行面板。
  var modePair = react.useState('auto');
  var mode = modePair[0];
  var setMode = modePair[1];
  var doc = LH_L1.getDoc();

  var landingProps = {
    onOpenRun: function () { setMode('run'); },
    onGenerated: function () { setMode('auto'); },
    onOpenDoc: function () { setMode('auto'); },
    // 不再判「有没有稿」：没有稿也要能进 L2 看历史文稿（v20 需求二）。
    onSwitchWorkbench: function () { setMode('workbench'); },
  };

  if (mode === 'run') {
    return h('div', { style: DS.runWrap },
      h('div', { style: DS.runBar },
        h('button', { style: DS.btn, type: 'button', onClick: function () { setMode('auto'); } }, '← 返回'),
        h('span', { style: DS.runHint }, '只读运行面板：看 run/<项目> 的阶段、角色、门与产物')),
      h('div', { style: DS.runBody }, h(Panel, Object.assign({}, props || {}, { ctx: props && props.ctx }))));
  }

  // workbench 模式下 doc 可以是 null：那是「进来看历史文稿但还没选」的合法状态。
  if (mode === 'workbench' || (doc && mode !== 'form')) {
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
  // v20 需求二：允许**没有稿**——用户可能只是从 L1「切换工作台」进来翻历史文稿。
  // 空稿时头部显示占位标题、正文区渲染空状态卡片，左侧大纲/历史文稿照常工作。
  var doc = props.doc || null;
  var stats = doc ? LH_DOC.docStats(doc) : { cjk: 0, latinWords: 0, words: 0, chars: 0 };
  var scenario = doc ? LH_L1.scenarioByCode(doc.meta && doc.meta.scenario) : null;
  var docBlocks = (doc && doc.blocks) || [];

  // 正文跳过第一个 H1（标题已在头部显示），大纲也不能留一个点不到的首项。
  var firstH1Id = null;
  var firstH1Block = null;
  for (var hi = 0; hi < docBlocks.length; hi++) {
    var hb = docBlocks[hi];
    if (hb.type === 'heading' && hb.level === 1) { firstH1Id = hb.id; firstH1Block = hb; break; }
  }
  var navEntries = LH_DOC.flattenOutline(outlineForNav((doc && doc.outline) || [], firstH1Id));
  var activePair = react.useState(function () {
    return navEntries.length ? navEntries[0].blockId : null;
  });
  var active = activePair[0];
  var setActive = activePair[1];
  var rafRef = react.useRef(0);

  // 阶段 10：头部 H1 标题也支持双击直改（H1 在正文里被跳过，但仍是标题块）。
  var titleEditPair = react.useState(false);
  var titleEditing = titleEditPair[0];
  var setTitleEditing = titleEditPair[1];
  var titleDraftPair = react.useState('');
  var titleDraft = titleDraftPair[0];
  var setTitleDraft = titleDraftPair[1];
  var titleDraftRef = react.useRef('');
  var titleFinishingRef = react.useRef(false);

  // 阶段 13：复制提示 Toast（自动消失，不拦截点击）。
  var toastPair = react.useState('');
  var toast = toastPair[0];
  var setToast = toastPair[1];
  var toastTimerRef = react.useRef(0);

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

  // 阶段 7：导出下拉（open 只控制浮层显隐，4 个菜单项**常驻 DOM**）+ 两条内联提示。
  var exportOpenPair = react.useState(false);
  var exportOpen = exportOpenPair[0];
  var setExportOpen = exportOpenPair[1];
  var exportHintPair = react.useState('');
  var exportHint = exportHintPair[0];
  var setExportHint = exportHintPair[1];
  var exportRootRef = react.useRef(null);
  // 头部徽标读 LH_L1 的保存态（idle/pending/saving/saved/error），下面用 subscribeSave 同步刷新。
  var saveInfoPair = react.useState(function () {
    try {
      return typeof LH_L1.getSaveState === 'function' ? LH_L1.getSaveState() : null;
    } catch (e) {
      return null;
    }
  });
  var saveInfo = saveInfoPair[0];
  var setSaveInfo = saveInfoPair[1];
  var saveHintPair = react.useState('');
  var saveHint = saveHintPair[0];
  var setSaveHint = saveHintPair[1];

  function notify(msg) {
    setToast(msg || '');
    try {
      if (toastTimerRef.current && typeof window !== 'undefined' && window && typeof window.clearTimeout === 'function') {
        window.clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = 0;
      if (typeof window !== 'undefined' && window && typeof window.setTimeout === 'function') {
        toastTimerRef.current = window.setTimeout(function () {
          toastTimerRef.current = 0;
          setToast('');
        }, 2000);
      }
    } catch { /* noop */ }
  }

  react.useEffect(function () {
    return function () {
      try {
        if (toastTimerRef.current && typeof window !== 'undefined' && window && typeof window.clearTimeout === 'function') {
          window.clearTimeout(toastTimerRef.current);
        }
      } catch { /* noop */ }
      toastTimerRef.current = 0;
    };
  }, []);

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

  // 保存态徽标：订阅 LH_L1 的保存状态机，别让它与「上次保存时间」各存一份。
  react.useEffect(function () {
    if (!LH_L1 || typeof LH_L1.subscribeSave !== 'function') return undefined;
    return LH_L1.subscribeSave(function (state) {
      if (mountedRef.current) setSaveInfo(state);
    });
  }, []);

  // 阶段 7：滚动条/打印样式由 50-export.js 注入；part 40 先求值，所以这里必须判 typeof，
  // 缺 50-export.js 时只是没有自定义滚动条，不能让整页崩掉。
  react.useEffect(function () {
    try {
      if (typeof LH_EXPORT !== 'undefined' && LH_EXPORT && typeof LH_EXPORT.ensureStyle === 'function') {
        LH_EXPORT.ensureStyle();
      }
    } catch { /* 样式注入失败不影响内容与导出按钮 */ }
  }, []);

  // 点导出菜单外面收起。挂 document 是必要的：菜单浮层在头部的层叠上下文里，
  // 点正文空白处不算「在菜单内」，但事件根本到不了 root 的 onKeyDown/onClick。
  react.useEffect(function () {
    if (typeof document === 'undefined' || !document || typeof document.addEventListener !== 'function') return undefined;
    function onDocMouseDown(e) {
      var root = exportRootRef.current;
      if (!root || !e || !e.target) { setExportOpen(false); return; }
      var inside = false;
      try { inside = typeof root.contains === 'function' && root.contains(e.target); } catch { inside = false; }
      if (!inside) setExportOpen(false);
    }
    document.addEventListener('mousedown', onDocMouseDown);
    return function () {
      try {
        if (typeof document !== 'undefined' && document && typeof document.removeEventListener === 'function') {
          document.removeEventListener('mousedown', onDocMouseDown);
        }
      } catch { /* noop */ }
    };
  }, []);

  // Ctrl/Cmd+S 的两路监听之一（另一路是 root onKeyDown）：焦点不在预览台内部时也能存。
  react.useEffect(function () {
    if (typeof window === 'undefined' || !window || typeof window.addEventListener !== 'function') return undefined;
    function onWinKey(e) {
      if (!lhIsSaveShortcut(e)) return;
      // root 已经处理过同一次按键（先 preventDefault 再保存），别让窗口监听再存一遍。
      if (e && e.defaultPrevented) return;
      // 焦点在宿主输入框里时把 Ctrl+S 还给宿主，避免「存初稿」顺手把别处的草稿也存了。
      var activeEl = null;
      try { activeEl = typeof document !== 'undefined' && document ? document.activeElement : null; } catch { activeEl = null; }
      if (lhIsTextEntryTarget(activeEl)) return;
      if (typeof e.preventDefault === 'function') e.preventDefault();
      handleManualSave();
    }
    window.addEventListener('keydown', onWinKey);
    return function () {
      try {
        if (typeof window !== 'undefined' && window && typeof window.removeEventListener === 'function') {
          window.removeEventListener('keydown', onWinKey);
        }
      } catch { /* noop */ }
    };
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

  /** 导出菜单项：先收起浮层再导出，成功/失败都只走内联提示（失败不弹 alert）。 */
  function runExport(code) {
    setExportOpen(false);
    try {
      if (typeof LH_EXPORT === 'undefined' || !LH_EXPORT || typeof LH_EXPORT.exportDoc !== 'function') {
        setExportHint('导出失败：导出模块未加载');
        return;
      }
      var res = LH_EXPORT.exportDoc(doc, code);
      if (res && res.ok) {
        // PDF 走系统打印对话框（「另存为 PDF」），没有可展示的文件名。
        setExportHint(code === 'pdf'
          ? '已调用打印，请在对话框里选择「另存为 PDF」'
          : '已导出 ' + res.filename);
      } else {
        setExportHint('导出失败：' + ((res && res.reason) || '未知'));
      }
    } catch (e) {
      setExportHint('导出失败：' + (e && e.message ? e.message : String(e)));
    }
  }

  function toggleExport() {
    setExportOpen(function (open) { return !open; });
  }

  /** 阶段 13：复制全文纯文本（不带 Markdown / HTML 样式）。 */
  function copyAll() {
    var text = LH_DOC.toPlainText(doc);
    lhCopyText(text).then(function (res) {
      notify(res && res.ok ? '已复制到剪贴板' : '复制失败：' + ((res && res.reason) || '未知'));
    });
  }

  /**
   * Ctrl/Cmd+S 手动保存：先给「保存中…」再按真实结果改口，全程不弹窗；
   * 保存接口由 l1-console-core 提供，缺失时降级成内联错误而不是整页崩。
   */
  function handleManualSave() {
    setSaveHint('保存中…');
    var p = null;
    try {
      if (!LH_L1 || typeof LH_L1.saveNow !== 'function') throw new Error('保存接口不可用');
      p = LH_L1.saveNow();
    } catch (e) {
      if (mountedRef.current) setSaveHint('保存失败：' + (e && e.message ? e.message : String(e)));
      return;
    }
    if (!p || typeof p.then !== 'function') {
      if (mountedRef.current) setSaveHint('保存失败：保存接口没有返回结果');
      return;
    }
    p.then(function (r) {
      if (!mountedRef.current) return;
      setSaveHint(r && r.ok ? '已保存 ' + lhNowHms() : '保存失败：' + ((r && r.reason) || '未知'));
    }).catch(function (e) {
      if (!mountedRef.current) return;
      setSaveHint('保存失败：' + (e && e.message ? e.message : String(e)));
    });
  }

  /**
   * 阶段 14 加固：双窗口并发保存的冲突裁决。
   * 默认不覆盖（另一个窗口的版本可能更新）；只有用户显式点【以本窗口覆盖】才 force。
   * 成功后 saveState 回到 saved，冲突提示随订阅自动消失。
   */
  function handleForceSave() {
    setSaveHint('保存中…');
    var p = null;
    try {
      if (!LH_L1 || typeof LH_L1.saveNow !== 'function') throw new Error('保存接口不可用');
      p = LH_L1.saveNow({ force: true });
    } catch (e) {
      if (mountedRef.current) setSaveHint('保存失败：' + (e && e.message ? e.message : String(e)));
      return;
    }
    if (!p || typeof p.then !== 'function') {
      if (mountedRef.current) setSaveHint('保存失败：保存接口没有返回结果');
      return;
    }
    p.then(function (r) {
      if (!mountedRef.current) return;
      setSaveHint(r && r.ok ? '已强制覆盖保存 ' + lhNowHms() : '保存失败：' + ((r && r.reason) || '未知'));
    }).catch(function (e) {
      if (!mountedRef.current) return;
      setSaveHint('保存失败：' + (e && e.message ? e.message : String(e)));
    });
  }

  function clearDoc() {
    if (typeof window !== 'undefined' && window.confirm && !window.confirm('清空当前初稿？此操作不可撤销。')) return;
    LH_L1.clearDoc();
  }

  function handleUndoLast() {
    var res = LH_L1.undoLast(LH_L1.getState());
    applySessionResult(res);
  }

  function beginTitleEdit() {
    if (!doc) return;
    var current = String(doc.title || '');
    titleFinishingRef.current = false;
    titleDraftRef.current = current;
    setTitleDraft(current);
    setTitleEditing(true);
  }

  function onTitleDraftChange(e) {
    var value = e && e.target ? String(e.target.value) : '';
    titleDraftRef.current = value;
    setTitleDraft(value);
  }

  /**
   * 标题直改：H1 在正文里被跳过，但仍是标题块。写回走 `manualEdit`，
   * 因此 rev / history / outline / undo 与正文块完全同一套；没有 H1 的导入稿
   * 只改 doc.title（没有可写回的块，不伪造一个）。
   */
  function finishTitleEdit() {
    if (titleFinishingRef.current) return;
    titleFinishingRef.current = true;
    var next = String(titleDraftRef.current == null ? '' : titleDraftRef.current).trim();
    setTitleEditing(false);
    if (!doc) return;
    if (!next || next === String(doc.title || '')) return;
    if (firstH1Block) {
      var res = LH_L1.manualEdit(LH_L1.getState(), firstH1Block.id, next);
      applySessionResult(res);
      return;
    }
    LH_L1.setDoc(Object.assign({}, doc, { title: next, updatedAt: Date.now() }), { keepEdits: true });
  }

  function onTitleKeyDown(e) {
    if (!e) return;
    if (e.key === 'Escape' || e.key === 'Enter') {
      if (typeof e.preventDefault === 'function') e.preventDefault();
      if (typeof e.stopPropagation === 'function') e.stopPropagation();
      finishTitleEdit();
      return;
    }
    if (typeof e.stopPropagation === 'function') e.stopPropagation();
  }

  function onKeyDown(e) {
    if (!e) return;
    // 阶段 10：焦点在块内 textarea 时不抢快捷键（Ctrl+Z 留给原生文本撤销）。
    if (lhIsTextEntryTarget(e.target)) return;
    // 保存优先于撤销：Ctrl/Cmd+S 绝不能落进「撤销上一次接受」分支。
    if (lhIsSaveShortcut(e)) {
      if (typeof e.preventDefault === 'function') e.preventDefault();
      handleManualSave();
      return;
    }
    // 导出菜单开着时，Esc 只负责收起浮层，不再往下走撤销。
    if (e.key === 'Escape' && exportOpen) {
      setExportOpen(false);
      return;
    }
    var mod = e.ctrlKey || e.metaKey;
    if (mod && !e.shiftKey && (e.key === 'z' || e.key === 'Z')) {
      if (typeof e.preventDefault === 'function') e.preventDefault();
      // 阶段 12：先撤销 Diff 内最近一次手动微调；没有再回落到“接受改写”的撤销栈。
      if (LH_L1.undoLastDraft && LH_L1.undoLastDraft().ok) return;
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
  // 阶段 7：四格式导出下拉（替代原先只导 Markdown 的按钮）。
  // 空工作台（没有 doc）时不渲染导出/清空：没有正文可导，也没有东西可清。
  if (doc) {
    // 阶段 13：复制全文纯文本，放在「导出」旁边（导出管文件，这里管剪贴板）。
    actions.push(h('button', {
      key: 'copy-all',
      type: 'button',
      style: DS.btn,
      'data-lh-copy-all': '1',
      title: '复制全文纯文本（不带 HTML/CSS 样式）',
      onClick: copyAll,
    }, '复制全文'));
    actions.push(h('div', { key: 'export', ref: exportRootRef, style: DS.exportWrap },
      h('button', {
        type: 'button',
        style: DS.btn,
        'aria-haspopup': 'menu',
        'aria-expanded': exportOpen ? 'true' : 'false',
        onClick: toggleExport,
      }, '导出 ▾'),
      h('div', { role: 'menu', style: exportOpen ? DS.exportList : DS.exportListHidden, 'aria-label': '导出格式' },
        lhExportFormats().map(function (f) {
          return h('button', {
            key: f.code,
            type: 'button',
            role: 'menuitem',
            'data-export': f.code,
            style: DS.exportItem,
            onClick: function () { runExport(f.code); },
          }, f.label);
        }))));
    // 清空仍是最后一个动作：危险操作离「导出」最远，误点成本最高。
    actions.push(h('button', { style: DS.btnDanger, onClick: clearDoc, key: 'clear', type: 'button' }, '清空'));
  }

  // 正文里跳过 H1（标题已经在头部显示一次）
  var blocks = [];
  var skippedH1 = false;
  for (var i = 0; i < docBlocks.length; i++) {
    var b = docBlocks[i];
    if (!skippedH1 && b.type === 'heading' && b.level === 1) { skippedH1 = true; continue; }
    blocks.push(b);
  }

  // 成功/失败共用一条提示位；失败用红字（不为一个布尔值再开一个 state）。
  var saveHintStyle = saveHint && saveHint.indexOf('保存失败') === 0 ? DS.saveHintErr : DS.saveHint;

  // 字数体检：超目标 15% → 徽标标红 + 一条「去【精简】」的提示。
  // 直接读当前 docStats 与 doc.meta.words，任一改动都会经过组件的重渲染路径，不需要额外订阅。
  var wordState = wordOverState(doc, stats);
  var wordPct = Math.round(wordState.ratio * 100);
  var wordLabel = wordState.target > 0
    ? stats.cjk + ' / ' + wordState.target + ' 字'
    : stats.cjk + ' 字';
  var wordTitle = wordState.over
    ? '字数超标，请选中多余段落点击【精简】'
    : wordState.target > 0
      ? ('目标 ' + wordState.target + ' 字，当前 ' + stats.cjk + ' 字（'
        + (wordPct >= 0 ? '+' : '') + wordPct + '%）；超过 ' + wordState.warnPct + '% 会标红提醒')
      : ('当前 ' + stats.cjk + ' 字；本文没有目标字数（导入稿）');

  return h('div', { style: DS.wrap, tabIndex: 0, onKeyDown: onKeyDown },
    h('div', { style: DS.head },
      h('div', { style: DS.headMain },
        doc && titleEditing
          ? h('input', {
            style: DS.titleInput,
            value: titleDraft,
            autoFocus: true,
            'data-lh-title-input': '1',
            'aria-label': '编辑文稿标题',
            onChange: onTitleDraftChange,
            onBlur: finishTitleEdit,
            onKeyDown: onTitleKeyDown,
          })
          : h('h1', {
            style: DS.title,
            title: doc ? '双击可改标题（与正文 H1 同步）' : ((doc && doc.title) || ''),
            onDoubleClick: doc
              ? function (e) {
                if (typeof e.preventDefault === 'function') e.preventDefault();
                beginTitleEdit();
              }
              : undefined,
          }, doc ? (doc.title || '未命名初稿') : '未选择文稿'),
        h('div', { style: DS.meta },
          h('span', { style: DS.badge }, doc ? (scenario ? scenario.label : '初稿') : '空工作台'),
          doc ? h('span', {
            style: wordState.over ? DS.badgeOver : DS.badge,
            'data-lh-words': '1',
            'data-lh-words-over': wordState.over ? '1' : '0',
            title: wordTitle,
            'aria-label': wordTitle,
          }, wordLabel) : null,
          doc && wordState.over
            ? h('span', { style: DS.wordsHint, 'data-lh-words-hint': '1' },
              '超目标 ' + wordPct + '%，逐段点【精简】可压回去')
            : null,
          h('span', { style: DS.badge }, '分块预览'),
          // 保存态徽标：idle/pending/saving/saved/error，与 LH_L1 的状态机同名同义。
          h('span', {
            style: DS.saveBadge,
            'data-lh-save-state': (saveInfo && saveInfo.state) || 'idle',
            title: saveInfo && saveInfo.error ? String(saveInfo.error) : 'Ctrl/Cmd+S 立即保存',
          }, lhSaveStateLabel(saveInfo && saveInfo.state)),
          saveHint ? h('span', { style: saveHintStyle, 'data-lh-save-hint': '1' }, saveHint) : null,
          // 阶段 14 加固：双窗口冲突。默认不覆盖，只给一个危险动作按钮让用户显式裁决。
          doc && saveInfo && saveInfo.state === 'conflict'
            ? h('span', {
              style: Object.assign({}, DS.saveHintErr, { display: 'inline-flex', alignItems: 'center', gap: '6px' }),
              'data-lh-save-conflict': '1',
            },
            '另一个窗口已保存了更新版本',
            h('button', {
              type: 'button',
              style: DS.btnDanger,
              'data-lh-force-save': '1',
              onClick: handleForceSave,
            }, '以本窗口覆盖'))
            : null,
          exportHint ? h('span', { style: DS.exportHint, 'data-lh-export-hint': '1' }, exportHint) : null)),
      h('div', { style: DS.actions }, actions)),
    h('div', { style: DS.body },
      h('aside', { style: DS.outline, 'aria-label': '大纲与历史文稿' },
        h('div', { className: 'lh-outline-scroll', style: Object.assign({}, DS.outlineScroll, { scrollbarGutter: 'stable', overscrollBehavior: 'contain' }) },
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
        h('div', { className: 'lh-history-box', style: Object.assign({}, DS.historyBox, { scrollbarGutter: 'stable', overscrollBehavior: 'contain' }), 'aria-label': '历史文稿' },
          h('div', { style: DS.historyTitle }, h('span', null, '历史文稿'), historyBusy ? h('span', null, '加载中…') : null),
          historyErr ? h('div', { style: DS.historyErr }, historyErr) : null,
          history.length
            ? history.map(function (item) {
              return h(LHHistoryItem, { key: item.id, item: item, onOpen: openHistory, onDelete: deleteHistory });
            })
            : h('div', { style: DS.historyEmpty }, '还没有本地文稿'))),
      h('div', { className: 'lh-content', style: Object.assign({}, DS.content, { scrollbarGutter: 'stable', overscrollBehavior: 'contain' }), onScroll: onScroll },
        h('article', { style: DS.article },
          !doc
            ? h('div', {
              style: DS.emptyCard,
              'data-lh-empty-doc': '1',
              role: 'status',
            },
            h('div', { style: DS.emptyCardTitle }, '还没有打开的正文'),
            h('div', { style: DS.emptyCardText },
              '暂无正在编辑的正文。请在左侧点击选择历史文稿，或返回 L1 生成新初稿。'))
            : blocks.length ? blocks.map(function (b) { return renderBlock(b, notify); }) : h('div', { style: DS.empty }, '正文为空')))),
    toast ? h('div', { style: DS.toast, 'data-lh-toast': '1', role: 'status', 'aria-live': 'polite' }, toast) : null);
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

function renderBlock(block, onToast) {
  if (block.type === 'hr') {
    return h('hr', { key: block.id, id: 'lh-blk-' + block.id, 'data-block-id': block.id, style: DS.hr });
  }
  // 其余块类型理论上都可改写；未来若新增只读块，只改 LH_EDITABLE_TYPES 一处即可。
  if (!LH_EDITABLE_TYPES[block.type]) {
    return h('div', { key: block.id, id: 'lh-blk-' + block.id, 'data-block-id': block.id, style: DS.blk },
      blockShell(block, block.text || ''));
  }
  return h(LHBlock, { key: block.id, block: block, onToast: onToast });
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

/**
 * 阶段 10：块内直接编辑的输入框。
 * 用 textarea 而不是 contentEditable：① `plaintext-only` 并非所有 WebView 都支持；
 * ② 中文输入法、换行、Ctrl+Z 原生文本撤销在 textarea 里行为稳定；③ 不需要处理 HTML 粘贴。
 * 标题仍沿用标题字号，让用户「像在改标题」而不是「像在填表单」。
 */
function blockEditor(block, value, handlers) {
  handlers = handlers || {};
  var base = blockTagStyle(block);
  var text = String(value == null ? '' : value);
  var area = h('textarea', {
    value: text,
    rows: Math.max(2, Math.min(12, text.split('\n').length + 1)),
    autoFocus: true,
    spellCheck: false,
    'data-lh-edit-input': block.id,
    'aria-label': '直接编辑' + blockTypeLabel(block),
    style: Object.assign({}, DS.editBox, {
      margin: base.margin || '0 0 12px',
      fontSize: base.fontSize || '14.5px',
      fontWeight: base.fontWeight || 400,
      lineHeight: base.lineHeight || 1.8,
      textIndent: '0',
    }),
    onChange: handlers.onChange,
    onKeyDown: handlers.onKeyDown,
    onBlur: handlers.onBlur,
    onFocus: handlers.onFocus,
    // 内联 ref 回调在挂载时把光标放进去；测试环境没有 DOM 时静默跳过。
    ref: function (el) {
      try {
        if (el && typeof el.focus === 'function') el.focus();
      } catch { /* noop */ }
    },
  });
  if (block.type === 'list') {
    return h('div', { style: DS.li },
      h('span', { style: DS.liMark }, block.marker || (block.ordered ? '1.' : '•')),
      h('span', { style: DS.liBody }, area));
  }
  return area;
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

  // 阶段 10：块内直改。draftRef 与 state 双份：键盘事件与 blur 可能在同一批
  // 渲染之前到达，只用 state 会读到上一帧的旧文本。
  var editingPair = react.useState(false);
  var editing = editingPair[0];
  var setEditing = editingPair[1];
  var draftPair = react.useState(block.text || '');
  var draft = draftPair[0];
  var setDraft = draftPair[1];
  var draftRef = react.useRef(block.text || '');
  var finishingRef = react.useRef(false);

  // 阶段 12：Diff 态的两层手工编辑。
  //   whiteEdit：点白字 → 该片段原地换成受控 textarea；提交时按片段偏移替换 draft。
  //   fullEdit：兜底全文 textarea，失焦/Ctrl+Enter 应用到 draft。
  var whiteEditPair = react.useState(null);
  var whiteEdit = whiteEditPair[0];
  var setWhiteEdit = whiteEditPair[1];
  var whiteTextPair = react.useState('');
  var whiteText = whiteTextPair[0];
  var setWhiteText = whiteTextPair[1];
  var whiteRef = react.useRef('');
  var whiteFinishingRef = react.useRef(false);
  var fullEditPair = react.useState(false);
  var fullEditOpen = fullEditPair[0];
  var setFullEditOpen = fullEditPair[1];
  var fullTextPair = react.useState('');
  var fullText = fullTextPair[0];
  var setFullText = fullTextPair[1];
  var fullRef = react.useRef('');

  var edit = LH_L1.getEditState(block.id);
  var busy = edit.state === LH_L1.EDIT_STATE.REQUESTING || edit.state === LH_L1.EDIT_STATE.STREAMING;
  var toolsVisible = lhToolsVisible(busy, hovered, focused);
  var undoCount = LH_L1.getUndoStack(block.id).length;
  // diff / error 时工具条让位给「接受/拒绝」或「重试/关闭」，避免同一块两套按钮打架。
  var showTools = edit.state === LH_L1.EDIT_STATE.IDLE || busy;

  function begin(op) {
    var prev = LH_L1.getEditState(block.id);
    var prevDraft = prev && prev.draft != null ? prev.draft : (prev && prev.result) || '';
    // 阶段 12：如果用户正在片段/全文编辑，尚未提交的文字也算「手动微调」，同样要提示。
    var hadManual = !!(prev && prev.state === LH_L1.EDIT_STATE.DIFF && prev.manual)
      || !!(fullEditOpen && String(fullRef.current) !== String(prevDraft))
      || !!(whiteEdit && String(whiteRef.current) !== whiteEdit.original);
    setWhiteEdit(null);
    setFullEditOpen(false);
    setHint(null);
    // 失败已经落在块状态（error）里，这里只吞掉 Promise，避免浏览器控制台刷未处理拒绝。
    var p = LH_L1.streamEdit(block.id, op, block.text || '');
    if (p && typeof p.catch === 'function') p.catch(function () { /* noop */ });
    if (hadManual) setHint('已放弃手动微调，应用新的 AI 改写');
  }

  /** 双击进入编辑：流式改写中/对比态不允许（避免模型结果、Diff 草稿和块内直改互相打架）。 */
  function beginDirectEdit() {
    if (edit.state === LH_L1.EDIT_STATE.DIFF) {
      setHint('当前处于对比状态，请先接受或拒绝');
      return;
    }
    if (busy) {
      setHint('正在改写，请等这一块完成后再直接编辑');
      return;
    }
    finishingRef.current = false;
    draftRef.current = block.text || '';
    setDraft(block.text || '');
    setHint(null);
    setEditing(true);
  }

  function onDraftChange(e) {
    var value = e && e.target ? String(e.target.value) : '';
    draftRef.current = value;
    setDraft(value);
    setHint(null);
  }

  /**
   * 退出编辑并写回。三条出口行为一致（blur / Ctrl+Enter / Esc）：
   * 有变化就提交——这样「手滑按 Esc」不会悄悄吞掉用户的修改；想回退用 Ctrl+Z。
   * finishingRef 防 blur 与按键重复提交同一份文本。
   */
  function finishDirectEdit() {
    if (finishingRef.current) return;
    finishingRef.current = true;
    var nextText = String(draftRef.current == null ? '' : draftRef.current);
    setEditing(false);
    if (nextText === String(block.text || '')) return;
    var res = LH_L1.manualEdit(LH_L1.getState(), block.id, nextText);
    if (!applySessionResult(res)) {
      setHint((res && res.message) || '直接修改写回失败');
      return;
    }
    setHint(null);
  }

  function onEditKeyDown(e) {
    if (!e) return;
    var mod = e.ctrlKey || e.metaKey;
    if (e.key === 'Escape' || (mod && e.key === 'Enter')) {
      if (typeof e.preventDefault === 'function') e.preventDefault();
      if (typeof e.stopPropagation === 'function') e.stopPropagation();
      finishDirectEdit();
      return;
    }
    // 其余按键留在 textarea 里：Ctrl+Z 是原生文本撤销，不能冒泡成「撤销接受」。
    if (typeof e.stopPropagation === 'function') e.stopPropagation();
  }

  // ── 阶段 12：Diff 态局部微调 ─────────────────────────────────────────────

  function currentDraftText() {
    var st = LH_L1.getEditState(block.id);
    if (!st) return '';
    return st.draft != null ? st.draft : (st.result || '');
  }

  function stopDiffEvent(e) {
    if (!e) return;
    if (typeof e.stopPropagation === 'function') e.stopPropagation();
    if (typeof e.preventDefault === 'function') e.preventDefault();
  }

  /** 红字/绿字点击后原 DOM 节点可能被 Diff 重算替换掉；把焦点拉回块容器，Ctrl+Z 才有落点。 */
  function focusBlock() {
    try {
      if (typeof document === 'undefined' || !document) return;
      var el = document.getElementById('lh-blk-' + block.id);
      if (el && typeof el.focus === 'function') el.focus();
    } catch { /* noop */ }
  }

  function clickDiffRun(index, action, e) {
    // 双击会先后触发两次 click：第二次 detail=2 直接忽略，避免复活/删除被执行两遍。
    if (e && e.detail > 1) return;
    stopDiffEvent(e);
    if (whiteEdit || fullEditOpen) return; // 正在手工编辑时先完成当前编辑
    setHint(null);
    var res = LH_L1.applyDiffClick(block.id, index, action);
    if (!res.ok) setHint(res.message || '微调失败');
    else if (res.changed) focusBlock();
  }

  function onDiffKeyDown(index, action) {
    return function (e) {
      if (!e) return;
      if (e.key === 'Enter' || e.key === ' ') {
        stopDiffEvent(e);
        clickDiffRun(index, action, null);
      }
    };
  }

  function beginWhiteEdit(index, run) {
    if (whiteEdit || fullEditOpen) return;
    whiteFinishingRef.current = false;
    whiteRef.current = run.text;
    setWhiteText(run.text);
    setWhiteEdit({ index: index, original: run.text });
    setHint(null);
  }

  function onWhiteChange(e) {
    var value = e && e.target ? String(e.target.value) : '';
    whiteRef.current = value;
    setWhiteText(value);
    setHint(null);
  }

  function finishWhiteEdit(e) {
    if (!whiteEdit || whiteFinishingRef.current) return true;
    whiteFinishingRef.current = true;
    var target = whiteEdit;
    var nextText = String(whiteRef.current == null ? '' : whiteRef.current);
    // 失焦到另一个按钮时不要抢回焦点（否则点「接受」这类操作可能被打断）；
    // 失焦到 body（节点被 Diff 重算替换掉）才把焦点拉回块，保证 Ctrl+Z 有落点。
    var related = e && e.relatedTarget;
    var refocus = !related || String(related.tagName || '').toUpperCase() === 'BODY';
    setWhiteEdit(null);
    if (nextText === target.original) {
      if (refocus) focusBlock();
      return true;
    }
    var res = LH_L1.applyDiffEdit(block.id, target.index, 'replace-eq', nextText);
    if (!res.ok) {
      setHint(res.message || '片段修改失败');
      return false;
    }
    setHint(null);
    if (refocus) focusBlock();
    return true;
  }

  function onWhiteKeyDown(e) {
    if (!e) return;
    var mod = e.ctrlKey || e.metaKey;
    if (e.key === 'Escape') {
      stopDiffEvent(e);
      setWhiteEdit(null);
      setHint(null);
      focusBlock();
      return;
    }
    if (mod && e.key === 'Enter') {
      stopDiffEvent(e);
      finishWhiteEdit();
      return;
    }
    // Ctrl+Z 留给 textarea 原生撤销，不冒泡到根节点。
    if (typeof e.stopPropagation === 'function') e.stopPropagation();
  }

  function toggleFullEdit() {
    if (fullEditOpen) {
      finishFullEdit();
      setFullEditOpen(false);
      return;
    }
    if (whiteEdit) finishWhiteEdit();
    var text = currentDraftText();
    fullRef.current = text;
    setFullText(text);
    setFullEditOpen(true);
    setHint(null);
  }

  function onFullChange(e) {
    var value = e && e.target ? String(e.target.value) : '';
    fullRef.current = value;
    setFullText(value);
    setHint(null);
  }

  function finishFullEdit() {
    if (!fullEditOpen) return true;
    var nextText = String(fullRef.current == null ? '' : fullRef.current);
    var current = currentDraftText();
    if (nextText === current) return true;
    var res = LH_L1.setEditDraft(block.id, nextText);
    if (!res.ok) {
      setHint(res.message || '全文微调失败');
      return false;
    }
    setHint(null);
    return true;
  }

  function onFullKeyDown(e) {
    if (!e) return;
    var mod = e.ctrlKey || e.metaKey;
    if (e.key === 'Escape') {
      stopDiffEvent(e);
      finishFullEdit();
      setFullEditOpen(false);
      return;
    }
    if (mod && e.key === 'Enter') {
      stopDiffEvent(e);
      finishFullEdit();
      return;
    }
    if (typeof e.stopPropagation === 'function') e.stopPropagation();
  }

  function accept() {
    // 先提交在编辑中的片段/全文，再接受；acceptEdit 读的是 core 里的 draft，
    // 这样「点接受时焦点还在 textarea」也不会丢掉最后几个字。
    if (finishWhiteEdit() === false) return;
    if (finishFullEdit() === false) return;
    var res = LH_L1.acceptEdit(LH_L1.getState(), block.id);
    if (applySessionResult(res)) setHint(null);
    else setHint((res && res.message) || '接受失败');
  }

  function reject() {
    setWhiteEdit(null);
    setFullEditOpen(false);
    var res = LH_L1.rejectEdit(LH_L1.getState(), block.id);
    if (res && res.ok) setHint(null);
    else setHint((res && res.message) || '拒绝失败');
  }

  function undoOne() {
    var res = LH_L1.undoBlock(LH_L1.getState(), block.id);
    if (!applySessionResult(res)) setHint((res && res.message) || '没有可撤销的记录');
    else setHint(null);
  }

  /** 阶段 13/14：标题复制整节，正文段落只复制本段；两者都只写纯文本。 */
  function copyBlock() {
    var isHeading = block.type === 'heading';
    var text = isHeading
      ? LH_DOC.extractSectionText(LH_L1.getDoc(), block.id)
      : (block.text || '');
    lhCopyText(text).then(function (res) {
      var msg = res && res.ok
        ? '已复制到剪贴板'
        : '复制失败：' + ((res && res.reason) || '未知');
      if (typeof props.onToast === 'function') props.onToast(msg);
      else setHint(msg);
    });
  }

  var kids = [];

  // 撤销按钮独立于改写工具条：只要该块还有快照就常驻右上角，悬停与否都能点。
  // 编辑态先让位：光标正在块里时，右上角浮出的按钮最容易误点。
  if (!editing && undoCount > 0) {
    kids.push(h('button', {
      key: 'undo',
      type: 'button',
      style: DS.undoBtn,
      title: '撤销该块最近一次接受（还可撤销 ' + undoCount + ' 次）',
      onClick: undoOne,
    }, '撤销'));
  }

  if (!editing && showTools) {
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
    // 阶段 13：复制纯文本。放在改写操作旁边，但语义独立——不触发模型、不进入 diff。
    tools.push(h('button', {
      key: 'copy',
      type: 'button',
      style: DS.toolBtn,
      title: block.type === 'heading'
        ? '复制该标题及下方所有内容（纯文本）'
        : '复制这段纯文本（不带 HTML/CSS 样式）',
      'data-lh-copy-block': '1',
      onClick: copyBlock,
    }, '复制'));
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

  if (editing) {
    // 编辑态只渲染输入框：工具条/撤销按钮已收起，避免和光标抢点击。
    kids.push(blockEditor(block, draft, {
      onChange: onDraftChange,
      onKeyDown: onEditKeyDown,
      onBlur: finishDirectEdit,
      onFocus: function () { setFocused(true); },
    }));
  } else if (edit.state === LH_L1.EDIT_STATE.DIFF) {
    var sourceText = edit.source || block.text || '';
    var draftText = edit.draft != null ? edit.draft : edit.result;
    var runs = LH_DOC.diffRuns(sourceText, draftText);
    var diffStats = LH_DOC.diffStats(runs);
    var diffLocked = !!whiteEdit || fullEditOpen;
    kids.push(blockShell(block, runs.map(function (run, idx) {
      if (run.type === 'del') {
        return h('span', {
          key: 'd' + idx,
          style: Object.assign({}, DS.diffDelClick, diffLocked ? { pointerEvents: 'none', opacity: 0.55 } : null),
          title: diffLocked ? '先完成当前编辑' : '点击恢复这段被 AI 删除的文字',
          role: 'button',
          tabIndex: diffLocked ? -1 : 0,
          'aria-disabled': diffLocked ? 'true' : undefined,
          'data-lh-diff-del': String(idx),
          onClick: function (e) { clickDiffRun(idx, 'revive-del', e); },
          onDoubleClick: stopDiffEvent,
          onKeyDown: onDiffKeyDown(idx, 'revive-del'),
        }, run.text);
      }
      if (run.type === 'ins') {
        return h('span', {
          key: 'i' + idx,
          style: Object.assign({}, DS.diffInsClick, diffLocked ? { pointerEvents: 'none', opacity: 0.55 } : null),
          title: diffLocked ? '先完成当前编辑' : '点击删除这段 AI 新增的文字',
          role: 'button',
          tabIndex: diffLocked ? -1 : 0,
          'aria-disabled': diffLocked ? 'true' : undefined,
          'data-lh-diff-ins': String(idx),
          onClick: function (e) { clickDiffRun(idx, 'drop-ins', e); },
          onDoubleClick: stopDiffEvent,
          onKeyDown: onDiffKeyDown(idx, 'drop-ins'),
        }, run.text);
      }
      // eq：点一下就地把这一片段换成受控 textarea；输入过程不重算 Diff，提交后再算。
      if (whiteEdit && whiteEdit.index === idx) {
        return h('textarea', {
          key: 'e' + idx,
          style: DS.diffInlineEdit,
          value: whiteText,
          rows: Math.max(1, Math.min(6, String(whiteText).split('\n').length)),
          autoFocus: true,
          spellCheck: false,
          'data-lh-diff-eq-input': String(idx),
          'aria-label': '编辑这段未改动的文字',
          onChange: onWhiteChange,
          onKeyDown: onWhiteKeyDown,
          onBlur: finishWhiteEdit,
          ref: function (el) {
            try { if (el && typeof el.focus === 'function') el.focus(); } catch { /* noop */ }
          },
        });
      }
      return h('span', {
        key: 'e' + idx,
        style: Object.assign({}, DS.diffEqClick, diffLocked ? { pointerEvents: 'none', opacity: 0.55 } : null),
        title: diffLocked ? '先完成当前编辑' : '点击编辑这段未改动的文字（可直接补字）',
        role: 'button',
        tabIndex: diffLocked ? -1 : 0,
        'aria-disabled': diffLocked ? 'true' : undefined,
        'data-lh-diff-eq': String(idx),
        onClick: function (e) {
          if (diffLocked) return;
          if (e && e.detail > 1) return;
          stopDiffEvent(e);
          beginWhiteEdit(idx, run);
        },
        onDoubleClick: stopDiffEvent,
        onKeyDown: function (e) {
          if (!e) return;
          if (e.key === 'Enter' || e.key === ' ') {
            stopDiffEvent(e);
            beginWhiteEdit(idx, run);
          }
        },
      }, run.text);
    })));

    if (fullEditOpen) {
      kids.push(h('div', { key: 'full-edit', style: DS.fullEditBox, 'data-lh-full-edit-box': '1' },
        h('div', { style: DS.diffHint }, '微调最终文本：失焦或 Ctrl+Enter 应用；上方红绿对比会按最终文本重算'),
        h('textarea', {
          style: DS.fullEditArea,
          value: fullText,
          rows: 5,
          spellCheck: false,
          'data-lh-full-edit-input': '1',
          'aria-label': '微调最终文本',
          onChange: onFullChange,
          onKeyDown: onFullKeyDown,
          onBlur: finishFullEdit,
        })));
    }

    var barKids = [
      h('span', { key: 'meta', style: DS.diffMeta }, LH_L1.editOpLabel(edit.op) + ' · +' + diffStats.added + ' / −' + diffStats.removed + ' 字'),
    ];
    if (edit.manual) {
      barKids.push(h('button', {
        key: 'rediscard',
        type: 'button',
        style: DS.btnGhost,
        'data-lh-discard-manual': '1',
        title: '放弃当前手动微调，按同一操作重新请求 AI 改写',
        onClick: function () { begin(edit.op || 'rewrite'); },
      }, '重新改写（放弃微调）'));
    }
    barKids.push(h('button', {
      key: 'full',
      type: 'button',
      style: DS.btnGhost,
      'data-lh-full-edit': '1',
      onClick: toggleFullEdit,
    }, fullEditOpen ? '收起微调' : '微调全文'));
    barKids.push(h('button', {
      key: 'accept',
      type: 'button', style: DS.btnPrimary,
      onClick: accept,
    }, '接受'));
    barKids.push(h('button', {
      key: 'reject',
      type: 'button', style: DS.btnGhost,
      onClick: reject,
    }, '拒绝'));
    barKids.push(h('span', { key: 'hint', style: DS.diffHint }, '红字点回、绿字点删、白字点改；接受写回最终合成文本；撤销可回退（上限 20）'));
    kids.push(h('div', { key: 'bar', style: DS.diffBar }, barKids));
    if (hint) kids.push(h('div', { key: 'tip', style: DS.tip }, hint));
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
    'data-lh-editing': editing ? '1' : '0',
    className: 'lh-blk',
    style: Object.assign({}, DS.blk, focused ? DS.blkFocus : null),
    tabIndex: 0,
    role: 'group',
    title: editing
      ? '编辑中：Ctrl+Enter / Esc 退出'
      : (edit.state === LH_L1.EDIT_STATE.DIFF
        ? '对比中：点红字恢复、点绿字删除、点白字编辑'
        : '双击可直接编辑这段文字'),
    'aria-label': '可改写' + blockTypeLabel(block),
    onDoubleClick: function (e) {
      // 双击按钮（工具条 / 撤销）不该顺手进入编辑态：只认块正文上的双击。
      var t = e && e.target;
      if (t && typeof t.closest === 'function') {
        try {
          if (t.closest('button') || t.closest('[role="toolbar"]')) return;
        } catch { /* noop */ }
      }
      if (t && String(t.tagName || '').toUpperCase() === 'BUTTON') return;
      if (typeof e.preventDefault === 'function') e.preventDefault();
      beginDirectEdit();
    },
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
    LH_DOC: LH_DOC,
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
    lhIsSaveShortcut: lhIsSaveShortcut,
    lhIsTextEntryTarget: lhIsTextEntryTarget,
    lhCopyText: lhCopyText,
    blockEditor: blockEditor,
    LH_EDITABLE_TYPES: LH_EDITABLE_TYPES,
  };
}
