import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 与线上完全同源：构建时 parts 原样拼进 lib/client.js，这里也原样 eval，
// 不存在「测试跑 A、发布跑 B」的漂移（和 tests/l1-core.test.mjs 同一套做法）。
const docSrc = readFileSync(new URL('../src/parts/10-doc-model.js', import.meta.url), 'utf8');
const exportSrc = readFileSync(new URL('../src/parts/50-export.js', import.meta.url), 'utf8');
const { LH_DOC, LH_EXPORT } = new Function(
  docSrc + '\n' + exportSrc + '\nreturn { LH_DOC, LH_EXPORT };',
)();

// ── 假 DOM / 假浏览器环境 ────────────────────────────────────────────────────
// 单测不碰真实计时器、不写盘、不联网：setTimeout 只记录回调，由测试自己触发。

function makeFakeDoc() {
  const byId = Object.create(null);
  const stats = { headAppends: 0, bodyAppends: 0, bodyRemoves: 0 };

  const body = {
    className: '',
    classList: null, // 需要时由 withClassList() 补上
    appendChild(el) {
      stats.bodyAppends++;
      el.parentNode = body;
      if (el.id) byId[el.id] = el;
      return el;
    },
    removeChild(el) {
      stats.bodyRemoves++;
      if (el.parentNode === body) el.parentNode = null;
      if (el.id) delete byId[el.id];
      return el;
    },
  };

  const head = {
    appendChild(el) {
      stats.headAppends++;
      byId[el.id] = el;
      return el;
    },
  };

  const doc = {
    head,
    body,
    getElementById(id) {
      return byId[id] || null;
    },
    createElement(tag) {
      return {
        tagName: String(tag).toLowerCase(),
        id: '',
        className: '',
        textContent: '',
        innerHTML: '',
        href: '',
        download: '',
        parentNode: null,
      };
    },
  };

  return { doc, body, head, stats, byId };
}

function withClassList(body) {
  const set = new Set();
  body.classList = {
    add(name) { set.add(name); },
    remove(name) { set.delete(name); },
    contains(name) { return set.has(name); },
  };
  return set;
}

function makeDownloadEnv() {
  const fake = makeFakeDoc();
  const captured = { blobs: [], urls: [], revoked: [], clicks: 0, timers: [], anchors: [] };

  class FakeBlob {
    constructor(parts, opts) {
      this.parts = parts;
      this.type = opts && opts.type;
      captured.blobs.push(this);
    }
  }

  const FakeURL = {
    createObjectURL(blob) {
      captured.urls.push(blob);
      return 'blob:lh-' + captured.urls.length;
    },
    revokeObjectURL(url) {
      captured.revoked.push(url);
    },
  };

  const originalCreate = fake.doc.createElement;
  fake.doc.createElement = function (tag) {
    const el = originalCreate.call(fake.doc, tag);
    if (String(tag).toLowerCase() === 'a') {
      el.click = function () { captured.clicks++; };
      captured.anchors.push(el);
    }
    return el;
  };

  const env = {
    document: fake.doc,
    URL: FakeURL,
    Blob: FakeBlob,
    setTimeout(fn, ms) {
      captured.timers.push({ fn, ms });
      return captured.timers.length;
    },
  };

  return { env, captured, fake };
}

function makePrintEnv(opts) {
  const options = opts || {};
  const fake = makeFakeDoc();
  let classes = new Set();
  if (!options.classNameOnly) classes = withClassList(fake.body);

  const win = {
    printed: 0,
    handlers: Object.create(null),
    addEventListener(name, fn) {
      (this.handlers[name] || (this.handlers[name] = [])).push(fn);
    },
    removeEventListener(name, fn) {
      const list = this.handlers[name] || [];
      const i = list.indexOf(fn);
      if (i >= 0) list.splice(i, 1);
    },
    print() {
      if (options.throwOnPrint) throw new Error('打印被拦截');
      this.printed++;
    },
  };

  const timers = [];
  const env = {
    document: fake.doc,
    window: win,
    setTimeout(fn, ms) {
      timers.push({ fn, ms });
      return timers.length;
    },
  };

  return { env, fake, doc: fake.doc, body: fake.body, stats: fake.stats, byId: fake.byId, win, classes, timers };
}

// ── 1. 格式表 ────────────────────────────────────────────────────────────────

