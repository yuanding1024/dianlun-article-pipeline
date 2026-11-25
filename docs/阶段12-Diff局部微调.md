# 阶段 12 · Diff 态局部微调（红/绿/白与全文兜底）

日期：2026-11-25 · 状态：**P0–P2 实现完成（待真机验收）**
范围：L2 Diff 态；P3 行内 `contentEditable` 暂搁置。

## 0. 目标与边界

用户不满「AI 多删/多加几个字，只能整段接受或拒绝」。本阶段允许在**保留红绿 Diff 样式**的前提下：

- 点红字 → 把 AI 删掉的文字插回合成文本（复活）；
- 点绿字 → 把 AI 新增的文字从合成文本删掉；
- 点白字 → 该片段就地变 textarea，可直接改字/补字；
- Diff 条「微调全文」→ 任意位置自由输入（兜底）；
- 【接受】写回的是**最终合成文本 `draft`**，不是 AI 原始 `edit.result`。

**不做**：点红字二次取消（Toggle）。复活后它变白字，点错用 `Ctrl/Cmd+Z` 撤销。

## 1. 数据模型（`20-l1-core.js`）

Diff 态新增：

```js
{
  state: 'diff',
  result: 'AI 原始结果',   // 保留，用于“重置/重新改写”的对照
  draft: '当前合成文本',   // 接受写回的唯一真源
  manual: false,           // draft !== result 时自动为 true
  draftHistory: [{text, ts}] // Diff 内手动微调的撤销栈（上限 20）
}
```

- `streamEdit` 的 `done` 同时写 `result` / `draft` / `manual:false` / `draftHistory:[]`；
- 新改写请求开始时清空 draft 与历史；
- `acceptEdit` 写 `edit.draft ?? edit.result`，旧文本仍进阶段 5 的 undo 栈；
- `rejectEdit` / `resetEdit` / 换稿清空 draft 与 draftHistory。

## 2. 纯函数（`10-doc-model.js`）

`diffChars` 的返回形状**不改**（已有调用方依赖 `{type,text}`），新增：

```js
diffRuns(oldText, newText)
// → [{ type:'eq'|'del'|'ins', text,
//      oldStart, oldEnd, draftStart, draftEnd }]

applyDiffAction(oldText, draft, index, action, payload)
// action: revive-del | drop-ins | replace-eq
// → { ok, draft, changed, reason? }
```

- 偏移统一用 `Array.from` 的**码点**口径，emoji/代理对不会被算成两个位置；
- `del` 的 `draftStart === draftEnd`，表示“插回点”；
- 每次操作都基于**当前 draft** 重算 runs，避免索引与文本错位。

## 3. 交互（`40-doc-view.js`）

### 3.1 红/绿点击（P1）

- 红字 `role=button`、`tabIndex=0`、`title="点击恢复这段被 AI 删除的文字"`；
- 绿字 `title="点击删除这段 AI 新增的文字"`；
- 点击/`Enter`/`Space` → `LH_L1.applyDiffClick(blockId, index, action)` → 重算 Diff；
- 双击保护：第二次 click 的 `detail > 1` 直接忽略，避免同一动作执行两遍；
- 点击后把焦点拉回块容器，保证 `Ctrl+Z` 有落点。

### 3.2 白字片段（P2）

- 白字 `title="点击编辑这段未改动的文字（可直接补字）"`；
- 点击后该片段就地变**受控 textarea**（不是 `contentEditable`）；
- 输入过程不重算 Diff；失焦 / `Ctrl+Enter` 提交，`Esc` 取消；
- 提交走 `applyDiffEdit(..., 'replace-eq', text)`，保留周围红绿样式。

### 3.3 微调全文（P2 兜底）

- Diff 条「微调全文」展开受控 textarea，内容 = 当前 `draft`；
- 失焦 / `Ctrl+Enter` 应用；再点「收起微调」或直接接受。
- 输入期间不逐键重算 Diff（避免卡顿/重排）；应用后上方 Diff 按最终文本重算。

### 3.4 放弃微调并重新改写

- `manual=true` 时，Diff 条出现「重新改写（放弃微调）」；
- 点击 → 开始新流，并显示内联提示：**「已放弃手动微调，应用新的 AI 改写」**；
- 不做确认弹窗。

### 3.5 与阶段 10 双击直改的互斥

Diff 态下块级双击直改被禁用（提示「当前处于对比状态，请先接受或拒绝」），
避免 `manualEdit` 写原稿与 Diff `draft` 互相覆盖。

## 4. Ctrl+Z 优先级

根节点 `Ctrl/Cmd+Z`：

1. 先 `LH_L1.undoLastDraft()`：跨块找 `draftHistory` 栈顶 `ts` 最新者，撤销一次 Diff 手动微调；
2. 没有可撤销的微调时，回落到阶段 5 的 `undoLast()`（撤销已接受的改写）。

两条栈刻意分开：Diff 微调不是“接受”，不能污染阶段 5 的 undo 栈。

## 5. 测试

- `tests/doc-model.test.mjs`：`diffRuns` 偏移（含 emoji 码点）、`applyDiffAction` 三种动作与错误分支。
- `tests/l1-core.test.mjs`：draft 初始化 / 新流重置 / 红绿白操作 / 接受写回 draft / `undoLastDraft`（含显式 state）。
- `tests/l1-ui-smoke.mjs`：红字复活、绿字删除、根 Ctrl+Z、放弃微调内联提示、白字就地 textarea、全文兜底、接受写回合成文本。
- `tests/bundle-smoke.mjs`：`diffRuns` / `setEditDraft` / `applyDiffClick` / `undoLastDraft` 导出面。

## 6. 残余边界（如实）

- P2 白字编辑是**片段级**，不能跨红/绿边界连续输入；任意位置补字用「微调全文」。
- 全文兜底在失焦/`Ctrl+Enter` 时才重算 Diff，不做逐键重算。
- `draftHistory` 与接受 undo 栈都是内存态，刷新页面即失。
- 真机需重点验证：中文输入法、光标、双击红绿字、接受时焦点仍在 textarea。
