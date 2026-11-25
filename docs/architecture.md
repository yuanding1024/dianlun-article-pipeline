# 架构说明

## 角色

| 角色 | 编号 | 职责 |
|---|---|---|
| 主控 | T0 | 定题、拆解、派发、阶段闸门（T2.5/T7.5）、终检（M 门）、状态机 |
| 文献检索员 | T1 | 文献卡 [Lxx]（可信度 A/B/C + GB/T 7714）+ 先行者清单 |
| 数据检索员 | T2 | 数据卡 [Dxx]（🟢🟡🔴 时效 + 信任级别 + 冲突口径并列） |
| 案例检索员 | T3 | 案例卡 [Cxx]（事件结构 + 多方立场 + ≥2 来源，任何量级必 spawn） |
| 分析员 | T4 | 分析大纲（论点-论据映射 + 反方论证规划 + 三角验证） |
| 写手 | T5 | 初稿（引用/数据/案例全标编号） |
| 批判伙伴 | T6 | 批判报告（C1-C7 反方攻击） |
| 审计员 | T7 | 审计报告（G0-G14，只审不改） |
| 终检 | T8 | 主控亲完成（M 门 + 定稿 + 证据包；有角色卡 `references/agents/08-终检-finalizer.md`，但**执行者 = 主控本人不 spawn**） |
| 同行评审 | T9 | 审稿报告（6 维度评分 + 期刊匹配 Top 3，可选） |

编号 = 阶段顺序（T1-T3 检索 / T4-T5 加工 / T6-T9 防御）。

## 三角验证

任何核心论点必须能映射到三类证据至少两项：

- [Lxx] 学术依据 + [Dxx] 量级数据 + [Cxx] 具体事件

缺角就标缺口，严禁编造。

## 审计 G0-G14 + M 门

G0 覆盖度 / G0.5 视角一致性 / G1 分级核验（C 级 100% web_search 实测）/ G2 数据溯源 / G2.5 案例核验 / G3 逻辑 / G4 格式 / G4-2 文末四节 / G5 规范 / G6 论据自标 / G7 原创性 / G8 成品度 / G9 时序 / G10 一致性 / G11 时效 / G12 信任级别一致性 / G13 AI 使用披露 / G14 中文 AI 痕迹闸（8 类检测维度；Phase 4.6 串行）。

终检前主控跑 **M 门**（`references/_shared/M-Gate-Algorithm.md`）：**总 26 项 = 机检 25 项（M-Form 11 项 + M-Exist 12 项 + M-Integrity-1 + M-Fact-1）+ 人工 1 项（M-Integrity-2）**，LLM 兜底执行，产出 `final/M-Gate-Report.json`，exit 0 才交付。

## 原创性保证

T1 先行者检索 → T4 差异点声明 → T7 G7 原创性审计，防止「重复/改写已公开文章」。

## 跨项目证据素材池（v19.6.6：此前架构文档零提及）

```
项目① run/<项目名>/ ──Phase 5 pool-extract──▶ <工作区根>/evidence-pool/      ← 跨项目、长期（A 轨）
项目② Phase 0.5 pool-query ──命中──▶ 注入 T1/T2/T3 派发话术（复用不绕过三角验证 / G8 / G7）
```

- **落点**：`<工作区根>/evidence-pool/`（与 `run/` 平级）+ `raw/{books,datasets,papers,misc}/`（主人预设原件，**只读**）+ 四个池文件（`literature` / `data` / `cases` / `databases`.json）+ `index.md`（人类视图）+ `manifest.json`（**派生量**，一律由池文件重算）。
- **与项目内两条路的区别**：池是 **A 轨**（跨项目复用）；`run/<项目>/materials/` + `主人投喂清单.md` 是 **B 轨**（本项目一次性）。两者互不替代。
- **三个脚本**：`pool-query.mjs`（Phase 0 显形 + Phase 0.5 查池）/ `pool-extract.mjs`（Phase 5 回写）/ `pool-report.mjs`（统计），均属随包白名单；**不随包分发的是数据**。
- 机制真源 = [`../skills/lunheng-article-pipeline/references/_shared/素材池.md`](../skills/lunheng-article-pipeline/references/_shared/素材池.md)。

## 机制全景图（v19.19.0 起随包）

Mermaid 源码 4 张图（装载面 / 编排面 / 门禁面 / 修订回环）：[`机制全景.mmd`](../skills/lunheng-article-pipeline/references/_shared/机制全景.mmd)。装包即可读，**不需要**仓库外的 6 视图 HTML；图内数字核对记录留在维护者的 `diagrams/_facts/`（不随包）。

## DSH 适配