test('FORMATS：顺序与字段冻结，formatByCode 大小写不敏感、未知返回 null', () => {
  assert.equal(LH_EXPORT.VERSION, '20.1.0');
  assert.equal(LH_EXPORT.STYLE_ID, 'lh-v20-style');
  assert.equal(LH_EXPORT.PRINT_ROOT_ID, 'lh-print-root');
  assert.equal(LH_EXPORT.DOC_BOM, '\uFEFF');

  assert.equal(LH_EXPORT.FORMATS.length, 4);
  assert.deepEqual(LH_EXPORT.FORMATS.map((f) => f.code), ['doc', 'pdf', 'md', 'txt']);
  assert.deepEqual(
    LH_EXPORT.FORMATS.map((f) => [f.code, f.ext, f.mime]),
    [
      ['doc', 'doc', 'application/msword;charset=utf-8'],
      ['pdf', 'pdf', null],
      ['md', 'md', 'text/markdown;charset=utf-8'],
      ['txt', 'txt', 'text/plain;charset=utf-8'],
    ],
  );
  for (const f of LH_EXPORT.FORMATS) assert.ok(f.label.includes('.'), `${f.code} 应有可读 label`);

  assert.equal(LH_EXPORT.formatByCode('DOC').code, 'doc');
  assert.equal(LH_EXPORT.formatByCode('  Md  ').code, 'md');
  assert.equal(LH_EXPORT.formatByCode('PDF').code, 'pdf');
  assert.equal(LH_EXPORT.formatByCode('txt').code, 'txt');
  assert.equal(LH_EXPORT.formatByCode('rtf'), null);
  assert.equal(LH_EXPORT.formatByCode(''), null);
  assert.equal(LH_EXPORT.formatByCode(null), null);
  assert.equal(LH_EXPORT.formatByCode(undefined), null);
});

// ── 2. 标题与文件名 ──────────────────────────────────────────────────────────

test('docTitleOf：doc.title → 首个 H1 → 论衡初稿', () => {
  assert.equal(LH_EXPORT.docTitleOf({ title: ' 直接标题 ' }), '直接标题');
  assert.equal(
    LH_EXPORT.docTitleOf({
      title: '   ',
      blocks: [
        { type: 'heading', level: 2, text: '二级' },
        { type: 'heading', level: 1, text: '一级' },
      ],
    }),
    '一级',
  );
  assert.equal(LH_EXPORT.docTitleOf({ title: '', blocks: [] }), '论衡初稿');
  assert.equal(LH_EXPORT.docTitleOf(null), '论衡初稿');
});

test('filenameFor：非法字符、控制符、空白压缩、空标题回落、码点截断、ext 兜底', () => {
  assert.equal(LH_EXPORT.filenameFor({ title: 'a/b:c' }, 'md'), 'a_b_c.md');
  assert.equal(LH_EXPORT.filenameFor({ title: '《标题》' }, '.MD'), '《标题》.md');
  assert.equal(LH_EXPORT.filenameFor({ title: 'a\\b|c?d*e"f<g>h:i' }, 'doc'), 'a_b_c_d_e_f_g_h_i.doc');
  assert.equal(LH_EXPORT.filenameFor({ title: 'a\u0007b\u007f' }, 'txt'), 'a_b_.txt');
  assert.equal(LH_EXPORT.filenameFor({ title: '  报告   标题  ' }, 'md'), '报告 标题.md');
  assert.equal(LH_EXPORT.filenameFor({ title: '   ' }, ''), '论衡初稿.txt');
  assert.equal(LH_EXPORT.filenameFor({ title: 'x' }, '.TXT'), 'x.txt');
  assert.equal(LH_EXPORT.filenameFor({ title: 'x' }, 'md.'), 'x.md');
  assert.equal(LH_EXPORT.filenameFor({ title: 'x' }, null), 'x.txt');

  // 按码点截断到 80 字：emoji 记 1 个字。
  const longName = LH_EXPORT.filenameFor({ title: '长'.repeat(100) + '😀尾巴' }, 'md').replace('.md', '');
  assert.equal(Array.from(longName).length, 80);
  assert.ok(longName.startsWith('长'));

  // 空标题但文档有 H1：用 H1 当文件名。
  assert.equal(
    LH_EXPORT.filenameFor({ title: '', blocks: [{ type: 'heading', level: 1, text: '正文标题' }] }, 'txt'),
    '正文标题.txt',
  );
});

// ── 3. TXT ──────────────────────────────────────────────────────────────────

