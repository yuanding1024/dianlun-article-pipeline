# 论衡 v20 · 开发说明

这是**源码仓**，不是发布产物。发布到 npm 的包由这里的 `lib/client.js` 生成。

## 1. 目录

```
lunheng/
├─ src/
│  ├─ client.base.js        现有 lib/client.js 的干净底座（v19.27.21，不含本地补丁）
│  └─ parts/                会按文件名顺序注入 factory 的脚本片段
│     ├─ 10-doc-model.js    文档模型：Markdown ↔ 块、字数、diff、编辑、大纲扁平化（阶段 1/4）
│     ├─ 20-l1-core.js      L1 纯逻辑：场景、校验、清洗、Block 落地、仓库、SSE、改写状态机（阶段 3/4）
│     ├─ 30-l1-console.js   L1 表单（main 中央面板；新建/覆盖二选一弹窗）
│     ├─ 40-doc-view.js     L2 预览台：大纲导航 + 悬停工具条 + 流式/diff + 导出下拉 + Ctrl+S
│     └─ 50-export.js       多格式导出（Word .doc / PDF 打印 / Markdown / TXT，纯逻辑可单测）
├─ build/
│  └─ build-client.mjs      拼接构建（零依赖，不压缩不转译）
├─ tests/
│  ├─ doc-model.test.mjs    文档模型单测
│  ├─ edit-route.test.mjs   模型桥单测（含 /draft；真起本地 http 服务 + 假 fetch）
│  ├─ l1-core.test.mjs      L1 纯逻辑单测（含场景码表与宿主对齐；秒级 projectId / saveNow）
│  ├─ l1-ui-smoke.mjs       组件冒烟（假 React 真调用一次；导出菜单 / Ctrl+S / 新建覆盖弹窗）
│  ├─ export.test.mjs       导出纯逻辑单测（文件名、TXT/Word/Markdown、打印、假 DOM 下载）
│  ├─ bundle-smoke.mjs      产物冒烟（假宿主加载一次）
│  └─ fixtures/             测试用真实形态 Markdown
├─ dev/
│  ├─ install-package.ps1   装 client + 宿主五个文件（带备份/自动回滚）
│  ├─ install-client.ps1    只装 client.js（旧通道，保留）
│  ├─ serve-edit-echo.mjs   本地模型桥演示服务（不依赖 DSH）
│  ├─ probe-edit.mjs        演示服务的客户端探针（打印 SSE）
│  └─ backup/               每次安装前的自动备份
├─ lib/
│  ├─ client.js             构建产物（由 build 生成，勿手改）
│  ├─ index.js              宿主入口（接模型桥）
│  ├─ panel.mjs             只读运行面板
│  └─ edit.mjs              模型桥（/edit 段级 + /draft 初稿）
├─ skills/ docs/ examples/  随包分发的技能与文档（本轮不动）
└─ package.json             版本 19.27.21，重构期间先不动
```

## 2. 日常命令

```powershell
# ① 改完 src/ 后重新生成 lib/client.js
node build/build-client.mjs

# ② 跑全部测试 + 产物冒烟
node tests/doc-model.test.mjs
node tests/edit-route.test.mjs
node tests/l1-core.test.mjs
node tests/l1-ui-smoke.mjs
node tests/l5-accept-undo.test.mjs
node tests/doc-storage.test.mjs
node tests/export.test.mjs
node tests/bundle-smoke.mjs

# ③ 本地演示模型桥（两个终端）
node dev/serve-edit-echo.mjs   # 终端 A
node dev/probe-edit.mjs        # 终端 B

# ④ 装进当前 DSH（client + 宿主五个文件；先备份，失败自动回滚）
powershell -File dev/install-package.ps1
```

回滚：

```powershell
powershell -File dev/install-package.ps1 -Restore
```

发布前校验「产物是否和源码同步」：

```powershell
node build/build-client.mjs --check
```

## 3. 铁律

1. **不要手改 `lib/client.js`**。它是构建产物，下次构建会覆盖。
2. **不要手改 `node_modules`**。`dev/install-package.ps1` 是临时通道，每次都会备份并校验哈希，但正确做法是下一步的 `link:` 迁移。
3. **不要往 `src/parts/` 放 `import` / `export`**。这里的内容会被原样拼进 lazy-CJS 的 factory，构建脚本会直接拦下 ESM 语法。
4. 新增 UI 代码时，先想清楚它属于「纯逻辑」（放 parts，可单测）还是「React 组件」（放 parts，构建后可加载）。纯逻辑优先。
5. 改动涉及路由、落盘、模型调用时，必须同步更新 `docs/` 披露与对应单测（本仓目前是 `tests/edit-route.test.mjs`；上游仓库另有 `panel-route-disclosure` 断言，发布前要一起过）。

## 4. 与线上版本的差异（务必知道）