技能以「bundle」形态发布，两部分各司其职：**包入口 `lib/index.js`** 经 `ctx.skills.register()` 注册**两个技能**（`lunheng-article-pipeline` 主技能 + `lunheng-commands` 内嵌子技能；`resourceBase` 指向随包的 `skills/lunheng-article-pipeline/`，故角色卡/模板/脚本的相对引用在任意 cwd 下可解析，且注册即 effect、卸载自动清理）；**`cordis.patch.yml`**（由 `package.json` 的 `dsh.bundle.patch` 声明）只叠加 3 档 subagent 工具。工具集由 DSH Agent 预设决定，模型路由由 `settings.yaml` 配置。

## lib/ 的运行时半边（v19.6.1 补：此前本节只讲注册面，另一半无声明）

> **为什么补**：2026-10-15 全量审计 **P2-14** 实测——本节此前只描述「注册技能 + patch 工具」，对
> `lib/` 里**随包发货的另外约四百 KB**（守卫 / 工具 / 命令 / 监听器 / 面板 / 浏览器半边）**一个词都没提**
> （`panel` / `guard` / `写保护` / `命令` / `监听` / `client` 关键词命中全为 0）。架构文档只覆盖一半注册面
> ＝读者无法据它判断「装了这个包会在宿主里多出哪些面」。

| 模块 | 作用 | 默认 | 关闭方式 |
|---|---|---|---|
| `lib/index.js` 的 **H2/H4 监听器** | `tools/post-execute` 上做伦理脱敏**标记**（默认**不改写**正文）；`system-prompt/assemble` 上追加「变更面」提示（本次行为变更条数 + CHANGELOG 锚点；数据源 = **随包的** `lib/change-surface.json`，开发树无该文件时回退读仓库根 `CHANGELOG.md`） | 开 | `Config.ethicsHook: false` |
| `lib/guard.js` **机制文件写保护** | 经 `ctx.tools.guard()` 全局否决命中**受保护根**的写调用（技能副本 / `lib/` / 仓库 `scripts/` / `cordis.patch.yml`；写工具**与**登记过的写参数） | 开 | 主人授权：env `LUNHENG_ALLOW_MECH_EDIT=1`（或 profile 里的同名开关） |
| `lib/tools.js` **原生工具 ×4** | `lunheng_m_gate` / `lunheng_char_count` / `lunheng_handoff_check` / `lunheng_ethics_sanitize`（前三个薄包装随包脚本；`m_gate` 可写门报告，受**可写范围围栏**） | 宿主有 `tools` 服务即注册 | 宿主不含 `tools` 服务时自动降级 |
| `lib/commands.js` **人类命令** | `/lunheng-status`（读单项目进展）/ `/lunheng-stats`（跨项目遥测看板）/ 子技能侧的 `/lunheng-*` 路由 | 开 | 无需开关 |
| `lib/panel.mjs` **运行面板（只读 HTTP 读面）** | 在宿主 `ctx.webServer` 上挂 `prefix` 路由 `/lunheng-panel/*`：`/ping`、`/plugin-info`（插件详情只读信息面）、`/projects`、`/snapshot`、`/file`（只读下载项目内产物）、`/events`（SSE） | **开**（v18.93.0 起「装完即用」） | `Config.panel: false` 或 `LUNHENG_PANEL=0` |
| `lib/edit.mjs` **模型桥（v20 阶段 2/3/4 + BYOK）** | 在宿主 `ctx.webServer` 上挂**独立** `prefix` 路由 `/lunheng-edit`：`GET /status`（只读状态，不回传 Key）、`POST /edit`（SSE 流式段落改写）、`POST /draft`（SSE 流式初稿，输出 Markdown）、`POST /keys`（合并写入本地凭据，响应只回 `configured`）。凭据支持 `{deepseek,kimi}` 嵌套或旧平铺格式；读文件或 `DEEPSEEK_API_KEY` / `MOONSHOT_API_KEY`；按请求 `model` 路由到 DeepSeek `https://api.deepseek.com` 或 Kimi `https://api.moonshot.cn/v1`；一个 Key 都没有时 echo（不联网） | **开**（默认；无 Key 只 echo） | `Config.edit: false` 或 `LUNHENG_EDIT=0`；`editProvider` 可强制 `echo` / `deepseek` / `kimi` |
| `lib/storage.mjs` **本地文稿仓库（v20 阶段 6）** | 在宿主 `ctx.webServer` 上挂**独立** `prefix` 路由 `/lunheng-doc`：`POST /save`（写 `<工作区>/run/<id>/doc.json`）、`GET /list`、`GET /read?id=`、`POST /delete?id=`。id 白名单 + `run-path-fence` 物理层校验；1 MB 请求体；只写/删 doc.json，不碰其它 run 产物；工作区根来自 `panelRoots(ctx)` | **开**（默认） | `Config.docStorage: false` 或 `LUNHENG_DOC_STORAGE=0` |
| `lib/client.js` + L1/L2 | 浏览器半边：**L1 表单与 L2 预览台共用 `sidebar.panellist` + `main`**（点侧栏「论衡运行」进入表单，生成后原地切预览；**不占用** `conversation.input.dock`）；L1 = 30 个分组场景 + 语气 + 模型 + 长要求 + **真实背景/素材** + ⚙️ Key 设置 +「切换工作台」，有旧稿时用自绘「新建 / 覆盖」二选一弹窗（新建换秒级 `projectId`、旧稿留历史；覆盖沿用原 id）；预览台 = 280px 大纲 + 历史文稿 + 分块正文 + 悬停【扩写/精简/学术化/重写】+ **双击段落直接编辑** + diff + 撤销 +「切换工作台」+ **导出下拉（Word `.doc` / PDF 打印 / Markdown / TXT，零依赖，见 `src/parts/50-export.js`）** + Ctrl/Cmd+S 手动保存。草稿主存储为 `/lunheng-doc`（2 s 防抖 autosave + 失焦 flush + `saveNow()` 立即落盘），localStorage 仅降级备份；生成/改写走 `/lunheng-edit`，Key 只经 `/keys` 上行、不回显 | 随面板 | 同面板 |