test('toText：各块类型、连续 list 不空行、围栏剥离、hr 与空文档', () => {
  const doc = {
    blocks: [
      { type: 'heading', level: 1, text: '标题' },
      { type: 'paragraph', text: '第一段\n续行' },
      { type: 'list', ordered: false, marker: '*', indent: 2, text: '甲' },
      { type: 'list', ordered: true, marker: '3)', indent: 0, text: '乙' },
      { type: 'list', ordered: true, text: '丙' },
      { type: 'quote', text: '引用一\n引用二' },
      { type: 'code', raw: '```js\nvar a = 1;\n```', text: '```js\nvar a = 1;\n```' },
      { type: 'code', text: '```\n无 raw\n```' },
      { type: 'table', raw: '| a | b |\n|---|---|\n| 1 | 2 |', text: '不该出现' },
      { type: 'hr' },
      { type: 'raw', raw: '[^1]: 脚注', text: '[^1]: 脚注' },
      { type: 'paragraph', text: '尾段' },
    ],
  };

  const expected = [
    '标题',
    '',
    '第一段\n续行',
    '',
    '  • 甲',
    '3) 乙',
    '1. 丙',
    '',
    '引用一\n引用二',
    '',
    'var a = 1;',
    '',
    '```\n无 raw\n```', // 没有 raw 时按契约原样用 text，不猜围栏
    '',
    '| a | b |\n|---|---|\n| 1 | 2 |',
    '',
    '────────',
    '',
    '[^1]: 脚注',
    '',
    '尾段',
  ].join('\n');

  assert.equal(LH_EXPORT.toText(doc), expected);
  assert.equal(LH_EXPORT.toText(null), '');
  assert.equal(LH_EXPORT.toText({}), '');
  assert.equal(LH_EXPORT.toText({ blocks: [] }), '');
});

// ── 4. Markdown ─────────────────────────────────────────────────────────────

test('toMarkdown：与 LH_DOC.serializeDoc 完全一致，且能被 createDoc 重新解析', () => {
  const md = '# 标题\n\n正文\n\n## 小节\n\n- 甲\n- 乙\n\n> 引用\n\n```js\nvar a = 1;\n```\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n---\n';
  const doc = LH_DOC.createDoc(md);

  assert.equal(LH_EXPORT.toMarkdown(doc), LH_DOC.serializeDoc(doc));
  assert.equal(LH_EXPORT.toMarkdown(null), '');
  assert.equal(LH_EXPORT.toMarkdown({ blocks: [] }), '');

  const reparsed = LH_DOC.createDoc(LH_EXPORT.toMarkdown(doc));
  assert.equal(reparsed.title, doc.title);
  assert.deepEqual(
    reparsed.blocks.filter((b) => b.type === 'heading').map((b) => [b.level, b.text]),
    doc.blocks.filter((b) => b.type === 'heading').map((b) => [b.level, b.text]),
  );
});

// ── 5. Word HTML ────────────────────────────────────────────────────────────

test('toWordHtml：DOCTYPE、三个命名空间、charset/ProgId/条件注释、字体行距 @page 齐全', () => {
  const doc = LH_DOC.createDoc('# 标题\n\n正文');
  const html = LH_EXPORT.toWordHtml(doc);

  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.ok(html.endsWith('</html>'));
  assert.ok(html.includes('xmlns:o="urn:schemas-microsoft-com:office:office"'));
  assert.ok(html.includes('xmlns:w="urn:schemas-microsoft-com:office:word"'));
  assert.ok(html.includes('xmlns="http://www.w3.org/TR/REC-html40"'));
  assert.ok(html.includes('<meta charset="utf-8">'));
  assert.ok(html.includes('<meta name="ProgId" content="Word.Document">'));
  assert.ok(html.includes('<!--[if gte mso 9]><xml><w:WordDocument>'));
  assert.ok(html.includes('<w:View>Print</w:View>'));
  assert.ok(html.includes('<title>标题</title>'));

  assert.ok(html.includes('"宋体",SimSun,serif'));
  assert.ok(html.includes('font-size:12pt'));
  assert.ok(html.includes('line-height:1.75'));
  assert.ok(html.includes('p{text-indent:2em'));
  assert.ok(html.includes('"黑体",SimHei,sans-serif'));
  assert.ok(html.includes('font-size:18pt'));
  assert.ok(html.includes('text-align:center'));
  assert.ok(html.includes('@page'));
  assert.ok(html.includes('size: A4'));
  assert.ok(html.includes('border-collapse:collapse'));
  assert.ok(html.includes('.lh-li'));
  assert.ok(html.includes('.lh-quote'));

  // body 里就是 toBodyHtml 的结果，不另起一套渲染口径。
  assert.ok(html.includes('<body>'));
  assert.ok(html.includes('<h1>标题</h1>'));
  assert.ok(html.includes('<p>正文</p>'));
  assert.ok(html.includes(LH_EXPORT.toBodyHtml(doc)));
});

