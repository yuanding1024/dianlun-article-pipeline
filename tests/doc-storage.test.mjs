import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdirSync, existsSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

import {
  DOC_ROUTE,
  DOC_MAX_BODY_BYTES,
  createDocStorageHandler,
  registerDocStorageRoute,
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
