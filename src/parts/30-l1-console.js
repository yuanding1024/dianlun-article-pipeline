/* 30-l1-console.js — Level 1 控制台（挂在输入框上方 conversation.input.dock）
 *
 * 只做四件事：选场景 → 填题目 → 拉字数 → 生成。生成走 /lunheng-edit/draft（SSE），
 * 完成后把 Markdown 立刻转成 Block 文档并尝试打开手术台。
 *
 * 首次生成前有一次**就地授权**（不是浏览器弹窗）：说明数据会发往用户配置的模型服务、
 * 草稿只存本机；同意后写 localStorage，之后不再打扰。对应主人 2026-11-22 的决定。
 */
var L1S = {
  wrap: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
    padding: '8px 10px',
    border: '0.5px solid ' + T('--dsw-alias-border-l1', '#e2e8f0'),
    borderRadius: '10px',
    background: T('--dsw-alias-bg-layer-1', '#ffffff'),
    color: T('--dsw-alias-label-primary', '#1a202c'),
    font: '12.5px/1.5 "Segoe UI","Microsoft YaHei",system-ui,sans-serif',
    boxSizing: 'border-box',
    width: '100%',
    maxWidth: '100%',
  },
  row: {
    display: 'flex',
    gap: '8px',
    alignItems: 'center',
    flexWrap: 'wrap',
    minWidth: 0,
  },
  brand: {
    fontWeight: 650,
    fontSize: '12.5px',
    whiteSpace: 'nowrap',
    color: T('--dsw-alias-label-primary', '#1a202c'),
  },
  select: {
    border: '0.5px solid ' + T('--dsw-alias-border-l2', '#cbd5e0'),
    background: T('--dsw-alias-bg-layer-2', '#f7fafc'),
    color: T('--dsw-alias-label-primary', '#1a202c'),
    borderRadius: '6px',
    padding: '3px 8px',
    fontSize: '12px',
    cursor: 'pointer',
    maxWidth: '140px',
  },
  wordsLabel: {
    color: T('--dsw-alias-label-secondary', '#4a5568'),
    fontSize: '11.5px',
    whiteSpace: 'nowrap',
  },
  range: {
    width: '110px',
    accentColor: T('--dsw-alias-brand-primary', '#4f6ef7'),
    cursor: 'pointer',
  },
  wordsVal: {
    minWidth: '54px',
    fontVariantNumeric: 'tabular-nums',
    fontSize: '12px',
    color: T('--dsw-alias-label-primary', '#1a202c'),
  },
  topic: {
    flex: '1 1 240px',
    minWidth: '160px',
    border: '0.5px solid ' + T('--dsw-alias-border-l2', '#cbd5e0'),
    background: T('--dsw-alias-bg-layer-1', '#ffffff'),
    color: T('--dsw-alias-label-primary', '#1a202c'),
    borderRadius: '6px',
    padding: '4px 9px',
    fontSize: '12.5px',
    outline: 'none',
    boxSizing: 'border-box',
  },
  req: {
    width: '100%',
    border: '0.5px solid ' + T('--dsw-alias-border-l2', '#cbd5e0'),
    background: T('--dsw-alias-bg-layer-2', '#f7fafc'),
    color: T('--dsw-alias-label-primary', '#1a202c'),
    borderRadius: '6px',
    padding: '5px 8px',
    fontSize: '12px',
    resize: 'vertical',
    boxSizing: 'border-box',
  },
  primary: {
    border: '0.5px solid ' + T('--dsw-alias-brand-primary', '#4f6ef7'),
    background: T('--dsw-alias-brand-primary', '#4f6ef7'),
    color: '#ffffff',
    borderRadius: '6px',
    padding: '4px 14px',
    fontSize: '12.5px',
    fontWeight: 600,
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  },
  ghost: {
    border: '0.5px solid ' + T('--dsw-alias-border-l2', '#cbd5e0'),
    background: 'transparent',
    color: T('--dsw-alias-label-primary', '#1a202c'),
    borderRadius: '6px',
    padding: '3px 10px',
    fontSize: '12px',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  },
  danger: {
    border: '0.5px solid ' + T('--dsw-alias-state-error-primary', '#c53030'),
    background: 'transparent',
    color: T('--dsw-alias-state-error-primary', '#c53030'),
    borderRadius: '6px',
    padding: '4px 14px',
    fontSize: '12.5px',
    fontWeight: 600,
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  },
  small: {
    fontSize: '11px',
    color: T('--dsw-alias-label-secondary', '#718096'),
  },
  err: {
    fontSize: '11.5px',
    color: T('--dsw-alias-state-error-primary', '#c53030'),
    lineHeight: 1.5,
  },
  note: {
    fontSize: '11.5px',
    color: T('--dsw-alias-state-warn-primary', '#b7791f'),
    lineHeight: 1.5,
  },
  bar: {
    flex: '1 1 120px',
    minWidth: '80px',
    height: '4px',
    borderRadius: '999px',
    background: T('--dsw-alias-bg-layer-2', '#edf2f7'),
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: '999px',
    background: T('--dsw-alias-state-success-primary', '#2f855a'),
    transition: 'width .2s ease',
  },
  consent: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
    padding: '9px 10px',
    border: '0.5px solid ' + T('--dsw-alias-state-warn-primary', '#b7791f'),
    borderRadius: '9px',
    background: T('--dsw-alias-bg-layer-2', '#fffaf0'),
    color: T('--dsw-alias-label-primary', '#1a202c'),
    font: '12px/1.55 "Segoe UI","Microsoft YaHei",system-ui,sans-serif',
  },
  consentTitle: {
    fontWeight: 650,
    fontSize: '12.5px',
  },
  consentText: {
    fontSize: '11.5px',
    color: T('--dsw-alias-label-secondary', '#4a5568'),
    lineHeight: 1.55,
  },
};