test('toWordHtml：title 转义，且不引任何外部资源', () => {
  const html = LH_EXPORT.toWordHtml({ title: '标题 <&>"', blocks: [{ type: 'paragraph', text: '正文' }] });
  assert.ok(html.includes('<title>标题 &lt;&amp;&gt;&quot;</title>'));
  assert.ok(!html.includes('<title>标题 <&>"</title>'));

  assert.ok(!html.includes('<link'));
  assert.ok(!html.includes('@import'));
  assert.ok(!/src\s*=\s*["']https?:/i.test(html));
});

// ── 6. 行内与转义 ───────────────────────────────────────────────────────────

test('escapeHtml：五个实体，空值安全', () => {
  assert.equal(LH_EXPORT.escapeHtml('&<>"\''), '&amp;&lt;&gt;&quot;&#39;');
  assert.equal(LH_EXPORT.escapeHtml('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;');
  assert.equal(LH_EXPORT.escapeHtml(null), '');
  assert.equal(LH_EXPORT.escapeHtml(undefined), '');
});

test('inlineHtml：四种标记按 code → link → bold → italic 生效', () => {
  assert.equal(LH_EXPORT.inlineHtml('`代码`'), '<code>代码</code>');
  assert.equal(LH_EXPORT.inlineHtml('[文字](https://a.com/x)'), '<a href="https://a.com/x" rel="noopener noreferrer">文字</a>');
  assert.equal(LH_EXPORT.inlineHtml('**粗**'), '<b>粗</b>');
  assert.equal(LH_EXPORT.inlineHtml('__粗2__'), '<b>粗2</b>');
  assert.equal(LH_EXPORT.inlineHtml('*斜*'), '<i>斜</i>');
  assert.equal(LH_EXPORT.inlineHtml('_斜2_'), '<i>斜2</i>');
  assert.equal(LH_EXPORT.inlineHtml('普通文本'), '普通文本');
  // 先转义再加标记：尖括号只能以实体形式出现。
  assert.equal(LH_EXPORT.inlineHtml('*a < b*'), '<i>a &lt; b</i>');
});

test('inlineHtml：恶意文本不漏出，代码/URL 里的 * 与 _ 不被二次标记', () => {
  const evil = LH_EXPORT.inlineHtml('<script>alert(1)</script>');
  assert.ok(!evil.includes('<script'));
  assert.ok(evil.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.equal(LH_EXPORT.inlineHtml('**x**'), '<b>x</b>');

  // 代码内容里的 * 是代码，不是斜体；URL 里的 _ 也不能被改成 <i>。
  assert.equal(LH_EXPORT.inlineHtml('`a*b*c`'), '<code>a*b*c</code>');
  const link = LH_EXPORT.inlineHtml('[a_b](http://x/y_z)');
  assert.equal(link, '<a href="http://x/y_z" rel="noopener noreferrer">a_b</a>');
  assert.ok(!link.includes('<i>'));
});

// ── 7. HTML 正文片段 ────────────────────────────────────────────────────────

test('inlineHtml：恶意链接 scheme 不透出（javascript:/data: 退化为纯文本）', () => {
  // 开源前安全审查 F-1：文本已转义（`"` → &quot;，属性无法截断），
  // 但 scheme 此前没人管——导出的 .doc/.html 是拿浏览器打开的，等于分发 XSS 载荷。
  const js = LH_EXPORT.inlineHtml('[点我](javascript:alert%281%29)');
  assert.ok(!/<a/i.test(js), 'javascript: 链接不得生成 <a>');
  assert.ok(!/javascript:/i.test(js), 'javascript: 不得出现在输出里');
  assert.equal(js, '点我', '只留可见文字，不静默删词');

  const jsv = LH_EXPORT.inlineHtml('[x](JaVaScRiPt:alert)');
  assert.ok(!/<a/i.test(jsv), '大小写混写同样要拦');

  const dataUrl = LH_EXPORT.inlineHtml('[图](data:text/html;base64,PHNjcmlwdD4=)');
  assert.ok(!/<a/i.test(dataUrl), 'data: 链接不得生成 <a>');

  const vb = LH_EXPORT.inlineHtml('[v](vbscript:msgbox)');
  assert.ok(!/<a/i.test(vb), 'vbscript: 链接不得生成 <a>');

  // 白名单内的仍要是链接，且带 rel 防 reverse tabnabbing。
  const http = LH_EXPORT.inlineHtml('[首页](https://example.com/a?b=1)');
  assert.equal(http, '<a href="https://example.com/a?b=1" rel="noopener noreferrer">首页</a>');
  assert.match(LH_EXPORT.inlineHtml('[信](mailto:a@b.com)'), /^<a href="mailto:a@b\.com"/);
  assert.match(LH_EXPORT.inlineHtml('[本页](#anchor)'), /^<a href="#anchor"/, '锚点不是 scheme，必须放行');
  assert.match(LH_EXPORT.inlineHtml('[文](./a.md)'), /^<a href="\.\/a\.md"/, '相对路径必须放行');

  // 白名单函数本体：空值/纯空白的边界。
  assert.equal(LH_EXPORT.safeHref(''), null);
  assert.equal(LH_EXPORT.safeHref('   '), null);
  assert.equal(LH_EXPORT.safeHref('HTTPS://A'), 'HTTPS://A');
});

test('toBodyHtml：表格跳过 |---| 分隔行，首行 th、其余 td', () => {
  const doc = {
    blocks: [{ type: 'table', raw: '| 姓名 | 分数 |\n| --- | :---: |\n| 张三 | 90 |' }],
  };
  assert.equal(
    LH_EXPORT.toBodyHtml(doc),
    '<table><tr><th>姓名</th><th>分数</th></tr><tr><td>张三</td><td>90</td></tr></table>',
  );
});

test('toBodyHtml：表格解析不出行时回落 <pre>，内容被转义', () => {
  const doc = { blocks: [{ type: 'table', raw: '没有竖线的内容 <b>\n第二行' }] };
  const html = LH_EXPORT.toBodyHtml(doc);
  assert.ok(html.startsWith('<pre>'));
  assert.ok(html.includes('没有竖线的内容 &lt;b&gt;\n第二行'));
  assert.ok(!html.includes('<table>'));
});

test('toBodyHtml：heading 钳位、paragraph 换行、list 标记与缩进', () => {
  const doc = {
    blocks: [
      { type: 'heading', level: 9, text: '太深' },
      { type: 'heading', level: 0, text: '太浅' },
      { type: 'heading', text: '缺省' },
      { type: 'paragraph', text: '一\n二' },
      { type: 'list', ordered: true, marker: '2.', indent: 4, text: '有序' },
      { type: 'list', text: '无序' },
    ],
  };
  const html = LH_EXPORT.toBodyHtml(doc);
  assert.ok(html.includes('<h6>太深</h6>'));
  assert.ok(html.includes('<h1>太浅</h1>'));
  assert.ok(html.includes('<h1>缺省</h1>'));
  assert.ok(html.includes('<p>一<br>二</p>'));
  assert.ok(html.includes('<p class="lh-li" style="margin-left:4pt">2. 有序</p>'));
  assert.ok(html.includes('<p class="lh-li" style="margin-left:0pt">• 无序</p>'));
});

test('toBodyHtml：code/quote/hr/raw/未知类型与空文档', () => {
  const doc = {
    blocks: [
      { type: 'code', raw: '```\n<b>x</b>\n```' },
      { type: 'quote', text: '引用一\n引用二' },
      { type: 'hr' },
      { type: 'raw', raw: '[^1]: 注\n续行' },
      { type: 'something-else', text: '未知' },
    ],
  };
  const html = LH_EXPORT.toBodyHtml(doc);
  assert.ok(html.includes('<pre>&lt;b&gt;x&lt;/b&gt;</pre>'));
  assert.ok(html.includes('<p class="lh-quote">引用一<br>引用二</p>'));
  assert.ok(html.includes('<hr>'));
  assert.ok(html.includes('<p class="lh-raw">[^1]: 注<br>续行</p>'));
  assert.ok(html.includes('<p>未知</p>'));

  assert.equal(LH_EXPORT.toBodyHtml(null), '');
  assert.equal(LH_EXPORT.toBodyHtml({ blocks: [] }), '');
});

// ── 8. 样式注入 ─────────────────────────────────────────────────────────────

test('ensureStyle：幂等注入 #lh-v20-style，缺 DOM 返回 no-dom', () => {
  const fake = makeFakeDoc();
  const env = { document: fake.doc };

  assert.deepEqual(LH_EXPORT.ensureStyle(env), { ok: true, injected: true, id: 'lh-v20-style' });
  assert.equal(fake.stats.headAppends, 1);
  const style = fake.byId['lh-v20-style'];
  assert.ok(style);
  assert.ok(style.textContent.includes('scrollbar-gutter: stable;'));
  assert.ok(style.textContent.includes('.lh-outline-scroll, .lh-history-box, .lh-content'));
  assert.ok(style.textContent.includes('@media print'));
  assert.ok(style.textContent.includes('body.lh-printing > * { display: none !important; }'));
  assert.ok(style.textContent.includes('@page'));

  assert.deepEqual(LH_EXPORT.ensureStyle(env), { ok: true, injected: false, id: 'lh-v20-style' });
  assert.equal(fake.stats.headAppends, 1, '第二次不得重复插入 <style>');

  // 无 document、有 document 但无 head：都必须是结构化失败而不是抛。
  assert.deepEqual(LH_EXPORT.ensureStyle({}), { ok: false, reason: 'no-dom' });
  assert.deepEqual(
    LH_EXPORT.ensureStyle({ document: { createElement() { return {}; } } }),
    { ok: false, reason: 'no-dom' },
  );
});

// ── 9. 下载 ─────────────────────────────────────────────────────────────────

test('downloadText：Blob → createObjectURL → <a download> click → remove → 1s revoke', () => {
  const { env, captured, fake } = makeDownloadEnv();

  const res = LH_EXPORT.downloadText('你好', '稿.txt', 'text/plain;charset=utf-8', env);
  assert.deepEqual(res, { ok: true, filename: '稿.txt', bytes: 2 });

  assert.equal(captured.blobs.length, 1);
  assert.deepEqual(captured.blobs[0].parts, ['你好']);
  assert.equal(captured.blobs[0].type, 'text/plain;charset=utf-8');
  assert.equal(captured.urls.length, 1);
  assert.equal(captured.urls[0], captured.blobs[0]);

  assert.equal(captured.anchors.length, 1);
  const a = captured.anchors[0];
  assert.equal(a.download, '稿.txt');
  assert.equal(a.href, 'blob:lh-1');
  assert.equal(captured.clicks, 1, '必须真的触发 click');
  assert.equal(a.parentNode, null, '下载后锚点必须摘掉');
  assert.equal(fake.stats.bodyAppends, 1);
  assert.equal(fake.stats.bodyRemoves, 1);

  assert.equal(captured.timers.length, 1);
  assert.equal(captured.timers[0].ms, 1000);
  assert.deepEqual(captured.revoked, [], '1 秒之内不应 revoke');
  captured.timers[0].fn();
  assert.deepEqual(captured.revoked, ['blob:lh-1']);

  // mime 缺省回落 text/plain；filename 缺省回落 lunheng.txt。
  const fallback = makeDownloadEnv();
  const r2 = LH_EXPORT.downloadText('x', '', null, fallback.env);
  assert.equal(r2.ok, true);
  assert.equal(r2.filename, 'lunheng.txt');
  assert.equal(fallback.captured.blobs[0].type, 'text/plain;charset=utf-8');
});

test('downloadText：缺 DOM / 缺可用 URL 返回 no-dom，不抛', () => {
  assert.deepEqual(LH_EXPORT.downloadText('x', 'a.txt', 'text/plain', {}), { ok: false, reason: 'no-dom' });

  const fake = makeFakeDoc();
  assert.deepEqual(
    LH_EXPORT.downloadText('x', 'a.txt', 'text/plain', { document: fake.doc, URL: {}, Blob: class {} }),
    { ok: false, reason: 'no-dom' },
  );
  assert.deepEqual(
    LH_EXPORT.downloadText('x', 'a.txt', 'text/plain', { document: { createElement() {}, body: null } }),
    { ok: false, reason: 'no-dom' },
  );
});

// ── 10. 打印 ────────────────────────────────────────────────────────────────

test('openPrint：填 #lh-print-root、加 lh-printing、调 print，清理幂等且不删根', () => {
  const p = makePrintEnv();
  const doc = LH_DOC.createDoc('# 标题\n\n正文');

  assert.deepEqual(LH_EXPORT.openPrint(doc, p.env), { ok: true, printed: true });

  const root = p.byId[LH_EXPORT.PRINT_ROOT_ID];
  assert.ok(root, '必须建出 #lh-print-root');
  assert.ok(root.innerHTML.includes('<h1>标题</h1>'));
  assert.ok(root.innerHTML.includes('<p>正文</p>'));
  assert.equal(p.classes.has('lh-printing'), true, '打印期间 body 应带 lh-printing');
  assert.equal(p.win.printed, 1, '必须调用 window.print()');
  assert.equal(p.timers.length, 1);
  assert.equal(p.timers[0].ms, 1500, 'setTimeout 兜底是 1500ms');
  assert.equal((p.win.handlers.afterprint || []).length, 1, '应优先挂 afterprint');

  p.timers[0].fn();
  assert.equal(p.classes.has('lh-printing'), false, '清理要摘掉 class');
  assert.equal((p.win.handlers.afterprint || []).length, 0, '清理要移除监听');
  assert.doesNotThrow(() => p.timers[0].fn(), '清理必须幂等');
  assert.ok(p.byId[LH_EXPORT.PRINT_ROOT_ID], '打印根不能被删（下次导出要复用）');
});

test('openPrint：再次打印复用同一个 #lh-print-root', () => {
  const p = makePrintEnv();
  const doc = LH_DOC.createDoc('# 标题\n\n正文');

  LH_EXPORT.openPrint(doc, p.env);
  const root1 = p.byId[LH_EXPORT.PRINT_ROOT_ID];
  p.timers[0].fn();
  LH_EXPORT.openPrint(doc, p.env);

  assert.equal(p.byId[LH_EXPORT.PRINT_ROOT_ID], root1, '必须复用旧根');
  assert.equal(p.stats.bodyAppends, 1, 'body 上不应出现第二个打印根');
  assert.equal(p.win.printed, 2);
});

test('openPrint：缺 print 返回 no-print；print 抛错返回 print-failed 且清掉 class', () => {
  const doc = LH_DOC.createDoc('# 标题\n\n正文');
  assert.deepEqual(LH_EXPORT.openPrint(doc, {}), { ok: false, reason: 'no-print' });

  const p = makePrintEnv();
  assert.deepEqual(
    LH_EXPORT.openPrint(doc, { document: p.doc, window: {} }),
    { ok: false, reason: 'no-print' },
  );

  const thrown = makePrintEnv({ throwOnPrint: true });
  assert.deepEqual(LH_EXPORT.openPrint(doc, thrown.env), { ok: false, reason: 'print-failed' });
  assert.equal(thrown.classes.has('lh-printing'), false, 'print 失败也必须清掉 class');
  assert.equal(thrown.win.printed, 0);
});

test('openPrint：body 无 classList 时用 className 兜底', () => {
  const p = makePrintEnv({ classNameOnly: true });
  const doc = LH_DOC.createDoc('# 标题\n\n正文');

  assert.equal(LH_EXPORT.openPrint(doc, p.env).ok, true);
  assert.ok(p.body.className.split(/\s+/).includes('lh-printing'));
  p.timers[0].fn();
  assert.equal(p.body.className.split(/\s+/).includes('lh-printing'), false);
});

// ── 11. exportDoc 分派与异常安全 ────────────────────────────────────────────

test('exportDoc：doc/md/txt 走下载、pdf 走打印，BOM 与文件名正确', () => {
  const dl = makeDownloadEnv();
  const doc = LH_DOC.createDoc('# 标题\n\n正文');

  const r1 = LH_EXPORT.exportDoc(doc, 'doc', dl.env);
  assert.equal(r1.ok, true);
  assert.equal(r1.format, 'doc');
  assert.equal(r1.filename, '标题.doc');
  assert.ok(dl.captured.blobs[0].parts[0].startsWith('\uFEFF<!DOCTYPE html>'));

  const r2 = LH_EXPORT.exportDoc(doc, 'MD', dl.env); // 大小写不敏感
  assert.equal(r2.ok, true);
  assert.equal(r2.format, 'md');
  assert.equal(r2.filename, '标题.md');
  assert.equal(dl.captured.blobs[1].parts[0], LH_DOC.serializeDoc(doc));

  const r3 = LH_EXPORT.exportDoc(doc, 'txt', dl.env);
  assert.equal(r3.ok, true);
  assert.equal(r3.format, 'txt');
  assert.equal(r3.filename, '标题.txt');
  assert.equal(dl.captured.blobs[2].parts[0], LH_EXPORT.toText(doc));

  const p = makePrintEnv();
  const r4 = LH_EXPORT.exportDoc(doc, 'pdf', p.env);
  assert.equal(r4.ok, true);
  assert.equal(r4.format, 'pdf');
  assert.equal(r4.printed, true);
  assert.equal(p.win.printed, 1);
  assert.equal(dl.captured.blobs.length, 3, 'pdf 不应触发下载');
});

test('exportDoc：no-doc / unknown-format / no-dom / 打印失败 / 异常全部结构化返回', () => {
  const doc = LH_DOC.createDoc('# 标题\n\n正文');

  assert.deepEqual(LH_EXPORT.exportDoc(null, 'md', {}), { ok: false, reason: 'no-doc' });
  assert.deepEqual(LH_EXPORT.exportDoc({ blocks: [] }, 'md', {}), { ok: false, reason: 'no-doc' });
  assert.deepEqual(LH_EXPORT.exportDoc({}, 'doc', {}), { ok: false, reason: 'no-doc' });
  assert.deepEqual(LH_EXPORT.exportDoc(doc, 'rtf', {}), { ok: false, reason: 'unknown-format' });

  // 没有浏览器环境：不是抛异常，而是如实报告缺环境。
  assert.deepEqual(LH_EXPORT.exportDoc(doc, 'md', {}), { ok: false, format: 'md', reason: 'no-dom' });
  assert.deepEqual(LH_EXPORT.exportDoc(doc, 'doc', {}), { ok: false, format: 'doc', reason: 'no-dom' });
  assert.deepEqual(LH_EXPORT.exportDoc(doc, 'pdf', {}), { ok: false, format: 'pdf', reason: 'no-print' });

  // 内部炸了也只把 message 交回去，绝不抛给 UI。
  const bad = {
    get blocks() {
      throw new Error('炸了');
    },
  };
  assert.deepEqual(LH_EXPORT.exportDoc(bad, 'md', {}), { ok: false, reason: '炸了' });
});

// ── 12. 构建期句柄 ──────────────────────────────────────────────────────────

test('exports.__v20：part 50 自己补挂 LH_EXPORT（part 40 先求值拿不到）', () => {
  const bundled = new Function(
    'var exports = { __v20: {} };\n' + docSrc + '\n' + exportSrc + '\nreturn exports.__v20;',
  )();
  assert.equal(typeof bundled.LH_EXPORT, 'object');
  assert.equal(bundled.LH_EXPORT.VERSION, '20.1.0');
  assert.equal(bundled.LH_EXPORT.FORMATS.length, 4);
});

// ── 13. 导出防毒：AI / 导入文本里的 HTML 载荷一律转义（开源前红队加固）──────

test('导出防毒：script / img onerror / 属性截断 / </script> 全部按文字输出', () => {
  const payloads = [
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '<svg/onload=alert(1)>',
    '</script><script>alert(1)</script>',
    '<a href="javascript:alert(1)">x</a>',
    '<iframe src="https://evil.example"></iframe>',
    '<style>body{background:url(javascript:alert(1))}</style>',
    '<b onmouseover="alert(1)">粗</b>',
  ];

  for (const payload of payloads) {
    // 段落 / 标题 / 引用 / raw 四种落点都走同一套转义。
    for (const block of [
      { id: 'b1', type: 'paragraph', text: payload },
      { id: 'b2', type: 'heading', level: 2, text: payload },
      { id: 'b3', type: 'quote', text: payload },
      { id: 'b4', type: 'raw', raw: payload },
    ]) {
      const html = LH_EXPORT.toBodyHtml({ blocks: [block] });
      assert.ok(!/<script|<img|<svg|<iframe|<style/i.test(html), `${block.type} 未转义：${payload}`);
      assert.ok(!/<a [^>]*javascript:/i.test(html), `${block.type} 出现恶意 href：${payload}`);
      assert.ok(html.includes('&lt;') || html.includes('&amp;lt;'), `${block.type} 应留下转义后的文字：${payload}`);
    }
  }

  // 代码块只做纯文本转义，另一个入口也不能漏。
  const codeDoc = { blocks: [{ id: 'c1', type: 'code', text: '</script><img src=x onerror=alert(1)>' }] };
  const codeHtml = LH_EXPORT.toBodyHtml(codeDoc);
  assert.ok(!/<img|<script/i.test(codeHtml));
  assert.match(codeHtml, /&lt;\/script&gt;/);

  // 完整 Word 文档：整篇里不得出现可执行标签（<style> 是我们自己的白名单块）。
  const doc = {
    title: '<script>alert(1)</script>',
    blocks: [{ id: 'b1', type: 'heading', level: 1, text: '<img src=x onerror=alert(1)>' }],
  };
  const word = LH_EXPORT.toWordHtml(doc);
  const bodyPart = word.slice(word.indexOf('<body'));
  assert.ok(!/<script|<img/i.test(bodyPart), 'Word 正文不得带载荷');
  assert.match(word, /&lt;script&gt;/);
  assert.ok(word.includes('&lt;img src=x onerror=alert\(1\)&gt;'));
});

test('导出防毒：链接标签本身也被转义，属性无法被截断', () => {
  // 标签里的引号/尖括号先转义，再进 <a>；URL 里的引号同样不会变成属性边界。
  const label = LH_EXPORT.inlineHtml('<img src=x onerror=alert(1)>');
  assert.ok(!/<img/i.test(label));

  const urlAttack = LH_EXPORT.inlineHtml('[x](https://a.example/"><script>alert(1)</script>)');
  assert.ok(!/<script/i.test(urlAttack), 'URL 里的尖括号不得逃逸');
  assert.ok(!/"><script>/.test(urlAttack));

  const codeAttack = LH_EXPORT.inlineHtml('`</code><img src=x onerror=alert(1)>`');
  assert.ok(!/<img/i.test(codeAttack), 'code 片段必须被转义');
  assert.match(codeAttack, /<code>&lt;\/code&gt;/);
});
