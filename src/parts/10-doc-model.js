/* 论衡 v20 · 文档模型（纯函数）
 *
 * 契约：
 *   - 不碰 DOM、不依赖 React、不依赖任何第三方库；
 *   - 构建时被 build/build-client.mjs 原样拼进 lib/client.js 的 factory 作用域；
 *   - 单测用 new Function(source + 'return LH_DOC;')() 加载——测的就是将来随包发出去的那段代码，
 *     不存在「测试跑 A、发布跑 B」的漂移。
 *
 * 为什么是块（Block）而不是一段大 Markdown：
 *   Level 2 的手术台要「只改这一段」。段落必须先是独立对象，才谈得上悬停/改写/diff/撤销。
 *   所以这里先把 Markdown 解析成块数组，并给每块一个稳定 id。
 */
var LH_DOC = (function () {
  'use strict';

  var SCHEMA = 1;
  var HISTORY_LIMIT = 20;
  var BLOCK_TYPES = ['heading', 'paragraph', 'list', 'quote', 'code', 'table', 'hr', 'raw'];

  // ── 基础工具 ────────────────────────────────────────────────────────────────

  function normalizeNewlines(s) {
    return String(s == null ? '' : s).replace(/\r\n?/g, '\n');
  }

  function isBlank(line) {
    return /^\s*$/.test(line);
  }

  function trimTrailingBlankLines(text) {
    return text.replace(/\n+$/, '');
  }

  function findBlockIndex(doc, blockId) {
    var blocks = (doc && doc.blocks) || [];
    for (var i = 0; i < blocks.length; i++) {
      if (blocks[i] && blocks[i].id === blockId) return i;
    }
    return -1;
  }

  function findBlock(doc, blockId) {
    var i = findBlockIndex(doc, blockId);
    return i < 0 ? null : doc.blocks[i];
  }

  // ── 解析：Markdown → 块数组 ─────────────────────────────────────────────────
  // 只解析「可编辑单元」这一层；行内的粗体/链接/引用标记原样留在 text 里，
  // 由渲染层决定怎么显示——模型不做行内 AST，避免把简单问题复杂化。

  function fenceStart(line) {
    var m = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
    if (!m) return null;
    return { ch: m[1].charAt(0), len: m[1].length, info: String(m[2] || '').trim() };
  }

  function isFenceClose(line, ch, len) {
    var t = String(line).trim();
    if (t.length < len) return false;
    for (var i = 0; i < t.length; i++) {
      if (t.charAt(i) !== ch) return false;
    }
    return true;
  }

  function looksLikeTableStart(lines, i) {
    var head = lines[i] || '';
    if (head.indexOf('|') < 0) return false;
    var sep = lines[i + 1] || '';
    if (sep.indexOf('|') < 0 && !/^\s*:?-{2,}/.test(sep)) return false;
    // 分隔行只允许 | : - 和空白
    return /^\s*\|?[\s:|-]*-{2,}[\s:|-]*\|?\s*$/.test(sep) && /-{2,}/.test(sep);
  }

  function startsBlock(lines, i) {
    var line = lines[i] || '';
    if (fenceStart(line)) return true;
    if (/^(#{1,6})[ \t]+/.test(line)) return true;
    if (/^\s*>/.test(line)) return true;
    if (/^(\s*)([-*+]|\d{1,9}[.)])[ \t]+/.test(line)) return true;
    if (/^\s{0,3}(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) return true;
    if (/^\s*\[\^[^\]]+\]:/.test(line)) return true;
    if (looksLikeTableStart(lines, i)) return true;
    return false;
  }

  function parseMarkdown(markdown) {
    var lines = normalizeNewlines(markdown).split('\n');
    var blocks = [];
    var i = 0;

    while (i < lines.length) {
      var line = lines[i];

      if (isBlank(line)) { i++; continue; }

      // 1) 围栏代码块：整段原样保留（含围栏行），不参与行内渲染
      var fence = fenceStart(line);
      if (fence) {
        var codeLines = [line];
        i++;
        while (i < lines.length) {
          codeLines.push(lines[i]);
          var closed = isFenceClose(lines[i], fence.ch, fence.len);
          i++;
          if (closed) break;
        }
        var codeRaw = codeLines.join('\n');
        blocks.push({ type: 'code', lang: fence.info, text: codeRaw, raw: codeRaw });
        continue;
      }

      // 2) 标题
      var hm = /^(#{1,6})[ \t]+(.*)$/.exec(line);
      if (hm) {
        var headingText = hm[2].replace(/[ \t]+#+[ \t]*$/, '').replace(/[ \t]+$/, '');
        blocks.push({ type: 'heading', level: hm[1].length, text: headingText });
        i++;
        continue;
      }

      // 3) 表格：整段原样保留（后续若要单元格级编辑，再在这里升级）
      if (looksLikeTableStart(lines, i)) {
        var tableLines = [];
        while (i < lines.length && !isBlank(lines[i]) && lines[i].indexOf('|') >= 0) {
          tableLines.push(lines[i]);
          i++;
        }
        var tableRaw = tableLines.join('\n');
        blocks.push({ type: 'table', text: tableRaw, raw: tableRaw });
        continue;
      }

      // 4) 引用块：连续 > 行合成一块
      if (/^\s*>/.test(line)) {
        var quoteLines = [];
        while (i < lines.length && /^\s*>/.test(lines[i])) {
          quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
          i++;
        }
        blocks.push({ type: 'quote', text: quoteLines.join('\n') });
        continue;
      }

      // 5) 列表项：一项一块（可拖拽/可改写的最小单位）
      var lm = /^(\s*)([-*+]|\d{1,9}[.)])[ \t]+(.*)$/.exec(line);
      if (lm) {
        blocks.push({
          type: 'list',
          ordered: /\d/.test(lm[2]),
          marker: lm[2],
          indent: lm[1].length,
          text: lm[3],
        });
        i++;
        continue;
      }

      // 6) 分隔线
      if (/^\s{0,3}(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
        blocks.push({ type: 'hr' });
        i++;
        continue;
      }

      // 7) 脚注定义 / 其它需原样保留的行
      if (/^\s*\[\^[^\]]+\]:/.test(line)) {
        var footLines = [line];
        i++;
        while (i < lines.length && !isBlank(lines[i]) && /^\s{2,}/.test(lines[i])) {
          footLines.push(lines[i]);
          i++;
        }
        var footRaw = footLines.join('\n');
        blocks.push({ type: 'raw', text: footRaw, raw: footRaw });
        continue;
      }

      // 8) 段落：吃到空行或下一个块起点为止（段内软换行原样保留）
      var paraLines = [line];
      i++;
      while (i < lines.length && !isBlank(lines[i]) && !startsBlock(lines, i)) {
        paraLines.push(lines[i]);
        i++;
      }
      blocks.push({ type: 'paragraph', text: paraLines.join('\n') });
    }

    return blocks;
  }

  // ── 稳定 id ────────────────────────────────────────────────────────────────
  // 规则：以二级及更浅的标题分节，节内按出现顺序编号 `b<节号>-<序>`。
  // 好处：同一份文档重复解析得到同一组 id；改文字不会换 id（撤销栈、diff、选中态都靠它）。
  // 代价：在中间插入一段会让其后块序号顺移——这是 v20 接受的折中，真正的「永不移位」
  //       需要持久化 id 映射，留到持久化阶段（doc.json 落盘时）再解决。

  function assignIds(blocks) {
    var section = 0;
    var ordinal = 0;
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      if (b.type === 'heading' && b.level <= 2) {
        section++;
        ordinal = 0;
      }
      b.id = 'b' + section + '-' + (ordinal++);
    }
    return blocks;
  }

  function createDoc(markdown, meta) {
    meta = meta || {};
    var blocks = assignIds(parseMarkdown(markdown));
    var doc = {
      schema: SCHEMA,
      project: meta.project || '',
      title: meta.title || '',
      meta: {
        scenario: meta.scenario || '',
        tone: meta.tone || '',
        model: meta.model || '',
        requirements: typeof meta.requirements === 'string' ? meta.requirements : '',
        // 阶段 10：用户提供的真实背景/素材。与 requirements（「怎么写」的要求）分开存：
        // 它是「写什么」的事实基础，导入/历史稿里也必须能原样带回来。
        rawMaterial: typeof meta.rawMaterial === 'string' ? meta.rawMaterial : '',
        words: meta.words || 0,
        lang: meta.lang || 'zh',
      },
      blocks: blocks,
      outline: buildOutline(blocks),
      updatedAt: meta.updatedAt || 0,
    };
    if (!doc.title) {
      for (var i = 0; i < blocks.length; i++) {
        if (blocks[i].type === 'heading' && blocks[i].level === 1) {
          doc.title = blocks[i].text;
          break;
        }
      }
    }
    return doc;
  }

  // ── 大纲 ───────────────────────────────────────────────────────────────────
  // 只从标题派生，不单独存一份「可能和正文不一致」的大纲真源。

  function buildOutline(blocks) {
    var roots = [];
    var stack = [{ level: 0, children: roots }];
    for (var i = 0; i < (blocks || []).length; i++) {
      var b = blocks[i];
      if (!b || b.type !== 'heading') continue;
      var node = {
        id: 'o-' + b.id,
        blockId: b.id,
        level: b.level,
        title: b.text,
        children: [],
      };
      while (stack.length > 1 && stack[stack.length - 1].level >= b.level) stack.pop();
      stack[stack.length - 1].children.push(node);
      stack.push({ level: b.level, children: node.children });
    }
    return roots;
  }

  /** 大纲树 → 扁平导航项（depth 从 0 起）。L2 大纲栏与「滚动高亮」共用这一份口径。 */
  function flattenOutline(outline) {
    var out = [];
    function walk(nodes, depth) {
      for (var i = 0; i < (nodes || []).length; i++) {
        var n = nodes[i];
        if (!n) continue;
        out.push({ blockId: n.blockId, level: n.level, title: n.title, depth: depth });
        walk(n.children, depth + 1);
      }
    }
    walk(outline, 0);
    return out;
  }

  /**
   * 滚动高亮：`tops` 与 `entries` 等长，是各章节相对滚动容器顶部的距离（px，可为负）。
   * 取「已经越过阈值线的最后一个标题」；一个都没越过时取第一个。
   * 缺 DOM 的项（`Infinity` / `NaN`）**跳过**，不能当成「已越过」点亮一个测量不到的章节。
   * 纯函数：DOM 只负责量距离，判定口径可单测。
   */
  function pickActiveHeading(entries, tops, threshold) {
    if (!entries || !entries.length) return null;
    var limit = Number.isFinite(threshold) ? threshold : 24;
    var active = entries[0].blockId;
    for (var i = 0; i < entries.length; i++) {
      if (!tops || !Number.isFinite(tops[i])) continue;
      if (tops[i] <= limit) active = entries[i].blockId;
    }
    return active;
  }

  // ── 序列化：块数组 → Markdown ───────────────────────────────────────────────

  function serializeBlock(b) {
    switch (b.type) {
      case 'heading':
        return new Array(b.level + 1).join('#') + ' ' + b.text;
      case 'paragraph':
        return b.text;
      case 'list': {
        var indent = new Array((b.indent || 0) + 1).join(' ');
        var marker = b.marker || (b.ordered ? '1.' : '-');
        return indent + marker + ' ' + b.text;
      }
      case 'quote':
        return String(b.text).split('\n').map(function (l) { return '> ' + l; }).join('\n');
      case 'code':
        return b.raw || ('```' + (b.lang || '') + '\n' + b.text + '\n```');
      case 'table':
        return b.raw || b.text;
      case 'hr':
        return '---';
      case 'raw':
        return b.raw || b.text || '';
      default:
        return b.text || '';
    }
  }

  function serializeBlocks(blocks) {
    var out = '';
    for (var i = 0; i < (blocks || []).length; i++) {
      if (i > 0) {
        var prev = blocks[i - 1];
        var cur = blocks[i];
        // 连续列表项之间只空一行，否则列表会被拆成多个列表
        var tight = prev.type === 'list' && cur.type === 'list';
        out += tight ? '\n' : '\n\n';
      }
      out += serializeBlock(blocks[i]);
    }
    return out;
  }

  function serializeDoc(doc) {
    var body = serializeBlocks((doc && doc.blocks) || []);
    return body ? trimTrailingBlankLines(body) + '\n' : '';
  }

  /**
   * 阶段 13/14：单块 → 纯文本。标题不带 #，列表不带项目符号，引用不带 >，
   * 代码块剥掉 Markdown 围栏行；hr 与空块由上层跳过。
   */
  function blockPlainText(b) {
    if (!b || b.type === 'hr') return '';
    var text = b.text == null ? '' : String(b.text);
    if (b.type === 'code') {
      var codeLines = text.split('\n');
      if (codeLines.length >= 2 && /^\s*(`{3,}|~{3,})/.test(codeLines[0]) &&
        /^\s*(`{3,}|~{3,})\s*$/.test(codeLines[codeLines.length - 1])) {
        codeLines = codeLines.slice(1, codeLines.length - 1);
      }
      text = codeLines.join('\n');
    }
    return text;
  }

  /** 阶段 13：整篇纯文本（复制全文）。 */
  function toPlainText(doc) {
    var blocks = (doc && doc.blocks) || [];
    var lines = [];
    for (var i = 0; i < blocks.length; i++) {
      var text = blockPlainText(blocks[i]);
      if (!text) continue;
      lines.push(text);
    }
    return lines.join('\n');
  }

  /**
   * 阶段 14：复制「一个标题 + 它下面直到下一个同级/更高级标题之前」的纯文本。
   * 低一级的子标题及其正文都算在本节内；找不到标题块或传入非标题块时返回 ''。
   */
  function extractSectionText(doc, headingBlockId) {
    var blocks = (doc && doc.blocks) || [];
    var idx = findBlockIndex(doc, headingBlockId);
    if (idx < 0 || !blocks[idx] || blocks[idx].type !== 'heading') return '';
    var level = blocks[idx].level;
    var lines = [];
    for (var i = idx; i < blocks.length; i++) {
      var b = blocks[i];
      if (i > idx && b && b.type === 'heading' && b.level <= level) break;
      var text = blockPlainText(b);
      if (!text) continue;
      lines.push(text);
    }
    return lines.join('\n');
  }

  // ── 字数 ───────────────────────────────────────────────────────────────────
  // 口径与插件的 lunheng_char_count 对齐：汉字按字计；英文/数字按词计。
  // 另给一个「非空白字符数」，供 UI 显示「字符数」，不与字数混为一谈。

  var CJK_RE = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/g;
  var LATIN_WORD_RE = /[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g;

  function countText(text) {
    var s = normalizeNewlines(text);
    var cjkMatches = s.match(CJK_RE);
    var cjk = cjkMatches ? cjkMatches.length : 0;
    var rest = s.replace(CJK_RE, ' ');
    var latinMatches = rest.match(LATIN_WORD_RE);
    var latinWords = latinMatches ? latinMatches.length : 0;
    var chars = Array.from(s.replace(/\s/g, '')).length;
    return { cjk: cjk, latinWords: latinWords, words: cjk + latinWords, chars: chars };
  }

  function docStats(doc) {
    var cjk = 0;
    var latinWords = 0;
    var chars = 0;
    var blocks = (doc && doc.blocks) || [];
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      if (b.type === 'heading' || b.type === 'paragraph' || b.type === 'list' || b.type === 'quote') {
        var c = countText(b.text);
        cjk += c.cjk;
        latinWords += c.latinWords;
        chars += c.chars;
      }
    }
    return { cjk: cjk, latinWords: latinWords, words: cjk + latinWords, chars: chars };
  }

  // ── 字符级 diff ────────────────────────────────────────────────────────────
  // 中文按字、英文按字符；返回 [{type:'eq'|'ins'|'del', text}]，供 UI 渲染修改前后。
  // 超过 40 万格不做 LCS，退化成「整段删除 + 整段新增」——宁可粗，不可卡死界面。

  function diffChars(oldText, newText) {
    var a = Array.from(String(oldText == null ? '' : oldText));
    var b = Array.from(String(newText == null ? '' : newText));
    var n = a.length;
    var m = b.length;

    if (n === 0 && m === 0) return [];
    if (n === 0) return [{ type: 'ins', text: b.join('') }];
    if (m === 0) return [{ type: 'del', text: a.join('') }];

    var start = 0;
    while (start < n && start < m && a[start] === b[start]) start++;
    var endA = n;
    var endB = m;
    while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
      endA--;
      endB--;
    }

    var ops = [];
    var lastType = null;
    function push(type, text) {
      if (!text) return;
      if (lastType === type) {
        ops[ops.length - 1].text += text;
      } else {
        ops.push({ type: type, text: text });
        lastType = type;
      }
    }

    push('eq', a.slice(0, start).join(''));

    var midA = a.slice(start, endA);
    var midB = b.slice(start, endB);
    var na = midA.length;
    var nb = midB.length;

    if (na === 0) {
      push('ins', midB.join(''));
    } else if (nb === 0) {
      push('del', midA.join(''));
    } else if (na * nb > 400000) {
      push('del', midA.join(''));
      push('ins', midB.join(''));
    } else {
      var width = nb + 1;
      var dp = new Int32Array((na + 1) * width);
      for (var i = na - 1; i >= 0; i--) {
        for (var j = nb - 1; j >= 0; j--) {
          dp[i * width + j] = midA[i] === midB[j]
            ? dp[(i + 1) * width + j + 1] + 1
            : Math.max(dp[(i + 1) * width + j], dp[i * width + j + 1]);
        }
      }
      var x = 0;
      var y = 0;
      while (x < na && y < nb) {
        if (midA[x] === midB[y]) {
          push('eq', midA[x]);
          x++;
          y++;
        } else if (dp[(x + 1) * width + y] >= dp[x * width + y + 1]) {
          push('del', midA[x]);
          x++;
        } else {
          push('ins', midB[y]);
          y++;
        }
      }
      while (x < na) push('del', midA[x++]);
      while (y < nb) push('ins', midB[y++]);
    }

    push('eq', a.slice(endA).join(''));
    return ops;
  }

  function diffStats(ops) {
    var added = 0;
    var removed = 0;
    for (var i = 0; i < (ops || []).length; i++) {
      var op = ops[i];
      // 与 diffChars 的 Array.from 码点口径一致：emoji 记 1，不按 UTF-16 单元记 2。
      if (op.type === 'ins') added += Array.from(op.text).length;
      else if (op.type === 'del') removed += Array.from(op.text).length;
    }
    return { added: added, removed: removed };
  }

  // ── 阶段 12：可交互 Diff 的片段与局部操作 ───────────────────────────────────
  // 不改变 diffChars 的返回形状（已有调用方依赖 {type,text}），只在其上补偏移：
  //   oldStart/oldEnd   = 该片段在原文里的码点区间（del/eq 有效）
  //   draftStart/draftEnd = 该片段在当前合成文本里的码点区间（ins/eq 有效；del 是插入点）
  // 全部用 Array.from 的码点口径，避免 emoji / 代理对把位置算错。
  function diffRuns(oldText, newText) {
    var ops = diffChars(oldText, newText);
    var out = [];
    var oldPos = 0;
    var draftPos = 0;
    for (var i = 0; i < ops.length; i++) {
      var op = ops[i];
      var len = Array.from(op.text).length;
      var run = {
        type: op.type,
        text: op.text,
        oldStart: oldPos,
        oldEnd: oldPos,
        draftStart: draftPos,
        draftEnd: draftPos,
      };
      if (op.type === 'eq') {
        run.oldEnd = oldPos + len;
        run.draftEnd = draftPos + len;
        oldPos += len;
        draftPos += len;
      } else if (op.type === 'del') {
        run.oldEnd = oldPos + len;
        oldPos += len;
      } else {
        run.draftEnd = draftPos + len;
        draftPos += len;
      }
      out.push(run);
    }
    return out;
  }

  /**
   * 对「原文 → 当前合成文本」的 Diff 做一次局部操作（纯函数，不碰任何 store）：
   *   · revive-del：把被 AI 删掉的片段插回合成文本（点红字复活）；
   *   · drop-ins：把 AI 新增的片段从合成文本里删掉（点绿字删除）；
   *   · replace-eq：用 payload 替换一段未改动文字（点白字就地编辑/补字）。
   * 返回 { ok, draft, changed, reason? }。索引来自**当前** draft 重算出的 diffRuns，
   * 所以调用方必须在每次操作后重新渲染/重新取 runs。
   */
  function applyDiffAction(oldText, draft, index, action, payload) {
    var source = String(oldText == null ? '' : oldText);
    var current = String(draft == null ? '' : draft);
    var runs = diffRuns(source, current);
    var i = Number(index);
    if (!Number.isInteger(i) || i < 0 || i >= runs.length) {
      return { ok: false, reason: 'bad-index', draft: current };
    }
    var run = runs[i];
    var chars = Array.from(current);
    var next = null;
    if (action === 'revive-del') {
      if (run.type !== 'del') return { ok: false, reason: 'not-del', draft: current };
      next = chars.slice(0, run.draftStart)
        .concat(Array.from(run.text), chars.slice(run.draftStart))
        .join('');
    } else if (action === 'drop-ins') {
      if (run.type !== 'ins') return { ok: false, reason: 'not-ins', draft: current };
      var target = chars.slice(run.draftStart, run.draftEnd).join('');
      if (target !== run.text) return { ok: false, reason: 'stale', draft: current };
      next = chars.slice(0, run.draftStart).concat(chars.slice(run.draftEnd)).join('');
    } else if (action === 'replace-eq') {
      if (run.type !== 'eq') return { ok: false, reason: 'not-eq', draft: current };
      next = chars.slice(0, run.draftStart)
        .concat(Array.from(String(payload == null ? '' : payload)), chars.slice(run.draftEnd))
        .join('');
    } else {
      return { ok: false, reason: 'bad-action', draft: current };
    }
    return { ok: true, draft: next, changed: next !== current, run: run };
  }

  // ── 编辑操作（不可变：返回新 doc，原 doc 不动）────────────────────────────────

  function applyBlockEdit(doc, blockId, newText, meta) {
    meta = meta || {};
    var idx = findBlockIndex(doc, blockId);
    if (idx < 0) throw new Error('applyBlockEdit: 找不到块 ' + blockId);
    var block = doc.blocks[idx];
    var nextText = String(newText == null ? '' : newText);
    if (nextText === block.text) return doc;

    var entry = {
      op: meta.op || 'rewrite',
      from: block.text,
      to: nextText,
      ts: meta.ts || Date.now(),
    };
    var history = (block.history || []).concat([entry]);
    if (history.length > HISTORY_LIMIT) history = history.slice(history.length - HISTORY_LIMIT);

    var nextBlock = Object.assign({}, block, {
      text: nextText,
      rev: (block.rev || 0) + 1,
      history: history,
      src: meta.src || 'user',
    });
    // code / table / raw 的序列化读 `raw`（见 serializeBlock）。手工直改与模型改写
    // 都只更新 text；不同步 raw 会让「界面改了、导出还是旧内容」——这类块的 text 与 raw
    // 本就同源（parseMarkdown 同时写入），改 text 即改 raw。
    if (Object.prototype.hasOwnProperty.call(block, 'raw')) nextBlock.raw = nextText;
    var blocks = doc.blocks.slice();
    blocks[idx] = nextBlock;

    var nextDoc = Object.assign({}, doc, {
      blocks: blocks,
      updatedAt: entry.ts,
    });
    // 首个 H1 就是文档标题（createDoc 的既有口径）。改它必须同步 doc.title，
    // 否则头部标题与正文/导出标题会各说各话；后面的 H1 不再改标题。
    if (nextBlock.type === 'heading' && nextBlock.level === 1) {
      var firstH1Index = -1;
      for (var fi = 0; fi < doc.blocks.length; fi++) {
        if (doc.blocks[fi] && doc.blocks[fi].type === 'heading' && doc.blocks[fi].level === 1) {
          firstH1Index = fi;
          break;
        }
      }
      if (firstH1Index === idx) nextDoc.title = nextText;
    }
    if (nextBlock.type === 'heading') nextDoc.outline = buildOutline(blocks);
    return nextDoc;
  }

  // ── 校验（给测试和持久化入口用）─────────────────────────────────────────────

  function validateDoc(doc) {
    var errors = [];
    if (!doc || typeof doc !== 'object') return { ok: false, errors: ['doc 不是对象'] };
    if (doc.schema !== SCHEMA) errors.push('schema 必须是 ' + SCHEMA);
    if (!Array.isArray(doc.blocks)) return { ok: false, errors: errors.concat(['blocks 不是数组']) };
    var seen = {};
    for (var i = 0; i < doc.blocks.length; i++) {
      var b = doc.blocks[i];
      if (!b || typeof b !== 'object') { errors.push('第 ' + i + ' 块不是对象'); continue; }
      if (BLOCK_TYPES.indexOf(b.type) < 0) errors.push('第 ' + i + ' 块类型非法: ' + b.type);
      if (!b.id) errors.push('第 ' + i + ' 块缺少 id');
      else if (seen[b.id]) errors.push('块 id 重复: ' + b.id);
      else seen[b.id] = true;
      if (b.type === 'heading' && (!(b.level >= 1 && b.level <= 6))) errors.push('标题层级非法: ' + b.id);
      if (b.type !== 'hr' && typeof b.text !== 'string') errors.push('块缺少文本: ' + b.id);
    }
    return { ok: errors.length === 0, errors: errors };
  }

  return {
    SCHEMA: SCHEMA,
    HISTORY_LIMIT: HISTORY_LIMIT,
    BLOCK_TYPES: BLOCK_TYPES,
    normalizeNewlines: normalizeNewlines,
    parseMarkdown: parseMarkdown,
    assignIds: assignIds,
    createDoc: createDoc,
    buildOutline: buildOutline,
    flattenOutline: flattenOutline,
    pickActiveHeading: pickActiveHeading,
    serializeBlock: serializeBlock,
    serializeBlocks: serializeBlocks,
    serializeDoc: serializeDoc,
    toPlainText: toPlainText,
    extractSectionText: extractSectionText,
    countText: countText,
    docStats: docStats,
    diffChars: diffChars,
    diffStats: diffStats,
    diffRuns: diffRuns,
    applyDiffAction: applyDiffAction,
    applyBlockEdit: applyBlockEdit,
    findBlock: findBlock,
    findBlockIndex: findBlockIndex,
    validateDoc: validateDoc,
  };
})();