function LHConsole(props) {
  var pairCfg = react.useState(LH_L1.loadCfg);
  var cfg = pairCfg[0];
  var setCfg = pairCfg[1];

  var pairReq = react.useState(false);
  var reqOpen = pairReq[0];
  var setReqOpen = pairReq[1];

  var pairGen = react.useState('idle'); // idle | generating | error
  var genState = pairGen[0];
  var setGenState = pairGen[1];

  var pairErr = react.useState(null);
  var err = pairErr[0];
  var setErr = pairErr[1];

  var pairNote = react.useState(null);
  var note = pairNote[0];
  var setNote = pairNote[1];

  var pairAsk = react.useState(false);
  var asking = pairAsk[0];
  var setAsking = pairAsk[1];

  var pairProg = react.useState(0);
  var progress = pairProg[0];
  var setProgress = pairProg[1];

  var pairDoc = react.useState(LH_L1.getDoc());
  var existing = pairDoc[0];
  var setExisting = pairDoc[1];

  var abortRef = react.useRef(null);

  react.useEffect(function () {
    return LH_L1.subscribe(function (doc) { setExisting(doc); });
  }, []);

  function patch(key, value) {
    setCfg(function (old) {
      var next = Object.assign({}, old);
      next[key] = value;
      return next;
    });
    setErr(null);
    setNote(null);
  }

  function pickScenario(code) {
    setCfg(function (old) {
      var next = Object.assign({}, old);
      var prev = LH_L1.scenarioByCode(old.scenario);
      var chosen = LH_L1.scenarioByCode(code);
      // 只有「用户没改过字数」时才跟着场景默认值走，避免覆盖手动拉的数。
      if (prev && chosen && Number(old.words) === Number(prev.words)) next.words = chosen.words;
      next.scenario = code;
      return next;
    });
    setErr(null);
  }

  function cancel() {
    try { if (abortRef.current) abortRef.current.abort(); } catch { /* noop */ }
    abortRef.current = null;
    setGenState('idle');
    setProgress(0);
  }

  function doGenerate() {
    setAsking(false);
    setErr(null);
    setNote(null);
    setProgress(0);
    setGenState('generating');
    LH_L1.saveCfg(cfg);

    var controller = new AbortController();
    abortRef.current = controller;
    var cjk = 0;

    LH_L1.streamDraft(cfg, {
      start: function () { /* 服务端已开始 */ },
      delta: function (data) {
        cjk += LH_DOC.countText(data && data.text ? data.text : '').cjk;
        setProgress(cjk);
      },
      done: function (data) {
        try {
          var doc = LH_L1.makeDoc(data && data.text ? data.text : '', cfg);
          LH_L1.setDoc(doc);
          setGenState('idle');
          if (!LH_L1.openPanel()) {
            setNote('初稿已生成。请点左侧栏「论衡」图标打开手术台。');
          }
        } catch (e) {
          setGenState('error');
          setErr('初稿解析失败：' + (e && e.message ? e.message : String(e)));
        }
      },
      error: function (data) {
        setGenState('error');
        setErr((data && data.message) || '生成失败');
      },
    }, controller.signal).catch(function (e) {
      if (e && e.name === 'AbortError') { setGenState('idle'); return; }
      setGenState('error');
      setErr(e && e.message ? e.message : '生成失败');
    }).then(function () {
      abortRef.current = null;
    });
  }

  function start() {
    var message = LH_L1.validate(cfg);
    if (message) {
      setGenState('error');
      setErr(message);
      return;
    }
    if (existing && typeof window !== 'undefined' && window.confirm) {
      if (!window.confirm('当前已有一份初稿，重新生成会覆盖它。继续？')) return;
    }
    if (!LH_L1.hasConsent()) {
      setAsking(true);
      return;
    }
    doGenerate();
  }

  function consentAndGo() {
    LH_L1.grantConsent();
    doGenerate();
  }

  if (asking) {
    return h('div', { style: L1S.consent },
      h('div', { style: L1S.consentTitle }, '首次使用 · 请确认'),
      h('div', { style: L1S.consentText },
        '生成初稿时，你的题目、场景和补充要求会发送给你配置的 DeepSeek 模型服务；' +
        '初稿只保存在本机浏览器里。请勿输入敏感信息。'),
      h('div', { style: L1S.row },
        h('button', { style: L1S.primary, onClick: consentAndGo }, '同意并生成'),
        h('button', { style: L1S.ghost, onClick: function () { setAsking(false); } }, '取消')));
  }

  var busy = genState === 'generating';
  var scenario = LH_L1.scenarioByCode(cfg.scenario) || LH_L1.SCENARIOS[0];
  var percent = cfg.words > 0 ? Math.max(0, Math.min(100, (progress / cfg.words) * 100)) : 0;

  var kids = [];

  kids.push(h('div', { style: L1S.row, key: 'row1' },
    h('span', { style: L1S.brand }, '◈ 论衡 · 快速初稿'),
    h('select', {
      style: L1S.select,
      value: cfg.scenario,
      disabled: busy,
      title: '写作场景',
      'aria-label': '写作场景',
      onChange: function (e) { pickScenario(e.target.value); },
    }, LH_L1.SCENARIOS.map(function (s) {
      return h('option', { key: s.code, value: s.code }, s.label);
    })),
    h('span', { style: L1S.wordsLabel }, '字数'),
    h('input', {
      type: 'range', min: 800, max: 20000, step: 200,
      value: cfg.words, disabled: busy, style: L1S.range,
      title: '目标字数', 'aria-label': '目标字数',
      onChange: function (e) { patch('words', Number(e.target.value)); },
    }),
    h('span', { style: L1S.wordsVal }, cfg.words + ' 字'),
    h('button', {
      style: busy ? L1S.danger : L1S.primary,
      onClick: busy ? cancel : start,
      title: busy ? '停止本次生成' : '按当前设置生成初稿',
    }, busy ? '停止' : '生成初稿')));

  kids.push(h('div', { style: L1S.row, key: 'row2' },
    h('input', {
      style: L1S.topic,
      value: cfg.topic,
      disabled: busy,
      placeholder: '题目：例如「短视频对大学生深度阅读的影响」',
      'aria-label': '题目',
      onChange: function (e) { patch('topic', e.target.value); },
      onKeyDown: function (e) { if (e.key === 'Enter' && !busy) start(); },
    }),
    h('button', {
      style: L1S.ghost,
      onClick: function () { setReqOpen(!reqOpen); },
      title: '补充要求（可选）',
    }, reqOpen ? '收起要求' : '写作要求')));

  if (reqOpen) {
    kids.push(h('textarea', {
      key: 'req',
      style: L1S.req,
      rows: 2,
      value: cfg.requirements,
      disabled: busy,
      placeholder: '可选：课程要求、必须包含的要点、老师偏好……',
      'aria-label': '补充要求',
      onChange: function (e) { patch('requirements', e.target.value); },
    }));
  }

  if (busy) {
    kids.push(h('div', { style: L1S.row, key: 'progress' },
      h('div', { style: L1S.bar }, h('div', { style: Object.assign({}, L1S.fill, { width: percent + '%' }) })),
      h('span', { style: L1S.small }, '已生成 ' + progress + ' 字 / 目标 ' + cfg.words + ' 字')));
  }

  if (err) kids.push(h('div', { style: L1S.err, key: 'err' }, err));
  if (note && !busy) kids.push(h('div', { style: L1S.note, key: 'note' }, note));

  if (!busy && existing) {
    var stats = LH_DOC.docStats(existing);
    kids.push(h('div', { style: L1S.row, key: 'existing' },
      h('span', { style: L1S.small },
        '上次初稿《' + (existing.title || '未命名') + '》· ' + stats.cjk + ' 字'),
      h('button', { style: L1S.ghost, onClick: function () { LH_L1.openPanel(); } }, '打开'),
      h('button', { style: L1S.ghost, onClick: start }, '重新生成')));
  }

  return h('div', { style: L1S.wrap }, kids);
}
