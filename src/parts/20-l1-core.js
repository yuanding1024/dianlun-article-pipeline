/* 20-l1-core.js — Level 1 的纯逻辑、草稿仓库、SSE 客户端与分块改写状态机
 *
 * 这一层刻意不碰 React：场景表、校验、请求体、Markdown 清洗、Block 落地、localStorage 仓库，
 * 全部可单测。UI（30-l1-console.js / 40-doc-view.js）只负责把状态画出来。
 *
 * 关键设计（对应主人 2026-11-22 的提问）：
 *   模型输出 **Markdown**，本文件立刻用 LH_DOC.createDoc() 转成 **Block 文档**。
 *   所以「L1 产物是 Block 模型」成立，但**不要求模型直接吐 JSON**——长文 JSON 的转义、
 *   截断与修复成本远高于 Markdown，而 Block 才是内部唯一真源。
 *
 * 阶段 4 追加：分块改写的按块状态机（streamEdit / cancelEdit / rejectEdit / acceptEdit 占位）。
 *   状态真源在这里，UI 只订阅；单块失败/取消不污染其他块，接受写回留到阶段 5。
 */
var LH_L1 = (function () {
  'use strict';

  var DEFAULT_TONE = 'plain';
  var DEFAULT_MODEL = 'deepseek';

  var SCENARIOS = [
    // 思政思想类
    { code: 'thought_report', label: '思想汇报', words: 2000, group: 'ideology' },
    { code: 'league_day_notes', label: '团日心得', words: 1200, group: 'ideology' },
    { code: 'party_class_notes', label: '党课心得', words: 1500, group: 'ideology' },
    // 学习心得类
    { code: 'study_notes', label: '学习心得', words: 1500, group: 'study' },
    { code: 'book_review', label: '读后感', words: 1500, group: 'study' },
    { code: 'viewing_notes', label: '观后感', words: 1500, group: 'study' },
    // 学业论文类
    { code: 'course', label: '课程论文', words: 3000, group: 'paper' },
    { code: 'abstract', label: '论文摘要', words: 800, group: 'paper' },
    { code: 'proposal', label: '开题报告', words: 2500, group: 'paper' },
    { code: 'review', label: '文献综述', words: 4000, group: 'paper' },
    { code: 'thesis', label: '毕业论文', words: 12000, group: 'paper' },
    { code: 'final_paper', label: '结课论文', words: 3000, group: 'paper' },
    // 学业报告类
    { code: 'lab_report', label: '实验报告', words: 2500, group: 'report' },
    { code: 'training_report', label: '实训报告', words: 2500, group: 'report' },
    // 实习实践类
    { code: 'internship_weekly', label: '实习周记', words: 800, group: 'practice' },
    { code: 'internship_summary', label: '实习总结', words: 2500, group: 'practice' },
    { code: 'practice_report', label: '实践报告', words: 3000, group: 'practice' },
    // 演讲发言类
    { code: 'speech', label: '发言稿', words: 1200, group: 'speech' },
    { code: 'campaign_speech', label: '竞选稿', words: 1000, group: 'speech' },
    { code: 'self_intro', label: '自我介绍', words: 800, group: 'speech' },
    // 校园活动类
    { code: 'event_plan', label: '活动策划书', words: 2000, group: 'campus' },
    { code: 'event_summary', label: '活动总结', words: 1500, group: 'campus' },
    { code: 'retro_report', label: '复盘报告', words: 2000, group: 'campus' },
    // 申请公文类
    { code: 'application_letter', label: '申请书', words: 1000, group: 'official' },
    { code: 'leave_request', label: '请假条', words: 300, group: 'official' },
    { code: 'thank_you_letter', label: '感谢信', words: 600, group: 'official' },
    { code: 'campus_official', label: '校园公文', words: 1000, group: 'official' },
    // 其他/通用
    { code: 'other', label: '其他/通用', words: 1000, group: 'general' },
    { code: 'contest', label: '竞赛文书', words: 1500, group: 'general' },
    { code: 'wechat', label: '公众号长文', words: 1200, group: 'general' },
  ];

  var SCENARIO_GROUPS = [
    { label: '思政思想类', codes: ['thought_report', 'league_day_notes', 'party_class_notes'] },
    { label: '学习心得类', codes: ['study_notes', 'book_review', 'viewing_notes'] },
    { label: '学业论文类', codes: ['course', 'abstract', 'proposal', 'review', 'thesis', 'final_paper'] },
    { label: '学业报告类', codes: ['lab_report', 'training_report'] },
    { label: '实习实践类', codes: ['internship_weekly', 'internship_summary', 'practice_report'] },
    { label: '演讲发言类', codes: ['speech', 'campaign_speech', 'self_intro'] },
    { label: '校园活动类', codes: ['event_plan', 'event_summary', 'retro_report'] },
    { label: '申请公文类', codes: ['application_letter', 'leave_request', 'thank_you_letter', 'campus_official'] },
    { label: '其他/通用', codes: ['other', 'contest', 'wechat'] },
  ];

  // 语气档：顺序与代号必须与宿主 `lib/edit.mjs` 的 DRAFT_TONES 同序同码（测试对账）。
  var TONES = [
    { code: 'staid', label: '中规中矩' },
    { code: 'academic', label: '学术严谨' },
    { code: 'plain', label: '通俗易懂' },
    { code: 'formal', label: '官方正式' },
    { code: 'emotional', label: '情感充沛' },
    { code: 'positive', label: '积极向上' },
    { code: 'critical', label: '犀利深刻' },
    { code: 'viral', label: '活泼网感' },
    { code: 'humorous', label: '幽默风趣' },
  ];

  // 模型表：顺序与宿主 `lib/edit.mjs` 的 PROVIDERS / MODELS **同序同码同标签同地址**（测试对账）。
  // `custom` 的 baseUrl/model 只能由用户填，所以这里是空串；UI 靠 custom:true 展开两个输入框。
  var MODELS = [
    { code: 'deepseek', label: 'DeepSeek', model: 'deepseek-chat', baseUrl: 'https://api.deepseek.com' },
    { code: 'kimi', label: 'Kimi', model: 'moonshot-v1-8k', baseUrl: 'https://api.moonshot.cn/v1' },
    { code: 'qwen', label: '通义千问', model: 'qwen-plus', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1' },
    { code: 'glm', label: '智谱 GLM', model: 'glm-4-plus', baseUrl: 'https://open.bigmodel.cn/api/paas/v4' },
    { code: 'openai', label: 'OpenAI', model: 'gpt-4o-mini', baseUrl: 'https://api.openai.com/v1' },
    { code: 'custom', label: '自定义模型', model: '', baseUrl: '', custom: true },
  ];

  var MAX_REQUIREMENTS = 5000;
  // 阶段 10：真实背景素材可能是一段访谈记录/活动流水，给得比「详细要求」宽一倍；
  // 仍必须有上限，否则整段粘进来会撞宿主 512 KB 的请求体护栏。
  var MAX_RAW_MATERIAL = 10000;
  var MIN_WORDS = 300;
  var MAX_WORDS = 20000;
  // 阶段 14：自定义模型的 URL / Model ID 上限，与宿主 §4.1 的字段长度限制同值。
  var MAX_CUSTOM_BASE_URL = 300;
  var MAX_CUSTOM_MODEL = 120;
  var CUSTOM_MODEL_RE = /^[A-Za-z0-9._:\/@-]{1,120}$/;

  var LS_CFG = 'lunheng.l1.cfg';
  var LS_CONSENT = 'lunheng.l1.consent';
  // 新手引导：键名由产品侧指定（下划线风格，不跟随上面几个的点号风格），别改成 lunheng.l1.guide。
  var LS_GUIDE = 'lunheng_has_seen_guide';
  var LS_DOC = 'lunheng.v20.doc';
  var DOC_ROUTE = '/lunheng-doc';
  var AUTOSAVE_MS = 2000;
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

  function scenarioGroupByLabel(label) {
    for (var i = 0; i < SCENARIO_GROUPS.length; i++) {
      if (SCENARIO_GROUPS[i].label === label) return SCENARIO_GROUPS[i];
    }
    return null;
  }

  function toneByCode(code) {
    for (var i = 0; i < TONES.length; i++) {
      if (TONES[i].code === code) return TONES[i];
    }
    return null;
  }

  function modelByCode(code) {
    for (var i = 0; i < MODELS.length; i++) {
      if (MODELS[i].code === code) return MODELS[i];
    }
    return null;
  }

  // ── 阶段 14：自定义模型 Base URL 预检 ──────────────────────────────────────
  // 客户端只做「填错了立刻提示」，宿主 `validateUpstreamBaseUrl()` 才是权威；
  // 判定顺序与文案矩阵和宿主逐条对齐（两边测试用同一组样例对账）。
  // 局限：只在字符串层判定，不做 DNS 解析后的二次校验（DNS rebinding 拦不住），
  // 残余风险与 redirect:'error' 的边界写在 SECURITY.md。

  function bareHost(host) {
    // 末尾的点是 FQDN 写法（`localhost.` / `10.0.0.5.`），剥掉才判得准；否则能绕过回环/私网判定。
    return String(host == null ? '' : host).toLowerCase()
      .replace(/^\[/, '').replace(/\]$/, '').replace(/\.+$/, '');
  }

  /** 点分十进制 IPv4 → 四段数字；不是 IPv4 或某段越界时返回 null。 */
  function ipv4Parts(host) {
    var m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(host || ''));
    if (!m) return null;
    var out = [];
    for (var i = 1; i <= 4; i++) {
      var n = Number(m[i]);
      if (!Number.isInteger(n) || n > 255) return null;
      out.push(n);
    }
    return out;
  }

  /** 把 `[::ffff:127.0.0.1]` 这类 IPv4-mapped IPv6 还原成点分四段，否则回环/私网可借 IPv6 写法绕过。 */
  function mappedIpv4(host) {
    var m = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(String(host || ''));
    if (!m) return null;
    var hi = parseInt(m[1], 16);
    var lo = parseInt(m[2], 16);
    return [(hi >> 8) & 255, hi & 255, (lo >> 8) & 255, lo & 255];
  }

  /** 回环总是允许（且允许 http）——这是 Ollama / LM Studio 这类本机服务的唯一形态。 */
  function isLoopbackHost(host) {
    var h = bareHost(host);
    if (h === 'localhost' || /\.localhost$/.test(h)) return true;
    if (h === '::1' || h === '0:0:0:0:0:0:0:1') return true;
    var mapped = mappedIpv4(h);
    if (mapped) return mapped[0] === 127;
    var p = ipv4Parts(h);
    return !!(p && p[0] === 127);
  }

  /** 链路本地 / 云元数据 / 组播 / 保留地址：一律拒，不给 env 开关。 */
  function isBlockedHost(host) {
    var h = bareHost(host);
    // 回环单独放行（`::1` / IPv4-mapped 的 127.x），交给 isLoopbackHost 管。
    if (isLoopbackHost(h)) return false;
    if (h === 'metadata.google.internal' || h === 'instance-data' || h === 'metadata') return true;
    if (h === 'fd00:ec2::254') return true;
    var mapped = mappedIpv4(h);
    var p = mapped || ipv4Parts(h);
    if (p) {
      if (p[0] === 0) return true; // 0.0.0.0/8
      if (p[0] === 169 && p[1] === 254) return true; // 169.254.0.0/16
      if (p[0] === 100 && p[1] === 100 && p[2] === 100 && p[3] === 200) return true; // 阿里云元数据
      if (p[0] >= 224) return true; // 224/4 组播 + 240/4 保留（含 255.255.255.255）
      return false;
    }
    if (/^fe[89ab][0-9a-f]?:/.test(h)) return true; // fe80::/10
    if (/^ff[0-9a-f]{2}:/.test(h)) return true; // IPv6 组播
    if (h === '::') return true;
    if (h.indexOf(':') >= 0) {
      // IPv6 字面量只接受全局单播 2000::/3（ULA `fc00::/7` 例外，那是私网，走 warning 口径）。
      // 挡住 `::7f00:1` 这类 IPv4-compatible 写法，避免「换个 IPv6 写法」绕过回环判定。
      if (/^f[cd][0-9a-f]{2}:/.test(h)) return false;
      return !/^[23][0-9a-f]{3}:/.test(h);
    }
    return false;
  }

  /** 私网 / ULA / .local / .internal：默认拒（宿主可用 LUNHENG_ALLOW_PRIVATE_UPSTREAM=1 放开）。 */
  function isPrivateHost(host) {
    var h = bareHost(host);
    // 后缀表必须与宿主 `lib/edit.mjs` 的 isPrivateHost 同值，否则 `nas.lan` 这类地址
    // 客户端放行、宿主 400，用户要等到点生成才知道（审计 P2-5）。
    if (/\.local$/.test(h) || /\.internal$/.test(h) || /\.lan$/.test(h) || /\.home\.arpa$/.test(h)) return true;
    var mapped = mappedIpv4(h);
    var p = mapped || ipv4Parts(h);
    if (p) {
      if (p[0] === 10) return true;
      if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true;
      if (p[0] === 192 && p[1] === 168) return true;
      if (p[0] === 100 && p[1] >= 64 && p[1] <= 127) return true; // 100.64/10
      return false;
    }
    if (/^f[cd][0-9a-f]{2}:/.test(h)) return true; // fc00::/7
    return false;
  }

  /**
   * §2.2 的客户端镜像：`{ ok, message }`，本机回环 / 私网地址额外带 `warning`。
   * 只做预检、不读 env；回环与私网一律放行（宿主用 LUNHENG_ALLOW_PRIVATE_UPSTREAM 裁决），
   * 元数据 / 链路本地 / 组播 / 保留地址仍直接拒。最终判定以宿主为准。
   */
  function checkCustomBaseUrl(raw) {
    var text = String(raw == null ? '' : raw).trim();
    if (!text) return { ok: false, message: '请填写自定义模型的 Base URL（例如 https://api.example.com/v1）' };
    if (text.length > MAX_CUSTOM_BASE_URL) {
      return { ok: false, message: 'Base URL 过长（最多 ' + MAX_CUSTOM_BASE_URL + ' 个字符）' };
    }
    var url;
    try { url = new URL(text); } catch { return { ok: false, message: 'Base URL 格式不正确，请填写完整地址（含 https://）' }; }
    var scheme = String(url.protocol || '').toLowerCase();
    if (scheme !== 'http:' && scheme !== 'https:') return { ok: false, message: 'Base URL 只支持 http / https 协议' };
    if (url.username || url.password) return { ok: false, message: 'Base URL 里不能包含用户名或密码' };
    if (url.search || url.hash) return { ok: false, message: 'Base URL 不能带查询串（? 或 #）' };
    var host = String(url.hostname || '');
    if (!host) return { ok: false, message: 'Base URL 缺少主机名' };
    var loopback = isLoopbackHost(host);
    if (isBlockedHost(host)) {
      return { ok: false, message: '不允许使用该地址（链路本地 / 云元数据 / 组播 / 保留地址）' };
    }
    // 阶段 14/15 加固：回环与私网都不再默认放行——它们同属「需要宿主 env 才使用」的本机/内网目标。
    // 客户端读不到 env，硬拦会让 LUNHENG_ALLOW_PRIVATE_UPSTREAM=1 在 UI 里永远用不上，
    // 所以这里放行并给 warning（含 http 明文：宿主放开私网时允许，否则 400），最终由宿主判定。
    if (loopback || isPrivateHost(host)) {
      return {
        ok: true,
        message: '',
        warning: '本机回环 / 私网地址需要宿主设置 LUNHENG_ALLOW_PRIVATE_UPSTREAM=1 才会被使用',
      };
    }
    if (scheme === 'http:') {
      return { ok: false, message: '公网地址必须使用 https（否则 Key 会明文过网）' };
    }
    return { ok: true, message: '' };
  }

  function defaults() {
    return {
      scenario: 'course',
      tone: DEFAULT_TONE,
      model: DEFAULT_MODEL,
      topic: '',
      words: 3000,
      requirements: '',
      rawMaterial: '',
      // 阶段 14：自定义模型的非密字段。选「自定义模型」时才参与校验与请求。
      customBaseUrl: '',
      customModel: '',
    };
  }

  function loadCfg() {
    var cfg = defaults();
    var raw = lsGet(LS_CFG);
    if (!raw) return cfg;
    try {
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return cfg;
      if (scenarioByCode(parsed.scenario)) cfg.scenario = parsed.scenario;
      if (toneByCode(parsed.tone)) cfg.tone = parsed.tone;
      if (modelByCode(parsed.model)) cfg.model = parsed.model;
      if (typeof parsed.topic === 'string') cfg.topic = parsed.topic.slice(0, 200);
      var words = Number(parsed.words);
      if (Number.isFinite(words)) cfg.words = Math.min(MAX_WORDS, Math.max(MIN_WORDS, Math.round(words)));
      if (typeof parsed.requirements === 'string') cfg.requirements = parsed.requirements.slice(0, MAX_REQUIREMENTS);
      if (typeof parsed.rawMaterial === 'string') cfg.rawMaterial = parsed.rawMaterial.slice(0, MAX_RAW_MATERIAL);
      if (typeof parsed.customBaseUrl === 'string') cfg.customBaseUrl = parsed.customBaseUrl.slice(0, MAX_CUSTOM_BASE_URL);
      if (typeof parsed.customModel === 'string') cfg.customModel = parsed.customModel.slice(0, MAX_CUSTOM_MODEL);
    } catch { /* 坏存档：回落默认，不阻断 UI */ }
    return cfg;
  }

  function saveCfg(cfg) {
    try {
      lsSet(LS_CFG, JSON.stringify({
        scenario: cfg.scenario,
        tone: cfg.tone,
        model: cfg.model,
        topic: String(cfg.topic || '').slice(0, 200),
        words: Number(cfg.words) || 3000,
        requirements: String(cfg.requirements || '').slice(0, MAX_REQUIREMENTS),
        rawMaterial: String(cfg.rawMaterial || '').slice(0, MAX_RAW_MATERIAL),
        customBaseUrl: String(cfg.customBaseUrl || '').slice(0, MAX_CUSTOM_BASE_URL),
        customModel: String(cfg.customModel || '').slice(0, MAX_CUSTOM_MODEL),
      }));
    } catch { /* noop */ }
  }

  function hasConsent() {
    return lsGet(LS_CONSENT) === '1';
  }

  function grantConsent() {
    lsSet(LS_CONSENT, '1');
  }

  /**
   * 新手引导是否已经看过。
   * 没有 localStorage（隐私模式 / 单测）时 lsGet 会退回模块内存：同一次会话里点过就算看过，
   * 刷掉进程才重新弹——这比「没有 storage 就永远弹」更有分寸。
   */
  function hasSeenGuide() {
    return lsGet(LS_GUIDE) === '1';
  }

  function markGuideSeen() {
    lsSet(LS_GUIDE, '1');
  }

  function validate(cfg) {
    if (!cfg || !scenarioByCode(cfg.scenario)) return '请选择写作场景';
    if (cfg.tone && !toneByCode(cfg.tone)) return '请选择语气';
    if (cfg.model && !modelByCode(cfg.model)) return '请选择模型';
    // 自定义模型必须两项都齐：URL 走 §2 策略，Model ID 走宿主的字符白名单。
    // 其它模型**忽略**这两个字段（用户切回预设后残留的旧值不参与校验，也不上行）。
    // 注意：本机回环 / 私网 URL 返回 ok:true + warning（宿主才决定是否放行），warning 不算校验失败。
    if (cfg.model === 'custom') {
      if (!String(cfg.customBaseUrl || '').trim()) return '请填写自定义模型的 Base URL';
      var urlCheck = checkCustomBaseUrl(cfg.customBaseUrl);
      if (!urlCheck.ok) return urlCheck.message;
      if (!String(cfg.customModel || '').trim()) return '请填写自定义模型的 Model ID';
      if (!CUSTOM_MODEL_RE.test(String(cfg.customModel).trim())) {
        return 'Model ID 只能包含字母、数字与 . _ : / @ -（最多 120 字符）';
      }
    }
    var topic = String(cfg.topic || '').trim();
    var topicChars = Array.from(topic).length;
    if (topicChars < 2) return '题目至少 2 个字';
    if (topicChars > 200) return '题目不要超过 200 字';
    var words = Number(cfg.words);
    if (!Number.isInteger(words) || words < MIN_WORDS || words > MAX_WORDS) return '字数需在 ' + MIN_WORDS + '–' + MAX_WORDS + ' 之间';
    var reqChars = Array.from(String(cfg.requirements || '')).length;
    if (reqChars > MAX_REQUIREMENTS) return '详细要求不要超过 ' + MAX_REQUIREMENTS + ' 字';
    var rawChars = Array.from(String(cfg.rawMaterial || '')).length;
    if (rawChars > MAX_RAW_MATERIAL) return '真实背景素材不要超过 ' + MAX_RAW_MATERIAL + ' 字';
    return null;
  }

  function buildDraftRequest(cfg) {
    var body = {
      scenario: cfg.scenario,
      tone: toneByCode(cfg.tone) ? cfg.tone : DEFAULT_TONE,
      model: modelByCode(cfg.model) ? cfg.model : DEFAULT_MODEL,
      topic: String(cfg.topic || '').trim(),
      words: Number(cfg.words),
      requirements: String(cfg.requirements || '').trim(),
      rawMaterial: String(cfg.rawMaterial || '').trim(),
    };
    // 只有「自定义模型」这一路允许带 URL 与 Model ID；预设模型带上去宿主会 400。
    if (body.model === 'custom') {
      body.baseUrl = String(cfg.customBaseUrl || '').trim();
      body.modelId = String(cfg.customModel || '').trim();
    }
    return body;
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
      tone: meta.tone || '',
      model: meta.model || '',
      requirements: String(meta.requirements || ''),
      rawMaterial: String(meta.rawMaterial || ''),
      words: Number(meta.words) || 0,
      lang: 'zh',
      updatedAt: Date.now(),
    });
    // 标题以模型输出的 H1 为准（它比用户题目更像成稿标题）；没有 H1 才回落题目。
    if (!doc.title) doc.title = String(meta.topic || '').trim();
    return doc;
  }

  // ── 阶段 7 追加：导入外部文本 ───────────────────────────────────────────────
  // 导入与生成是两条不同来源，但**落点必须是同一个 Block 模型**，所以只做「清洗 + 猜标题 + 新 id」，
  // 解析一律交给 LH_DOC.createDoc()（内部就是 assignIds(parseMarkdown(...))），不另写第二套解析。

  var MAX_IMPORT_CHARS = 200000;

  /** 统一换行：CRLF/CR → LF。导入与生成清洗共用同一口径。 */
  function normalizeNewlines(s) {
    return String(s == null ? '' : s).replace(/\r\n?/g, '\n');
  }

  /**
   * 从第一个非空行猜一个「像标题」的短标题（去掉 Markdown 标记、截前 40 个码点）。
   * 只用于**没有 H1** 的导入文本：给它一个历史列表里可读的名字，绝不回写正文块。
   */
  function deriveImportTitle(clean) {
    var lines = normalizeNewlines(clean).split('\n');
    var line = '';
    for (var i = 0; i < lines.length; i++) {
      if (lines[i].trim()) { line = lines[i].trim(); break; }
    }
    if (!line) return '';
    var text = line
      .replace(/^#{1,6}\s*/, '')
      .replace(/^>\s*/, '')
      .replace(/^(?:[-*+]|\d+\.)\s+/, '')
      .replace(/\*\*/g, '')
      .replace(/`/g, '')
      .trim();
    return Array.from(text).slice(0, 40).join('').trim();
  }

  /**
   * 外部纯文本/Markdown → Block 文档（新秒级 projectId，未落盘）。
   * 纯函数：不写 store、不发请求；UI 拿到 doc 后自己 setDoc。
   * 空文本 / 超限 **throw**（与 makeDoc 的既有口径一致），由 UI 的 try/catch 展示。
   */
  function importDoc(text, meta) {
    meta = meta || {};
    var clean = normalizeNewlines(text).trim();
    if (!clean) throw new Error('导入文本为空');
    if (Array.from(clean).length > MAX_IMPORT_CHARS) {
      throw new Error('导入文本过大（上限 ' + MAX_IMPORT_CHARS + ' 字）');
    }
    var doc = LH_DOC.createDoc(clean, {
      project: '',
      title: '',
      scenario: 'other', // 导入文本不属于任何生成场景
      tone: 'plain',
      model: modelByCode(meta.model) ? meta.model : loadCfg().model,
      requirements: '',
      rawMaterial: '', // 导入稿没有「生成时的素材」；不要从 L1 表单偷偷带进来
      words: 0,
      lang: 'zh',
      updatedAt: Date.now(),
    });
    // 没有 H1 时用一个「像标题」的行当标题：只写 doc.title，不改写正文块（导入要保真）。
    if (!doc.title) doc.title = deriveImportTitle(clean) || '导入文稿';
    doc.project = makeProjectId();
    doc.updatedAt = Date.now();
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
    // localStorage 仅作**降级备份**；主存储是宿主 /lunheng-doc（见下）。
    try { lsSet(LS_DOC, JSON.stringify(doc)); } catch { /* 配额：内存里仍有一份 */ }
  }

  // ── 阶段 6：宿主本地文稿仓库（run/<projectId>/doc.json）────────────────────
  var autosaveTimer = null;
  var autosaveBusy = false;
  var autosavePending = false;
  var saveState = { state: 'idle', error: null, at: 0 };
  var saveListeners = [];

  // 阶段 7 起项目号精确到**秒**：分钟级时同一分钟内连开两稿会拿到同一个 id，
  // 后一稿的 autosave 会直接盖掉前一稿的 run/<id>/doc.json。秒级 + 单调顺延才不至于丢稿。
  var lastProjectId = '';

  /** 本地时间戳 YYYYMMDD-HHmmss，两位补零。 */
  function stamp(d) {
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return String(d.getFullYear()) + p(d.getMonth() + 1) + p(d.getDate()) + '-' +
      p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
  }

  /** 项目号反解为本地时间；非自家格式返回 Invalid Date（只在 makeProjectId 内部喂入自家 id）。 */
  function parseStamp(id) {
    var s = String(id == null ? '' : id);
    if (!/^\d{8}-\d{6}$/.test(s)) return new Date(NaN);
    return new Date(
      Number(s.slice(0, 4)), Number(s.slice(4, 6)) - 1, Number(s.slice(6, 8)),
      Number(s.slice(9, 11)), Number(s.slice(11, 13)), Number(s.slice(13, 15)),
    );
  }

  /**
   * 秒级时间戳项目号：YYYYMMDD-HHmmss。
   * 同一秒内重复调用（或系统时钟回拨）时，在**上一个 id 的基础上 +1 秒**顺延——格式定长，
   * 字符串比较即时间先后，所以 `id <= lastProjectId` 就能兜住两种撞车场景，绝不产生重复 id。
   * 可选入参 `now` 仅为单测注入时间，生产调用不传。
   */
  function makeProjectId(now) {
    var d = now instanceof Date ? now : new Date();
    var id = stamp(d);
    if (lastProjectId && id <= lastProjectId) {
      id = stamp(new Date(parseStamp(lastProjectId).getTime() + 1000));
    }
    lastProjectId = id;
    return id;
  }

  function docApi(path, options) {
    var opts = options || {};
    var headers = { 'x-lunheng-doc': '1' };
    if (opts.body) headers['content-type'] = 'application/json';
    return fetch(DOC_ROUTE + path, {
      method: opts.method || 'GET',
      headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    }).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (body) {
        if (!res.ok) {
          var err = new Error((body && body.error && body.error.message) || ('HTTP ' + res.status));
          err.code = (body && body.error && body.error.code) || ('http-' + res.status);
          throw err;
        }
        return body;
      });
    });
  }

  function listDocs() {
    return docApi('/list', { method: 'GET' }).then(function (body) { return (body && body.docs) || []; });
  }

  function readDoc(id) {
    return docApi('/read?id=' + encodeURIComponent(String(id || '')), { method: 'GET' }).then(function (body) {
      if (!body || !body.doc) throw new Error('返回里没有 doc');
      var check = LH_DOC.validateDoc(body.doc);
      if (!check.ok) throw new Error('doc.json 校验失败：' + check.errors.slice(0, 2).join('；'));
      if (!body.doc.project) body.doc.project = body.id || String(id || '');
      // 换稿即翻篇：上一稿的保存冲突不能带进这一份（否则新稿的自动保存会被永久掐死）。
      if (saveState.state === 'conflict') setSaveState('idle');
      return body.doc;
    });
  }

  function deleteDoc(id) {
    return docApi('/delete?id=' + encodeURIComponent(String(id || '')), { method: 'POST' });
  }

  function saveDocRemote(doc, opts) {
    var id = doc && (doc.project || doc.meta && doc.meta.projectId);
    if (!id) return Promise.reject(new Error('当前文稿没有 projectId'));
    var body = {
      id: id,
      doc: doc,
      // 阶段 14 加固（双窗口并发）：0 / 缺省 = 首次保存，宿主不做冲突检查（兼容旧调用）。
      baseSavedAt: Number(doc && doc.savedAt) || 0,
    };
    if (opts && opts.force) body.force = true;
    return docApi('/save', { method: 'POST', body: body });
  }

  /**
   * 保存成功：把服务端 savedAt 回写进这份 doc（内存 + localStorage 降级备份）。
   * 下一次保存用它当冲突基线；写回本地备份是为了刷新后仍能识别「另一个窗口更新过」。
   */
  function applyRemoteSavedAt(snapshot, res) {
    var at = res && Number(res.savedAt);
    if (!Number.isFinite(at) || at <= 0 || !snapshot) return;
    snapshot.savedAt = at;
    if (currentDoc === snapshot) saveDoc(currentDoc);
  }

  function setSaveState(next, error) {
    saveState = { state: next, error: error || null, at: Date.now() };
    for (var i = 0; i < saveListeners.length; i++) {
      try { saveListeners[i](saveState); } catch { /* 单个订阅者失败不阻断 */ }
    }
  }

  function subscribeSave(fn) {
    saveListeners.push(fn);
    return function () {
      var idx = saveListeners.indexOf(fn);
      if (idx >= 0) saveListeners.splice(idx, 1);
    };
  }

  function getSaveState() { return saveState; }

  function cancelAutosave() {
    if (autosaveTimer) {
      try { clearTimeout(autosaveTimer); } catch { /* noop */ }
      autosaveTimer = null;
    }
  }

  function flushAutosave() {
    cancelAutosave();
    // 冲突未裁决前自动保存必须停手：继续重试只会反复撞 409，或把别人的版本盖掉。
    // 想覆盖要走显式 saveNow({force:true})。
    if (saveState.state === 'conflict') return Promise.resolve(null);
    if (!currentDoc || !(currentDoc.project || (currentDoc.meta && currentDoc.meta.projectId))) {
      return Promise.resolve(null);
    }
    if (autosaveBusy) { autosavePending = true; return Promise.resolve(null); }
    autosaveBusy = true;
    autosavePending = false;
    var snapshot = currentDoc;
    setSaveState('saving');
    return saveDocRemote(snapshot).then(function (res) {
      applyRemoteSavedAt(snapshot, res);
      setSaveState('saved');
      return res;
    }).catch(function (e) {
      if (e && e.code === 'conflict') {
        autosavePending = false;
        setSaveState('conflict', e && e.message ? e.message : String(e));
      } else {
        setSaveState('error', e && e.message ? e.message : String(e));
      }
      return null;
    }).then(function (res) {
      autosaveBusy = false;
      if (autosavePending) {
        autosavePending = false;
        return flushAutosave();
      }
      return res;
    });
  }

  function scheduleAutosave() {
    if (saveState.state === 'conflict') return; // 等用户裁决覆盖或换稿，别再排队
    if (typeof window === 'undefined' || !currentDoc ||
      !(currentDoc.project || (currentDoc.meta && currentDoc.meta.projectId))) return;
    cancelAutosave();
    autosaveTimer = setTimeout(function () {
      autosaveTimer = null;
      flushAutosave();
    }, AUTOSAVE_MS);
    setSaveState('pending');
  }

  /**
   * 手动保存（阶段 7 · Ctrl/Cmd+S）：立刻落盘，不等 2 秒防抖。
   * 与在途 autosave 并发时不引入新锁——两边写的都是同一份 doc，以最后落盘为准即可。
   * `options.force === true` 用于冲突后「以本窗口覆盖」：跳过 baseSavedAt 冲突检查。
   * 一律 resolve：UI 只看 `{ok}` 分支，不该为了「保存失败」去处理未捕获拒绝。
   */
  function saveNow(options) {
    var force = !!(options && options.force);
    cancelAutosave();
    autosavePending = false;
    if (!currentDoc) return Promise.resolve({ ok: false, reason: 'no-doc' });
    if (!currentDoc.project) {
      // 阶段 6 之前落下的老稿可能没有 projectId；没有 id 服务端无处可写，先补齐再落盘。
      currentDoc.project = makeProjectId();
      saveDoc(currentDoc);
      emit();
    }
    var snapshot = currentDoc;
    setSaveState('saving');
    return saveDocRemote(snapshot, { force: force }).then(function (res) {
      applyRemoteSavedAt(snapshot, res);
      setSaveState('saved');
      return { ok: true, id: snapshot.project, at: saveState.at, savedAt: Number(snapshot.savedAt) || 0 };
    }).catch(function (e) {
      var msg = e && e.message ? e.message : String(e);
      if (e && e.code === 'conflict') setSaveState('conflict', msg);
      else setSaveState('error', msg);
      return { ok: false, reason: msg, conflict: !!(e && e.code === 'conflict') };
    });
  }

  // 失去焦点 / 切后台时立刻落盘（浏览器环境；Node 单测没有 window）。
  if (typeof window !== 'undefined' && window.addEventListener) {
    try {
      window.addEventListener('blur', function () { flushAutosave(); });
      window.addEventListener('pagehide', function () { flushAutosave(); });
    } catch { /* noop */ }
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

  /**
   * 换稿 / 清空仓库。
   * 默认会中止所有在途改写（旧块 id 可能在新稿里指到别的段）；
   * 阶段 5 的「接受写回」是**同一份稿的块级更新**，必须传 `{keepEdits: true}`，
   * 否则接受一块会把其余块的 diff 与在途流一起清掉。
   */
  function setDoc(doc, options) {
    if (!(options && options.keepEdits)) {
      resetAllEdits();
      // 换稿即翻篇：把上一份稿的保存冲突清掉，否则新稿的自动保存会被 conflict 守卫永久掐死。
      // keepEdits（接受改写 / 直改同一稿）不清：那还是同一份稿，冲突仍未裁决。
      if (saveState.state === 'conflict') setSaveState('idle');
    }
    currentDoc = doc || null;
    if (currentDoc && !currentDoc.project) currentDoc.project = makeProjectId();
    if (currentDoc) {
      // localStorage 只作降级备份；主存储由防抖 autosave 写宿主 run/<projectId>/doc.json。
      saveDoc(currentDoc);
      if (!options || options.autosave !== false) scheduleAutosave();
      else cancelAutosave();
    } else {
      lsDel(LS_DOC);
      cancelAutosave();
      autosavePending = false;
      setSaveState('idle');
    }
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

    function stopReader() {
      // `reader.cancel()` 返回 Promise；流已 error 时它会以同一个错误拒绝，
      // 不接住就会变成未处理拒绝（取消改写时的 AbortError 正是这么冒出来的）。
      try {
        var p = reader.cancel();
        if (p && typeof p.catch === 'function') p.catch(function () { /* 已中止：忽略 */ });
      } catch { /* noop */ }
    }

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
      function () { stopReader(); },
      function (err) { stopReader(); throw err; },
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

  // ── 设置：读取 provider 配置状态 / 写入 Key（Key 只上行，不回显）────────────────
  function apiRequest(path, options) {
    var opts = options || {};
    return fetch('/lunheng-edit' + path, {
      method: opts.method || 'GET',
      headers: Object.assign({ 'x-lunheng-edit': '1' }, opts.body ? { 'content-type': 'application/json' } : null),
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    }).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (body) {
        if (!res.ok) {
          var err = new Error((body && body.error && body.error.message) || ('HTTP ' + res.status));
          err.code = (body && body.error && body.error.code) || ('http-' + res.status);
          throw err;
        }
        return body;
      });
    });
  }

  function fetchStatus() {
    return apiRequest('/status', { method: 'GET' });
  }

  /**
   * 形状 B（阶段 14）：值可以是字符串（只写 Key），也可以是对象
   * `{apiKey?, baseUrl?, model?}`（写 Key 并改地址 / 模型，只改 URL 时不必带 Key）。
   * 体固定为 `{ keys: updates }`；空值 / 空对象 / 未收录的键名一律跳过。
   */
  function normalizeKeyUpdate(value) {
    if (typeof value === 'string') {
      var key = value.trim();
      return key ? key : null;
    }
    if (!value || typeof value !== 'object') return null;
    var out = {};
    if (typeof value.apiKey === 'string' && value.apiKey.trim()) out.apiKey = value.apiKey.trim();
    if (typeof value.baseUrl === 'string' && value.baseUrl.trim()) out.baseUrl = value.baseUrl.trim();
    if (typeof value.model === 'string' && value.model.trim()) out.model = value.model.trim();
    return Object.keys(out).length ? out : null;
  }

  /** 只发送非空项；键名限定为 MODELS 里的 provider id（自由键名会变成凭据文件的写面）。 */
  function saveKeys(updates) {
    var body = {};
    if (updates && typeof updates === 'object') {
      for (var i = 0; i < MODELS.length; i++) {
        var id = MODELS[i].code;
        if (!Object.prototype.hasOwnProperty.call(updates, id)) continue;
        var item = normalizeKeyUpdate(updates[id]);
        if (item !== null) body[id] = item;
      }
    }
    return apiRequest('/keys', { method: 'POST', body: { keys: body } });
  }

  // ── Level 2 分块改写（阶段 4）──────────────────────────────────────────────
  // 一次改写 = 一块的独立小状态机：
  //   idle → requesting → streaming → diff
  //                         └──────→ error
  // 状态**只按块保存**，所以单块失败/取消不会污染其它块；UI 订阅一次即可整体重绘。
  // 真正把结果写回 doc（接受 / 撤销栈）按阶段规划留到阶段 5——本阶段只到 diff。

  var EDIT_STATE = {
    IDLE: 'idle',
    REQUESTING: 'requesting',
    STREAMING: 'streaming',
    DIFF: 'diff',
    ERROR: 'error',
  };

  var EDIT_OPS = [
    { op: 'expand', label: '扩写', hint: '展开论证、补充细节，不改变原意' },
    { op: 'condense', label: '精简', hint: '压缩冗余，保留关键信息' },
    { op: 'academic', label: '学术化', hint: '改为学术书面语，减少口语表达' },
    { op: 'rewrite', label: '重写', hint: '保持原意，重新组织句式与结构' },
    {
      op: 'humanize',
      label: '人类风格润色',
      hint: '将尝试打破机器生成痕迹。注意：并非绝对免检，请结合红绿对比自行判断是否采用。',
    },
  ];

  var BLOCK_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

  function editOpByCode(code) {
    for (var i = 0; i < EDIT_OPS.length; i++) {
      if (EDIT_OPS[i].op === code) return EDIT_OPS[i];
    }
    return null;
  }

  function editOpLabel(code) {
    var spec = editOpByCode(code);
    return spec ? spec.label : '改写';
  }

  function buildEditRequest(blockId, op, text, style, model) {
    var spec = editOpByCode(op);
    if (!spec) throw new Error('未知改写操作：' + op);
    var id = String(blockId == null ? '' : blockId);
    if (!BLOCK_ID_RE.test(id)) throw new Error('blockId 非法：' + id);
    var body = {
      blockId: id,
      op: spec.op,
      text: String(text == null ? '' : text),
      model: modelByCode(model) ? model : DEFAULT_MODEL,
    };
    // 改写入口没有表单上下文，custom 的 URL / Model ID 只能从本地配置里取。
    if (body.model === 'custom') {
      var cfg = loadCfg();
      body.baseUrl = String(cfg.customBaseUrl || '').trim();
      body.modelId = String(cfg.customModel || '').trim();
    }
    var s = String(style == null ? '' : style).trim();
    if (s) body.style = s.slice(0, 60);
    return body;
  }

  var editStates = Object.create(null);
  var editControllers = Object.create(null);
  var editListeners = [];
  // 阶段 5：按块保存「接受写回」前的旧文本快照；每块上限 UNDO_LIMIT。
  var undoStacks = Object.create(null);
  var UNDO_LIMIT = 20;
  // Diff 内手动微调的撤销栈上限；与接受改写共用 20 步的体感。
  var DRAFT_UNDO_LIMIT = 20;

  function emptyEditState(blockId) {
    return {
      blockId: blockId || '',
      state: EDIT_STATE.IDLE,
      op: null,
      source: '',
      result: '',
      // 阶段 12：用户可在 Diff 态手工修剪/补充，接受写回这一份；result 保留 AI 原稿。
      draft: '',
      manual: false,
      // 阶段 12：Diff 内手动微调的撤销栈（{text, ts}），与“接受改写”的 undo 栈分开。
      draftHistory: [],
      error: null,
      code: null,
      requestId: null,
      provider: null,
      startedAt: 0,
      ms: null,
      deltas: 0,
    };
  }

  function emitEdit(state) {
    for (var i = 0; i < editListeners.length; i++) {
      try { editListeners[i](state); } catch { /* 单个订阅者失败不阻断其余 */ }
    }
  }

  function getEditState(blockId) {
    var id = String(blockId == null ? '' : blockId);
    return editStates[id] || emptyEditState(id);
  }

  function subscribeEdits(fn) {
    editListeners.push(fn);
    return function () {
      var idx = editListeners.indexOf(fn);
      if (idx >= 0) editListeners.splice(idx, 1);
    };
  }

  function setEdit(blockId, patch) {
    var id = String(blockId == null ? '' : blockId);
    var next = Object.assign(emptyEditState(id), editStates[id] || {}, patch);
    editStates[id] = next;
    emitEdit(next);
    return next;
  }

  function clearEdit(blockId) {
    var id = String(blockId == null ? '' : blockId);
    var controller = editControllers[id];
    if (controller) {
      // 先断开在途流：否则被丢弃的块会被迟到的 error/stream 事件重新点亮。
      delete editControllers[id];
      try { controller.abort(); } catch { /* noop */ }
    }
    delete editStates[id];
    var idle = emptyEditState(id);
    emitEdit(idle);
    return idle;
  }

  /**
   * 阶段 12：Diff 态的「当前合成文本」唯一写入口。
   * 只允许在 DIFF 态修改；manual 用 draft !== result 派生，用户把文本改回 AI 原稿即自动归零。
   * 返回 { ok, changed, state }；不接受在途/错误/空闲态的写入。
   */
  function setEditDraft(blockId, nextText) {
    var id = String(blockId == null ? '' : blockId);
    var st = editStates[id];
    if (!st || st.state !== EDIT_STATE.DIFF) {
      return { ok: false, reason: 'not-diff', message: '当前块不在 Diff 态', state: st || emptyEditState(id) };
    }
    var current = st.draft != null ? st.draft : st.result;
    var text = String(nextText == null ? '' : nextText);
    if (text === current) return { ok: true, changed: false, state: st };
    var history = (st.draftHistory || []).concat([{ text: current, ts: Date.now() }]);
    if (history.length > DRAFT_UNDO_LIMIT) history = history.slice(history.length - DRAFT_UNDO_LIMIT);
    var next = setEdit(id, {
      draft: text,
      manual: text !== st.result,
      draftHistory: history,
    });
    return { ok: true, changed: true, state: next };
  }

  /** 阶段 12：撤销该块最近一次 Diff 内手动微调（点红/绿/白字或全文编辑都算）。 */
  function undoEditDraft(blockId) {
    var id = String(blockId == null ? '' : blockId);
    var st = editStates[id];
    if (!st || st.state !== EDIT_STATE.DIFF) {
      return { ok: false, reason: 'not-diff', state: st || emptyEditState(id) };
    }
    var history = st.draftHistory || [];
    if (!history.length) return { ok: false, reason: 'empty', state: st };
    var snapshot = history[history.length - 1];
    var nextDraft = snapshot && snapshot.text != null ? String(snapshot.text) : '';
    var next = setEdit(id, {
      draft: nextDraft,
      manual: nextDraft !== st.result,
      draftHistory: history.slice(0, history.length - 1),
    });
    return { ok: true, changed: true, state: next, snapshot: snapshot, blockId: id };
  }

  /**
   * 跨块撤销最近一次 Diff 手动微调：取各块 draftHistory 栈顶 ts 最新者。
   * 根节点 Ctrl/Cmd+Z 先走这里，没有可撤销的微调才回落到阶段 5 的 undoLast。
   */
  function undoLastDraft(state) {
    var s = ensureSession(state);
    var edits = s.edits || {};
    var bestId = null;
    var bestTs = -Infinity;
    for (var key in edits) {
      if (!Object.prototype.hasOwnProperty.call(edits, key)) continue;
      var st = edits[key];
      if (!st || st.state !== EDIT_STATE.DIFF) continue;
      var history = st.draftHistory || [];
      if (!history.length) continue;
      var ts = Number(history[history.length - 1].ts);
      if (!Number.isFinite(ts)) ts = 0;
      if (ts >= bestTs) { bestTs = ts; bestId = key; }
    }
    if (!bestId) return { ok: false, reason: 'empty', state: s };
    if (s.edits === editStates) return undoEditDraft(bestId);
    // 兼容显式传入的 state（测试/旧调用）：在它自己的 edits 上弹栈，不碰模块 store。
    var target = s.edits[bestId];
    var stack = target.draftHistory || [];
    var snapshot = stack[stack.length - 1];
    var prevDraft = snapshot && snapshot.text != null ? String(snapshot.text) : '';
    target.draft = prevDraft;
    target.manual = prevDraft !== target.result;
    target.draftHistory = stack.slice(0, stack.length - 1);
    return { ok: true, changed: true, state: s, snapshot: snapshot, blockId: bestId };
  }

  /**
   * 阶段 12：红/绿/白字的局部操作。UI 只传「当前渲染里的片段索引 + 动作」，
   * 由这里用**当前 draft** 重算 diffRuns，避免索引与文本错位。
   * 动作：revive-del / drop-ins / replace-eq（payload 为新片段文本）。
   */
  function applyDiffEdit(blockId, index, action, payload) {
    var id = String(blockId == null ? '' : blockId);
    var st = editStates[id];
    if (!st || st.state !== EDIT_STATE.DIFF) {
      return { ok: false, reason: 'not-diff', message: '当前块不在 Diff 态', state: st || emptyEditState(id) };
    }
    var current = st.draft != null ? st.draft : st.result;
    var res = LH_DOC.applyDiffAction(st.source || '', current, index, action, payload);
    if (!res.ok) return { ok: false, reason: res.reason, message: '微调操作失败：' + res.reason, state: st };
    if (!res.changed) return { ok: true, changed: false, state: st };
    return setEditDraft(id, res.draft);
  }

  /** 红/绿点击的语义化别名（P1）。 */
  function applyDiffClick(blockId, index, action) {
    return applyDiffEdit(blockId, index, action);
  }

  /**
   * 一块的流式改写。返回 Promise：
   *   · 正常走完（start → delta* → done）resolve；
   *   · 参数非法 / HTTP 失败 / 网络失败 reject——**错误同时写进该块状态**，UI 看状态即可；
   *   · 用户取消（cancelEdit）不算失败：resolve，状态回到 idle。
   */
  function streamEdit(blockId, op, text, style, model) {
    var id = String(blockId == null ? '' : blockId);
    var source = String(text == null ? '' : text);

    if (!BLOCK_ID_RE.test(id)) {
      var e0 = new Error('streamEdit: blockId 非法');
      setEdit(id, { state: EDIT_STATE.ERROR, op: op == null ? null : String(op), source: source, error: e0.message, code: 'bad-block-id' });
      return Promise.reject(e0);
    }
    var spec = editOpByCode(op);
    if (!spec) {
      var e1 = new Error('未知改写操作：' + op);
      setEdit(id, { state: EDIT_STATE.ERROR, op: op == null ? null : String(op), source: source, error: e1.message, code: 'bad-op' });
      return Promise.reject(e1);
    }
    if (!source.trim()) {
      var e2 = new Error('原文不能为空');
      setEdit(id, { state: EDIT_STATE.ERROR, op: spec.op, source: source, error: e2.message, code: 'empty-text' });
      return Promise.reject(e2);
    }

    // 同一块重复点改写：先中止上一单，避免两条流同时回写同一块状态。
    var previous = editControllers[id];
    if (previous) {
      delete editControllers[id];
      try { previous.abort(); } catch { /* noop */ }
    }

    var controller = new AbortController();
    editControllers[id] = controller;
    var startedAt = Date.now();
    setEdit(id, {
      state: EDIT_STATE.REQUESTING,
      op: spec.op,
      source: source,
      result: '',
      draft: '',
      manual: false,
      draftHistory: [],
      error: null,
      code: null,
      requestId: null,
      provider: null,
      startedAt: startedAt,
      ms: null,
      deltas: 0,
    });

    function mine() { return editControllers[id] === controller; }

    // 终态（done / error）一到达就摘掉控制器：之后的迟到帧一律被 `mine()` 挡掉，
    // 不会出现「done 之后连接又断，把完整 diff 覆盖成 network-error」或「迟到的 delta 改回 streaming」。
    function settle() {
      if (editControllers[id] === controller) delete editControllers[id];
    }

    var request;
    try {
      request = buildEditRequest(id, spec.op, source, style, model || loadCfg().model);
    } catch (e3) {
      delete editControllers[id];
      setEdit(id, { state: EDIT_STATE.ERROR, error: e3.message, code: 'bad-request' });
      return Promise.reject(e3);
    }

    return postJson('/edit', request, {
      start: function (data) {
        if (!mine()) return;
        setEdit(id, {
          state: EDIT_STATE.STREAMING,
          requestId: (data && data.requestId) || null,
          provider: (data && data.provider) || null,
        });
      },
      delta: function (data) {
        if (!mine()) return;
        var cur = editStates[id] || emptyEditState(id);
        setEdit(id, {
          state: EDIT_STATE.STREAMING,
          result: cur.result + String((data && data.text) || ''),
          deltas: cur.deltas + 1,
        });
      },
      done: function (data) {
        if (!mine()) return;
        var cur = editStates[id] || emptyEditState(id);
        var result = data && typeof data.text === 'string' ? data.text : cur.result;
        settle();
        if (!String(result).trim()) {
          setEdit(id, { state: EDIT_STATE.ERROR, error: '模型返回为空', code: 'empty-result' });
          return;
        }
        setEdit(id, {
          state: EDIT_STATE.DIFF,
          result: result,
          draft: result,
          manual: false,
          draftHistory: [],
          ms: data && data.ms != null ? data.ms : Date.now() - startedAt,
          provider: (data && data.provider) || cur.provider,
          requestId: (data && data.requestId) || cur.requestId,
        });
      },
      error: function (data) {
        if (!mine()) return;
        settle();
        setEdit(id, {
          state: EDIT_STATE.ERROR,
          error: (data && data.message) || '改写失败',
          code: (data && data.code) || 'upstream-error',
        });
      },
    }, controller.signal).catch(function (err) {
      if (!mine()) return; // 已被取消 / 被同一块的新请求取代 / 终态已到
      var cur = editStates[id];
      if (cur && (cur.state === EDIT_STATE.DIFF || cur.state === EDIT_STATE.ERROR)) return; // 不覆盖已有终态
      if (err && err.name === 'AbortError') return; // cancelEdit 已把状态清回 idle
      setEdit(id, {
        state: EDIT_STATE.ERROR,
        error: (err && err.message) || '改写失败',
        code: (err && err.code) || 'network-error',
      });
      throw err;
    }).then(function (value) {
      // 流正常结束但没有 done（代理截断 / 连接提前关闭）：不能永远停在「扩写中」。
      if (mine()) {
        var st = editStates[id];
        if (st && (st.state === EDIT_STATE.REQUESTING || st.state === EDIT_STATE.STREAMING)) {
          setEdit(id, { state: EDIT_STATE.ERROR, error: '流已结束但没有收到完成事件', code: 'stream-ended' });
        }
      }
      release();
      return value;
    }, function (err2) {
      release();
      throw err2;
    });

    function release() {
      if (editControllers[id] === controller) delete editControllers[id];
    }
  }

  /** 取消一块正在进行的改写。只有 requesting/streaming 可取消；已到 diff/error 请用 reject/reset。 */
  function cancelEdit(blockId) {
    var id = String(blockId == null ? '' : blockId);
    var st = editStates[id];
    if (!st || (st.state !== EDIT_STATE.REQUESTING && st.state !== EDIT_STATE.STREAMING)) return false;
    clearEdit(id);
    return true;
  }

  /** 丢弃一块的改写结果/错误，回到 idle。 */
  function resetEdit(blockId) {
    var id = String(blockId == null ? '' : blockId);
    if (!editStates[id]) return false;
    clearEdit(id);
    return true;
  }

  /**
   * 阶段 5 的状态形状：`{ doc, edits, undo }`。
   * 四个纯逻辑函数都接受这个对象；UI 用 `getState()` 拿模块 store 的实时引用，
   * 写回后再 `setDoc(..., {keepEdits:true})` + `setUndo(...)` 同步回模块。
   * 兼容旧调用：`acceptEdit(blockId)` / `rejectEdit(blockId)` 会自动套上模块 state。
   */
  function sessionState() {
    return { doc: currentDoc, edits: editStates, undo: undoStacks };
  }

  function ensureSession(state) {
    var s = state && typeof state === 'object' ? state : sessionState();
    if (!s.edits) s.edits = Object.create(null);
    if (!s.undo) s.undo = Object.create(null);
    if (!s.doc) s.doc = currentDoc;
    return s;
  }

  function resolveArgs(stateOrBlockId, maybeBlockId) {
    if (maybeBlockId === undefined) {
      return { state: sessionState(), blockId: String(stateOrBlockId == null ? '' : stateOrBlockId), legacy: true };
    }
    return { state: ensureSession(stateOrBlockId), blockId: String(maybeBlockId == null ? '' : maybeBlockId), legacy: false };
  }

  /** 接受一块的 diff：写回 doc、旧文本进 undo 栈、清掉该块 edit。 */
  function acceptEdit(stateOrBlockId, maybeBlockId) {
    var args = resolveArgs(stateOrBlockId, maybeBlockId);
    var state = args.state;
    var id = args.blockId;
    var edit = state.edits[id];
    if (!edit || edit.state !== EDIT_STATE.DIFF) {
      return { ok: false, reason: 'no-diff', message: '当前块没有可接受的改写结果', state: state };
    }
    var idx = LH_DOC.findBlockIndex(state.doc, id);
    if (idx < 0) return { ok: false, reason: 'no-block', message: '找不到块 ' + id, state: state };

    var block = state.doc.blocks[idx];
    var finalText = edit.draft != null ? edit.draft : edit.result;
    var next = LH_DOC.applyBlockEdit(state.doc, id, finalText, { op: edit.op || 'rewrite', src: 'model' });
    var changed = next !== state.doc;
    if (changed) {
      var stack = (state.undo[id] || []).concat([{
        text: block.text,
        ts: Date.now(),
        op: edit.op || 'rewrite',
        from: block.text,
        to: finalText,
        manual: !!edit.manual,
      }]);
      if (stack.length > UNDO_LIMIT) stack = stack.slice(stack.length - UNDO_LIMIT);
      state.undo[id] = stack;
      state.doc = next;
    }
    delete state.edits[id];
    if (state.edits === editStates) emitEdit(emptyEditState(id));
    // 旧的一参数调用（acceptEdit(blockId)）没有后续 setDoc，这里直接落模块仓库。
    if (args.legacy && changed) { currentDoc = state.doc; saveDoc(currentDoc); emit(); }
    return { ok: true, state: state, blockId: id, changed: changed };
  }

  /** 拒绝一块的 diff：只清 edit，doc 与 history 一根手指都不动。 */
  function rejectEdit(stateOrBlockId, maybeBlockId) {
    var args = resolveArgs(stateOrBlockId, maybeBlockId);
    var state = args.state;
    var id = args.blockId;
    var st = state.edits[id];
    if (!st) {
      if (args.legacy) return false;
      return { ok: false, reason: 'no-edit', message: '当前块没有可拒绝的改写结果', state: state };
    }
    if (st.state === EDIT_STATE.REQUESTING || st.state === EDIT_STATE.STREAMING) {
      if (args.legacy) return false;
      return { ok: false, reason: 'busy', message: '在途改写请先取消', state: state };
    }
    if (state.edits === editStates) clearEdit(id);
    else delete state.edits[id];
    if (args.legacy) return true;
    return { ok: true, state: state, blockId: id };
  }

  /** 撤销单块：弹出该块最近一次接受前的快照并恢复文本。 */
  function undoBlock(stateOrBlockId, maybeBlockId) {
    var args = resolveArgs(stateOrBlockId, maybeBlockId);
    var state = args.state;
    var id = args.blockId;
    var stack = state.undo[id];
    if (!stack || !stack.length) return { ok: false, reason: 'empty', message: '该块没有可撤销的接受记录', state: state };
    var idx = LH_DOC.findBlockIndex(state.doc, id);
    if (idx < 0) return { ok: false, reason: 'no-block', message: '找不到块 ' + id, state: state };

    var snapshot = stack.pop();
    state.doc = LH_DOC.applyBlockEdit(state.doc, id, snapshot.text, { op: 'undo', src: 'undo' });
    if (state.edits === editStates) emitEdit(emptyEditState(id));
    if (args.legacy) { currentDoc = state.doc; saveDoc(currentDoc); emit(); }
    return { ok: true, state: state, blockId: id, snapshot: snapshot };
  }

  /** 跨块撤销：找所有块栈顶里 ts 最新的那个，交给 undoBlock。 */
  function undoLast(state) {
    var s = ensureSession(state);
    var bestId = null;
    var bestTs = -Infinity;
    for (var key in s.undo) {
      if (!Object.prototype.hasOwnProperty.call(s.undo, key)) continue;
      var stack = s.undo[key];
      if (!stack || !stack.length) continue;
      var ts = Number(stack[stack.length - 1].ts);
      if (!Number.isFinite(ts)) ts = 0;
      if (ts >= bestTs) { bestTs = ts; bestId = key; }
    }
    if (!bestId) return { ok: false, reason: 'empty', message: '没有可撤销的接受记录', state: s };
    return undoBlock(s, bestId);
  }

  /**
   * 阶段 10：正文块「双击直接编辑」的写回入口。
   *
   * 与 acceptEdit 的区别：这里没有 diff、没有模型参与，用户敲的就是最终文本。
   * 但写回口径必须和「接受模型改写」完全一致：
   *   · `LH_DOC.applyBlockEdit` 负责 rev+1、history、标题的 outline 重建；
   *   · 旧文本压进 `undo[blockId]`，`Ctrl+Z` / 块右上角「撤销」都能回退；
   *   · 清掉该块残留的 diff/stream 状态，避免改完还挂着一份旧 diff 覆盖正文。
   *
   * 兼容旧调用：`manualEdit(blockId, newText)`（单块、模块 store）。
   * 新调用：`manualEdit(state, blockId, newText)`，返回 `{ok, state, blockId, changed}`。
   * 文本没变化时返回 `changed:false`，**不清 diff**（双击看一眼又退出，不该丢模型结果）。
   */
  function manualEdit(stateOrBlockId, maybeBlockId, maybeText) {
    var legacy = maybeText === undefined;
    var state = legacy ? sessionState() : ensureSession(stateOrBlockId);
    var idRaw = legacy ? stateOrBlockId : maybeBlockId;
    var textRaw = legacy ? maybeBlockId : maybeText;
    var id = String(idRaw == null ? '' : idRaw);
    var nextText = String(textRaw == null ? '' : textRaw);

    var idx = LH_DOC.findBlockIndex(state.doc, id);
    if (idx < 0) return { ok: false, reason: 'no-block', message: '找不到块 ' + id, state: state };
    var block = state.doc.blocks[idx];
    if (nextText === block.text) {
      return { ok: true, state: state, blockId: id, changed: false };
    }

    var next = LH_DOC.applyBlockEdit(state.doc, id, nextText, { op: 'manual', src: 'user' });
    var snapshot = {
      text: block.text,
      ts: Date.now(),
      op: 'manual',
      from: block.text,
      to: nextText,
    };
    var stack = (state.undo[id] || []).concat([snapshot]);
    if (stack.length > UNDO_LIMIT) stack = stack.slice(stack.length - UNDO_LIMIT);
    state.undo[id] = stack;
    state.doc = next;

    // 清掉该块残留的 diff/在途流；其它块的状态与撤销栈保持不动。
    if (state.edits === editStates) clearEdit(id);
    else if (state.edits[id]) delete state.edits[id];

    if (legacy) {
      currentDoc = next;
      saveDoc(currentDoc);
      emit();
    }
    return { ok: true, state: state, blockId: id, changed: true, snapshot: snapshot };
  }

  /** UI 把 accept/undo 返回的 state.undo 存回模块（与模块同引用时也发一次通知刷新按钮）。 */
  function setUndo(undo) {
    undoStacks = undo && typeof undo === 'object' ? undo : Object.create(null);
    emitEdit(null);
    return undoStacks;
  }

  function getUndoStack(blockId) {
    var id = String(blockId == null ? '' : blockId);
    return undoStacks[id] || [];
  }

  function getUndo() { return undoStacks; }

  function getState() { return sessionState(); }

  function listEdits() {
    var out = {};
    for (var key in editStates) {
      if (Object.prototype.hasOwnProperty.call(editStates, key)) out[key] = editStates[key];
    }
    return out;
  }

  /** 测试/清空用：中止所有在途请求并清空所有块状态与撤销栈。 */
  function resetAllEdits() {
    var ids = Object.keys(editControllers);
    for (var i = 0; i < ids.length; i++) {
      try { editControllers[ids[i]].abort(); } catch { /* noop */ }
    }
    editControllers = Object.create(null);
    editStates = Object.create(null);
    undoStacks = Object.create(null);
    emitEdit(null);
  }

  return {
    SCENARIOS: SCENARIOS,
    SCENARIO_GROUPS: SCENARIO_GROUPS,
    TONES: TONES,
    MODELS: MODELS,
    DEFAULT_TONE: DEFAULT_TONE,
    DEFAULT_MODEL: DEFAULT_MODEL,
    MIN_WORDS: MIN_WORDS,
    MAX_WORDS: MAX_WORDS,
    MAX_REQUIREMENTS: MAX_REQUIREMENTS,
    MAX_RAW_MATERIAL: MAX_RAW_MATERIAL,
    MAX_IMPORT_CHARS: MAX_IMPORT_CHARS,
    // 阶段 14：自定义模型
    MAX_CUSTOM_BASE_URL: MAX_CUSTOM_BASE_URL,
    MAX_CUSTOM_MODEL: MAX_CUSTOM_MODEL,
    PANEL_KEY: PANEL_KEY,
    LS_CFG: LS_CFG,
    LS_CONSENT: LS_CONSENT,
    LS_GUIDE: LS_GUIDE,
    LS_DOC: LS_DOC,
    DOC_ROUTE: DOC_ROUTE,
    AUTOSAVE_MS: AUTOSAVE_MS,
    makeProjectId: makeProjectId,
    listDocs: listDocs,
    readDoc: readDoc,
    deleteDoc: deleteDoc,
    saveDocRemote: saveDocRemote,
    scheduleAutosave: scheduleAutosave,
    flushAutosave: flushAutosave,
    saveNow: saveNow,
    getSaveState: getSaveState,
    subscribeSave: subscribeSave,
    scenarioByCode: scenarioByCode,
    scenarioGroupByLabel: scenarioGroupByLabel,
    toneByCode: toneByCode,
    modelByCode: modelByCode,
    defaults: defaults,
    loadCfg: loadCfg,
    saveCfg: saveCfg,
    // 阶段 14：自定义模型 Base URL 预检（宿主才是权威）
    checkCustomBaseUrl: checkCustomBaseUrl,
    hasConsent: hasConsent,
    grantConsent: grantConsent,
    hasSeenGuide: hasSeenGuide,
    markGuideSeen: markGuideSeen,
    validate: validate,
    buildDraftRequest: buildDraftRequest,
    sanitizeDraftMarkdown: sanitizeDraftMarkdown,
    makeDoc: makeDoc,
    importDoc: importDoc,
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
    fetchStatus: fetchStatus,
    saveKeys: saveKeys,
    readSse: readSse,
    // 阶段 4：分块改写
    EDIT_STATE: EDIT_STATE,
    EDIT_OPS: EDIT_OPS,
    editOpByCode: editOpByCode,
    editOpLabel: editOpLabel,
    buildEditRequest: buildEditRequest,
    getEditState: getEditState,
    subscribeEdits: subscribeEdits,
    streamEdit: streamEdit,
    // 阶段 12：Diff 态局部微调（draft 是接受写回的唯一真源）
    setEditDraft: setEditDraft,
    applyDiffEdit: applyDiffEdit,
    applyDiffClick: applyDiffClick,
    undoEditDraft: undoEditDraft,
    undoLastDraft: undoLastDraft,
    DRAFT_UNDO_LIMIT: DRAFT_UNDO_LIMIT,
    cancelEdit: cancelEdit,
    resetEdit: resetEdit,
    rejectEdit: rejectEdit,
    acceptEdit: acceptEdit,
    // 阶段 5：接受 / 拒绝 / 撤销
    UNDO_LIMIT: UNDO_LIMIT,
    undoBlock: undoBlock,
    undoLast: undoLast,
    // 阶段 10：双击直改（无模型参与，口径与接受改写一致）
    manualEdit: manualEdit,
    getState: getState,
    setUndo: setUndo,
    getUndo: getUndo,
    getUndoStack: getUndoStack,
    listEdits: listEdits,
    resetAllEdits: resetAllEdits,
  };
})();
