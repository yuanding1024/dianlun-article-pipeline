/* 40-doc-view.js — Level 2 的「只读预览」骨架（阶段 3 先打通 L1 → L2 的交接）
 *
 * 阶段 3 只做：分屏（大纲 | 正文）+ 块级渲染 + 返回对话 / 导出 / 清空。
 * 悬停改写按钮、diff、编辑与撤销属于阶段 4/5，这里**刻意不做半成品按钮**。
 */
var DS = {
  wrap: {
    display: 'flex',
    flexDirection: 'column',
    height: '100%',
    minHeight: 0,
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
  body: {
    flex: '1 1 auto',
    minHeight: 0,
    display: 'grid',
    gridTemplateColumns: 'minmax(180px, 250px) minmax(0, 1fr)',
  },
  outline: {
    borderRight: '0.5px solid ' + T('--dsw-alias-border-l1', '#e4e7ec'),
    background: T('--dsw-alias-bg-layer-2', '#f7fafc'),
    padding: '10px 8px',
    overflow: 'auto',
    minWidth: 0,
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
    fontSize: '12px',
    lineHeight: 1.5,
    padding: '3px 6px',
    borderRadius: '5px',
    cursor: 'pointer',
    color: T('--dsw-alias-label-primary', '#1a202c'),
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  content: {
    overflow: 'auto',
    minWidth: 0,
    padding: '8px 24px 80px',
  },
  article: {
    maxWidth: '780px',
    margin: '0 auto',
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

function LHMainView(props) {
  var pair = react.useState(0);
  react.useEffect(function () {
    return LH_L1.subscribe(function () {
      pair[1](function (n) { return n + 1; });
    });
  }, []);
  var doc = LH_L1.getDoc();
  if (!doc) {
    // 没有初稿时保留原运行面板（旧功能不被 v20 抢走）。
    return h(Panel, Object.assign({}, props, { ctx: props.ctx }));
  }
  return h(LHDocView, { doc: doc });
}

function LHDocView(props) {
  var doc = props.doc;
  var stats = LH_DOC.docStats(doc);
  var scenario = LH_L1.scenarioByCode(doc.meta && doc.meta.scenario);

  function goto(blockId) {
    try {
      var el = document.getElementById('lh-blk-' + blockId);
      if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch { /* noop */ }
  }

  function back() {
    LH_L1.closePanel();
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

  var actions = [];
  if (LH_L1.hasLayout()) {
    actions.push(h('button', { style: DS.btn, onClick: back, key: 'back' }, '返回对话'));
  }
  actions.push(h('button', { style: DS.btn, onClick: exportMarkdown, key: 'export' }, '导出 Markdown'));
  actions.push(h('button', { style: DS.btnDanger, onClick: clearDoc, key: 'clear' }, '清空'));

  // 正文里跳过 H1（标题已经在头部显示一次）
  var blocks = [];
  var skippedH1 = false;
  for (var i = 0; i < doc.blocks.length; i++) {
    var b = doc.blocks[i];
    if (!skippedH1 && b.type === 'heading' && b.level === 1) { skippedH1 = true; continue; }
    blocks.push(b);
  }

  var outlineNodes = doc.outline || [];
  if (outlineNodes.length === 1 && outlineNodes[0].level === 1) outlineNodes = outlineNodes[0].children || [];

  return h('div', { style: DS.wrap },
    h('div', { style: DS.head },
      h('div', { style: DS.headMain },
        h('h1', { style: DS.title, title: doc.title || '' }, doc.title || '未命名初稿'),
        h('div', { style: DS.meta },
          h('span', { style: DS.badge }, scenario ? scenario.label : '初稿'),
          h('span', { style: DS.badge }, stats.cjk + ' 字'),
          h('span', { style: DS.badge }, '只读预览'))),
      h('div', { style: DS.actions }, actions)),
    h('div', { style: DS.body },
      h('aside', { style: DS.outline },
        h('div', { style: DS.outlineTitle }, '大纲'),
        outlineNodes.length
          ? renderOutline(outlineNodes, goto, 0)
          : h('div', { style: DS.outlineEmpty }, '还没有标题')),
      h('div', { style: DS.content },
        h('article', { style: DS.article },
          blocks.length ? blocks.map(renderBlock) : h('div', { style: DS.empty }, '正文为空')))));
}

function renderOutline(nodes, goto, depth) {
  return nodes.map(function (node) {
    return h('div', { key: node.id },
      h('div', {
        style: Object.assign({}, DS.oItem, { paddingLeft: (6 + depth * 12) + 'px' }),
        title: node.title,
        onClick: function () { goto(node.blockId); },
      }, node.title),
      node.children && node.children.length ? renderOutline(node.children, goto, depth + 1) : null);
  });
}

function renderBlock(block) {
  var common = { key: block.id, id: 'lh-blk-' + block.id, 'data-block-id': block.id };
  if (block.type === 'heading') {
    var level = Math.min(6, Math.max(1, block.level));
    var tag = 'h' + level;
    var style = level === 1 ? DS.h1 : level === 2 ? DS.h2 : level === 3 ? DS.h3 : DS.h4;
    return h(tag, Object.assign({}, common, { style: style }), block.text);
  }
  if (block.type === 'list') {
    return h('div', Object.assign({}, common, { style: DS.li }),
      h('span', { style: DS.liMark }, block.marker || (block.ordered ? '1.' : '•')),
      h('span', null, block.text));
  }
  if (block.type === 'quote') {
    return h('blockquote', Object.assign({}, common, { style: DS.quote }), block.text);
  }
  if (block.type === 'code' || block.type === 'table' || block.type === 'raw') {
    return h('pre', Object.assign({}, common, { style: DS.pre }), block.text);
  }
  if (block.type === 'hr') {
    return h('hr', Object.assign({}, common, { style: DS.hr }));
  }
  return h('p', Object.assign({}, common, { style: DS.p }), block.text);
}

// 冒烟测试与后续阶段从这里取句柄；不改变任何 UI 行为。
if (typeof exports !== 'undefined' && exports) {
  exports.__v20 = {
    LH_L1: LH_L1,
    LHConsole: LHConsole,
    LHMainView: LHMainView,
    LHDocView: LHDocView,
  };
}
