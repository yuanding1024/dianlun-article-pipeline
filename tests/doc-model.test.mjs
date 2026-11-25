import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// 用「和发布完全相同的源码」跑测试：构建时是原样拼接，这里也是原样 eval。
const source = readFileSync(new URL('../src/parts/10-doc-model.js', import.meta.url), 'utf8');
const LH_DOC = new Function(source + '\nreturn LH_DOC;')();

const fixture = (name) =>
  readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), 'utf8');

const academic = fixture('sample-academic.md');
const minimal = fixture('sample-minimal.md');

const shape = (blocks) =>
  blocks.map((b) => ({
    type: b.type,
    text: b.text,
    level: b.level,
    ordered: b.ordered,
    marker: b.marker,
    indent: b.indent,
  }));

test('解析：标题/段落/引用/列表/表格/代码/脚注都能识别', () => {
  const blocks = LH_DOC.parseMarkdown(academic);
  const types = new Set(blocks.map((b) => b.type));

  for (const t of ['heading', 'paragraph', 'quote', 'list', 'table', 'code', 'raw']) {
    assert.ok(types.has(t), `缺少 ${t} 块`);
  }
  assert.equal(blocks[0].type, 'heading');
  assert.equal(blocks[0].level, 1);
  assert.equal(blocks[0].text, '短视频冲击下的大学生深度阅读：表征、机制与对策');

  const table = blocks.find((b) => b.type === 'table');
  assert.match(table.text, /\|\s*---\s*\|/);

  const code = blocks.find((b) => b.type === 'code');
  assert.equal(code.lang, 'js');
  assert.match(code.text, /^```js/);
});

test('meta：scenario / tone / model / requirements 完整落进文档', () => {
  const doc = LH_DOC.createDoc('# 标题\n\n正文', {
    scenario: 'course',
    tone: 'humorous',
    model: 'kimi',
    requirements: '必须包含研究方法，且给出局限。',
    words: 3000,
  });
  assert.equal(doc.meta.scenario, 'course');
  assert.equal(doc.meta.tone, 'humorous');
  assert.equal(doc.meta.model, 'kimi');
  assert.equal(doc.meta.requirements, '必须包含研究方法，且给出局限。');
  assert.equal(doc.meta.words, 3000);
});

test('解析：每个块都有唯一 id，且重复解析 id 不变', () => {  const a = LH_DOC.createDoc(academic);
  const b = LH_DOC.createDoc(academic);
  const ids = a.blocks.map((x) => x.id);

  assert.equal(new Set(ids).size, ids.length, 'id 必须唯一');
  assert.deepEqual(ids, b.blocks.map((x) => x.id), '同一文档重复解析 id 必须一致');
  assert.equal(ids[0], 'b1-0');
});

test('往返：parse → serialize → parse 不丢块、不丢文字', () => {
  const doc1 = LH_DOC.createDoc(academic);
  const md2 = LH_DOC.serializeDoc(doc1);
  const doc2 = LH_DOC.createDoc(md2);

  assert.deepEqual(shape(doc2.blocks), shape(doc1.blocks));

  // 再往返一次必须完全稳定（幂等）
  const md3 = LH_DOC.serializeDoc(doc2);
  assert.equal(md3, md2);
});

test('往返：极简文档（含分隔线与列表）同样稳定', () => {
  const doc = LH_DOC.createDoc(minimal);
  const md2 = LH_DOC.serializeDoc(doc);
  const doc2 = LH_DOC.createDoc(md2);

  assert.deepEqual(shape(doc2.blocks), shape(doc.blocks));
  assert.equal(LH_DOC.serializeDoc(doc2), md2);
  assert.ok(doc.blocks.some((b) => b.type === 'hr'));
});

test('纯文本：toPlainText 按块取 text、单换行拼接、跳过 hr/空块', () => {
  const doc = LH_DOC.createDoc('# 标题\n\n正文一\n\n- 列表项\n\n---\n\n> 引用\n\n结尾');
  assert.equal(LH_DOC.toPlainText(doc), '标题\n正文一\n列表项\n引用\n结尾');
  assert.equal(LH_DOC.toPlainText(null), '');
  assert.equal(LH_DOC.toPlainText({ blocks: [{ type: 'heading', text: '仅有标题' }] }), '仅有标题');
  // 纯文本不能带 Markdown 标记。
  assert.doesNotMatch(LH_DOC.toPlainText(doc), /^#|\n- |^> /m);

  // 代码块不带 Markdown 围栏行，但保留代码正文。
  const codeDoc = LH_DOC.createDoc('# 标题\n\n```js\nconst a = 1;\n```');
  assert.equal(LH_DOC.toPlainText(codeDoc), '标题\nconst a = 1;');
});

test('章节纯文本：extractSectionText 含标题与子节，到下一个同级/更高级标题前截断', () => {
  const doc = LH_DOC.createDoc(
    '# 总题\n\n开头\n\n## 第一节\n\n甲段\n\n- 甲列表\n\n### 子节\n\n乙段\n\n## 第二节\n\n丙段',
  );
  const h1 = doc.blocks.find((b) => b.type === 'heading' && b.text === '总题');
  const h2 = doc.blocks.find((b) => b.type === 'heading' && b.text === '第一节');
  const h3 = doc.blocks.find((b) => b.type === 'heading' && b.text === '子节');
  const h2b = doc.blocks.find((b) => b.type === 'heading' && b.text === '第二节');

  assert.equal(LH_DOC.extractSectionText(doc, h2.id), '第一节\n甲段\n甲列表\n子节\n乙段');
  assert.equal(LH_DOC.extractSectionText(doc, h3.id), '子节\n乙段');
  assert.equal(LH_DOC.extractSectionText(doc, h2b.id), '第二节\n丙段');
  // H1 是整篇，直到下一个 H1/结尾。
  assert.equal(LH_DOC.extractSectionText(doc, h1.id), '总题\n开头\n第一节\n甲段\n甲列表\n子节\n乙段\n第二节\n丙段');

  assert.equal(LH_DOC.extractSectionText(doc, 'b99-99'), '', '找不到块返回空串');
  const para = doc.blocks.find((b) => b.type === 'paragraph');
  assert.equal(LH_DOC.extractSectionText(doc, para.id), '', '非标题块返回空串');
});

test('大纲：按标题层级嵌套，节点指向块 id', () => {
  const doc = LH_DOC.createDoc(academic);
  const roots = doc.outline;

  assert.equal(roots.length, 1);
  assert.equal(roots[0].level, 1);
  assert.ok(roots[0].children.length >= 3);

  const intro = roots[0].children.find((n) => n.title === '一、引言');
  assert.ok(intro, '应有「一、引言」节点');
  assert.ok(intro.children.some((n) => n.level === 3), '三级标题应挂在二级下面');

  const all = [];
  const walk = (nodes) => nodes.forEach((n) => { all.push(n); walk(n.children); });
  walk(roots);
  for (const node of all) {
    assert.ok(doc.blocks.some((b) => b.id === node.blockId), `大纲节点指向不存在的块：${node.blockId}`);
  }
});

test('大纲：扁平化保留深度顺序，滚动高亮取「已越过阈值线的最后一个标题」', () => {
  const doc = LH_DOC.createDoc(academic);
  const entries = LH_DOC.flattenOutline(doc.outline);

  assert.ok(entries.length > 0);
  assert.equal(entries[0].level, 1);
  const depths = entries.map((e) => e.depth);
  assert.equal(Math.min(...depths), 0);
  assert.ok(Math.max(...depths) >= 1, '至少应有一层嵌套');
  for (let i = 1; i < entries.length; i++) {
    assert.ok(depths[i] - depths[i - 1] <= 1, '深度每次最多 +1');
  }

  // 阈值 24：tops 是相对滚动容器顶部的距离。
  assert.equal(LH_DOC.pickActiveHeading(entries, entries.map(() => 100), 24), entries[0].blockId);
  const three = entries.slice(0, 3);
  assert.equal(three.length, 3, '样本应有至少三个标题');
  assert.equal(LH_DOC.pickActiveHeading(three, [10, 20, 300], 24), three[1].blockId);
  assert.equal(LH_DOC.pickActiveHeading(three, [10, 20, 15], 24), three[2].blockId);
  // 量不到 DOM 的标题（Infinity/NaN）必须跳过，不能被当成「已越过阈值」点亮。
  assert.equal(LH_DOC.pickActiveHeading(three, [5, Infinity, 300], 24), three[0].blockId);
  assert.equal(LH_DOC.pickActiveHeading(three, [10, 20, Infinity], 24), three[1].blockId);
  assert.equal(LH_DOC.pickActiveHeading(three, [NaN, NaN, NaN], 24), three[0].blockId);
  assert.equal(LH_DOC.pickActiveHeading([], [], 24), null);
});

test('字数：汉字按字、英文数字按词、字符数不含空白', () => {
  const c = LH_DOC.countText('你好，world 2026！');
  assert.equal(c.cjk, 2);
  assert.equal(c.latinWords, 2);
  assert.equal(c.words, 4);
  assert.equal(c.chars, 13);

  const doc = LH_DOC.createDoc(academic);
  const stats = LH_DOC.docStats(doc);
  assert.ok(stats.cjk > 500, `正文字数偏少：${stats.cjk}`);
  assert.equal(stats.words, stats.cjk + stats.latinWords);
});

test('diff：纯新增只产生 eq + ins', () => {
  const ops = LH_DOC.diffChars('今天天气好', '今天天气很好');
  const stats = LH_DOC.diffStats(ops);

  assert.equal(stats.added, 1);
  assert.equal(stats.removed, 0);
  assert.equal(ops.map((o) => o.text).join(''), '今天天气很好');
});

test('diff：把「很」换成「非常」算替换，不算纯新增', () => {
  const stats = LH_DOC.diffStats(LH_DOC.diffChars('今天天气很好', '今天天气非常好'));
  assert.equal(stats.added, 2);
  assert.equal(stats.removed, 1);
});

test('diff 统计：按码点计数，emoji 记 1 而不是 UTF-16 的 2', () => {
  const stats = LH_DOC.diffStats(LH_DOC.diffChars('a😀b', 'a😀c'));
  assert.equal(stats.added, 1);
  assert.equal(stats.removed, 1);
  const same = LH_DOC.diffStats(LH_DOC.diffChars('😀😀', '😀😀'));
  assert.equal(same.added, 0);
  assert.equal(same.removed, 0);
});

test('diff：替换产生 del + ins，且能还原两侧原文', () => {
  const ops = LH_DOC.diffChars('甲乙丙', '甲乙丁');
  const stats = LH_DOC.diffStats(ops);

  assert.equal(stats.added, 1);
  assert.equal(stats.removed, 1);
  const oldSide = ops.filter((o) => o.type !== 'ins').map((o) => o.text).join('');
  const newSide = ops.filter((o) => o.type !== 'del').map((o) => o.text).join('');
  assert.equal(oldSide, '甲乙丙');
  assert.equal(newSide, '甲乙丁');
});

test('diff：相同文本返回单个 eq，空文本返回空数组', () => {
  const same = LH_DOC.diffChars('一样的', '一样的');
  assert.equal(same.length, 1);
  assert.equal(same[0].type, 'eq');
  assert.deepEqual(LH_DOC.diffChars('', ''), []);
});

test('diffRuns：红/绿/白片段带原文与合成文本的码点偏移', () => {
  const deleted = LH_DOC.diffRuns('ABC', 'AC');
  assert.deepEqual(deleted.map((r) => [r.type, r.text, r.oldStart, r.oldEnd, r.draftStart, r.draftEnd]), [
    ['eq', 'A', 0, 1, 0, 1],
    ['del', 'B', 1, 2, 1, 1],
    ['eq', 'C', 2, 3, 1, 2],
  ]);

  const inserted = LH_DOC.diffRuns('ABC', 'ABXC');
  assert.deepEqual(inserted.map((r) => [r.type, r.text, r.draftStart, r.draftEnd]), [
    ['eq', 'AB', 0, 2],
    ['ins', 'X', 2, 3],
    ['eq', 'C', 3, 4],
  ]);

  // 码点口径：emoji 记 1，不按 UTF-16 的 2 计，否则插入/删除位置会错。
  const emoji = LH_DOC.diffRuns('A😀B', 'AB');
  const del = emoji.find((r) => r.type === 'del');
  assert.equal(del.text, '😀');
  assert.equal(del.oldStart, 1);
  assert.equal(del.oldEnd, 2);
  assert.equal(del.draftStart, 1);
});

test('applyDiffAction：红字复活 / 绿字删除 / 白字替换，索引越界与错型都拒绝', () => {
  const revive = LH_DOC.applyDiffAction('ABC', 'AC', 1, 'revive-del');
  assert.equal(revive.ok, true);
  assert.equal(revive.draft, 'ABC');
  assert.equal(revive.changed, true);

  const insDiff = LH_DOC.diffRuns('ABC', 'ABXC');
  const insIndex = insDiff.findIndex((r) => r.type === 'ins');
  const drop = LH_DOC.applyDiffAction('ABC', 'ABXC', insIndex, 'drop-ins');
  assert.equal(drop.ok, true);
  assert.equal(drop.draft, 'ABC');

  const eqIndex = LH_DOC.diffRuns('ABC', 'ABXC').findIndex((r) => r.type === 'eq');
  const replace = LH_DOC.applyDiffAction('ABC', 'ABXC', eqIndex, 'replace-eq', 'A!');
  assert.equal(replace.ok, true);
  assert.equal(replace.draft, 'A!XC');

  assert.equal(LH_DOC.applyDiffAction('ABC', 'AC', 99, 'revive-del').reason, 'bad-index');
  assert.equal(LH_DOC.applyDiffAction('ABC', 'AC', 0, 'drop-ins').reason, 'not-ins');
  assert.equal(LH_DOC.applyDiffAction('ABC', 'AC', 1, 'replace-eq', 'x').reason, 'not-eq');
  assert.equal(LH_DOC.applyDiffAction('ABC', 'AC', 1, 'nope').reason, 'bad-action');
});

test('编辑：rev 递增、历史入栈、只改目标块', () => {
  const doc = LH_DOC.createDoc(minimal);
  const target = doc.blocks.find((b) => b.type === 'paragraph');
  const beforeIds = doc.blocks.map((b) => b.id);

  const next = LH_DOC.applyBlockEdit(doc, target.id, '改写后的第一段。', { op: 'expand', ts: 1000 });
  const changed = LH_DOC.findBlock(next, target.id);

  assert.equal(changed.text, '改写后的第一段。');
  assert.equal(changed.rev, 1);
  assert.equal(changed.history.length, 1);
  assert.equal(changed.history[0].op, 'expand');
  assert.deepEqual(next.blocks.map((b) => b.id), beforeIds);
  assert.equal(LH_DOC.findBlock(doc, target.id).text, target.text, '原 doc 不能被修改');
});

test('编辑：改标题会同步刷新大纲；无变化时返回原对象', () => {
  const doc = LH_DOC.createDoc(minimal);
  const h2 = doc.blocks.find((b) => b.type === 'heading' && b.level === 2);

  const next = LH_DOC.applyBlockEdit(doc, h2.id, '新的小节名');
  const titles = [];
  const walk = (nodes) => nodes.forEach((n) => { titles.push(n.title); walk(n.children); });
  walk(next.outline);

  assert.ok(titles.includes('新的小节名'));
  assert.ok(!titles.includes('小节'));
  assert.equal(LH_DOC.applyBlockEdit(doc, h2.id, h2.text), doc);

  // H1 同时是 doc.title：改 H1 必须把头部标题一起改掉。
  const h1 = doc.blocks.find((b) => b.type === 'heading' && b.level === 1);
  const nextH1 = LH_DOC.applyBlockEdit(doc, h1.id, '新的总标题');
  assert.equal(nextH1.title, '新的总标题');
  assert.ok(LH_DOC.flattenOutline(nextH1.outline).some((n) => n.title === '新的总标题'));
});

test('编辑：code/table/raw 的 raw 与 text 同步，序列化不会输出旧内容', () => {
  const doc = LH_DOC.createDoc(
    '# 标题\n\n```js\nconsole.log(1)\n```\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n[^1]: 旧注释',
  );
  const code = doc.blocks.find((b) => b.type === 'code');
  const table = doc.blocks.find((b) => b.type === 'table');
  const raw = doc.blocks.find((b) => b.type === 'raw');
  assert.ok(code && table && raw);

  const nextCode = LH_DOC.applyBlockEdit(doc, code.id, '```js\nconsole.log(2)\n```');
  const codeBlock = LH_DOC.findBlock(nextCode, code.id);
  assert.equal(codeBlock.raw, codeBlock.text, 'code 的 raw 必须跟着 text 改，否则导出读旧 raw');
  assert.match(LH_DOC.serializeDoc(nextCode), /console\.log\(2\)/);
  assert.doesNotMatch(LH_DOC.serializeDoc(nextCode), /console\.log\(1\)/);

  const nextTable = LH_DOC.applyBlockEdit(nextCode, table.id, '| a | b |\n|---|---|\n| 3 | 4 |');
  assert.match(LH_DOC.serializeDoc(nextTable), /\| 3 \| 4 \|/);
  assert.doesNotMatch(LH_DOC.serializeDoc(nextTable), /\| 1 \| 2 \|/);

  const nextRaw = LH_DOC.applyBlockEdit(nextTable, raw.id, '[^1]: 新注释');
  assert.match(LH_DOC.serializeDoc(nextRaw), /新注释/);
  assert.doesNotMatch(LH_DOC.serializeDoc(nextRaw), /旧注释/);
});

test('编辑：未知块 id 抛错', () => {
  const doc = LH_DOC.createDoc(minimal);
  assert.throws(() => LH_DOC.applyBlockEdit(doc, 'b99-99', 'x'), /找不到块/);
});

test('校验：正常文档通过，重复 id 被拦下', () => {
  const doc = LH_DOC.createDoc(minimal);
  assert.deepEqual(LH_DOC.validateDoc(doc), { ok: true, errors: [] });

  const broken = JSON.parse(JSON.stringify(doc));
  broken.blocks[1].id = broken.blocks[0].id;
  const result = LH_DOC.validateDoc(broken);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes('重复')));
});

test('换行：CRLF 与 CR 都会被归一化', () => {
  const blocks = LH_DOC.parseMarkdown('# 标题\r\n\r\n第一段\r\n');
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].type, 'heading');
  assert.equal(blocks[1].type, 'paragraph');
});
