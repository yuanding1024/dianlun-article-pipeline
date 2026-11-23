/* 30-l1-console.js — Level 1 控制台（main 中央面板；阶段 4 起不再挂 dock）
 *
 * 一次生成 = 选场景 / 语气 / 模型 → 填题目与字数 → 写详细要求 → 生成。
 * 生成走 /lunheng-edit/draft（SSE），完成后 Markdown 立刻转成 Block 文档；
 * L2 预览台订阅同一仓库，**原地切换**，不跳转。
 *
 * BYOK：⚙️ 设置弹窗只把 Key 上行到宿主 `/lunheng-edit/keys`，由宿主写入
 * ~/.dsh/lunheng/credentials.json；Key 不回显、不进日志、不进 localStorage。
 *
 * 首次生成前有一次**就地授权**（不是浏览器弹窗）：说明数据会发往用户选择的模型服务、
 * 草稿只存本机；同意后写 localStorage，之后不再打扰。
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
  wrapMain: {
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
    padding: '20px 22px 18px',
    border: '0.5px solid ' + T('--dsw-alias-border-l1', '#e2e8f0'),
    borderRadius: '14px',
    background: T('--dsw-alias-bg-layer-1', '#ffffff'),
    color: T('--dsw-alias-label-primary', '#1a202c'),
    font: '13.5px/1.6 "Segoe UI","Microsoft YaHei",system-ui,sans-serif',
    boxSizing: 'border-box',
    width: '100%',
    maxWidth: '760px',
  },
  row: {
    display: 'flex',
    gap: '8px',
    alignItems: 'center',
    flexWrap: 'wrap',
    minWidth: 0,
  },
  field: { display: 'flex', flexDirection: 'column', gap: '4px', minWidth: 0, width: '100%' },
  label: { fontSize: '11.5px', color: T('--dsw-alias-label-secondary', '#4a5568'), fontWeight: 600 },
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
    maxWidth: '170px',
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
  rangeMain: {
    width: '200px',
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
  topicMain: {
    flex: '1 1 360px',
    minWidth: '220px',
    border: '0.5px solid ' + T('--dsw-alias-border-l2', '#cbd5e0'),
    background: T('--dsw-alias-bg-layer-1', '#ffffff'),
    color: T('--dsw-alias-label-primary', '#1a202c'),
    borderRadius: '8px',
    padding: '9px 11px',
    fontSize: '14px',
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
    lineHeight: 1.6,
    resize: 'vertical',
    boxSizing: 'border-box',
    fontFamily: 'inherit',
  },
  reqMain: {
    width: '100%',
    border: '0.5px solid ' + T('--dsw-alias-border-l2', '#cbd5e0'),
    background: T('--dsw-alias-bg-layer-2', '#f7fafc'),
    color: T('--dsw-alias-label-primary', '#1a202c'),
    borderRadius: '8px',
    padding: '9px 11px',
    fontSize: '13px',
    lineHeight: 1.7,
    resize: 'vertical',
    boxSizing: 'border-box',
    fontFamily: 'inherit',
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
  primaryMain: {
    border: '0.5px solid ' + T('--dsw-alias-brand-primary', '#4f6ef7'),
    background: T('--dsw-alias-brand-primary', '#4f6ef7'),
    color: '#ffffff',
    borderRadius: '8px',
    padding: '8px 22px',
    fontSize: '13.5px',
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
    wordBreak: 'break-word',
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
  consentTitle: { fontWeight: 650, fontSize: '12.5px' },
  consentText: {
    fontSize: '11.5px',
    color: T('--dsw-alias-label-secondary', '#4a5568'),
    lineHeight: 1.55,
  },
  overlay: {
    position: 'fixed',
    inset: 0,
    zIndex: 9999,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '20px',
    background: 'color-mix(in srgb, ' + T('--dsw-alias-label-primary', '#1a202c') + ' 45%, transparent)',
  },
  dialog: {
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
    width: '100%',
    maxWidth: '560px',
    maxHeight: '90vh',
    overflow: 'auto',
    padding: '18px 20px',
    borderRadius: '14px',
    border: '0.5px solid ' + T('--dsw-alias-border-l2', '#cbd5e0'),
    background: T('--dsw-alias-bg-layer-1', '#ffffff'),
    color: T('--dsw-alias-label-primary', '#1a202c'),
    boxShadow: '0 12px 40px color-mix(in srgb, ' + T('--dsw-alias-label-primary', '#1a202c') + ' 28%, transparent)',
    font: '13px/1.6 "Segoe UI","Microsoft YaHei",system-ui,sans-serif',
  },
  dialogTitle: { fontSize: '16px', fontWeight: 700 },
  dialogNote: { fontSize: '11.5px', color: T('--dsw-alias-label-secondary', '#4a5568'), lineHeight: 1.6 },
  providerCard: {
    display: 'flex',
    flexDirection: 'column',
    gap: '5px',
    padding: '10px 12px',
    borderRadius: '10px',
    border: '0.5px solid ' + T('--dsw-alias-border-l1', '#e4e7ec'),
    background: T('--dsw-alias-bg-layer-2', '#f7fafc'),
  },
  providerHead: { display: 'flex', gap: '8px', alignItems: 'baseline', flexWrap: 'wrap' },
  providerName: { fontWeight: 650, fontSize: '12.5px' },
  statusOk: { fontSize: '11px', color: T('--dsw-alias-state-success-primary', '#2f855a') },
  statusOff: { fontSize: '11px', color: T('--dsw-alias-label-secondary', '#718096') },
  keyInput: {
    width: '100%',
    border: '0.5px solid ' + T('--dsw-alias-border-l2', '#cbd5e0'),
    background: T('--dsw-alias-bg-layer-1', '#ffffff'),
    color: T('--dsw-alias-label-primary', '#1a202c'),
    borderRadius: '7px',
    padding: '7px 9px',
    fontSize: '12px',
    fontFamily: 'ui-monospace,Consolas,monospace',
    boxSizing: 'border-box',
    outline: 'none',
  },
  dialogActions: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' },
};

function LHConsole(props) {
  var wide = !!(props && props.mode === 'main');
  var sWrap = wide ? L1S.wrapMain : L1S.wrap;
  var sTopic = wide ? L1S.topicMain : L1S.topic;
  var sRange = wide ? L1S.rangeMain : L1S.range;
  var sPrimary = wide ? L1S.primaryMain : L1S.primary;
  var sSelect = wide ? Object.assign({}, L1S.select, { fontSize: '13px', padding: '5px 9px' }) : L1S.select;
  var sReq = wide ? L1S.reqMain : L1S.req;

  var pairCfg = react.useState(LH_L1.loadCfg);
  var cfg = pairCfg[0];
  var setCfg = pairCfg[1];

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

  var pairSettings = react.useState(false);
  var settingsOpen = pairSettings[0];
  var setSettingsOpen = pairSettings[1];

  var pairKeys = react.useState({ deepseek: '', kimi: '' });
  var keyInputs = pairKeys[0];
  var setKeyInputs = pairKeys[1];

  var pairKeyStatus = react.useState(null);
  var keyStatus = pairKeyStatus[0];
  var setKeyStatus = pairKeyStatus[1];

  var pairKeyMsg = react.useState(null); // {kind:'ok'|'err', text}
  var keyMsg = pairKeyMsg[0];
  var setKeyMsg = pairKeyMsg[1];

  var pairKeyBusy = react.useState(false);
  var keyBusy = pairKeyBusy[0];
  var setKeyBusy = pairKeyBusy[1];

  var abortRef = react.useRef(null);
  var aliveRef = react.useRef(true);

  react.useEffect(function () {
    aliveRef.current = true;
    return function () {
      // 卸载时中止在途生成：否则 done 仍会 setDoc，把用户从刚打开的面板顶回 L2。
      aliveRef.current = false;
      try { if (abortRef.current) abortRef.current.abort(); } catch { /* noop */ }
      abortRef.current = null;
    };
  }, []);

  react.useEffect(function () {
    return LH_L1.subscribe(function (doc) { setExisting(doc); });
  }, []);

  function patch(key, value) {
    setCfg(function (old) {
      var next = Object.assign({}, old);
      next[key] = value;
      LH_L1.saveCfg(next);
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
      LH_L1.saveCfg(next);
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
    if (abortRef.current) return; // 双击/重入：同一时刻只允许一条初稿流
    setAsking(false);
    setErr(null);
    setNote(null);
    setProgress(0);
    setGenState('generating');
    LH_L1.saveCfg(cfg);

    var controller = new AbortController();
    abortRef.current = controller;
    var cjk = 0;

    // 终态一到就放掉守卫，而不是等流 Promise 落地：否则 SSE error 后表单已可再点，
    // 但 start() 会被 abortRef 静默吞掉，表现为「按钮没反应」。
    function releaseController() {
      if (abortRef.current === controller) abortRef.current = null;
    }

    LH_L1.streamDraft(cfg, {
      start: function () { /* 服务端已开始 */ },
      delta: function (data) {
        if (!aliveRef.current) return;
        cjk += LH_DOC.countText(data && data.text ? data.text : '').cjk;
        setProgress(cjk);
      },
      done: function (data) {
        if (!aliveRef.current) return;
        releaseController();
        try {
          var doc = LH_L1.makeDoc(data && data.text ? data.text : '', cfg);
          // 阶段 6：新初稿分配时间戳 projectId，后续 autosave 写入 run/<id>/doc.json。
          doc.project = LH_L1.makeProjectId();
          doc.updatedAt = Date.now();
          LH_L1.setDoc(doc);
          setGenState('idle');
          // 中央面板形态：L2 预览台与表单同属 main；通知父级切回预览台。
          // 只有旧的行内兜底形态才需要 layout 帮忙 selectPanel。
          if (wide) {
            if (typeof props.onGenerated === 'function') props.onGenerated();
          } else if (!LH_L1.openPanel()) {
            setNote('初稿已生成。请点左侧栏「论衡」图标打开手术台。');
          }
        } catch (e) {
          setGenState('error');
          setErr('初稿解析失败：' + (e && e.message ? e.message : String(e)));
        }
      },
      error: function (data) {
        if (!aliveRef.current) return;
        releaseController();
        setGenState('error');
        setErr((data && data.message) || '生成失败');
      },
    }, controller.signal).catch(function (e) {
      if (!aliveRef.current) return;
      releaseController();
      if (e && e.name === 'AbortError') { setGenState('idle'); return; }
      setGenState('error');
      setErr(e && e.message ? e.message : '生成失败');
    }).then(function () {
      if (abortRef.current === controller) abortRef.current = null;
    });
  }

  function start() {
    if (abortRef.current) return; // 同一时刻只允许一条初稿流（双击保护）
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

  function switchWorkbench() {
    if (!existing) {
      setNote('当前还没有初稿，先生成一份再切到手术台。');
      return;
    }
    if (typeof props.onSwitchWorkbench === 'function') props.onSwitchWorkbench();
  }

  function openSettings() {
    setSettingsOpen(true);
    setKeyMsg(null);
    setKeyStatus(null);
    setKeyInputs({ deepseek: '', kimi: '' });
    LH_L1.fetchStatus().then(function (status) {
      if (aliveRef.current) setKeyStatus(status);
    }).catch(function (e) {
      if (aliveRef.current) setKeyMsg({ kind: 'err', text: '读取配置失败：' + (e && e.message ? e.message : String(e)) });
    });
  }

  function closeSettings() {
    setSettingsOpen(false);
    setKeyInputs({ deepseek: '', kimi: '' });
    setKeyMsg(null);
  }

  function updateKey(id, value) {
    setKeyInputs(function (old) {
      var next = Object.assign({}, old);
      next[id] = value;
      return next;
    });
    setKeyMsg(null);
  }

  function saveKeySettings() {
    var keys = {
      deepseek: keyInputs.deepseek || '',
      kimi: keyInputs.kimi || '',
    };
    if (!keys.deepseek.trim() && !keys.kimi.trim()) {
      setKeyMsg({ kind: 'err', text: '至少填写一个 Key（DeepSeek 或 Kimi）。' });
      return;
    }
    setKeyBusy(true);
    setKeyMsg(null);
    LH_L1.saveKeys(keys).then(function (res) {
      if (!aliveRef.current) return;
      // 清空输入框，绝不在界面上回显 Key。
      setKeyInputs({ deepseek: '', kimi: '' });
      setKeyMsg({ kind: 'ok', text: '已保存到本机凭据文件（不会回显 Key）。' });
      if (res && res.configured) {
        setKeyStatus(function (old) {
          var base = old && old.providers ? old : { providers: {} };
          var providers = Object.assign({}, base.providers);
          Object.keys(res.configured).forEach(function (id) {
            providers[id] = Object.assign({}, providers[id] || {}, { configured: !!res.configured[id] });
          });
          return Object.assign({}, base, { providers: providers });
        });
      }
    }).catch(function (e) {
      if (aliveRef.current) setKeyMsg({ kind: 'err', text: '保存失败：' + (e && e.message ? e.message : String(e)) });
    }).then(function () {
      if (aliveRef.current) setKeyBusy(false);
    });
  }

  function providerStatusText(id) {
    var p = keyStatus && keyStatus.providers && keyStatus.providers[id];
    if (!p) return '未检测';
    if (!p.configured) return '未配置';
    return '已配置' + (p.source === 'env' ? '（环境变量）' : p.source === 'file' ? '（本机文件）' : '');
  }

  if (settingsOpen) {
    return h('div', { style: L1S.overlay, role: 'dialog', 'aria-modal': 'true', 'aria-label': '模型与 Key 设置' },
      h('div', { style: L1S.dialog },
        h('div', { style: L1S.dialogTitle }, '⚙️ 模型与 Key 设置'),
        h('div', { style: L1S.dialogNote },
          'Key 只通过本机回环路由写入 ~/.dsh/lunheng/credentials.json；不会回显、不进日志、不进代码仓。' +
          '没有填写的那一项会保留原值。'),
        LH_L1.MODELS.map(function (m) {
          return h('div', { key: m.code, style: L1S.providerCard },
            h('div', { style: L1S.providerHead },
              h('span', { style: L1S.providerName }, m.label),
              h('span', { style: L1S.small }, m.model),
              h('span', { style: providerStatusText(m.code).indexOf('已配置') === 0 ? L1S.statusOk : L1S.statusOff },
                providerStatusText(m.code))),
            h('input', {
              type: 'password',
              style: L1S.keyInput,
              value: keyInputs[m.code] || '',
              placeholder: '粘贴 ' + m.label + ' API Key（留空 = 保留原值）',
              'aria-label': m.label + ' API Key',
              autoComplete: 'new-password',
              spellCheck: false,
              disabled: keyBusy,
              onChange: function (e) { updateKey(m.code, e.target.value); },
            }));
        }),
        keyMsg ? h('div', { style: keyMsg.kind === 'ok' ? L1S.statusOk : L1S.err }, keyMsg.text) : null,
        h('div', { style: L1S.dialogActions },
          h('button', { style: L1S.ghost, onClick: closeSettings }, '关闭'),
          h('button', { style: L1S.primary, onClick: saveKeySettings, disabled: keyBusy }, keyBusy ? '保存中…' : '保存 Key'))));
  }

  if (asking) {
    var modelLabel = (LH_L1.modelByCode(cfg.model) || LH_L1.MODELS[0]).label;
    return h('div', { style: L1S.consent },
      h('div', { style: L1S.consentTitle }, '首次使用 · 请确认'),
      h('div', { style: L1S.consentText },
        '生成初稿时，你的题目、场景、语气与详细要求会发送给你选择的「' + modelLabel + '」模型服务；' +
        'Key 只保存在本机，初稿只保存在本机浏览器里。请勿输入敏感信息。'),
      h('div', { style: L1S.row },
        h('button', { style: L1S.primary, onClick: consentAndGo }, '同意并生成'),
        h('button', { style: L1S.ghost, onClick: function () { setAsking(false); } }, '取消')));
  }

  var busy = genState === 'generating';
  var scenario = LH_L1.scenarioByCode(cfg.scenario) || LH_L1.SCENARIOS[0];
  var percent = cfg.words > 0 ? Math.max(0, Math.min(100, (progress / cfg.words) * 100)) : 0;

  var kids = [];

  kids.push(h('div', { style: L1S.row, key: 'row1' },
    wide ? null : h('span', { style: L1S.brand }, '◈ 论衡 · 快速初稿'),
    h('span', { style: L1S.wordsLabel }, '场景'),
    h('select', {
      style: sSelect,
      value: cfg.scenario,
      disabled: busy,
      title: '写作场景',
      'aria-label': '写作场景',
      onChange: function (e) { pickScenario(e.target.value); },
    }, LH_L1.SCENARIO_GROUPS.map(function (group) {
      return h('optgroup', { key: group.label, label: group.label },
        group.codes.map(function (code) {
          var s = LH_L1.scenarioByCode(code);
          return s ? h('option', { key: s.code, value: s.code }, s.label) : null;
        }));
    })),
    h('span', { style: L1S.wordsLabel }, '语气'),
    h('select', {
      style: sSelect,
      value: cfg.tone,
      disabled: busy,
      title: '表达语气',
      'aria-label': '表达语气',
      onChange: function (e) { patch('tone', e.target.value); },
    }, LH_L1.TONES.map(function (tone) {
      return h('option', { key: tone.code, value: tone.code }, tone.label);
    })),
    h('span', { style: L1S.wordsLabel }, '模型'),
    h('select', {
      style: sSelect,
      value: cfg.model,
      disabled: busy,
      title: '模型服务（BYOK）',
      'aria-label': '模型服务',
      onChange: function (e) { patch('model', e.target.value); },
    }, LH_L1.MODELS.map(function (m) {
      return h('option', { key: m.code, value: m.code }, m.label + '（' + m.model + '）');
    })),
    h('button', {
      style: L1S.ghost,
      type: 'button',
      onClick: openSettings,
      title: '设置 DeepSeek / Kimi API Key',
    }, '⚙️ 设置'),
    h('button', {
      style: L1S.ghost,
      type: 'button',
      onClick: switchWorkbench,
      title: '在 L1 表单与 L2 手术台之间切换（没有初稿时留在表单）',
    }, '切换工作台')));

  kids.push(h('div', { style: L1S.row, key: 'row2' },
    h('input', {
      style: sTopic,
      value: cfg.topic,
      disabled: busy,
      placeholder: '题目：例如「短视频对大学生深度阅读的影响」',
      'aria-label': '题目',
      onChange: function (e) { patch('topic', e.target.value); },
      onKeyDown: function (e) { if (e.key === 'Enter' && !busy) start(); },
    }),
    h('span', { style: L1S.wordsLabel }, '字数'),
    h('input', {
      type: 'range', min: LH_L1.MIN_WORDS, max: LH_L1.MAX_WORDS, step: 100,
      value: cfg.words, disabled: busy, style: sRange,
      title: '目标字数', 'aria-label': '目标字数',
      onChange: function (e) { patch('words', Number(e.target.value)); },
    }),
    h('span', { style: L1S.wordsVal }, cfg.words + ' 字'),
    h('button', {
      style: busy ? L1S.danger : sPrimary,
      onClick: busy ? cancel : start,
      title: busy ? '停止本次生成' : '按当前设置生成初稿',
    }, busy ? '停止' : '生成初稿')));

  kids.push(h('div', { style: L1S.field, key: 'req' },
    h('label', { style: L1S.label }, '详细要求（可选，支持长文本）'),
    h('textarea', {
      style: sReq,
      rows: wide ? 6 : 3,
      maxLength: LH_L1.MAX_REQUIREMENTS,
      value: cfg.requirements,
      disabled: busy,
      placeholder: '例如：需要 3 个二级章节；必须包含研究方法与局限；引用格式按 GB/T 7714；老师偏好……',
      'aria-label': '详细要求',
      onChange: function (e) { patch('requirements', e.target.value); },
    }),
    h('div', { style: L1S.small }, String(cfg.requirements || '').length + ' / ' + LH_L1.MAX_REQUIREMENTS + ' 字')));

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
      h('button', {
        style: L1S.ghost,
        onClick: function () {
          if (typeof props.onOpenDoc === 'function') props.onOpenDoc();
          else LH_L1.openPanel();
        },
      }, '打开预览'),
      h('button', { style: L1S.ghost, onClick: start }, '重新生成')));
  }

  return h('div', { style: sWrap }, kids);
}