**共同口径**：以上模块都**零第三方依赖**；除模型桥（仅在用户点生成/改写时把**当前段落或题目**发往用户配置的模型服务）外，**不主动外发网络请求**；项目数据面默认只读，**唯一客户端写面 = `/lunheng-doc` 写 `run/<id>/doc.json`**。写盘例外逐条写明：`lunheng_m_gate` 传 `report` 时写门报告（受可写范围围栏）；面板注册与诊断经 `writePanelStatus()` 写 `lunheng-panel-status.json`（不含项目内容）；监听器默认只标记。所有路径判定统一走 `lib/run-path-fence.mjs` 的**三层围栏**（词法 → 结构 → realpath 物理层），**新入口不得自写一套**（审计 §优化方向 2）。逐项信任边界与残余风险见 [`SECURITY.md`](../SECURITY.md)。

## v20 阶段 13 增补（纯文本复制）

阶段 13 **纯客户端，无 HTTP 面**：

| 关注点 | 落点 | 机制 |
|---|---|---|
| 纯文本口径 | `10-doc-model.js` 的 `toPlainText` / `extractSectionText` | `toPlainText` 逐块取 `text`、单 `\n`、跳过 `hr`/空块；`extractSectionText` 从标题起，到下一个同级/更高级标题前截断（含子节）；两者共用 `blockPlainText`，不输出 Markdown 标记 |
| 剪贴板 | `40-doc-view.js` 的 `lhCopyText` | 优先 `navigator.clipboard.writeText`；不可用/被拒时退回只读 textarea + `execCommand('copy')`，永不 reject |
| 交互 | `40-doc-view.js` | 正文段落【复制】只写 `block.text`；标题【复制】写 `extractSectionText`；顶部「导出」旁【复制全文】写 `toPlainText(doc)`；成功后底部 Toast 2 秒自动消失 |
| 样式边界 | 设计如此 | 只写字符串纯文本，不生成 `text/html`，不经过选区/`innerText`，因此不会把网页背景与反色字体带进 Word/WPS |

## v20 阶段 12 增补（Diff 态局部微调）

阶段 12 **没有新增 HTTP 面、没有改 diffChars 算法**，只在 Diff 态增加一份可编辑的 `draft`：

| 关注点 | 落点 | 机制 |
|---|---|---|
| 合成文本 | `20-l1-core.js` 的 edit state | Diff 态新增 `draft`（接受写回真源）、`manual`、`draftHistory`；`streamEdit` done 初始化，`acceptEdit` 写 `draft ?? result` |
| 片段偏移 | `10-doc-model.js` | 新增 `diffRuns`（复用 `diffChars`，补码点级 `oldStart/draftStart`）与 `applyDiffAction`（revive-del / drop-ins / replace-eq） |
| 交互 | `40-doc-view.js` | 红字点击复活、绿字点击删除、白字点击就地 textarea、Diff 条「微调全文」兜底；红绿 span 有 `role=button` 与键盘可达 |
| 撤销 | `20-l1-core.js` + 根节点 `Ctrl/Cmd+Z` | `draftHistory`（上限 20）独立于阶段 5 接受 undo；根节点先 `undoLastDraft()`，无微调再 `undoLast()` |
| 重新改写 | Diff 条 + `begin()` | `manual=true` 时出现「重新改写（放弃微调）」；新流开始后内联提示「已放弃手动微调，应用新的 AI 改写」 |
| 互斥 | `40-doc-view.js` | Diff 态禁用阶段 10 块级双击直改，避免 `manualEdit` 与 `draft` 互相覆盖 |