- 本仓的 `lib/client.js` 目前由 `client.base.js` 生成，**不包含**之前直接打在已安装包里的两个本地补丁：
  - `DockBridge`（把输入框上方收成零高度）
  - `PanelWithKickoff`（把开工台并进侧栏）
- 这两个补丁要实现的「入口放哪」会被 v20 的新 UI 取代，因此**不迁入源码仓**。
- 在 v20 UI 落地前，装回仓库产物的效果 = 回到「输入框上方有开工条、侧栏有运行面板」的官方 19.27.21 形态。这是有意的基线。
  **阶段 4 起已改变**：dock 条拆除，仓库产物 = 侧栏「论衡运行」→ main 表单 → 同席位切预览台 + 悬停改写。
- `dev/install-package.ps1` 会一次装五个文件：`client.js` / `index.js` / `panel.mjs` / `edit.mjs` / `storage.mjs`。
  只装 `client.js` 会出现「控制台能点、`/draft` 404」的半截状态，所以**不要**再用旧脚本装 v20。
- 装完必须**完全退出 DSH（含托盘）再打开**；客户端插件与宿主入口都是启动时加载的。

## 4.5 阶段 2 交付：模型桥

- 文档：[`docs/模型桥.md`](docs/模型桥.md)（协议、Key 配置、护栏、错误码）。
- 路由：`GET /lunheng-edit/status`、`POST /lunheng-edit/edit`（段级）、`POST /lunheng-edit/draft`（初稿）。

## 4.6 阶段 3 交付：Level 1 控制台 + L2 只读预览

- 设计：[`docs/Level1-设计方案.md`](docs/Level1-设计方案.md)。
- （阶段 3 当时挂在 `conversation.input.dock`；**阶段 4 已搬到 main**，见 4.7。）
- 首次生成有一次**就地授权**（数据发往模型服务、草稿只存本机）。
- 生成完 → Markdown 立即转 Block → 旧兜底形态用 `layout.selectPanel` 打开中央面板。
- L2 在 `main`：大纲 + 正文块预览。

## 4.7 阶段 4 交付：UI 搬家 + 悬停改写 + 大纲导航 + Diff

- 设计：[`docs/阶段4-分块改写.md`](docs/阶段4-分块改写.md)。
- **拆掉 `conversation.input.dock`**：每个对话框上方不再挂表单；L1 与 L2 共用 `sidebar.panellist` + `main`。
- 点侧栏「论衡运行」→ L1 大表单；生成后同席位原地切 L2（`LHMainView` 订阅仓库）。
- 预览台头部「初稿表单」可回到 L1（有稿时也可重新生成）；「运行面板（只读）」仍是旧 v19 面板入口。
- 每块悬停/聚焦出【扩写/精简/学术化/重写】；280px 大纲点击滚动 + 滚动高亮。
- `LH_L1.streamEdit`：块状态 `idle/requesting/streaming/diff/error`，按块隔离、可取消。
- diff 红删/绿增；拒绝真实丢弃，接受写回在阶段 5 完成。
- 宿主路由/协议/外发面**未变**，仍复用 `/lunheng-edit/edit`。

## 4.8 阶段 5 交付：接受写回 / 拒绝 / 撤销

- 设计：[`docs/阶段5-接受与撤销.md`](docs/阶段5-接受与撤销.md)。
- `LH_L1.acceptEdit(state, blockId)`：写回 `doc`、旧文本入 `undo[blockId]`（上限 20）、清该块 edit。
- `rejectEdit(state, blockId)`：只清 edit，doc/history 不动。
- `undoBlock(state, blockId)` / `undoLast(state)`：恢复文本；跨块取 `ts` 最新的栈顶。
- UI：diff 条接受/拒绝；块右上角「撤销」（栈非空时可见）；根节点 `Ctrl/Cmd+Z`。
- 写回用 `setDoc(..., {keepEdits:true})`，不会清掉其它块的 diff / 在途流 / 撤销栈。
- 测试：`tests/l5-accept-undo.test.mjs` 6 项。

## 4.9 L1 控制台 BYOK 改造：场景库 / 语气 / 多模型 / 长要求 / 设置

- 设计：[`docs/L1控制台-BYOK改造.md`](docs/L1控制台-BYOK改造.md)。
- 场景库 30 个（分 9 组）：思政思想、学习心得、学业论文、学业报告、实习实践、演讲发言、校园活动、申请公文、其他/通用。
- 语气 9 档；模型 6 个 provider（DeepSeek / Kimi / 通义千问 / 智谱 GLM / OpenAI + 自定义模型）；字数下限 300。
- 详细要求改为多行 textarea，上限 5000 字，原样拼进 `/draft` prompt。
- `⚙️ 设置` 弹窗：POST `/lunheng-edit/keys` 写本机凭据（阶段 14 起支持 `{apiKey, baseUrl, model}`），Key 不回显、不进日志。
- 宿主 `/edit` `/draft` 接收 `model`；`custom` 另带 `baseUrl` + `modelId`，地址过 `validateUpstreamBaseUrl`。
- `doc.meta` 新增 `scenario` / `tone` / `model` / `requirements`。
- 测试：多模型路由、`/keys` 写盘不回显、长 prompt、meta 四字段；全量 **88 项**。

