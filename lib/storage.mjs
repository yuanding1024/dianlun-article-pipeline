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
  existsSync, readFileSync, mkdirSync, renameSync, unlinkSync,
  readdirSync, statSync, openSync, writeSync, fsyncSync, closeSync,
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
/**
 * Windows 保留设备名：它们会**抢占** `run/CON` 这类目录名（`mkdir` 失败或指向设备），
 * 也属于「路径怪异」一类，直接拒掉比让它到 fs 层报错更可预测（审计维度 1.2）。
 */
const WIN_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

function sendJson(res, status, payload) {
  if (res.writableEnded) return;
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    // 只回 JSON：禁掉 MIME 嗅探（响应体里是用户文稿，不能被当成 HTML 执行）。
    'x-content-type-options': 'nosniff',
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

/** Host / Origin 里的主机名是否本机回环（含 127.0.0.0/8、localhost、::1）。 */
function isLoopbackHostname(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[/, '').replace(/\]$/, '');
  if (!h) return false;
  if (h === 'localhost' || h === '::1') return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  return !!m && m.slice(1).every((n) => Number(n) <= 255) && Number(m[1]) === 127;
}

function hostNameOf(hostHeader) {
  try {
    return new URL('http://' + String(hostHeader || '')).hostname;
  } catch {
    return '';
  }
}

function sameLoopbackOrigin(origin, host) {
  try {
    const o = new URL(origin);
    const h = new URL('http://' + host);
    return isLoopbackHostname(o.hostname) && isLoopbackHostname(h.hostname) && o.port === h.port;
  } catch {
    return false;
  }
}

/**
 * 与 `lib/edit.mjs` 的 checkGuards **同口径**（两处实现必须一起改）：
 * Host 回环 → 自定义头 → Origin 同源 → Sec-Fetch-Site 白名单。
 */
function checkGuards(req, res) {
  if (!isLoopbackHostname(hostNameOf(req.headers.host))) {
    sendJson(res, 403, jsonError('forbidden', 'Host 不是本机回环地址（拒绝 DNS rebinding 类请求）'));
    return false;
  }
  if (String(req.headers['x-lunheng-doc'] || '') !== '1') {
    sendJson(res, 403, jsonError('forbidden', '缺少 X-Lunheng-Doc: 1 请求头'));
    return false;
  }
  const origin = req.headers.origin;
  if (origin) {
    if (!sameLoopbackOrigin(origin, String(req.headers.host || ''))) {
      sendJson(res, 403, jsonError('forbidden', 'Origin 不是本机同源页面'));
      return false;
    }
  }
  const site = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (site && site !== 'same-origin' && site !== 'none') {
    sendJson(res, 403, jsonError('forbidden', '拒绝非本机同源请求（Sec-Fetch-Site: ' + site + '）'));
    return false;
  }
  return true;
}

