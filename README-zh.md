# 典论 · Dianlun

> 一个跑在 [DeepSeek Harness](https://github.com/deepseek-ai)（DSH）上的中文长文工作台：
> **从一句题目到一篇改了 20 遍的稿子，全程在你自己的机器上完成。**

> 版本：v20.1.0（DSH bundle 插件）

> 🌐 [English](README.md) ｜ **中文**（本文件）｜ [Español](README-es.md) ｜ [Português](README-pt.md) ｜ [हिन्दी](README-hi.md)

> 更名说明：对外项目名已由「论衡」改为「典论」（GitHub 仓库 `dianlun-article-pipeline`）；插件包名、斜杠命令与界面文案暂沿用 `lunheng` / 论衡 以兼容旧版。

典论最初是一条「9 角色深度长文流水线」（定题 → 检索 → 分析 → 写作 → 批判 → 审计 → 修订 → 配图 → 终检）。
v20 在它之上加了一层**两级火箭工作台**：先一键出初稿，再逐段做手术。两者共用同一份 Block 文档模型，
你在界面上改的每个字，都能落回磁盘上的一篇 Markdown。

---

## 核心特性

| | 特性 | 一句话 |
|---|---|---|
| 🚀 | **两级火箭** | L1「快速初稿」填表即出稿；L2「预览台」原地切过来逐段精修，不跳转、不复制粘贴 |
| 🩺 | **段落手术** | 悬停任意段落 →【扩写 / 精简 / 学术化 / 重写 / 人类风格润色】；Diff 里红字点回、绿字点删、白字点改，再决定接受或拒绝 |
| ✏️ | **段落直改** | 双击任意段落直接敲键盘；Ctrl+Enter / Esc / 失焦保存，Ctrl+Z 可回退 |
| 🎯 | **真实背景素材** | 粘贴真实活动流程、访谈原话或必须出现的事实，模型据此写作、不凭空编造 |
| ↩️ | **改错了能退** | 每次接受或直改都是一份快照，撤销栈 20 步，Ctrl/Cmd+Z 与右上角按钮都行 |
| 🔑 | **自带 Key（BYOK）** | DeepSeek / Kimi / 通义千问 / 智谱 GLM / OpenAI 预设任选，也可填自定义模型地址；Key 只写本机 `~/.dsh/lunheng/credentials.json`，不回显、不进日志 |
| 💾 | **本地自动存盘** | 每 2 秒防抖落盘到 `run/<项目>/doc.json`，左侧历史文稿随时切回旧稿 |
| 📤 | **四格式导出** | Word / PDF / Markdown / TXT，作业直接交 |
| 🎛️ | **30 个场景 × 9 种语气** | 从课程论文、开题报告到公众号长文、思想汇报，默认字数各不相同 |
| 🕵️ | **9 角色流水线** | T1–T9 互不可替代，三角验证 + M 门 26 项机械硬门 + G0–G14 审计 + 中文 AI 痕迹闸 |
| 📦 | **零第三方依赖** | `lib/index.js` 纯 ESM，不 import 任何宿主模块；构建 = 文本拼接，没有打包器 |

## 安装

本项目通过 **GitHub** 分发（本仓库本身就是可安装的包，`lib/client.js` 已随仓库提交）。npm 上的 `lunheng-article-pipeline` 属于另一个上游维护者，**不要**装它来期望拿到本仓库的 v20 代码。

需要 DSH（`dsh` CLI）、Node 22+ 与 pnpm：

```bash
git clone https://github.com/yuanding1024/dianlun-article-pipeline.git
dsh plugin --profile <profile> add "file:<你的 dianlun 仓库绝对路径>"
```

Windows 也可以直接跑仓库自带的安装脚本（备份 5 个运行时文件、校验哈希、失败自动回滚）：

```powershell
powershell -File dev/install-package.ps1 -TargetDir "$env:USERPROFILE\.dsh\profiles\<profile>\node_modules\lunheng-article-pipeline\lib"
```

装完重启 DSH（含托盘图标）。插件注册两个**按需加载**的技能：

- `lunheng-article-pipeline` —— 主技能，9 角色深度长文流水线
- `lunheng-commands` —— 13 个 `/lunheng-*` 斜杠命令的薄壳（draft / resume / cite / audit / journal / ppt / history / rollback / status / stats / gate / abort / help）

详细前置条件、版本兼容性与已知不兼容档位见 [`docs/installation.md`](docs/installation.md)。

## 使用指南

### 1. 出初稿（L1）

点侧栏「论衡运行」→ 表单里选场景 / 语气 / 模型，填题目，拉字数滑块 → **生成初稿**。
流式返回的 Markdown 一边出字一边解析成可编辑的块。已有草稿可以直接「导入文本」粘进来精修。

### 2. 做手术（L2）

生成完成自动进入预览台：左侧 280px 大纲，点标题跳章节；正文每段悬停出工具条；
改写结果以 diff 呈现，接受写回正文、拒绝丢弃、撤销随时回退。

### 3. 交作业

右上角「导出 ▾」→ Word / PDF / Markdown / TXT。PDF 走浏览器打印，排版与外发文件一致。

### 4. 深水区（流水线）

需要文献、数据、案例三线交叉验证的长文（学术论文、行业分析），走 9 角色流水线：

```
/lunheng-draft <题目> ──► T1/T2/T3 并行检索 ──► T4 分析 ──► 大纲人在环确认 ──► T5 写作
                                   └─► T6 批判 ──► T7 审计(G0–G14) ──► T8 终检(M 门) ──► 交付
```

命令与阶段门禁的完整说明见 [`skills/lunheng-commands/SKILL.md`](skills/lunheng-commands/SKILL.md)。

## 开发规范

**零第三方依赖是硬约束**，不是口号：

- 宿主侧只用 Node 内置模块；客户端是手写的 lazy-CJS，不引 React/打包器
- `src/client.base.js` 是底座，`src/parts/*.js` 按文件名顺序**原样拼接**进 factory（见 `build/build-client.mjs`）
- 改完 `src/parts/` 必须重新构建并校验产物：

```bash
node build/build-client.mjs          # 生成 lib/client.js
node build/build-client.mjs --check   # 校验产物与源码同步（不一致 exit 1）
```

- 测试用 `node --test`。若你的环境禁止子进程管道（如带沙箱的 CI / Agent 运行时），用单进程档：

```bash
node --test --test-isolation=none "tests/*.test.mjs"
```

- 验收里程碑打 `phase-N-accepted` tag，与「阶段」文档一一对应
- 每个安全护栏都要有对应测试；新增写面/读面必须同步 `SECURITY.md`

## 安全

运行面板、模型桥、本地文稿仓库三条 HTTP 面**默认开启**，但都只服务回环地址，且各自带
自定义请求头 + 同源校验 + 三层路径围栏（词法 → 结构 → realpath 物理层）。

**装前必读**：[`SECURITY.md`](SECURITY.md) —— 开关、默认值、残余风险与漏洞上报方式。
导出物中的外源文本一律转义，链接只放行 `http/https/mailto` 与相对路径。

## 致谢

本项目基于 **lunheng-article-pipeline** 项目（MIT License，原作者 左运来 /
[@zuoyunlai](https://github.com/zuoyunlai)）构建。v20 的两级工作台、BYOK 模型桥、本地文稿仓库与
多格式导出均在其基线上扩展，原始版权声明保留于 [`LICENSE`](LICENSE)。

- 原项目：<https://github.com/zuoyunlai/lunheng-article-pipeline-dsh>
- 早期版本线：<https://github.com/zuoyunlai/lunheng-article-pipeline>

## 许可

[MIT](LICENSE)。允许商业使用、修改、分发，保留版权声明即可。

## 文档

| 想了解 | 去哪看 |
|---|---|
| 装与不装 | [`docs/installation.md`](docs/installation.md) |
| 架构与角色 | [`docs/architecture.md`](docs/architecture.md) |
| 每个功能的契约 | [`docs/usage.md`](docs/usage.md) / [`docs/阶段7-接口契约.md`](docs/阶段7-接口契约.md) |
| 模型桥 API | [`docs/模型桥.md`](docs/模型桥.md) |
| 踩坑与排障 | [`docs/troubleshooting.md`](docs/troubleshooting.md) / [`docs/faq.md`](docs/faq.md) |
