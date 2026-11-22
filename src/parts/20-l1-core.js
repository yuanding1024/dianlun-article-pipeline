/* 20-l1-core.js — Level 1 的纯逻辑、草稿仓库与 SSE 客户端
 *
 * 这一层刻意不碰 React：场景表、校验、请求体、Markdown 清洗、Block 落地、localStorage 仓库，
 * 全部可单测。UI（30-l1-console.js）只负责把状态画出来。
 *
 * 关键设计（对应主人 2026-11-22 的提问）：
 *   模型输出 **Markdown**，本文件立刻用 LH_DOC.createDoc() 转成 **Block 文档**。
 *   所以「L1 产物是 Block 模型」成立，但**不要求模型直接吐 JSON**——长文 JSON 的转义、
 *   截断与修复成本远高于 Markdown，而 Block 才是内部唯一真源。
 */
var LH_L1 = (function () {
  'use strict';

  var SCENARIOS = [
    { code: 'course', label: '课程论文', words: 3000 },
    { code: 'review', label: '文献综述', words: 4000 },
    { code: 'proposal', label: '开题报告', words: 2500 },
    { code: 'contest', label: '竞赛文书', words: 1500 },
    { code: 'wechat', label: '公众号长文', words: 1200 },
  ];

  var LS_CFG = 'lunheng.l1.cfg';
  var LS_CONSENT = 'lunheng.l1.consent';
  var LS_DOC = 'lunheng.v20.doc';
  var PANEL_KEY = typeof PANEL_ID !== 'undefined' ? PANEL_ID : 'lunheng-run';
  var canUseStorage = typeof window !== 'undefined' && !!window.localStorage;
  var memory = {};

  function lsGet(key) {
    try {
      if (canUseStorage) return window.localStorage.getItem(key);
    } catch { /* 隐私模式：退回内存 */ }
    return Object.prototype.hasOwnProperty.call(memory, key) ? memory[key] : null;
  }

  function lsSet(key, value) {
    try {
      if (canUseStorage) { window.localStorage.setItem(key, value); return; }
    } catch { /* 配额/隐私模式：退回内存 */ }
    memory[key] = value;
  }

  function lsDel(key) {
    try {
      if (canUseStorage) window.localStorage.removeItem(key);
    } catch { /* noop */ }
    delete memory[key];
  }

  function scenarioByCode(code) {
    for (var i = 0; i < SCENARIOS.length; i++) {
      if (SCENARIOS[i].code === code) return SCENARIOS[i];
    }
    return null;
  }

  function defaults() {
    return { scenario: 'course', topic: '', words: 3000, requirements: '' };
  }

  function loadCfg() {
    var cfg = defaults();
    var raw = lsGet(LS_CFG);
    if (!raw) return cfg;
    try {
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return cfg;
      if (scenarioByCode(parsed.scenario)) cfg.scenario = parsed.scenario;
      if (typeof parsed.topic === 'string') cfg.topic = parsed.topic.slice(0, 200);
      var words = Number(parsed.words);
      if (Number.isFinite(words)) cfg.words = Math.min(20000, Math.max(800, Math.round(words)));
      if (typeof parsed.requirements === 'string') cfg.requirements = parsed.requirements.slice(0, 2000);
    } catch { /* 坏存档：回落默认，不阻断 UI */ }
    return cfg;
  }

  function saveCfg(cfg) {
    try {
      lsSet(LS_CFG, JSON.stringify({
        scenario: cfg.scenario,
        topic: String(cfg.topic || '').slice(0, 200),
        words: Number(cfg.words) || 3000,
        requirements: String(cfg.requirements || '').slice(0, 2000),
      }));
    } catch { /* noop */ }
  }

  function hasConsent() {
    return lsGet(LS_CONSENT) === '1';
  }

  function grantConsent() {
    lsSet(LS_CONSENT, '1');
  }

  function validate(cfg) {
    if (!cfg || !scenarioByCode(cfg.scenario)) return '请选择写作场景';
    var topic = String(cfg.topic || '').trim();
    var topicChars = Array.from(topic).length;
    if (topicChars < 2) return '题目至少 2 个字';
    if (topicChars > 200) return '题目不要超过 200 字';
    var words = Number(cfg.words);
    if (!Number.isInteger(words) || words < 800 || words > 20000) return '字数需在 800–20000 之间';
    if (String(cfg.requirements || '').length > 2000) return '补充要求不要超过 2000 字';
    return null;
  }

  function buildDraftRequest(cfg) {
    return {
      scenario: cfg.scenario,
      topic: String(cfg.topic || '').trim(),
      words: Number(cfg.words),
      requirements: String(cfg.requirements || '').trim(),
    };
  }

  // ── 生成结果清洗 ────────────────────────────────────────────────────────────
  // 模型偶尔会在标题前写「以下是初稿：」；这里只做**确定性**清洗，不猜内容。

  function sanitizeDraftMarkdown(markdown, fallbackTitle) {
    var text = String(markdown == null ? '' : markdown)
      .replace(/^\uFEFF/, '')
      .replace(/\r\n?/g, '\n')
      .trim();
    if (!text) return '';

    var lines = text.split('\n');
    var firstHeading = -1;
    for (var i = 0; i < lines.length; i++) {
      if (/^#{1,6}\s+\S/.test(lines[i])) { firstHeading = i; break; }
    }
    if (firstHeading > 0) lines = lines.slice(firstHeading);

    var hasH1 = false;
    for (var j = 0; j < lines.length; j++) {
      if (/^#\s+\S/.test(lines[j])) { hasH1 = true; break; }
    }
    if (!hasH1 && fallbackTitle) {
      lines.unshift('# ' + String(fallbackTitle).trim(), '');
    }

    var out = [];
    var blankRun = 0;
    for (var k = 0; k < lines.length; k++) {
      var line = lines[k].replace(/\s+$/, '');
      if (line === '') {
        blankRun++;
        if (blankRun <= 1) out.push('');
      } else {
        blankRun = 0;
        out.push(line);
      }
    }
    return out.join('\n').trim();
  }

  /** Markdown → 正式 Block 文档（L1 的唯一落点）。 */
  function makeDoc(markdown, meta) {
    meta = meta || {};
    var clean = sanitizeDraftMarkdown(markdown, meta.topic);
    if (!clean) throw new Error('生成结果为空');
    var doc = LH_DOC.createDoc(clean, {
      project: meta.project || '',
      title: '',
      scenario: meta.scenario || '',
      words: Number(meta.words) || 0,
      lang: 'zh',
      updatedAt: Date.now(),
    });
    // 标题以模型输出的 H1 为准（它比用户题目更像成稿标题）；没有 H1 才回落题目。
    if (!doc.title) doc.title = String(meta.topic || '').trim();
    return doc;
  }

  // ── 仓库（L1 写、L2 读；Phase 3 先落 localStorage，Phase 6 再落 doc.json）────

  function loadDoc() {
    try {
      var raw = lsGet(LS_DOC);
      if (!raw) return null;
      var doc = JSON.parse(raw);
      var check = LH_DOC.validateDoc(doc);
      return check.ok ? doc : null;
    } catch {
      return null;
    }
  }

  function saveDoc(doc) {
    try { lsSet(LS_DOC, JSON.stringify(doc)); } catch { /* 配额：内存里仍有一份 */ }
  }

  var currentDoc = loadDoc();
  var listeners = [];

  function getDoc() { return currentDoc; }

  function subscribe(fn) {
    listeners.push(fn);
    return function () {
      var idx = listeners.indexOf(fn);
      if (idx >= 0) listeners.splice(idx, 1);
    };
  }

  function emit() {
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](currentDoc); } catch { /* 单个订阅者失败不阻断其余 */ }
    }
  }

  function setDoc(doc) {
    currentDoc = doc || null;
    if (currentDoc) saveDoc(currentDoc); else lsDel(LS_DOC);
    emit();
  }

  function clearDoc() { setDoc(null); }

  // ── layout 服务：生成后自动打开手术台 ───────────────────────────────────────

  var layoutSvc = null;

  function setLayout(layout) { layoutSvc = layout || null; }
  function hasLayout() { return !!(layoutSvc && typeof layoutSvc.selectPanel === 'function'); }

  function openPanel() {
    try {
      if (hasLayout()) { layoutSvc.selectPanel(PANEL_KEY); return true; }
    } catch { /* 旧宿主：返回 false，由 UI 提示手动打开 */ }
    return false;
  }

  function closePanel() {
    try {
      if (hasLayout()) { layoutSvc.selectPanel(null); return true; }
    } catch { /* noop */ }
    return false;
  }

  // ── SSE 客户端 ──────────────────────────────────────────────────────────────

  function readSse(body, handlers) {
    var reader = body.getReader();
    var decoder = new TextDecoder('utf-8');
    var buffer = '';

    function dispatch(frame) {
      var lines = frame.split('\n');
      var event = 'message';
      var dataLines = [];
      for (var i = 0; i < lines.length; i++) {
        var line = lines[i];
        if (line.indexOf('event:') === 0) event = line.slice(6).trim();
        else if (line.indexOf('data:') === 0) dataLines.push(line.slice(5).trim());
      }
      if (!dataLines.length) return;
      var payload;
      try { payload = JSON.parse(dataLines.join('\n')); } catch { return; }
      var fn = handlers && handlers[event];
      if (typeof fn === 'function') fn(payload);
    }

    function pump() {
      return reader.read().then(function (part) {
        if (part.done) {
          if (buffer.trim()) dispatch(buffer);
          return;
        }
        buffer += decoder.decode(part.value, { stream: true });
        var idx;
        while ((idx = buffer.indexOf('\n\n')) >= 0) {
          var frame = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          if (frame.trim()) dispatch(frame);
        }
        return pump();
      });
    }

    return pump().then(
      function () { try { reader.cancel(); } catch { /* noop */ } },
      function (err) { try { reader.cancel(); } catch { /* noop */ } throw err; },
    );
  }

  function postJson(path, payload, handlers, signal) {
    return fetch('/lunheng-edit' + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-lunheng-edit': '1' },
      body: JSON.stringify(payload),
      signal: signal,
    }).then(function (res) {
      if (!res.ok) {
        return res.json().catch(function () { return null; }).then(function (body) {
          var err = new Error((body && body.error && body.error.message) || ('HTTP ' + res.status));
          err.code = (body && body.error && body.error.code) || ('http-' + res.status);
          throw err;
        });
      }
      return readSse(res.body, handlers);
    });
  }

  function streamDraft(cfg, handlers, signal) {
    return postJson('/draft', buildDraftRequest(cfg), handlers, signal);
  }

  return {
    SCENARIOS: SCENARIOS,
    PANEL_KEY: PANEL_KEY,
    LS_CFG: LS_CFG,
    LS_CONSENT: LS_CONSENT,
    LS_DOC: LS_DOC,
    scenarioByCode: scenarioByCode,
    defaults: defaults,
    loadCfg: loadCfg,
    saveCfg: saveCfg,
    hasConsent: hasConsent,
    grantConsent: grantConsent,
    validate: validate,
    buildDraftRequest: buildDraftRequest,
    sanitizeDraftMarkdown: sanitizeDraftMarkdown,
    makeDoc: makeDoc,
    loadDoc: loadDoc,
    saveDoc: saveDoc,
    setDoc: setDoc,
    getDoc: getDoc,
    clearDoc: clearDoc,
    subscribe: subscribe,
    setLayout: setLayout,
    hasLayout: hasLayout,
    openPanel: openPanel,
    closePanel: closePanel,
    streamDraft: streamDraft,
    readSse: readSse,
  };
})();
