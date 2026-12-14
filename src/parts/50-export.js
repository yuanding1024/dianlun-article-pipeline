/* 论衡 v20 · 阶段 7：多格式导出（doc / pdf / md / txt）
 *
 * 为什么单独一份 part：
 *   - L2 顶部「导出」下拉需要四种输出，全是「Block 文档 → 字符串」的纯映射；
 *     塞进 React 组件会被 JSX 淹没，也没法在 Node 里单测；
 *   - Word 的 .doc 其实是「带 Office 命名空间的 HTML」，PDF 走 window.print()，
 *     两者都不该引第三方库——插件离线可用、零依赖是硬约束。
 *
 * 硬约束（契约 §2）：
 *   - 顶层不碰 window / document / Blob / URL，Node 里 require 这个文件必须不炸；
 *   - 所有 DOM / Blob 调用都在函数内按 env 注入或 typeof 守卫，缺环境返回 {ok:false, reason}；
 *   - 只用 var 与函数声明，构建时被原样拼进 lib/client.js 的 factory 作用域。
 */
var LH_EXPORT = (function () {
  'use strict';

  var VERSION = '20.1.0';
  var STYLE_ID = 'lh-v20-style';
  var PRINT_ROOT_ID = 'lh-print-root';
  // Word 只认 BOM 判 UTF-8：没有它，中文 .doc 在部分 Office 版本里会变乱码。
  var DOC_BOM = '\uFEFF';

  // 顺序即 UI 顺序（契约 §2 冻结），UI 直接 map，不再自己排。
  var FORMATS = [
    { code: 'doc', label: 'Word (.doc)', ext: 'doc', mime: 'application/msword;charset=utf-8' },
    { code: 'pdf', label: 'PDF (.pdf)', ext: 'pdf', mime: null },
    { code: 'md', label: 'Markdown (.md)', ext: 'md', mime: 'text/markdown;charset=utf-8' },
    { code: 'txt', label: 'TXT (.txt)', ext: 'txt', mime: 'text/plain;charset=utf-8' },
  ];

  // ── 样式字符串 ──────────────────────────────────────────────────────────────
  // BASE_CSS 只做两件事：滚动条打磨 + 把常驻的打印根藏起来。
  // 为什么必须藏：打印根建好后一直挂在 body 上（下一次导出 PDF 要复用），
  // 不藏的话屏幕上也渲染一份，L2 会看到两份正文。
  var BASE_CSS = [
    '.lh-outline-scroll, .lh-history-box, .lh-content { scrollbar-width: thin; scrollbar-color: #cbd5e0 transparent; scrollbar-gutter: stable; }',
    '.lh-outline-scroll::-webkit-scrollbar, .lh-history-box::-webkit-scrollbar, .lh-content::-webkit-scrollbar { width:8px; height:8px; }',
    '.lh-outline-scroll::-webkit-scrollbar-thumb, .lh-history-box::-webkit-scrollbar-thumb, .lh-content::-webkit-scrollbar-thumb { background:#cbd5e0; border-radius:999px; border:2px solid transparent; background-clip:content-box; }',
    '.lh-outline-scroll::-webkit-scrollbar-thumb:hover, .lh-history-box::-webkit-scrollbar-thumb:hover, .lh-content::-webkit-scrollbar-thumb:hover { background:#a0aec0; background-clip:content-box; }',
    '.lh-outline-scroll::-webkit-scrollbar-track, .lh-history-box::-webkit-scrollbar-track, .lh-content::-webkit-scrollbar-track { background:transparent; }',
    '#lh-print-root { display:none; }',
  ].join('\n');

  // 打印样式全部关在 @media print 里：屏幕上这份 CSS 一条都不生效（除 BASE_CSS 的隐藏）。
  var PRINT_CSS = [
    '@media print {',
    '  @page { size: A4; margin: 2.54cm 3.18cm; }',
    '  body.lh-printing > * { display: none !important; }',
    '  body.lh-printing > #lh-print-root { display: block !important; }',
    '  #lh-print-root { font-family:"宋体",SimSun,serif; font-size:12pt; line-height:1.75; color:#000; }',
    '  #lh-print-root h1, #lh-print-root h2, #lh-print-root h3, #lh-print-root h4, #lh-print-root h5, #lh-print-root h6 { font-family:"黑体",SimHei,sans-serif; text-indent:0; }',
    '  #lh-print-root h1 { font-size:18pt; text-align:center; }',
    '  #lh-print-root p { text-indent:2em; margin:0 0 6pt; }',
    '  #lh-print-root .lh-li, #lh-print-root .lh-quote, #lh-print-root .lh-raw { text-indent:0; }',
    '  #lh-print-root .lh-quote { border-left:3pt solid #999; padding-left:8pt; color:#333; }',
    '  #lh-print-root table { border-collapse:collapse; width:100%; }',
    '  #lh-print-root th, #lh-print-root td { border:0.75pt solid #000; padding:3pt 5pt; }',
    '  #lh-print-root th { background:#f2f2f2; }',
    '  #lh-print-root pre { font-family:Consolas,"Courier New",monospace; font-size:10.5pt; white-space:pre-wrap; border:0.5pt solid #999; padding:6pt; }',
    '  #lh-print-root hr { border:none; border-top:0.5pt solid #999; margin:12pt 0; }',
    '}',
  ].join('\n');

  // Word 用内联 <style>：.doc 是「HTML 伪装成 Word」，Word 不认外部样式表，也不该联网。
  var WORD_CSS = [
    '@page { size: A4; margin: 2.54cm 3.18cm; }',
    'body { font-family:"宋体",SimSun,serif; font-size:12pt; line-height:1.75; color:#000; margin:0; }',
    'p{text-indent:2em; margin:0 0 6pt;}',
    'h1{font-family:"黑体",SimHei,sans-serif; font-size:18pt; text-align:center; text-indent:0; margin:0 0 14pt; line-height:1.4;}',
    'h2, h3, h4, h5, h6 { font-family:"黑体",SimHei,sans-serif; text-indent:0; margin:12pt 0 6pt; line-height:1.4; }',
    'h2 { font-size:15pt; } h3 { font-size:13.5pt; } h4, h5, h6 { font-size:12pt; }',
    'table { border-collapse:collapse; width:100%; margin:6pt 0; }',
    'th, td { border:0.5pt solid #000; padding:3pt 5pt; font-size:10.5pt; text-indent:0; vertical-align:top; }',
    'th { background:#f2f2f2; font-family:"黑体",SimHei,sans-serif; }',
    'pre { font-family:Consolas,"Courier New",monospace; font-size:10.5pt; line-height:1.4; text-indent:0; border:0.5pt solid #999; padding:6pt; white-space:pre-wrap; }',
    '.lh-li{text-indent:0;}',
    '.lh-quote{text-indent:0; border-left:2pt solid #999; padding-left:8pt; color:#333;}',
    '.lh-raw{text-indent:0; color:#555; font-size:10.5pt;}',
    'hr { border:none; border-top:0.5pt solid #999; margin:12pt 0; }',
    'img { max-width:100%; }',
  ].join('\n');

  // ── 环境取值 ────────────────────────────────────────────────────────────────
  // 契约 §2.1：env 优先、缺省回落全局；顶层绝不直接摸这些名字（Node 里会 ReferenceError）。

  function documentOf(env) {
    return (env && env.document) || (typeof document !== 'undefined' ? document : null);
  }

  function windowOf(env) {
    return (env && env.window) || (typeof window !== 'undefined' ? window : null);
  }

  function urlOf(env) {
    return (env && env.URL) || (typeof URL !== 'undefined' ? URL : null);
  }

  function blobOf(env) {
    return (env && env.Blob) || (typeof Blob !== 'undefined' ? Blob : null);
  }

  function setTimeoutOf(env) {
    if (env && typeof env.setTimeout === 'function') return env.setTimeout;
    return typeof setTimeout !== 'undefined' ? setTimeout : null;
  }

  // ── 基础文本工具 ────────────────────────────────────────────────────────────

  function normalizeNewlines(s) {
    return String(s == null ? '' : s).replace(/\r\n?/g, '\n');
  }

  function formatByCode(code) {
    var key = String(code == null ? '' : code).trim().toLowerCase();
    if (!key) return null;
    for (var i = 0; i < FORMATS.length; i++) {
      if (FORMATS[i].code === key) return FORMATS[i];
    }
    return null;
  }

  /** 导出文件名/Word 标题的「文档名」：doc.title → 首个 H1 → 论衡初稿。 */
  function docTitleOf(doc) {
    if (!doc) return '论衡初稿';
    var title = String(doc.title == null ? '' : doc.title).trim();
    if (title) return title;
    var blocks = doc.blocks || [];
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      if (b && b.type === 'heading' && Number(b.level) === 1) {
        var t = String(b.text == null ? '' : b.text).trim();
        if (t) return t;
      }
    }
    return '论衡初稿';
  }

  /**
   * 文件名：非法字符与控制符换 _，空白压缩，按码点截断 80。
   * 为什么按码点：Windows 资源管理器按 UTF-16 数名字，emoji 会被算成 2——
   * 但产品口径是「80 个字」，用户看到几个字就该按几个字算。
   */
  function filenameFor(doc, ext) {
    var title = docTitleOf(doc);
    var name = String(title == null ? '' : title);
    name = name
      .replace(/[\\/:*?"<>|]/g, '_')
      .replace(/[\u0000-\u001f\u007f]/g, '_')
      .replace(/\s+/g, ' ')
      .trim();
    var cps = Array.from(name);
    if (cps.length > 80) name = cps.slice(0, 80).join('');
    if (!name) name = '论衡初稿';
    var safeExt = String(ext == null ? '' : ext).toLowerCase().replace(/^\.+/, '').replace(/[^a-z0-9]/g, '');
    if (!safeExt) safeExt = 'txt';
    return name + '.' + safeExt;
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * 链接 scheme 白名单（开源前安全审查 F-1 修复）。
   *
   * 病灶：`[标签](URL)` 的 URL 此前**原样**拼进 `<a href="…">`。文本已经转义，
   * 所以属性截断（`"` 注入）本来就不可能；但**scheme**没人管：
   * `[点我](javascript:alert%281%29)` 会生成一个点了就执行的链接——导出的
   * `.doc` / `.html` 是拿浏览器打开的，这等于把文档当 XSS 载荷分发。
   * `data:text/html` / `vbscript:` 同理。
   *
   * 判据：有 scheme 的只放行 http / https / mailto；没有 scheme 的是相对路径或锚点，放行。
   * 不安全 scheme 一律**退化成纯文本**（保留可见文字，不生成链接）——不静默删词，
   * 也不换成 `#`（换 `#` 会让读者以为点了没反应，反而更难发现）。
   */
  function safeHref(raw) {
    var url = String(raw == null ? '' : raw).trim();
    if (!url) return null;
    if (/^[a-z][a-z0-9+.-]*:/i.test(url)) {
      return /^(https?|mailto):/i.test(url) ? url : null;
    }
    return url;
  }

  /**
   * 行内标记：先 escapeHtml 再加标记（顺序不能反）。
   * 为什么先用占位符把 code / link 摘出来：后续的粗体/斜体规则若直接扫已经生成的
   * <code>/<a href>，会把代码内容与 URL 里的 * 或 _ 当成斜体标记（例如 `a*b*c`
   * 会变成 a<i>b</i>c）。占位符让「已处理片段」不再被二次扫描，符合契约
   * 「不做嵌套解析」的本意；最终输出仍是四种标记。
   */
  function inlineHtml(text) {
    var source = escapeHtml(text);
    var tokens = [];

    function keep(html) {
      var key = '\u0000' + tokens.length + '\u0000';
      tokens.push(html);
      return key;
    }

    var out = source
      .replace(/`([^`\n]+)`/g, function (m, code) {
        return keep('<code>' + code + '</code>');
      })
      .replace(/\[([^\]\n]*)\]\(([^()\s]+)\)/g, function (m, label, url) {
        // 不安全 scheme → 只留文字，不生成 <a>（见 safeHref 注释）。
        var href = safeHref(url);
        if (!href) return label;
        return keep('<a href="' + href + '" rel="noopener noreferrer">' + label + '</a>');
      })
      .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
      .replace(/__([^_\n]+)__/g, '<b>$1</b>')
      .replace(/\*([^*\n]+)\*/g, '<i>$1</i>')
      .replace(/_([^_\n]+)_/g, '<i>$1</i>');

    for (var i = 0; i < tokens.length; i++) {
      out = out.split('\u0000' + i + '\u0000').join(tokens[i]);
    }
    return out;
  }

  /** 多行文本由调用方把 \n 换成 <br>（inlineHtml 自身只管行内标记）。 */
  function inlineMultiline(text) {
    return inlineHtml(text).replace(/\n/g, '<br>');
  }

  // ── 纯文本（TXT） ───────────────────────────────────────────────────────────

  /**
   * 代码块正文：剥掉首尾围栏行。
   * 为什么不直接用 b.text：Block 模型的 code 块的 text 含围栏行（见 10-doc-model.js），
   * 导出 TXT 时把 ``` 带出去是噪音。
   */
  function codeTextOf(b) {
    var raw = b && b.raw != null ? String(b.raw) : '';
    if (!raw) return b && b.text != null ? String(b.text) : '';
    var lines = normalizeNewlines(raw).split('\n');
    var startFence = false;
    if (lines.length >= 2 && /^\s*(`{3,}|~{3,})/.test(lines[0])) {
      lines.shift();
      startFence = true;
    }
    if (startFence && lines.length >= 1 && /^\s*(`{3,}|~{3,})\s*$/.test(lines[lines.length - 1])) {
      lines.pop();
    }
    return lines.join('\n');
  }

  function listIndent(b) {
    var n = Math.round(Number(b && b.indent));
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  /** 列表标记：有序用原文 marker（缺省 1.），无序固定圆点（TXT/HTML 同口径）。 */
  function listMarker(b) {
    if (b && b.ordered) {
      var marker = String(b.marker == null ? '' : b.marker).trim();
      return marker || '1.';
    }
    return '\u2022';
  }

  function blockPlainText(b) {
    if (!b) return '';
    switch (b.type) {
      case 'heading':
      case 'paragraph':
      case 'quote':
        return String(b.text == null ? '' : b.text);
      case 'list':
        return new Array(listIndent(b) + 1).join(' ') + listMarker(b) + ' ' + String(b.text == null ? '' : b.text);
      case 'code':
        return codeTextOf(b);
      case 'table':
        return String(b.raw != null ? b.raw : (b.text == null ? '' : b.text));
      case 'hr':
        return '\u2500'.repeat(8);
      case 'raw':
        return String(b.raw != null ? b.raw : (b.text == null ? '' : b.text));
      default:
        return String(b.text == null ? '' : b.text);
    }
  }

  /**
   * TXT 口径（契约 §2.2）：块间空一行，但连续 list 之间只换一行——
   * 空行会把一个列表拆成两个列表，粘回 Markdown 时语义就变了。
   */
  function toText(doc) {
    var blocks = (doc && doc.blocks) || [];
    var out = '';
    for (var i = 0; i < blocks.length; i++) {
      if (i > 0) {
        var prev = blocks[i - 1] || {};
        var cur = blocks[i] || {};
        out += prev.type === 'list' && cur.type === 'list' ? '\n' : '\n\n';
      }
      out += blockPlainText(blocks[i]);
    }
    return out;
  }

  /**
   * Markdown 不另写一套拼接：直接借 Block 模型的 serializeDoc，保证
   * 「编辑器里看到的」和「导出拿到的」是同一份口径（契约 §2.1）。
   */
  function toMarkdown(doc) {
    if (typeof LH_DOC !== 'undefined' && LH_DOC && typeof LH_DOC.serializeDoc === 'function') {
      return LH_DOC.serializeDoc(doc) || '';
    }
    return '';
  }

  // ── HTML 正文片段 ───────────────────────────────────────────────────────────

  function headingLevel(b) {
    var n = Math.round(Number(b && b.level));
    if (!(n >= 1)) n = 1;
    if (n > 6) n = 6;
    return n;
  }

  function tableRawOf(b) {
    return String(b && b.raw != null ? b.raw : (b && b.text != null ? b.text : ''));
  }

  /** 与 10-doc-model.js 的判据同口径：只含 | : - 和空白、且至少两个短横。 */
  function isTableSeparator(line) {
    return /^\s*\|?[\s:|-]*-{2,}[\s:|-]*\|?\s*$/.test(line) && /-{2,}/.test(line);
  }

  function parseTableRows(raw) {
    var lines = normalizeNewlines(raw).split('\n');
    var rows = [];
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (!line || !line.trim()) continue;
      if (line.indexOf('|') < 0) continue;
      if (isTableSeparator(line)) continue;
      var cells = line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|');
      for (var j = 0; j < cells.length; j++) cells[j] = cells[j].trim();
      rows.push(cells);
    }
    return rows;
  }

  function tableHtml(b) {
    var raw = tableRawOf(b);
    var rows = parseTableRows(raw);
    // 解析不出任何一行（比如整段其实没竖线）就退回代码块：宁可难看，也别吞内容。
    if (!rows.length) return '<pre>' + escapeHtml(raw) + '</pre>';
    var html = '<table>';
    for (var i = 0; i < rows.length; i++) {
      var tag = i === 0 ? 'th' : 'td';
      html += '<tr>';
      for (var j = 0; j < rows[i].length; j++) {
        html += '<' + tag + '>' + inlineMultiline(rows[i][j]) + '</' + tag + '>';
      }
      html += '</tr>';
    }
    return html + '</table>';
  }

  /** Block 数组 → 正文片段（无 <html>/<head>，打印根与 Word body 共用）。 */
  function toBodyHtml(doc) {
    var blocks = (doc && doc.blocks) || [];
    var out = [];
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i] || {};
      switch (b.type) {
        case 'heading': {
          var lv = headingLevel(b);
          out.push('<h' + lv + '>' + inlineHtml(b.text) + '</h' + lv + '>');
          break;
        }
        case 'paragraph':
          out.push('<p>' + inlineMultiline(b.text) + '</p>');
          break;
        case 'list':
          out.push(
            '<p class="lh-li" style="margin-left:' + listIndent(b) + 'pt">'
              + escapeHtml(listMarker(b)) + ' ' + inlineMultiline(b.text)
              + '</p>'
          );
          break;
        case 'quote':
          out.push('<p class="lh-quote">' + inlineMultiline(b.text) + '</p>');
          break;
        case 'code':
          out.push('<pre>' + escapeHtml(codeTextOf(b)) + '</pre>');
          break;
        case 'table':
          out.push(tableHtml(b));
          break;
        case 'hr':
          out.push('<hr>');
          break;
        case 'raw':
          out.push('<p class="lh-raw">' + inlineMultiline(b.raw != null ? b.raw : b.text) + '</p>');
          break;
        default:
          out.push('<p>' + inlineMultiline(b.text) + '</p>');
          break;
      }
    }
    return out.join('\n');
  }

  /**
   * 完整 Word 文档。.doc 的真身就是这段 HTML：
   * 三个 Office 命名空间 + ProgId + 条件注释让 Word 以「打印视图」打开并保住分页样式。
   * 全部字符串拼接、无外部资源（不引 CSS/字体/图片），离线打开也长一样。
   */
  function toWordHtml(doc) {
    var title = escapeHtml(docTitleOf(doc));
    var body = toBodyHtml(doc);
    return [
      '<!DOCTYPE html>',
      '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">',
      '<head>',
      '<meta charset="utf-8">',
      '<meta name="ProgId" content="Word.Document">',
      '<meta name="Generator" content="论衡 v' + VERSION + '">',
      '<title>' + title + '</title>',
      '<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom><w:DoNotOptimizeForBrowser/></w:WordDocument></xml><![endif]-->',
      '<style>',
      WORD_CSS,
      '</style>',
      '</head>',
      '<body>',
      body,
      '</body>',
      '</html>',
    ].join('\n');
  }

  // ── 样式注入 ────────────────────────────────────────────────────────────────

  /**
   * 幂等注入页面样式：先查 #lh-v20-style，存在就什么都不做。
   * 为什么必须幂等：L2 每次挂载都会调一次，重复插 <style> 会让滚动条规则翻倍增长。
   */
  function ensureStyle(env) {
    try {
      var doc = documentOf(env);
      if (!doc || typeof doc.createElement !== 'function') return { ok: false, reason: 'no-dom' };
      if (typeof doc.getElementById === 'function' && doc.getElementById(STYLE_ID)) {
        return { ok: true, injected: false, id: STYLE_ID };
      }
      var head = doc.head;
      if (!head && typeof doc.getElementsByTagName === 'function') {
        head = doc.getElementsByTagName('head')[0];
      }
      if (!head || typeof head.appendChild !== 'function') return { ok: false, reason: 'no-dom' };

      var style = doc.createElement('style');
      style.id = STYLE_ID;
      style.textContent = BASE_CSS + '\n' + PRINT_CSS;
      head.appendChild(style);
      return { ok: true, injected: true, id: STYLE_ID };
    } catch (e) {
      return { ok: false, reason: 'no-dom' };
    }
  }

  // ── 下载 ────────────────────────────────────────────────────────────────────

  /**
   * 触发浏览器下载。为什么用 Blob + <a download> 而不是 data: URI：
   * data: URI 没有文件名、大文本会被浏览器截断，Windows 上还常被当图片打开。
   */
  function downloadText(text, filename, mime, env) {
    try {
      var doc = documentOf(env);
      var URLImpl = urlOf(env);
      var BlobImpl = blobOf(env);
      if (!doc || !URLImpl || typeof URLImpl.createObjectURL !== 'function' || !BlobImpl) {
        return { ok: false, reason: 'no-dom' };
      }
      var body = doc.body;
      if (!body || typeof body.appendChild !== 'function' || typeof doc.createElement !== 'function') {
        return { ok: false, reason: 'no-dom' };
      }

      var payload = String(text == null ? '' : text);
      var type = mime || 'text/plain;charset=utf-8';
      var blob = new BlobImpl([payload], { type: type });
      var url = URLImpl.createObjectURL(blob);

      var a = doc.createElement('a');
      if (!a) return { ok: false, reason: 'no-dom' };
      a.href = url;
      a.download = String(filename == null ? '' : filename) || 'lunheng.txt';

      // 先挂进文档再 click：Firefox 对游离节点的 click() 不触发下载。
      body.appendChild(a);
      if (typeof a.click === 'function') a.click();

      // 立刻摘下节点，避免下载按钮在 DOM 里越堆越多。
      if (a.parentNode && typeof a.parentNode.removeChild === 'function') a.parentNode.removeChild(a);
      else if (typeof a.remove === 'function') a.remove();

      // 1 秒后再 revoke：马上 revoke 会让部分浏览器的下载拿到空 blob。
      var revoke = function () {
        try { URLImpl.revokeObjectURL(url); } catch (e) { /* 已释放就忽略 */ }
      };
      var timer = setTimeoutOf(env);
      if (timer) timer(revoke, 1000);
      else revoke();

      return { ok: true, filename: a.download, bytes: payload.length };
    } catch (e) {
      return { ok: false, reason: (e && e.message) || 'no-dom' };
    }
  }

  // ── 打印（PDF） ─────────────────────────────────────────────────────────────

  function addClass(el, name) {
    if (!el) return;
    if (el.classList && typeof el.classList.add === 'function') {
      el.classList.add(name);
      return;
    }
    var cls = String(el.className || '');
    if ((' ' + cls + ' ').indexOf(' ' + name + ' ') < 0) el.className = cls ? cls + ' ' + name : name;
  }

  function removeClass(el, name) {
    if (!el) return;
    if (el.classList && typeof el.classList.remove === 'function') {
      el.classList.remove(name);
      return;
    }
    var cls = (' ' + String(el.className || '') + ' ').replace(' ' + name + ' ', ' ');
    el.className = cls.replace(/^\s+|\s+$/g, '');
  }

  /**
   * 打印当前文档：复用/新建 #lh-print-root → 填正文 → body 加 lh-printing →
   * window.print()。打印根不删（下次导出 PDF 还要复用），只清 class。
   * 清理函数必须幂等：afterprint 与 1.5s 兜底定时器都会调，谁先到都行。
   */
  function openPrint(doc, env) {
    var docObj = documentOf(env);
    var win = windowOf(env);
    if (!docObj || !win || typeof win.print !== 'function') return { ok: false, reason: 'no-print' };

    try {
      var body = docObj.body;
      if (!body || typeof body.appendChild !== 'function') return { ok: false, reason: 'no-print' };

      ensureStyle(env);

      var root = typeof docObj.getElementById === 'function' ? docObj.getElementById(PRINT_ROOT_ID) : null;
      if (!root) {
        root = docObj.createElement('div');
        root.id = PRINT_ROOT_ID;
        body.appendChild(root);
      }
      root.innerHTML = toBodyHtml(doc);

      addClass(body, 'lh-printing');

      var cleaned = false;
      var cleanup = function () {
        if (cleaned) return;
        cleaned = true;
        removeClass(body, 'lh-printing');
        try {
          if (typeof win.removeEventListener === 'function') win.removeEventListener('afterprint', cleanup);
        } catch (e) { /* 移除监听失败不影响清理 */ }
      };

      // afterprint 在少数环境不触发（如某些内嵌对话框），所以同时挂定时器兜底。
      if (typeof win.addEventListener === 'function') {
        try { win.addEventListener('afterprint', cleanup); } catch (e) { /* 用定时器兜底 */ }
      }
      var timer = setTimeoutOf(env);
      if (timer) {
        try { timer(cleanup, 1500); } catch (e) { /* 兜底失败也别影响打印 */ }
      }

      try {
        win.print();
      } catch (e) {
        // 打印被拦（如无用户手势）时把 class 清掉，别让页面一直处于「只剩打印根」的状态。
        cleanup();
        return { ok: false, reason: 'print-failed' };
      }
      return { ok: true, printed: true };
    } catch (e) {
      return { ok: false, reason: (e && e.message) || 'print-failed' };
    }
  }

  // ── 统一出口 ────────────────────────────────────────────────────────────────

  /**
   * UI 只调这一个函数。所有异常在这里兜住（契约 §2.9）：
   * 导出失败该显示内联提示，不该把异常甩给 React 造成白屏。
   */
  function exportDoc(doc, code, env) {
    try {
      if (!doc || !Array.isArray(doc.blocks) || doc.blocks.length === 0) {
        return { ok: false, reason: 'no-doc' };
      }
      var spec = formatByCode(code);
      if (!spec) return { ok: false, reason: 'unknown-format' };

      if (spec.code === 'pdf') {
        var printed = openPrint(doc, env);
        printed.format = 'pdf';
        return printed;
      }

      var filename = filenameFor(doc, spec.ext);
      var text;
      if (spec.code === 'doc') text = DOC_BOM + toWordHtml(doc);
      else if (spec.code === 'md') text = toMarkdown(doc);
      else text = toText(doc);

      var sent = downloadText(text, filename, spec.mime, env);
      if (!sent.ok) return { ok: false, format: spec.code, reason: sent.reason || 'no-dom' };
      return { ok: true, format: spec.code, filename: sent.filename };
    } catch (e) {
      return { ok: false, reason: (e && e.message) || 'export-failed' };
    }
  }

  return {
    VERSION: VERSION,
    STYLE_ID: STYLE_ID,
    PRINT_ROOT_ID: PRINT_ROOT_ID,
    DOC_BOM: DOC_BOM,
    FORMATS: FORMATS,
    BASE_CSS: BASE_CSS,
    PRINT_CSS: PRINT_CSS,
    WORD_CSS: WORD_CSS,
    formatByCode: formatByCode,
    docTitleOf: docTitleOf,
    filenameFor: filenameFor,
    escapeHtml: escapeHtml,
    safeHref: safeHref,
    inlineHtml: inlineHtml,
    toMarkdown: toMarkdown,
    toText: toText,
    toBodyHtml: toBodyHtml,
    toWordHtml: toWordHtml,
    ensureStyle: ensureStyle,
    downloadText: downloadText,
    openPrint: openPrint,
    exportDoc: exportDoc,
  };
})();

// part 40 先于 part 50 求值，所以在 40 里拿不到 LH_EXPORT；由本文件自己补进 __v20。
// 守卫 exports 是为了让这份源码在 Node 单测（new Function）里也能安全加载。
if (typeof exports !== 'undefined' && exports && exports.__v20) exports.__v20.LH_EXPORT = LH_EXPORT;