function safeProjectId(id) {
  const value = typeof id === 'string' ? id.trim() : '';
  if (!value || value.length > DOC_MAX_ID_LEN) return null;
  if (!DOC_ID_RE.test(value)) return null;
  // 白名单正则已经挡掉 `/`、`\`、`.`、`..`、`%`、`:`、`\0` 与控制字符；
  // 下面两条只处理「正则挡不住但 fs 层语义怪异」的 Windows 特例。
  if (/[. ]$/.test(value)) return null;      // Windows 会静默吃掉结尾的点和空格
  if (WIN_RESERVED.test(value)) return null; // CON / PRN / AUX / NUL / COM1-9 / LPT1-9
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

/**
 * 原子写：临时文件（独占创建）→ 写满 → **fsync** → rename 覆盖。
 *
 * 为什么 rename 失败时**不再**退化成「直接写目标文件」（审计维度 2.2）：
 * `writeFileSync(file, …)` 会先把目标截断再写——磁盘满 / 断电时用户的原稿就变成空文件。
 * 宁可让这次保存失败（原稿完好、临时文件清掉），也不做一次非原子覆盖。
 * 失败语义：抛错，由路由回 500 `write-failed`（消息脱敏）。
 */
function writeDocFile(file, doc) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const json = JSON.stringify(doc) + '\n';
  const tmp = file + '.tmp-' + process.pid + '-' + randomUUID().slice(0, 8);
  let fd;
  try {
    fd = openSync(tmp, 'wx', 0o600);
    writeSync(fd, json, null, 'utf8');
    fsyncSync(fd); // 先把数据刷到磁盘，rename 之后才不会是「空壳」
  } finally {
    if (fd !== undefined) { try { closeSync(fd); } catch { /* 已关闭 */ } }
  }
  try {
    renameSync(tmp, file);
  } catch (e) {
    try { unlinkSync(tmp); } catch { /* noop */ }
    throw e;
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

  /**
   * 同一 projectId 的写/删**串行化**（审计维度 4.1）。
   * 两个 DSH 窗口同时保存同一篇时，若各自「读旧版本 → 写新版本」交错，就会丢失其中一份；
   * 这里用进程内 Promise 链把同一 id 的操作排队（DSH Web 是单进程，多窗口共用一个宿主）。
   * 配合 `/save` 的 `baseSavedAt` 乐观校验：后写者会看到磁盘上的 savedAt 与自己的基线不符，
   * 得到 409 冲突而不是静默覆盖。
   */
  const writeChains = new Map();
  function withIdLock(id, fn) {
    const prev = writeChains.get(id) || Promise.resolve();
    const next = prev.then(fn, fn);
    writeChains.set(id, next.then(() => {}, () => {}));
    return next;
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
        const outcome = await withIdLock(p.id, async () => {
          if (!existsSync(p.file)) return { missing: true };
          try { unlinkSync(p.file); } catch { return { failed: true }; }
          return { ok: true };
        });
        if (outcome.missing) { sendJson(res, 404, jsonError('not-found', '文稿不存在')); return; }
        if (outcome.failed) { sendJson(res, 500, jsonError('delete-failed', '删除失败（磁盘或权限问题）')); return; }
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
        const baseSavedAt = Number(payload.baseSavedAt);
        const force = payload.force === true;
        const outcome = await withIdLock(p.id, async () => {
          const existing = existsSync(p.file) ? readDocFile(p.file) : null;
          const storedSavedAt = existing && Number.isFinite(Number(existing.savedAt)) ? Number(existing.savedAt) : 0;
          // 乐观并发：只在客户端带了基线（>0）且不是强制覆盖时校验。
          if (!force && Number.isFinite(baseSavedAt) && baseSavedAt > 0) {
            if (!existing || storedSavedAt !== baseSavedAt) return { conflict: storedSavedAt };
          }
          const now = Date.now();
          const saved = { ...doc, project: p.id, updatedAt: now, savedAt: now };
          try {
            writeDocFile(p.file, saved);
          } catch {
            return { writeFailed: true };
          }
          return { saved };
        });
        if (outcome.conflict !== undefined) {
          sendJson(res, 409, {
            error: {
              code: 'conflict',
              message: '另一个窗口已保存了更新版本；请重新打开该文稿，或选择「以本窗口覆盖」',
            },
            conflict: { id: p.id, savedAt: outcome.conflict },
          });
          return;
        }
        if (outcome.writeFailed) {
          sendJson(res, 500, jsonError('write-failed', '写入失败（磁盘或权限问题）'));
          return;
        }
        const saved = outcome.saved;
        sendJson(res, 200, {
          ok: true,
          id: p.id,
          title: saved.title || p.id,
          updatedAt: saved.updatedAt,
          savedAt: saved.savedAt,
        });
        return;
      }

      sendJson(res, 404, jsonError('not-found', `未知端点：${sub}（可用：${DOC_ENDPOINTS.join(' ')}）`));
    } catch {
      // 统一脱敏：绝不把 Node 堆栈 / 内部路径投给前端（审计维度 4.2）。
      sendJson(res, 500, jsonError('internal', '服务器内部错误（已脱敏）'));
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
  // 兜底：逃逸异常只回通用脱敏错误，不投堆栈（审计维度 4.2）。
  const safeHandler = (req, res) => Promise.resolve(handler(req, res)).catch(() => {
    try {
      if (!res.headersSent) sendJson(res, 500, jsonError('internal', '服务器内部错误（已脱敏）'));
      else if (!res.writableEnded) res.end();
    } catch { /* 连接已断 */ }
  });
  const mount = (ws) => {
    try {
      const dispose = ws.register({ kind: 'prefix', path: DOC_ROUTE, handler: safeHandler });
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
export const __internal = { checkGuards, projectDir, docFilePath, listDocs, writeDocFile, readDocFile };
