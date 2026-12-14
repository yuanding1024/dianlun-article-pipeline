import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdirSync, existsSync, readFileSync, writeFileSync, rmSync, chmodSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

import {
  DOC_ROUTE,
  DOC_MAX_BODY_BYTES,
  createDocStorageHandler,
  registerDocStorageRoute,
  __internal,
} from '../lib/storage.mjs';

const TMP = fileURLToPath(new URL('./.tmp-doc/', import.meta.url));
const HEADERS = { 'content-type': 'application/json', 'x-lunheng-doc': '1' };

function cleanupTmp() {
  try { rmSync(TMP, { recursive: true, force: true }); } catch { /* 已清理 */ }
}

async function withServer(fn) {
  mkdirSync(TMP, { recursive: true });
  const handler = createDocStorageHandler({ workspaceRoot: TMP });
  const server = http.createServer((req, res) => {
    Promise.resolve(handler(req, res)).catch(() => {
      if (!res.headersSent) { res.statusCode = 500; res.end('internal'); }
      else { try { res.end(); } catch { /* 已结束 */ } }
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}${DOC_ROUTE}`;
  try {
    return await fn(base);
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    cleanupTmp();
  }
}

function docFixture(title = '测试稿') {
  return {
    schema: 1,
    project: '',
    title,
    meta: { scenario: 'course', tone: 'plain', model: 'deepseek', words: 1234, lang: 'zh' },
    blocks: [
      { id: 'b1-0', type: 'heading', level: 1, text: title },
      { id: 'b1-1', type: 'paragraph', text: '正文。' },
    ],
    outline: [{ id: 'o-b1-0', blockId: 'b1-0', level: 1, title, children: [] }],
    updatedAt: 0,
  };
}

function post(base, path, body) {
  return fetch(base + path, { method: 'POST', headers: HEADERS, body: JSON.stringify(body) });
}

async function getJson(res) {
  const text = await res.text();
  try { return JSON.parse(text); } catch { return { raw: text }; }
}

test('CRUD：save → list → read → delete 生命周期', async () => {
  await withServer(async (base) => {
    const id = '20261123-2100';
    const save = await post(base, '/save', { id, doc: docFixture('本地稿') });
    assert.equal(save.status, 200);
    const saved = await getJson(save);
    assert.equal(saved.ok, true);
    assert.equal(saved.id, id);

    const file = join(TMP, 'run', id, 'doc.json');
    assert.ok(existsSync(file), '应写入 run/<id>/doc.json');
    const onDisk = JSON.parse(readFileSync(file, 'utf8'));
    assert.equal(onDisk.project, id);
    assert.equal(onDisk.title, '本地稿');
    assert.ok(onDisk.updatedAt > 0);

    const list = await (await fetch(base + '/list', { headers: { 'x-lunheng-doc': '1' } })).json();
    assert.equal(list.docs.length, 1);
    assert.equal(list.docs[0].id, id);
    assert.equal(list.docs[0].title, '本地稿');
    assert.equal(list.docs[0].scenario, 'course');
    assert.equal(list.docs[0].tone, 'plain');
    assert.equal(list.docs[0].model, 'deepseek');
    assert.ok(list.docs[0].updatedAt > 0);

    const read = await (await fetch(base + '/read?id=' + id, { headers: { 'x-lunheng-doc': '1' } })).json();
    assert.equal(read.doc.project, id);
    assert.equal(read.doc.title, '本地稿');

    // 覆盖写：同一 id 再保存一次，必须成功且可读回新标题（Windows rename 兜底）。
    const save2 = await post(base, '/save', { id, doc: docFixture('本地稿 v2') });
    assert.equal(save2.status, 200);
    const read2 = await (await fetch(base + '/read?id=' + id, { headers: { 'x-lunheng-doc': '1' } })).json();
    assert.equal(read2.doc.title, '本地稿 v2');

    const del = await post(base, '/delete?id=' + id, {});
    assert.equal(del.status, 200);
    assert.equal(existsSync(file), false);
    const list2 = await (await fetch(base + '/list', { headers: { 'x-lunheng-doc': '1' } })).json();
    assert.deepEqual(list2.docs, []);

    const missing = await fetch(base + '/read?id=' + id, { headers: { 'x-lunheng-doc': '1' } });
    assert.equal(missing.status, 404);
    const delMissing = await post(base, '/delete?id=' + id, {});
    assert.equal(delMissing.status, 404);
  });
});

test('安全：路径穿越 / 非法 id / 缺少文档字段都被拦下', async () => {
  await withServer(async (base) => {
    const ids = ['../escape', '..', 'a/b', 'a\\b', '.hidden', 'x'.repeat(65), '/abs'];
    for (const id of ids) {
      const res = await post(base, '/save', { id, doc: docFixture('坏 id') });
      assert.equal(res.status, 400, '应拒绝 id=' + id);
      const read = await fetch(base + '/read?id=' + encodeURIComponent(id), { headers: { 'x-lunheng-doc': '1' } });
      assert.equal(read.status, 400, 'read 应拒绝 id=' + id);
    }
    assert.equal(existsSync(join(TMP, 'escape')), false);
    assert.equal(existsSync(join(TMP, 'run', '..', 'escape')), false);

    const badDoc = await post(base, '/save', { id: '20261123-2101', doc: { title: 'no blocks' } });
    assert.equal(badDoc.status, 400);

    const noHeader = await fetch(base + '/list');
    assert.equal(noHeader.status, 403);
    const crossSite = await fetch(base + '/list', {
      headers: { 'x-lunheng-doc': '1', 'sec-fetch-site': 'cross-site' },
    });
    assert.equal(crossSite.status, 403);
  });
});

test('体积：超过 1 MB 的请求体返回 413', async () => {
  await withServer(async (base) => {
    const huge = 'x'.repeat(DOC_MAX_BODY_BYTES + 1024);
    const res = await fetch(base + '/save', {
      method: 'POST',
      headers: HEADERS,
      body: JSON.stringify({ id: '20261123-2102', doc: { title: 'huge', blocks: [], text: huge } }),
    });
    assert.equal(res.status, 413);
  });
});

test('挂载：有 webServer 注册 prefix；Config.docStorage=false 不注册', () => {
  const routes = [];
  const ctx = {
    get(name) {
      if (name !== 'webServer') return undefined;
      return {
        register(route) {
          routes.push(route);
          return () => { route.disposed = true; };
        },
      };
    },
  };
  const dispose = registerDocStorageRoute(ctx, { docStorage: true }, () => {});
  assert.equal(routes.length, 1);
  assert.equal(routes[0].kind, 'prefix');
  assert.equal(routes[0].path, DOC_ROUTE);
  assert.equal(typeof routes[0].handler, 'function');
  assert.equal(typeof dispose, 'function');
  dispose();
  assert.equal(routes[0].disposed, true);

  const before = routes.length;
  assert.equal(registerDocStorageRoute(ctx, { docStorage: false }, () => {}), null);
  assert.equal(routes.length, before);
});

test('列表：跳过没有 doc.json / 坏 JSON 的项目，按 updatedAt 倒序', async () => {
  await withServer(async (base) => {
    await post(base, '/save', { id: '20261123-2000', doc: docFixture('早稿') });
    await new Promise((r) => setTimeout(r, 5));
    await post(base, '/save', { id: '20261123-2100', doc: docFixture('晚稿') });
    mkdirSync(join(TMP, 'run', 'empty-project'), { recursive: true });
    mkdirSync(join(TMP, 'run', '20261123-2200'), { recursive: true });
    // 写坏 JSON，list 应跳过而不是 500
    writeFileSync(join(TMP, 'run', '20261123-2200', 'doc.json'), '{oops', 'utf8');

    const list = await (await fetch(base + '/list', { headers: { 'x-lunheng-doc': '1' } })).json();
    assert.deepEqual(list.docs.map((d) => d.title), ['晚稿', '早稿']);
  });
});

// ── 开源前红队加固（维度 1.1 / 1.2 / 2.2 / 4.1 / 4.2）────────────────────────

/** 用 node:http 发请求，才能自由伪造 Host 头。 */
function rawReq(base, path, opts = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(base + path);
    const req = http.request({
      hostname: u.hostname,
      port: u.port,
      path: u.pathname + u.search,
      method: opts.method || 'GET',
      headers: opts.headers || {},
    }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
    });
    req.on('error', reject);
    if (opts.body) req.write(opts.body);
    req.end();
  });
}

test('CSRF：伪造 Host / 恶意 Origin / Origin:null / same-site 全部 403，正常同源放行', async () => {
  await withServer(async (base) => {
    const port = new URL(base).port;
    const spoof = await rawReq(base, '/list', { headers: { 'x-lunheng-doc': '1', host: 'evil.example' } });
    assert.equal(spoof.status, 403);
    assert.match(spoof.body, /Host/);

    const evil = await rawReq(base, '/list', { headers: { 'x-lunheng-doc': '1', origin: 'http://evil.example' } });
    assert.equal(evil.status, 403);

    const otherPort = await rawReq(base, '/list', {
      headers: { 'x-lunheng-doc': '1', origin: 'http://127.0.0.1:' + (Number(port) + 1) },
    });
    assert.equal(otherPort.status, 403);

    const nullOrigin = await rawReq(base, '/list', { headers: { 'x-lunheng-doc': '1', origin: 'null' } });
    assert.equal(nullOrigin.status, 403);

    const sameSite = await rawReq(base, '/list', { headers: { 'x-lunheng-doc': '1', 'sec-fetch-site': 'same-site' } });
    assert.equal(sameSite.status, 403);

    const ok = await rawReq(base, '/list', { headers: { 'x-lunheng-doc': '1' } });
    assert.equal(ok.status, 200);
    assert.equal(ok.headers['x-content-type-options'], 'nosniff');
    assert.equal(JSON.parse(ok.body).ok, true);
  });
});

test('路径穿越：编码绕过 / 空字节 / 盘符 / UNC / 结尾点 / Windows 设备名全部拒绝', async () => {
  await withServer(async (base) => {
    const badIds = [
      '..%2fescape', '../escape', '..\\escape', '%2e%2e%2fescape',
      'a%00b', '%00', 'C:\\Windows\\win.ini', '\\\\server\\share\\x',
      'doc.json.', 'doc.json ', 'CON', 'NUL', 'COM1', 'lpt9',
      'a/../../etc/passwd', '%2e%2e/%2e%2e/x',
    ];
    for (const rawId of badIds) {
      const read = await rawReq(base, '/read?id=' + rawId, { headers: { 'x-lunheng-doc': '1' } });
      assert.equal(read.status, 400, 'read 应拒：' + rawId);
      assert.equal(JSON.parse(read.body).error.code, 'bad-id');
    }
    // 工作区之外绝不能出现文件。
    assert.equal(existsSync(join(TMP, '..', 'escape')), false);
    assert.equal(existsSync(join(TMP, 'escape')), false);

    // 合法 id 仍然可用（边界：首字符字母数字、下划线连字符可选）。
    const ok = await post(base, '/save', { id: 'a_b-C9', doc: docFixture('合法 id') });
    assert.equal(ok.status, 200);
    assert.ok(existsSync(join(TMP, 'run', 'a_b-C9', 'doc.json')));
  });
});

test('并发：同一 id 的 baseSavedAt 不一致时 409 冲突，force 才覆盖', async () => {
  await withServer(async (base) => {
    const id = '20261123-3000';
    const first = await post(base, '/save', { id, doc: docFixture('第一版') });
    assert.equal(first.status, 200);
    const firstBody = await getJson(first);
    assert.ok(firstBody.savedAt > 0, '保存成功必须回 savedAt');

    // 第二个窗口基于同一基线再存：允许（基线一致）。
    const second = await post(base, '/save', { id, doc: docFixture('第二版'), baseSavedAt: firstBody.savedAt });
    assert.equal(second.status, 200);
    const secondBody = await getJson(second);
    assert.notEqual(secondBody.savedAt, firstBody.savedAt);

    // 第一个窗口拿着**过期基线**再存：必须 409，不能静默覆盖第二版。
    const stale = await post(base, '/save', { id, doc: docFixture('旧窗口的稿'), baseSavedAt: firstBody.savedAt });
    assert.equal(stale.status, 409);
    const staleBody = await getJson(stale);
    assert.equal(staleBody.error.code, 'conflict');
    assert.equal(staleBody.conflict.savedAt, secondBody.savedAt);
    const onDisk = JSON.parse(readFileSync(join(TMP, 'run', id, 'doc.json'), 'utf8'));
    assert.equal(onDisk.title, '第二版', '冲突时不得写盘');

    // 用户明确选择「以本窗口覆盖」。
    const forced = await post(base, '/save', { id, doc: docFixture('强制覆盖'), baseSavedAt: firstBody.savedAt, force: true });
    assert.equal(forced.status, 200);
    const afterForce = JSON.parse(readFileSync(join(TMP, 'run', id, 'doc.json'), 'utf8'));
    assert.equal(afterForce.title, '强制覆盖');
    assert.equal(afterForce.savedAt, (await getJson(forced)).savedAt);
  });
});

test('原子写：写盘失败时原稿保持完好，且不留临时文件（跨平台）', async () => {
  await withServer(async (base) => {
    const id = '20261123-4000';
    const save = await post(base, '/save', { id, doc: docFixture('原稿') });
    assert.equal(save.status, 200);
    const dir = join(TMP, 'run', id);
    const file = join(dir, 'doc.json');
    const before = readFileSync(file, 'utf8');

    // 让写入失败的手段按平台选：
    // · Windows：目标只读 → rename 覆盖 EPERM（旧实现此时会退化成直接 writeFileSync 覆盖，
    //   那一步本身就是非原子截断）。
    // · POSIX：rename 不受文件权限影响（只读文件也能被原子替换），所以改成让**目录**只读——
    //   临时文件创建即失败，同样走「写入失败、原稿不动」的路径。
    const isWin = process.platform === 'win32';
    if (isWin) chmodSync(file, 0o444);
    else chmodSync(dir, 0o555);
    try {
      const res = await post(base, '/save', { id, doc: docFixture('新稿') });
      assert.equal(res.status, 500, '写盘失败应如实报错');
      const body = await getJson(res);
      assert.equal(body.error.code, 'write-failed');
      assert.ok(!/EPERM|EACCES|at .*\.mjs|[A-Za-z]:\\\\/.test(JSON.stringify(body)), '错误必须脱敏');
      assert.equal(readFileSync(file, 'utf8'), before, '原稿一个字节都不能变');
      const leftovers = readdirSync(dir).filter((f) => f.includes('.tmp-'));
      assert.deepEqual(leftovers, [], '临时文件必须清掉');
    } finally {
      if (isWin) chmodSync(file, 0o666);
      else chmodSync(dir, 0o755);
    }
  });
});

test('兜底：内部异常只回通用脱敏错误，不泄露堆栈 / 本机路径', async () => {
  const routes = [];
  const ctx = {
    get(name) {
      if (name !== 'webServer') return undefined;
      return { register(route) { routes.push(route); return () => {}; } };
    },
  };
  registerDocStorageRoute(ctx, { docStorage: true }, () => {});
  const res = {
    status: 0,
    headers: {},
    body: '',
    headersSent: false,
    writableEnded: false,
    writeHead(status, headers) { this.status = status; this.headers = headers || {}; this.headersSent = true; return this; },
    write(chunk) { this.body += String(chunk); return true; },
    end(chunk) { if (chunk) this.body += String(chunk); this.writableEnded = true; },
    flushHeaders() {},
    on() {},
  };
  // 畸形 req（没有 headers）→ guard 内部抛 TypeError，兜底层必须吞掉。
  await routes[0].handler({ url: '/lunheng-doc/list', method: 'GET' }, res);
  assert.equal(res.status, 500);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'internal');
  assert.match(body.error.message, /内部错误/);
  assert.ok(!/TypeError|at .*\.mjs|D:\\\\|C:\\\\/.test(res.body));
});
