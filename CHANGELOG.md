# 变更记录

> 本文件从 v20（阶段 1 起）开始维护，按**阶段**记录，不按语义化版本号——版本号统一以
> `package.json` 为准（当前 `19.27.21`，正式发版时再 bump）。
> 更早的版本线（`2.5.2-dsh.*` 与 v19.x）发布在 npm 与历史仓库，未逐条迁移到这里。

## 阶段 9（候选，未开工）

- 大纲拖拽排序、分栏拖拽、块内自由编辑
- 撤销栈持久化与 redo、多工作区选择

## 阶段 7–8 · 2026-11-23（tag `phase-8-accepted`）

### 新增

- **四格式导出**：Word / PDF / Markdown / TXT，头部导出下拉，失败走内联提示（不再用 `window.alert`）；PDF 走浏览器打印，排版与外发文件一致。
- **新手引导**：首次打开 L1 控制台弹出三步卡片（快速开局 / 段落手术 / 安全与导出），点「开始使用」后写 `localStorage['lunheng_has_seen_guide']='1'`，不再打扰。
- **L2 字数预警**：头部徽标改为「当前 / 目标 字」，超目标 15% 标红并提示逐段【精简】；阈值用整数交叉相乘判定，避开浮点边界。
- **「新建 / 覆盖」二选一弹窗**：替换浏览器原生 `confirm`，新建分配秒级 `projectId`、旧稿进历史。
- **Ctrl/Cmd+S 手动保存**：不等 2 秒防抖，立刻落盘并给内联提示。

### 修复

- **初稿字数失控**：旧版结构要求「3–5 个二级章节；每节 3–6 段；每段 150–300 字」，三乘下限即 1350 字——600 字目标注定写爆。改为由总字数反推结构的 `draftWordBudget()`，并保证「段数 × 每段上限 ≤ 硬上限」（目标 +100，夹在 20000 内）；提示词补【字数严苛要求】与逐段字数预算。
- **导出链接 XSS**：`[标签](URL)` 此前原样拼进 `href`，`javascript:` / `data:` 会被浏览器执行。改为 scheme 白名单（`http`/`https`/`mailto` + 相对路径），其余退化为纯文本，并附 `rel="noopener noreferrer"`。

### 变更

- README 重写为面向访客的产品说明（两级工作台 / BYOK / 本地存盘 / 四格式导出 / 零依赖开发规范）。
- `.gitignore` 补齐运行期产物与凭据：`run/`、`evidence-pool/`、`credentials.json`、`.env*`、`*.tgz`。
- 文档内所有写死的本机绝对路径替换为通用占位符（开源前脱敏）。

## 阶段 4–6 · 2026-11-22（tag `phase-6-accepted`）

- **UI 搬家**：拆除 `conversation.input.dock` 注册；L1 表单与 L2 预览台共用 `sidebar.panellist` + `main`，生成后原地切换。
- **段落手术**：每块悬停工具条【扩写 / 精简 / 学术化 / 重写】，红绿 diff + 接受 / 拒绝，撤销栈 20 步。
- **BYOK**：DeepSeek / Kimi 双 provider，Key 只写 `~/.dsh/lunheng/credentials.json`，响应只回 `configured`。
- **本地存盘**：`/lunheng-doc` 写 `run/<projectId>/doc.json`，2 秒防抖 autosave + 失焦 flush，左侧历史文稿切换。

## 阶段 1–3 · 2026-11（tag `phase-3-accepted`）

- 快速初稿控制台（30 个场景 × 5 种语气 × 2 个模型）、`/lunheng-edit/draft` SSE 流式初稿。
- Markdown → Block 文档模型、大纲树、按块隔离的改写状态机。
- L2 只读预览台与 280px 大纲导航。
