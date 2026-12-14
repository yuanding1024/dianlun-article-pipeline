import { test } from 'node:test';
import assert from 'node:assert/strict';

import { handlePanelRequest, PANEL_ROUTE } from '../lib/panel.mjs';

// 只测闸门本身：不碰 ctx（403/405 在任何 ctx 取值之前就返回），不写盘、不联网。
function fakeRes() {
  return {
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
}

function call(urlPath, headers, method = 'GET') {
  const res = fakeRes();
  handlePanelRequest({}, { method, url: urlPath, headers }, res);
  return res;
}

test('面板闸门：Host 非回环 / 恶意 Origin / 跨站 fetch-site 一律 403', () => {
  const hostEvil = call(PANEL_ROUTE + '/ping', { host: 'evil.example' });
  assert.equal(hostEvil.status, 403);
  assert.match(hostEvil.body, /Host/);

  const originEvil = call(PANEL_ROUTE + '/ping', { host: '127.0.0.1:52559', origin: 'http://evil.example' });
  assert.equal(originEvil.status, 403);
  assert.match(originEvil.body, /Origin/);

  const otherPort = call(PANEL_ROUTE + '/ping', { host: '127.0.0.1:52559', origin: 'http://127.0.0.1:52560' });
  assert.equal(otherPort.status, 403);

  const nullOrigin = call(PANEL_ROUTE + '/ping', { host: '127.0.0.1:52559', origin: 'null' });
  assert.equal(nullOrigin.status, 403);

  const sameSite = call(PANEL_ROUTE + '/ping', { host: '127.0.0.1:52559', 'sec-fetch-site': 'same-site' });
  assert.equal(sameSite.status, 403);

  const crossSite = call(PANEL_ROUTE + '/ping', { host: '127.0.0.1:52559', 'sec-fetch-site': 'cross-site' });
  assert.equal(crossSite.status, 403);
});

test('面板闸门：只读面 —— POST 405，且响应带 nosniff', () => {
  const res = call(PANEL_ROUTE + '/ping', { host: '127.0.0.1:52559' }, 'POST');
  assert.equal(res.status, 405);
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
});

test('面板闸门：非本路由不认领（返回 false，不影响其它插件）', () => {
  const res = fakeRes();
  const claimed = handlePanelRequest({}, { method: 'GET', url: '/some/other/path', headers: { host: '127.0.0.1:1' } }, res);
  assert.equal(claimed, false);
  assert.equal(res.writableEnded, false);
});
