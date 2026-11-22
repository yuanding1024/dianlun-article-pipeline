#!/usr/bin/env node
/**
 * 构建 lib/client.js。
 *
 * 做法：src/client.base.js 是「零构建时代的稳定底座」，src/parts/*.js 按文件名顺序
 * 原样拼进 factory 作用域，插在 `return module.exports;` 之前。
 *
 * 刻意不做的事：不引入打包器、不做压缩、不做转译。产物仍然是宿主认识的那段 lazy-CJS。
 * 这样「仓库里能测的代码」和「浏览器里跑的代码」是同一份文本，没有第二套构建语义。
 *
 * 用法：
 *   node build/build-client.mjs           生成 lib/client.js
 *   node build/build-client.mjs --check   只校验产物是否与源码同步（不一致 exit 1）
 */
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const BASE = path.join(ROOT, 'src', 'client.base.js');
const PARTS_DIR = path.join(ROOT, 'src', 'parts');
const OUT = path.join(ROOT, 'lib', 'client.js');
const ANCHOR = '\n    return module.exports;';

const checkOnly = process.argv.includes('--check');

function fail(msg) {
  console.error('[build] 失败：' + msg);
  process.exit(1);
}

function sha256(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

const base = readFileSync(BASE, 'utf8');

const anchorCount = base.split(ANCHOR).length - 1;
if (anchorCount !== 1) fail(`底座里 \`return module.exports;\` 应恰好出现 1 次，实际 ${anchorCount} 次`);

if (!existsSync(PARTS_DIR)) fail('缺少 src/parts 目录');
const parts = readdirSync(PARTS_DIR).filter((f) => f.endsWith('.js')).sort();

for (const file of parts) {
  const code = readFileSync(path.join(PARTS_DIR, file), 'utf8');
  if (/^\s*(import|export)\s/m.test(code)) {
    fail(`${file} 含 ESM 语法；注入代码必须是普通脚本片段（会被原样拼进 factory）`);
  }
  if (code.includes(ANCHOR)) fail(`${file} 含与插入锚点相同的文本，会破坏构建`);
}

const banner = [
  '/* ===== 以下由 build/build-client.mjs 从 src/parts 注入（构建产物，勿手改） ===== */',
  `/* parts: ${parts.length ? parts.join(', ') : '(none)'} */`,
].join('\n');

const injected = parts.map((file) => readFileSync(path.join(PARTS_DIR, file), 'utf8').trimEnd()).join('\n\n');
const payload = banner + '\n\n' + injected + '\n';
const output = base.replace(ANCHOR, '\n' + payload + ANCHOR);

// 产物自检：必须是宿主认识的 lazy-CJS 形态，且没有混入 ESM 语法
// 注意：文件头注释里也出现过一次同样的调用示例，所以只认「行首」那一次。
if ((output.match(/\nwindow\.__ModuleLoader__\.load\(\{/g) || []).length !== 1) {
  fail('产物中行首的 __ModuleLoader__.load 数量不是 1');
}
if (/^\s*(import|export)\s/m.test(output)) fail('产物混入了 ESM 语法');
if (!output.trimEnd().endsWith('});')) fail('产物结尾不是 `});`');

const hash = sha256(output);
const info = `[build] ${parts.length} 个注入片段 · ${output.length} 字符 · sha256 ${hash.slice(0, 12)}`;

if (checkOnly) {
  const current = existsSync(OUT) ? readFileSync(OUT, 'utf8') : '';
  if (sha256(current) !== hash) {
    console.error('[build] 产物与源码不同步，请运行：node build/build-client.mjs');
    process.exit(1);
  }
  console.log(info + ' · 与产物一致');
  process.exit(0);
}

writeFileSync(OUT, output, 'utf8');
console.log(info);
console.log('[build] 已写入 ' + path.relative(ROOT, OUT));
