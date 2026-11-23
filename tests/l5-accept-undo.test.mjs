/**
 * 阶段 5：接受写回 / 拒绝 / 撤销的纯逻辑单测。
 *
 * 与 l1-core.test.mjs 同一套 harness：直接 eval 发布时会随包发出去的 src/parts 源码，
 * 不 mock 任何内部函数——测的就是将来拼进 lib/client.js 的那段代码。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const docSrc = readFileSync(new URL('../src/parts/10-doc-model.js', import.meta.url), 'utf8');
const l1Src = readFileSync(new URL('../src/parts/20-l1-core.js', import.meta.url), 'utf8');
const { LH_DOC, LH_L1 } = new Function(docSrc + '\n' + l1Src + '\nreturn { LH_DOC, LH_L1 };')();

function makeDoc() {
  return LH_DOC.createDoc('# 标题\n\n## 一、引言\n\n甲段。\n\n## 二、分析\n\n乙段。');
}

function makeState(doc) {
  return { doc: doc, edits: Object.create(null), undo: Object.create(null) };
}

function setDiff(state, blockId, result, op) {
  state.edits[blockId] = {
    blockId: blockId,
    state: 'diff',
    op: op || 'expand',
    source: '旧文本',
    result: result,
  };
}

function block(doc, id) {
  return doc.blocks.find((b) => b.id === id);
}

test('接受写回：text 更新、rev+1、history 追加', () => {
  const doc = makeDoc();
  const target = doc.blocks.find((b) => b.text === '甲段。');
  const state = makeState(doc);
  setDiff(state, target.id, '甲段（改写后）。', 'expand');

  const res = LH_L1.acceptEdit(state, target.id);
  assert.equal(res.ok, true);
  assert.equal(res.state, state, '返回的 state 应包含写回后的 doc/undo/edits');
  assert.equal(res.changed, true);

  const after = block(res.state.doc, target.id);
  assert.equal(after.text, '甲段（改写后）。');
  assert.equal(after.rev, (target.rev || 0) + 1);
  assert.equal(after.history.length, 1);
  assert.equal(after.history[0].op, 'expand');
  assert.equal(after.history[0].from, '甲段。');
  assert.equal(after.history[0].to, '甲段（改写后）。');

  assert.equal(state.edits[target.id], undefined, '接受后该块 edit 应清空');
  assert.equal(state.undo[target.id].length, 1, '旧文本应进 undo 栈');
  assert.equal(state.undo[target.id][0].text, '甲段。');
});

test('接受标题块：outline.title 同步', () => {
  const doc = makeDoc();
  const h2 = doc.blocks.find((b) => b.type === 'heading' && b.level === 2);
  assert.equal(h2.text, '一、引言');
  const state = makeState(doc);
  setDiff(state, h2.id, '一、问题提出', 'rewrite');

  const res = LH_L1.acceptEdit(state, h2.id);
  assert.equal(res.ok, true);
  assert.equal(block(res.state.doc, h2.id).text, '一、问题提出');

  const titles = [];
  const walk = (nodes) => nodes.forEach((n) => { titles.push(n.title); walk(n.children || []); });
  walk(res.state.doc.outline);
  assert.ok(titles.includes('一、问题提出'), '大纲应出现新标题');
  assert.ok(!titles.includes('一、引言'), '大纲不应保留旧标题');
});

test('拒绝 diff 态：doc 与 history 均不变，只清 edit', () => {
  const doc = makeDoc();
  const target = doc.blocks.find((b) => b.text === '甲段。');
  const state = makeState(doc);
  setDiff(state, target.id, '不该写回的文本', 'condense');
  const docBefore = state.doc;
  const historyBefore = block(state.doc, target.id).history;

  const res = LH_L1.rejectEdit(state, target.id);
  assert.equal(res.ok, true);
  assert.equal(state.doc, docBefore, '拒绝不能换 doc 对象');
  assert.equal(block(state.doc, target.id).text, '甲段。');
  assert.equal(block(state.doc, target.id).history, historyBefore);
  assert.equal(state.edits[target.id], undefined);
  assert.equal(Object.keys(state.undo).length, 0, '拒绝不得写入 undo 栈');

  const again = LH_L1.rejectEdit(state, target.id);
  assert.equal(again.ok, false);
  assert.equal(again.reason, 'no-edit');
});

test('撤销单块：恢复原文，快照出栈', () => {
  const doc = makeDoc();
  const target = doc.blocks.find((b) => b.text === '甲段。');
  const state = makeState(doc);
  setDiff(state, target.id, '甲段（改写后）。');
  const accepted = LH_L1.acceptEdit(state, target.id);
  assert.equal(accepted.ok, true);
  assert.equal(state.undo[target.id].length, 1);

  const res = LH_L1.undoBlock(state, target.id);
  assert.equal(res.ok, true);
  assert.equal(res.blockId, target.id);
  assert.equal(block(res.state.doc, target.id).text, '甲段。');
  assert.equal(state.undo[target.id].length, 0, '快照应出栈');

  const after = block(state.doc, target.id);
  assert.equal(after.rev, 2, '接受 + 撤销各 +1');
  assert.equal(after.history.length, 2);
  assert.equal(after.history[1].op, 'undo');

  const empty = LH_L1.undoBlock(state, target.id);
  assert.equal(empty.ok, false);
  assert.equal(empty.reason, 'empty');
});

test('撤销 21 次：栈长恒 ≤ UNDO_LIMIT（20）', () => {
  assert.equal(LH_L1.UNDO_LIMIT, 20);
  const doc = makeDoc();
  const target = doc.blocks.find((b) => b.text === '甲段。');
  const state = makeState(doc);
  const id = target.id;

  for (let i = 0; i < 21; i++) {
    setDiff(state, id, '第 ' + i + ' 版');
    const r = LH_L1.acceptEdit(state, id);
    assert.equal(r.ok, true);
    assert.ok(state.undo[id].length <= LH_L1.UNDO_LIMIT, '栈长不得超过上限');
  }
  assert.equal(state.undo[id].length, LH_L1.UNDO_LIMIT);

  let undone = 0;
  for (let i = 0; i < 25; i++) {
    const r = LH_L1.undoBlock(state, id);
    if (r.ok) undone += 1;
    assert.ok(state.undo[id].length <= LH_L1.UNDO_LIMIT);
  }
  assert.equal(undone, LH_L1.UNDO_LIMIT, '20 个快照应能撤销 20 次');
  assert.equal(state.undo[id].length, 0, '撤完后栈为空');
});

test('跨块 undoLast：回退 ts 最新的那块', () => {
  const doc = makeDoc();
  const a = doc.blocks.find((b) => b.text === '甲段。');
  const b = doc.blocks.find((b) => b.text === '乙段。');
  const state = makeState(doc);

  const realNow = Date.now;
  let clock = 1000;
  Date.now = () => clock++;
  try {
    setDiff(state, a.id, '甲段（改）。');
    assert.equal(LH_L1.acceptEdit(state, a.id).ok, true);
    setDiff(state, b.id, '乙段（改）。');
    assert.equal(LH_L1.acceptEdit(state, b.id).ok, true);

    assert.ok(state.undo[a.id][0].ts < state.undo[b.id][0].ts, '乙的快照应更新');

    const first = LH_L1.undoLast(state);
    assert.equal(first.ok, true);
    assert.equal(first.blockId, b.id, '应先回退最新接受的乙块');
    assert.equal(block(state.doc, b.id).text, '乙段。');
    assert.equal(block(state.doc, a.id).text, '甲段（改）。', '甲块保持写回结果');
    assert.equal(state.undo[b.id].length, 0);
    assert.equal(state.undo[a.id].length, 1);

    const second = LH_L1.undoLast(state);
    assert.equal(second.ok, true);
    assert.equal(second.blockId, a.id);
    assert.equal(block(state.doc, a.id).text, '甲段。');
    assert.equal(state.undo[a.id].length, 0);

    const empty = LH_L1.undoLast(state);
    assert.equal(empty.ok, false);
    assert.equal(empty.reason, 'empty');
  } finally {
    Date.now = realNow;
  }
});
