# L1 控制台 · 场景库 / 语气 / 多模型 BYOK

日期：2026-11-23
前置：阶段 5 已验收（80 项测试）。本改造只动客户端 UI / 模型桥与元数据，不涉及阶段 6 的本地存盘。

## 1. 场景库（30 个，分组展示）

| 分组 | 场景 |
|---|---|
| 思政思想类 | 思想汇报、团日心得、党课心得 |
| 学习心得类 | 学习心得、读后感、观后感 |
| 学业论文类 | 课程论文、论文摘要、开题报告、文献综述、毕业论文、结课论文 |
| 学业报告类 | 实验报告、实训报告 |
| 实习实践类 | 实习周记、实习总结、实践报告 |
| 演讲发言类 | 发言稿、竞选稿、自我介绍 |
| 校园活动类 | 活动策划书、活动总结、复盘报告 |
| 申请公文类 | 申请书、请假条、感谢信、校园公文 |
| 其他/通用 | 其他/通用、竞赛文书、公众号长文 |

- 客户端 `LH_L1.SCENARIOS` / `SCENARIO_GROUPS`；宿主 `DRAFT_SCENARIOS` 是同码表，由测试逐项对齐。
- 字数下限从 800 放宽到 **300**（请假条等短文书）；上限仍 20000。
- 切换场景时，只有用户没改过字数才跟随该场景默认字数。

## 2. 语气（5 档）

`staid` 中规中矩 · `academic` 学术严谨 · `plain` 通俗易懂 · `formal` 官方正式 · `emotional` 情感充沛 ·
`positive` 积极向上 · `critical` 犀利深刻 · `viral` 活泼网感 · `humorous` 幽默风趣（**9 档**；v20 由 5 档扩至 9 档，`official` 更名 `formal`）。
宿主 `DRAFT_TONES` 带每档的 instruction，`buildDraftMessages` 拼成「语气要求：…」。

## 3. 多模型 BYOK

> 阶段 14 起 provider 从 2 个扩到 6 个，`/keys` 支持结构化写入（Key + 地址 + 模型名），
> 并新增「自定义模型」与 L1 一键清空表单。细则见 [`阶段14-自定义模型与一键清空.md`](阶段14-自定义模型与一键清空.md)。

| provider | baseUrl | model | Key 环境变量 |
|---|---|---|---|
| `deepseek` | `https://api.deepseek.com` | `deepseek-chat` | `DEEPSEEK_API_KEY` |
| `kimi` | `https://api.moonshot.cn/v1` | `moonshot-v1-8k` | `MOONSHOT_API_KEY`（兼容 `KIMI_API_KEY`） |
| `qwen` | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus` | `DASHSCOPE_API_KEY`（兼容 `QWEN_API_KEY`） |
| `glm` | `https://open.bigmodel.cn/api/paas/v4` | `glm-4-plus` | `ZHIPU_API_KEY`（兼容 `GLM_API_KEY`） |
| `openai` | `https://api.openai.com/v1` | `gpt-4o-mini` | `OPENAI_API_KEY` |
| `custom` | 空（用户填） | 空（用户填） | — |

- `/draft` 与 `/edit` 都接收 `model`（六个 id；也接受各家的实际模型名）。
- `custom` 还要带 `baseUrl` + `modelId`（L1 表单或设置页填写），地址逐条过策略；预设模型带这两个字段会被拒。
- 凭据支持新嵌套格式与旧平铺格式；每个 provider 各自**文件优先、env 兜底**（`custom` 没有 env 兜底）。
- `auto` 按请求 model 选；缺该 provider 的 Key 时 **409 no-key**，不静默换模型；一个 Key 都没有时 echo（装完即可试）。
- 六家共用 OpenAI 兼容的 `/chat/completions` 流式协议。

## 4. 设置弹窗与安全写入

L1 控制台右上角「⚙️ 设置」→ 每个 provider 一张卡（`type=password` 输入框；「自定义模型」另有
API Base URL 与 Model ID 两个输入）→ 保存：

```
浏览器  POST /lunheng-edit/keys  { deepseek?: "sk-...", custom?: { apiKey, baseUrl, model } }
宿主    合并写入 ~/.dsh/lunheng/credentials.json
响应    { ok, configured:{deepseek,kimi,qwen,glm,openai,custom}, file }   ← 不含 Key
```

- 与模型桥共用护栏：`X-Lunheng-Edit: 1`、同源 Origin、`sec-fetch-site` 检查；`/keys` 体积上限 16 KB。
- 写盘：目录 0700 / 文件 0600（POSIX），临时文件 + rename；Windows 由用户 ACL 决定。
- Key 只上行：**不回显、不进 localStorage、不进日志、不进响应**；错误统一 `sk-* → sk-***`。
- 地址策略：公网必须 https；拒链路本地/云元数据；私网默认拒（`LUNHENG_ALLOW_PRIVATE_UPSTREAM=1` 放开）。
- 空 Key 输入表示「保留原值」；只改地址/模型名而不传 Key 也合法（自定义模型首次写 Key 必须同时给地址与模型名）。

## 5. Prompt 与元数据

- `buildDraftMessages` 拼接：场景 label + brief、题目、目标字数、结构要求、**语气 label + instruction**、
  **用户详细要求全文**（≤5000 字；长文本原样进入 user prompt）。
- `doc.meta` 新增：`scenario`、`tone`、`model`、`requirements`；`createDoc` / `makeDoc` 透传。
- `requirements` 上限 5000 字（客户端 + 宿主一致），超出 400。

## 6. 测试

```powershell
cd /path/to/lunheng-article-pipeline
node --test --test-isolation=none --test-timeout=180000 tests/edit-route.test.mjs
node --test --test-isolation=none --test-timeout=180000 tests/l1-core.test.mjs
node tests/l1-ui-smoke.mjs
node --test --test-isolation=none --test-timeout=180000 tests/doc-model.test.mjs
node --test --test-isolation=none --test-timeout=180000 tests/l5-accept-undo.test.mjs
node tests/bundle-smoke.mjs
```

测试覆盖：六家 URL/Bearer/model 路由、缺 Key 409、`/keys` 写盘且响应不回显、长 requirements 完整入 prompt、
meta 四字段、旧场景/旧平铺凭据兼容；阶段 14 追加地址策略矩阵、自定义模型转发、结构化 `/keys` 与一键清空表单。

## 7. 边界

- 设置弹窗只写 Key（与自定义模型地址），不校验 Key 是否有效；真实请求失败会以 401/上游错误显示。
- 预设模型固定默认模型名（如 `moonshot-v1-8k`、`gpt-4o-mini`）；要换模型名请走「自定义模型」。
- 地址策略只做字符串层判断，不做 DNS 解析后的二次校验（DNS rebinding 拦不住）。
- 场景 brief / 结构要求是通用模板；具体文类差异靠用户详细要求覆盖。
- 本轮未安装到 DSH；装完需完全退出（含托盘）再重开。
