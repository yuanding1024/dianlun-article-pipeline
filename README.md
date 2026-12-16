# Dianlun · 典论

> A long-form Chinese writing workbench on top of [DeepSeek Harness](https://github.com/deepseek-ai) (DSH):
> **from one sentence of a topic to a draft rewritten twenty times — all on your own machine.**

> 版本：v20.1.0（DSH bundle 插件）

> 🌐 **English** (this file) ｜ [中文](README-zh.md) ｜ [Español](README-es.md) ｜ [Português](README-pt.md) ｜ [हिन्दी](README-hi.md)

> Rename note: the project is now branded **Dianlun** (GitHub repo `dianlun-article-pipeline`); the plugin package, slash commands and UI labels still use `lunheng` / 论衡 for backward compatibility.

Dianlun started as a **9-role deep-writing pipeline** (topic → retrieval → analysis → drafting → critique →
audit → revision → figures → final check). v20 adds a **two-stage workbench** on top of it: generate a first
draft in one click, then perform surgery on it paragraph by paragraph. Both share one Block document model —
every character you edit in the UI lands back on disk as a Markdown file.

---

## Features

| | Feature | In one sentence |
|---|---|---|
| 🚀 | **Two-stage flow** | L1 "quick draft" fills a form and streams a draft; L2 "preview desk" opens in place for line-by-line polish — no jumping, no copy-paste |
| 🩺 | **Paragraph surgery** | Hover any paragraph →【expand / condense / academic / rewrite / humanize】; then click red to revive, green to drop, white to edit before accepting or rejecting |
| ✏️ | **Inline editing** | Double-click any paragraph to type directly; Ctrl+Enter / Esc / blur saves, Ctrl+Z undoes |
| 🎯 | **Real background material** | Paste the actual event flow, interview quotes or must-appear facts; the model writes from them instead of inventing |
| ↩️ | **Undo everything** | Every accept or inline edit is a snapshot; 20-step undo stack, via Ctrl/Cmd+Z or the toolbar button |
| 🔑 | **Bring your own key** | DeepSeek, Kimi, Qwen, GLM, OpenAI presets or your own endpoint; the key is written only to `~/.dsh/lunheng/credentials.json`, never echoed, never logged |
| 💾 | **Local autosave** | Debounced 2-second save to `run/<project>/doc.json`; the history list switches back to any earlier draft |
| 📤 | **Four export formats** | Word / PDF / Markdown / TXT — ready to hand in |
| 🎛️ | **30 scenarios × 9 tones** | From course papers and proposals to long-form blog posts, each with its own default length |
| 🕵️ | **9-role pipeline** | T1–T9, none substitutable; triangulated evidence + 26-item mechanical M-gate + G0–G14 audit + Chinese AI-trace gate |
| 📦 | **Zero third-party deps** | `lib/index.js` is plain ESM importing no host module; the build is text concatenation, no bundler |

## Installation

Distributed via **GitHub** — this repository is the installable package (`lib/client.js` is committed). The npm package `lunheng-article-pipeline` belongs to a different upstream maintainer; do **not** install it expecting this v20 code.

Requires DSH (`dsh` CLI), Node 22+ and pnpm:

```bash
git clone https://github.com/yuanding1024/dianlun-article-pipeline.git
dsh plugin --profile <profile> add "file:<absolute path to your dianlun checkout>"
```

On Windows you can instead run the bundled installer (backs up the 5 runtime files, verifies hashes, rolls back on failure):

```powershell
powershell -File dev/install-package.ps1 -TargetDir "$env:USERPROFILE\.dsh\profiles\<profile>\node_modules\lunheng-article-pipeline\lib"
```

Restart DSH (including the tray) afterwards. The plugin registers two **on-demand** skills:

- `lunheng-article-pipeline` — the main skill: the 9-role deep-writing pipeline
- `lunheng-commands` — a thin wrapper exposing 13 `/lunheng-*` slash commands (draft / resume / cite / audit / journal / ppt / history / rollback / status / stats / gate / abort / help)

Prerequisites, version compatibility and known-incompatible releases: [`docs/installation.md`](docs/installation.md).

## Usage

### 1. Get a first draft (L1)

Click "论衡运行" in the sidebar → pick a scenario / tone / model, type a topic, drag the word-count slider →
**生成初稿**. The Markdown streams in and is parsed into editable blocks as it arrives. Existing drafts can be
pasted in via "导入文本" and polished directly.

### 2. Perform surgery (L2)

The preview desk opens automatically: a 280px outline on the left jumps to any section; hovering a paragraph
reveals its toolbar; rewrite results appear as a diff — accept writes back, reject discards, undo rewinds.

### 3. Hand it in

Top-right "导出 ▾" → Word / PDF / Markdown / TXT. PDF goes through browser print, so the layout matches the file.

### 4. Go deep (the pipeline)

For long-form pieces that need literature, data and case evidence cross-checked (academic papers, industry
analysis), use the 9-role pipeline:

```
/lunheng-draft <topic> ──► T1/T2/T3 parallel retrieval ──► T4 analysis ──► outline confirmed by a human ──► T5 drafting
                                      └─► T6 critique ──► T7 audit (G0–G14) ──► T8 final check (M-gate) ──► deliver
```

Commands and stage gates: [`skills/lunheng-commands/SKILL.md`](skills/lunheng-commands/SKILL.md).

## Development conventions

**Zero third-party dependencies is a hard constraint**, not a slogan:

- Host side uses Node built-ins only; the client is hand-written lazy-CJS — no React, no bundler
- `src/client.base.js` is the base; `src/parts/*.js` are concatenated **verbatim** into the factory in filename order (see `build/build-client.mjs`)
- After touching `src/parts/`, rebuild and verify:

```bash
node build/build-client.mjs          # generates lib/client.js
node build/build-client.mjs --check   # fails (exit 1) if the artifact is out of sync with sources
```

- Tests run on `node --test`. If your environment forbids piped child processes (sandboxed CI or agent runtimes), use the single-process mode:

```bash
node --test --test-isolation=none "tests/*.test.mjs"
```

- Milestone sign-offs are tagged `phase-N-accepted`, one per "stage" document
- Every security guard needs a test; any new read/write surface must update `SECURITY.md`

## Security

Three HTTP surfaces — the read-only run panel, the model bridge and the local document store — are **on by
default**, but all serve loopback only, each gated by a custom request header + same-origin check + a three-layer
path fence (lexical → structural → realpath).

**Read before installing**: [`SECURITY.md`](SECURITY.md) — switches, defaults, residual risks and how to report
a vulnerability. Text in exported documents is always escaped, and links only allow `http/https/mailto` or
relative paths.

## Acknowledgements

Built on the earlier **lunheng-article-pipeline** project (MIT-licensed, by 左运来 ([@zuoyunlai](https://github.com/zuoyunlai))).
The v20 workbench (two-stage UI), BYOK model bridge, local document store and multi-format export extend that
baseline; the original copyright notice is retained in [`LICENSE`](LICENSE).

- Original project: <https://github.com/zuoyunlai/lunheng-article-pipeline-dsh>
- Earlier version line: <https://github.com/zuoyunlai/lunheng-article-pipeline>

## License

[MIT](LICENSE). Commercial use, modification and redistribution are permitted; keep the copyright notice.

## Documentation

| Looking for | Go to |
|---|---|
| Install or not | [`docs/installation.md`](docs/installation.md) |
| Architecture & roles | [`docs/architecture.md`](docs/architecture.md) |
| Per-feature contracts | [`docs/usage.md`](docs/usage.md) / [`docs/阶段7-接口契约.md`](docs/阶段7-接口契约.md) |
| Model bridge API | [`docs/模型桥.md`](docs/模型桥.md) |
| Pitfalls & troubleshooting | [`docs/troubleshooting.md`](docs/troubleshooting.md) / [`docs/faq.md`](docs/faq.md) |
