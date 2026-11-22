# 论衡 v20 · 开发说明

这是**源码仓**，不是发布产物。发布到 npm 的包由这里的 `lib/client.js` 生成。

## 1. 目录

```
lunheng/
├─ src/
│  ├─ client.base.js        现有 lib/client.js 的干净底座（v19.27.21，不含本地补丁）
│  └─ parts/                会按文件名顺序注入 factory 的脚本片段
│     └─ 10-doc-model.js    文档模型：Markdown ↔ 块、字数、diff、编辑（阶段 1）
├─ build/
│  └─ build-client.mjs      拼接构建（零依赖，不压缩不转译）
├─ tests/
│  ├─ doc-model.test.mjs    文档模型单测
│  ├─ edit-route.test.mjs   模型桥单测（真起本地 http 服务 + 假 fetch）
│  ├─ bundle-smoke.mjs      产物冒烟（假宿主加载一次）
│  └─ fixtures/             测试用真实形态 Markdown
├─ dev/
│  ├─ install-client.ps1    把构建产物装进当前 DSH（带备份/回滚）
│  ├─ serve-edit-echo.mjs   本地模型桥演示服务（不依赖 DSH）
│  ├─ probe-edit.mjs        演示服务的客户端探针（打印 SSE）
│  └─ backup/               每次安装前的自动备份
├─ lib/
│  ├─ client.js             构建产物（由 build 生成，勿手改）
│  ├─ index.js              宿主入口（v20 起接模型桥）
│  ├─ panel.mjs             只读运行面板
│  └─ edit.mjs              段级模型桥（阶段 2）
├─ skills/ docs/ examples/  随包分发的技能与文档（本轮不动）
└─ package.json             版本 19.27.21，重构期间先不动
```

## 2. 三条命令（日常只用这三条）

```powershell
# ① 改完 src/ 后重新生成 lib/client.js
node build/build-client.mjs

# ② 跑单测 + 产物冒烟
node tests/doc-model.test.mjs
node tests/edit-route.test.mjs
node tests/bundle-smoke.mjs
# 测试变多后可用：node --test --test-isolation=none tests/*.test.mjs

# ③ 本地演示模型桥（两个终端）
node dev/serve-edit-echo.mjs   # 终端 A
node dev/probe-edit.mjs        # 终端 B

# ④ 装进当前 DSH（会先备份到 dev/backup/，然后重启 DSH 生效）
powershell -File dev/install-client.ps1
```

回滚到上一次安装前：

```powershell
powershell -File dev/install-client.ps1 -Restore
```

发布前校验「产物是否和源码同步」：

```powershell
node build/build-client.mjs --check
```

## 3. 铁律

1. **不要手改 `lib/client.js`**。它是构建产物，下次构建会覆盖。
2. **不要手改 `node_modules`**。`dev/install-client.ps1` 是临时通道，每次都会备份，但正确做法是下一步的 `link:` 迁移。
3. **不要往 `src/parts/` 放 `import` / `export`**。这里的内容会被原样拼进 lazy-CJS 的 factory，构建脚本会直接拦下 ESM 语法。
4. 新增 UI 代码时，先想清楚它属于「纯逻辑」（放 parts，可单测）还是「React 组件」（放 parts，构建后可加载）。纯逻辑优先。
5. 改动涉及路由、落盘、模型调用时，必须同步更新 `docs/` 披露与对应单测（本仓目前是 `tests/edit-route.test.mjs`；上游仓库另有 `panel-route-disclosure` 断言，发布前要一起过）。

## 4. 与线上版本的差异（务必知道）

- 本仓的 `lib/client.js` 目前由 `client.base.js` 生成，**不包含**之前直接打在已安装包里的两个本地补丁：
  - `DockBridge`（把输入框上方收成零高度）
  - `PanelWithKickoff`（把开工台并进侧栏）
- 这两个补丁要实现的「入口放哪」会被 v20 的新 UI 取代，因此**不迁入源码仓**。
- 在 v20 UI 落地前，装回仓库产物的效果 = 回到「输入框上方有开工条、侧栏有运行面板」的官方 19.27.21 形态。这是有意的基线。
- `dev/install-client.ps1` **只装 `client.js`**；宿主侧（`index.js` / `panel.mjs` / `edit.mjs`）还没装进 DSH。
  阶段 2 的模型桥先用独立 demo 服务测（见下），等阶段 3 第一次完整安装时再一起装。

## 4.5 阶段 2 交付：模型桥

- 文档：[`docs/模型桥.md`](docs/模型桥.md)（协议、Key 配置、护栏、错误码）。
- 路由：`GET /lunheng-edit/status`、`POST /lunheng-edit/edit`（SSE）。
- 当前可以不装 DSH 直接测：

```powershell
# 终端 A
node dev/serve-edit-echo.mjs
# 终端 B
node dev/probe-edit.mjs
```

预期看到 `[start] echo b1-2 expand`、逐字输出、`[done] ... chars · ... ms · 12 deltas`。

- 真实 DeepSeek 分支由 `tests/edit-route.test.mjs` 里的假 `fetch` 覆盖（断言 URL / Bearer / 流式增量），
  不依赖网络，也不需要真实 Key。

## 5. 下一步（还没做，需要你确认后才动）

把 profile 的依赖从 registry 版本改成指向本目录：

```json
"lunheng-article-pipeline": "link:<repo-root>"
```

然后用 DSH 自带的 pnpm 重新安装一次（会备份 `package.json`），重启 DSH。
好处：改完 `src/` 构建后无需再复制文件，DSH 直接加载仓库产物。
风险：改的是你的 DSH 配置，必须先备份、必须能一键还原。等你说「可以」，我再带你做。

## 6. 当前进度

- [x] 阶段 0：源码仓、构建脚本、单测骨架、安装/回滚脚本
- [x] 阶段 1：文档模型（解析 / 序列化 / 大纲 / 字数 / diff / 块编辑 / 校验）
- [x] 阶段 2：模型桥（`/lunheng-edit` 路由 + SSE + 自带 Key + echo 兜底）
- [ ] 阶段 3：Level 1 控制台
- [ ] 阶段 4：Level 2 只读手术台
- [ ] 阶段 5：编辑与改写 Diff
- [ ] 阶段 6：持久化与交付