## 4.10 阶段 6：本地存盘 / 历史文稿 / 工作台切换（已验收）

- 设计：[`docs/阶段6-本地存盘.md`](docs/阶段6-本地存盘.md)。
- 新增 [`lib/storage.mjs`](lib/storage.mjs)：`/lunheng-doc` 的 save/list/read/delete，写 `run/<id>/doc.json`。
- 安全：id 白名单 + `run-path-fence` 物理层 + 1 MB 体积 + 自定义头/同源；只写/删 doc.json。
- 生成初稿分配 `projectId`（阶段 7 起为秒级 `YYYYMMDD-HHmmss`）；`setDoc` 2 秒防抖 autosave，失焦 flush；localStorage 仅备份。
- L1/L2 都有「切换工作台」；L2 大纲下方有「历史文稿」列表（加载/删除）。
- 测试：`tests/doc-storage.test.mjs` 5 项；全量 **97 项**。

## 4.11 阶段 7：多格式导出 / 新建-覆盖重构 / Ctrl+S（待验收）

- 设计：[`docs/阶段7-多格式导出.md`](docs/阶段7-多格式导出.md)；接口契约：[`docs/阶段7-接口契约.md`](docs/阶段7-接口契约.md)。
- 新增 [`src/parts/50-export.js`](src/parts/50-export.js)：`LH_EXPORT`，Word `.doc`（Office 命名空间 HTML + BOM）/ PDF（`window.print()` + `@media print`）/ Markdown（复用 `serializeDoc`）/ TXT。
- L2 导出改为「导出 ▾」下拉四项；失败只出内联提示。
- 废弃 `window.confirm` 的覆盖确认：自绘「新建文稿（保留旧稿）/ 覆盖当前稿 / 取消」弹窗；新建先 `flushAutosave` 再换新 `projectId`。
- `makeProjectId` 秒级 + 同秒顺延；新增 `LH_L1.saveNow()`（Ctrl/Cmd+S 立即落盘 + 头部保存态徽标）。
- 大纲/历史/正文三块细滚动条 + `scrollbar-gutter` / `overscroll-behavior` 打磨。
- 测试：`tests/export.test.mjs` 24 项，L2/L1 冒烟各新增若干；全量 **132 项**。

## 4.12 阶段 7 追加：导入外部文本

- 设计：[`docs/阶段7-多格式导出.md`](docs/阶段7-多格式导出.md) §4。
- L1「导入文本」→ 自绘弹窗：粘贴 → `LH_DOC.parseMarkdown` 实时预览块数 → `LH_L1.importDoc()`。
- `importDoc` 走 `LH_DOC.createDoc()`，分配秒级 `projectId`，`meta.scenario='other'`；无 H1 时只回落 `doc.title`。
- 导入后 `setDoc` + `flushAutosave()` 立即落盘，然后直接切 L2 手术台（旧稿留在历史文稿）。

## 5. 下一步（下一阶段前可做）

把 profile 的依赖从 registry 版本改成指向本目录：

```json
"lunheng-article-pipeline": "link:../lunheng-article-pipeline"
```

然后用 DSH 自带的 pnpm 重新安装一次（会备份 `package.json`），重启 DSH。
好处：改完 `src/` 构建后无需再复制文件，DSH 直接加载仓库产物。
风险：改的是你的 DSH 配置，必须先备份、必须能一键还原。等你说「可以」，我再带你做。

## 6. 当前进度

- [x] 阶段 0：源码仓、构建脚本、单测骨架、安装/回滚脚本
- [x] 阶段 1：文档模型（解析 / 序列化 / 大纲 / 字数 / diff / 块编辑 / 校验）
- [x] 阶段 2：模型桥（`/lunheng-edit` 路由 + SSE + 自带 Key + echo 兜底）
- [x] 阶段 3：Level 1 控制台 + L2 只读预览（分屏、大纲、块渲染、导出、打开/返回）
- [x] 阶段 4：UI 搬家（dock → main）+ 悬停【扩写/精简/学术化/重写】+ 逐段流式改写 + 大纲导航 + diff 渲染
- [x] 阶段 5：接受/拒绝写回、块级撤销栈（上限 20）、`undoLast`（Ctrl/Cmd+Z）；保存状态仍为 localStorage
- [x] L1 BYOK：30 场景 / 9 语气 / 六模型（含自定义模型）/ 5000 字要求 / ⚙️ 设置写 Key / meta 四字段
- [x] 阶段 6：`doc.json` 本地存盘（2s autosave）/ 历史文稿列表 / 切换工作台
- [ ] 阶段 7（可选）：导出交付、大纲拖拽 / 分栏拖拽、projectId 秒级精度与多工作区
