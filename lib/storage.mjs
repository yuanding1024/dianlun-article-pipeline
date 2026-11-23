// lib/storage.mjs — 论衡 v20「本地文稿仓库」宿主半边
//
// 干什么：把 L1/L2 的 Block 文档落到 `<工作区>/run/<projectId>/doc.json`，并提供
//   save / list / read / delete 四个接口。与只读面板、模型桥**分属三条路由**：
//   面板只读、模型桥外发、本文件是**唯一面向 `run/` 的项目产物写面**。
//
// 安全边界：
//   ① 自定义头 `X-Lunheng-Doc: 1`（跨站简单请求带不上）；
//   ② 同源 Origin 校验（本机回环端口一致）；
//   ③ projectId 只允许 `[A-Za-z0-9][A-Za-z0-9_-]{0,63}`，再用 run-path-fence
//      做「run/ 直接子目录 + 物理层 realpath」双层校验；禁止 `../`、绝对路径、分隔符；
//   ④ 请求体上限 1 MB；doc 必须有 blocks 数组；⑤ 只写 `run/<id>/doc.json`，
//      不删目录、不碰其它产物；删除只 unlink 这一个文件。
//
// 本文件零第三方依赖；工作区根只来自 panelRoots(ctx)（或测试显式注入）。

import {
  existsSync, readFileSync, writeFileSync, mkdirSync, renameSync, unlinkSync,
  readdirSync, statSync,
} from 'node:fs';
import { join, dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { panelRoots, peekService } from './panel.mjs';
import { isSafeProjectArg, isPathInsideRunDir } from './run-path-fence.mjs';

export const DOC_ROUTE = '/lunheng-doc';
export const DOC_ENDPOINTS = Object.freeze(['/save', '/list', '/read', '/delete']);
export const DOC_MAX_BODY_BYTES = 1024 * 1024;
export const DOC_MAX_PROJECTS = 200;
export const DOC_MAX_ID_LEN = 64;

const DOC_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

function sendJson(res, status, payload) {
  if (res.writableEnded) return;
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}

function jsonError(code, message) {
  return { error: { code, message } };
}

function redact(text) {
  return String(text == null ? '' : text)
    .replace(/sk-[A-Za-z0-9_-]{8,}/g, 'sk-***')
    .slice(0, 240);
}

async function readBody(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) {
      const err = new Error('请求体超过上限');
      err.status = 413;
      err.code = 'body-too-large';
      throw err;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function sameLoopbackOrigin(origin, host) {
  try {
    const o = new URL(origin);
    const h = new URL('http://' + host);
    const loop = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
    return loop.has(o.hostname) && loop.has(h.hostname) && o.port === h.port;
  } catch {
    return false;
  }
}

function checkGuards(req, res) {
  if (String(req.headers['x-lunheng-doc'] || '') !== '1') {
    sendJson(res, 403, jsonError('forbidden', '缺少 X-Lunheng-Doc: 1 请求头'));
    return false;
  }
  const origin = req.headers.origin;
  if (origin) {
    const host = String(req.headers.host || '');
    if (!sameLoopbackOrigin(origin, host)) {
      sendJson(res, 403, jsonError('forbidden', 'Origin 不是本机同源页面'));
      return false;
    }
  }
  if (String(req.headers['sec-fetch-site'] || '') === 'cross-site') {
    sendJson(res, 403, jsonError('forbidden', '拒绝跨站请求'));
    return false;
  }
  return true;
}

function safeProjectId(id) {
  const value = typeof id === 'string' ? id.trim() : '';
  if (!value || value.length > DOC_MAX_ID_LEN) return null;
  if (!DOC_ID_RE.test(value)) return null;
  if (!isSafeProjectArg(value)) return null;
  return value;
}

/** run/<id> 的三层校验；save 时目录可以不存在（由调用方创建）。 */
function projectDir(root, id) {
  const safe = safeProjectId(id);
  if (!safe) return null;
  const runDir = join(root, 'run');
  const dir = join(runDir, safe);
  if (!isPathInsideRunDir(runDir, dir)) return null;
  return { id: safe, runDir, dir };
}

function docFilePath(root, id) {
  const p = projectDir(root, id);
  if (!p) return null;
  const file = join(p.dir, 'doc.json');
  if (!isPathInsideRunDir(p.runDir, file)) return null;
  return { ...p, file };
}

function readDocFile(file) {
  try {
    const raw = readFileSync(file, 'utf8');
    const doc = JSON.parse(raw.replace(/^\uFEFF/, ''));
    if (!doc || typeof doc !== 'object' || Array.isArray(doc) || !Array.isArray(doc.blocks)) return null;
    return doc;
  } catch {
    return null;
  }
}

function writeDocFile(file, doc) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const json = JSON.stringify(doc) + '\n';
  const tmp = file + '.tmp-' + process.pid + '-' + randomUUID().slice(0, 8);
  writeFileSync(tmp, json, { encoding: 'utf8', mode: 0o600 });
  try {
    renameSync(tmp, file);
  } catch {
    writeFileSync(file, json, { encoding: 'utf8', mode: 0o600 });
    try { unlinkSync(tmp); } catch { /* noop */ }
  }
}

function listDocs(root) {
  const runDir = join(root, 'run');
  let entries;
  try { entries = readdirSync(runDir, { withFileTypes: true }); } catch { return []; }
  const docs = [];
  for (const entry of entries) {
    if (docs.length >= DOC_MAX_PROJECTS) break;
    if (!entry.isDirectory()) continue;
    if (!safeProjectId(entry.name)) continue;
    const p = docFilePath(root, entry.name);
    if (!p || !existsSync(p.file)) continue;
    const doc = readDocFile(p.file);
    if (!doc) continue;
    const meta = doc.meta && typeof doc.meta === 'object' ? doc.meta : {};
    let mtime = 0;
    try { mtime = statSync(p.file).mtimeMs; } catch { /* noop */ }
    docs.push({
      id: p.id,
      title: typeof doc.title === 'string' && doc.title ? doc.title : p.id,
      scenario: typeof meta.scenario === 'string' ? meta.scenario : '',
      tone: typeof meta.tone === 'string' ? meta.tone : '',
      model: typeof meta.model === 'string' ? meta.model : '',
      words: Number(meta.words) || 0,
      updatedAt: Number(doc.updatedAt) || mtime,
    });
  }
  docs.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  return docs;
}

/**
 * 创建文稿仓库 handler。单测通过 `workspaceRoot` 注入临时工作区；
 * 生产由 `registerDocStorageRoute` 从 `panelRoots(ctx)` 取第一个根。
 */
export function createDocStorageHandler(options = {}) {
  const ctx = options.ctx;
  const fixedRoot = options.workspaceRoot;
  const maxBodyBytes = Number.isFinite(options.maxBodyBytes) ? options.maxBodyBytes : DOC_MAX_BODY_BYTES;

  function currentRoot() {
    if (fixedRoot) return fixedRoot;
    try { return panelRoots(ctx)[0] || null; } catch { return null; }
  }

  return async function handleDocRequest(req, res) {
    if (!checkGuards(req, res)) return;
    const root = currentRoot();
    if (!root) {
      sendJson(res, 503, jsonError('no-workspace', '宿主没有可用工作区根，无法读写本地文稿'));
      return;
    }
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const sub = url.pathname.slice(DOC_ROUTE.length) || '/';

    try {
      if (sub === '/list' && req.method === 'GET') {
        sendJson(res, 200, { ok: true, docs: listDocs(root) });
        return;
      }

      if (sub === '/read' && req.method === 'GET') {
        const id = url.searchParams.get('id') || '';
        const p = docFilePath(root, id);
        if (!p) { sendJson(res, 400, jsonError('bad-id', 'projectId 非法')); return; }
        if (!existsSync(p.file)) { sendJson(res, 404, jsonError('not-found', '文稿不存在')); return; }
        const doc = readDocFile(p.file);
        if (!doc) { sendJson(res, 500, jsonError('bad-doc', 'doc.json 无法解析')); return; }
        sendJson(res, 200, { ok: true, id: p.id, doc });
        return;
      }

      if (sub === '/delete' && req.method === 'POST') {
        const id = url.searchParams.get('id') || '';
        const p = docFilePath(root, id);
        if (!p) { sendJson(res, 400, jsonError('bad-id', 'projectId 非法')); return; }
        if (!existsSync(p.file)) { sendJson(res, 404, jsonError('not-found', '文稿不存在')); return; }
        unlinkSync(p.file);
        sendJson(res, 200, { ok: true, id: p.id });
        return;
      }

      if (sub === '/save' && req.method === 'POST') {
        let raw;
        try {
          raw = await readBody(req, maxBodyBytes);
        } catch (e) {
          sendJson(res, e.status || 400, jsonError(e.code || 'bad-request', redact(e.message)));
          return;
        }
        let payload;
        try { payload = JSON.parse(raw); } catch {
          sendJson(res, 400, jsonError('bad-request', '请求体不是合法 JSON'));
          return;
        }
        const idRaw = payload && (payload.id || payload.projectId);
        const p = docFilePath(root, idRaw);
        if (!p) { sendJson(res, 400, jsonError('bad-id', 'projectId 必须匹配 [A-Za-z0-9][A-Za-z0-9_-]{0,63}')); return; }
        const doc = payload && payload.doc;
        if (!doc || typeof doc !== 'object' || Array.isArray(doc) || !Array.isArray(doc.blocks)) {
          sendJson(res, 400, jsonError('bad-doc', 'doc 必须是含 blocks 数组的对象'));
          return;
        }
        const saved = { ...doc, project: p.id, updatedAt: Date.now() };
        try {
          writeDocFile(p.file, saved);
        } catch (e) {
          sendJson(res, 500, jsonError('write-failed', '写入失败：' + redact(e?.message || e)));
          return;
        }
        sendJson(res, 200, { ok: true, id: p.id, title: saved.title || p.id, updatedAt: saved.updatedAt });
        return;
      }

      sendJson(res, 404, jsonError('not-found', `未知端点：${sub}（可用：${DOC_ENDPOINTS.join(' ')}）`));
    } catch (e) {
      sendJson(res, 500, jsonError('internal', redact(e?.message || e)));
    }
  };
}

export function isDocStorageEnabled(cfg) {
  const raw = process.env.LUNHENG_DOC_STORAGE;
  if (raw === '0' || raw === 'false') return false;
  if (raw === '1' || raw === 'true') return true;
  return cfg?.docStorage === undefined ? true : cfg.docStorage === true;
}

/** 挂载 `/lunheng-doc` 前缀路由（与 edit/panel 同款 webServer 获取方式）。 */
export function registerDocStorageRoute(ctx, cfg, say = () => {}) {
  if (!isDocStorageEnabled(cfg)) {
    say('info', '· 本地文稿仓库未启用（`config.docStorage: true` 或 `LUNHENG_DOC_STORAGE=1` 可开）——未注册 /lunheng-doc 路由。');
    return null;
  }
  const handler = createDocStorageHandler({ ctx });
  const mount = (ws) => {
    try {
      const dispose = ws.register({ kind: 'prefix', path: DOC_ROUTE, handler });
      say('info', `· 本地文稿仓库已挂载：${DOC_ROUTE}（save/list/read/delete）`);
      return dispose;
    } catch (e) {
      say('warn', `· 本地文稿仓库挂载失败：${String(e?.message || e).slice(0, 140)}`);
      return null;
    }
  };
  const wsNow = peekService(ctx, 'webServer');
  if (wsNow?.register) return mount(wsNow);
  if (typeof ctx?.inject !== 'function') {
    say('warn', '· 本地文稿仓库已开启，但本 ctx 既无 `inject` 也无 `webServer`——已跳过。');
    return null;
  }
  let inner = null;
  const off = ctx.inject(['webServer'], (scope) => {
    const ws = peekService(scope, 'webServer') || peekService(ctx, 'webServer');
    inner = ws?.register ? mount(ws) : null;
  });
  return () => { try { off?.(); } catch { /* noop */ } try { inner?.(); } catch { /* noop */ } };
}

// 保持与 panel.mjs 同款的导入面（测试可单独创建 handler）。
export const __internal = { checkGuards, projectDir, docFilePath, listDocs };
