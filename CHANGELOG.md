# 变更记录

> 本文件从 v20（阶段 1 起）开始维护，按**阶段**记录；发布里程碑同时标出语义化版本号，
> 版本号统一以 `package.json` 为准（当前 `20.0.0`）。
> 更早的版本线（`2.5.2-dsh.*` 与 v19.x）发布在 npm 与历史仓库，未逐条迁移到这里。

## 阶段 13 · 2026-11-25（未发布）

### 新增

- **纯文本一键复制**：L2 段落工具条新增【复制】——正文段落只写 `block.text`，标题块写
  `LH_DOC.extractSectionText(doc, heading.id)`（标题 + 下方内容，到下一个同级/更高级标题前截断）；
  顶部「导出」旁新增【复制全文】（`LH_DOC.toPlainText(doc)`：逐块取 `text`、单换行拼接、跳过 hr/空块，
  不带 Markdown 标记）。两者都只调用 `navigator.clipboard.writeText`，不可用时退回 `execCommand('copy')`，
  成功后底部 Toast「已复制到剪贴板」。解决选中复制把网页背景/反色字体带进 Word 的问题。

## 阶段 12 · 2026-11-25（未发布）

### 新增

- **Diff 态局部微调**：L2 红绿 Diff 现在可交互——点红字恢复被 AI 删掉的文字，点绿字删除 AI 新增文字，
  点白字就地改字/补字；Diff 条另有「微调全文」兜底。新增 `draft` 作为接受写回真源，`result` 保留 AI 原稿；
  `diffRuns` / `applyDiffAction` 提供码点级片段偏移与纯操作。
- **Ctrl/Cmd+Z 优先撤销 Diff 微调**：`draftHistory` 与接受 undo 栈分离；点错红字/绿字可直接 Ctrl+Z 回退，
  没有微调时才回落到撤销已接受改写。
- **放弃微调并重新改写**：`manual=true` 时 Diff 条出现「重新改写（放弃微调）」，点击后内联提示
  「已放弃手动微调，应用新的 AI 改写」，不弹窗。

## 阶段 11 · 2026-11-25（未发布）

### 新增

- **人类风格润色（humanize）**：L2 段落悬停工具条新增第五个操作，复用 `streamEdit` 与红绿 diff。
  宿主 Prompt 定向破坏 AI 文本的统计特征：Burstiness（长短句交错 / 极短句）、Perplexity（替换「因此 /
  综上所述」等高频连接词）、倒装 / 破折号 / 语序调整等随机性；硬边界为不改变原意、不编造事实、引用标记
  原样保留。UI title 明确「并非绝对免检」。L1 控制台不新增入口。

## 20.0.0 · 2026-11-25（阶段 10，首个开源发布）

### 新增

- **真实背景/素材输入**：L1「详细要求」下方新增多行 textarea（`rawMaterial`，上限 10000 字）。素材随
  `/draft` 上行，宿主提示词把它单独成段、排在详细要求之前，并明确「请基于以下真实的背景素材进行写作，
  不要凭空捏造事实」；落稿时写入 `doc.meta.rawMaterial`，历史稿可回看。空素材不产生空段落。
- **段落内直接编辑**：双击 L2 正文块进入同字号 textarea（悬停工具条/撤销按钮收起），blur /
  `Ctrl+Enter` / `Esc` 三条出口有变化即提交；`LH_L1.manualEdit()` 复用 `applyBlockEdit`（text / rev+1 /
  history / 标题重建 outline），旧文本压入既有撤销栈（上限 20），并清掉该块残留 diff；随后
  `setDoc(..., {keepEdits:true})` 触发 2 秒防抖保存。标题直改后左侧大纲同步，`Ctrl+Z` 可回退。

### 变更

- `/status` 的 `draft` 增加 `maxRawMaterial: 10000`；`/draft` 请求体新增可选 `rawMaterial` 字段（向后兼容）。
- 新手引导第二步补一句「只想改一两个字时，双击段落直接编辑」。
- **全库版本统一 20.0.0**：`SKILL.md` frontmatter / 93 份技能文档 / 五语 README / 内嵌子技能版本声明全部对齐
  `package.json`；五语 README 结构镜像（8 个二级标题 / 20 行表格）；`consistency-check.mjs` 0 漂移。

## 阶段 9 · 2026-11-24（tag `phase-9-accepted`）

- **语气库 5 → 9 档**：`staid` 中规中矩 / `academic` 学术严谨 / `plain` 通俗易懂 / `formal` 官方正式 /
  `emotional` 情感充沛 / `positive` 积极向上 / `critical` 犀利深刻 / `viral` 活泼网感 / `humorous` 幽默风趣。
  新增四档各带独立提示词约束，补上「水课作业」「团日心得」「深度分析」「新媒体推文」这四类原来没有
  合适档位的场景——以前要么选学术严谨写得太累，要么选幽默风趣怕挂科。`official` 更名为 `formal`
  （用户指定的内部代号），旧存档里的 `official` 会回落默认档而不会报错。
- **「切换工作台」不再要求先有初稿**：`LHMainView` 此前用 `if (LH_L1.getDoc())` 拦掉切换，
  L1 还提示「先生成一份再切」——用户只想进 L2 翻历史文稿时被挡在门外。现在按钮任何时候都可点：
  无稿时 L2 正常显示左侧大纲与历史文稿，正文区给出空状态卡片（指路「点左侧历史文稿」或「回 L1 生成」），
  选中历史文稿后空状态消失、正文加载。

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