## v20 阶段 11 增补（人类风格润色）

阶段 11 **没有新增任何 HTTP 面**，只在既有 `/lunheng-edit/edit` 的操作白名单里增加 `humanize`：

| 关注点 | 落点 | 机制 |
|---|---|---|
| 操作白名单 | `lib/edit.mjs` 的 `OP_SPEC` | 新增 `humanize`（label「人类风格润色」）；`validateEditPayload` / `buildEditRequest` / `/status.ops` 自动跟随 |
| Prompt | `lib/edit.mjs` 的 `buildMessages()` + `requestTemperature()` | 四条指令：Burstiness（长短句交错/极短句）、Perplexity（替换高频连接词）、倒装/破折号/语序调整等随机性、不得改变原意或编造事实；默认 style 特化为「自然的人类写作风格」；采样温度 0.7 → 0.95 |
| UI | `20-l1-core.js` 的 `EDIT_OPS` + `40-doc-view.js` 工具条 | 仅在 L2 悬停工具条追加第五个按钮；`title` 为合规预期管理文案；点击复用 `streamEdit`，结果走既有红绿 diff / 接受 / 拒绝 / 撤销 |
| 产品边界 | UI title + `docs/阶段11-人类风格润色.md` | 明确「并非绝对免检」，不承诺绕过任何检测器，不针对特定平台做对抗优化 |

## v20 阶段 10 增补（真实素材 / 段落直改）

阶段 10 同样**没有新增任何 HTTP 面**；改动落在「请求字段 + 提示词 + 客户端交互」三处：

| 关注点 | 落点 | 机制 |
|---|---|---|
| 真实背景素材 | `30-l1-console.js` + `20-l1-core.js` + `lib/edit.mjs` | L1「详细要求」下新增多行 textarea（`rawMaterial`，上限 10000 字）；随 `/draft` 上行，宿主 `buildDraftMessages()` 把素材单独成段放在「详细要求」之前，指令「请基于以下真实的背景素材进行写作，不要凭空捏造事实」；落稿时写入 `doc.meta.rawMaterial`，历史稿可回看 |
| 段落内直接编辑 | `40-doc-view.js` + `20-l1-core.js` | 双击正文块进入 textarea 编辑态（工具条/撤销收起）；blur / Ctrl+Enter / Esc 三条出口有变化即提交；`LH_L1.manualEdit()` 走 `applyBlockEdit`（rev+1 / history / 标题重建 outline）并把旧文本压入既有 undo 栈（上限 20），清本块 diff；随后 `setDoc(..., {keepEdits:true})` 触发 2 s 防抖保存 |

**外发面无变化**：素材与段落文本仍然只在用户点「生成初稿 / 改写」时，随该次请求发往用户配置的模型服务；直改本身不联网。逐项字段与边界见 [`阶段10-素材输入与段落直改.md`](阶段10-素材输入与段落直改.md)。

## v20 阶段 7–8 增补（导出 / 字数 / 引导）

阶段 7 与阶段 8 **没有新增任何 HTTP 面**，改动全部落在「提示词组装 + 客户端渲染 + 导出序列化」三处：

| 关注点 | 落点 | 机制 |
|---|---|---|
| 初稿字数 | `lib/edit.mjs` 的 `draftWordBudget()` | 由目标字数反推章节数 / 节内段数 / 段落字数带，并保证 `段数 × 每段上限 ≤ 硬上限`（目标 +100，夹在 20000 内）。旧版写死「3–5 节 × 每节 3–6 段 × 每段 150–300 字」，下限 1350 字——600 字目标注定写爆，这是「模型不听话」的真实根因 |
| 字数预警 | `src/parts/40-doc-view.js` 的 `wordOverState()` | 实际汉字数 > 目标 × 115% 时徽标标红 + 提示【精简】；用整数交叉相乘判阈值，不做 `0.15` 浮点比较；导入稿（`meta.words=0`）不告警 |
| 新手引导 | `src/parts/30-l1-console.js` + `20-l1-core.js` | 首次打开 L1 弹三步卡片；点「开始使用」写 `localStorage['lunheng_has_seen_guide']='1'`，之后不再弹 |
| 导出序列化 | `src/parts/50-export.js` | 纯客户端：Block → Markdown / TXT / HTML / Word-HTML，**不写盘、不联网**；`escapeHtml` 全转义，`[标签](URL)` 只放行 `http/https/mailto` 与相对路径（`safeHref`），`javascript:` / `data:` 退化为纯文本 |

