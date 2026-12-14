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
  // ── 新手引导卡片（首次运行）────────────────────────────────────────────────
  // 复用 settings 那一套 overlay + dialog，只多三行「步骤」。刻意不做多页引导：
  // 用户要的是「三步看懂」，不是再来一份说明书。
  guideTitle: { fontSize: '18px', fontWeight: 700, lineHeight: 1.35 },
  guideSteps: { display: 'flex', flexDirection: 'column', gap: '10px' },
  guideStep: {
    display: 'flex',
    gap: '10px',
    alignItems: 'flex-start',
    padding: '10px 12px',
    borderRadius: '10px',
    border: '0.5px solid ' + T('--dsw-alias-border-l1', '#e4e7ec'),
    background: T('--dsw-alias-bg-layer-2', '#f7fafc'),
  },
  guideNum: {
    flex: '0 0 auto',
    width: '20px',
    height: '20px',
    borderRadius: '999px',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '11.5px',
    fontWeight: 700,
    color: '#ffffff',
    background: T('--dsw-alias-brand-primary', '#4f6ef7'),
    marginTop: '1px',
  },
  guideStepBody: { display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 },
  guideStepTitle: { fontSize: '13px', fontWeight: 650 },
  guideStepText: {
    fontSize: '12px',
    lineHeight: 1.6,
    color: T('--dsw-alias-label-secondary', '#4a5568'),
  },
};

/**
 * 新手引导的三步。文案与「阶段 7 已上线的功能」逐一对应，不写还没做的能力：
 * ① 表单生成 + 导入文本（阶段 4/7）；② L2 悬停工具条 + diff 接受/拒绝（阶段 4/5）；
 * ③ autosave + 历史文稿 + 四格式导出（阶段 6/7）。
 */
var LH_GUIDE_STEPS = [
  {
    title: '快速开局',
    text: '选场景、定要求，一键生成初稿；已有草稿可以点「导入文本」，粘进来直接精修。',
  },
  {
    title: '段落手术',
    text: '悬停段落用【扩写 / 精简 / 学术化 / 重写】，先看红绿 Diff 再决定接受或拒绝；只想改一两个字时，双击段落直接编辑。',
  },
  {
    title: '安全与导出',
    text: '所有修改在本机自动保存、不怕丢；左侧「历史文稿」随时切回旧稿，满意后一键导出 Word / PDF 交作业。',
  },
];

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

  // 阶段 7：有旧稿时不再用浏览器原生确认框，改为自绘二选一弹窗（新建 / 覆盖）。
  // null = 不弹；'ask' = 已过校验与授权，等用户选。
  var pairChoose = react.useState(null);
  var choose = pairChoose[0];
  var setChoose = pairChoose[1];

  // 阶段 7 追加：导入外部文本。三个状态的位置固定在 choose 之后，hook 顺序不随分支变化。
  var pairImportOpen = react.useState(false);
  var importOpen = pairImportOpen[0];
  var setImportOpen = pairImportOpen[1];
  var pairImportText = react.useState('');
  var importText = pairImportText[0];
  var setImportText = pairImportText[1];
  var pairImportErr = react.useState(null);
  var importErr = pairImportErr[0];
  var setImportErr = pairImportErr[1];

  var pairProg = react.useState(0);
  var progress = pairProg[0];
  var setProgress = pairProg[1];

  var pairDoc = react.useState(LH_L1.getDoc());
  var existing = pairDoc[0];
  var setExisting = pairDoc[1];

  var pairSettings = react.useState(false);
  var settingsOpen = pairSettings[0];
  var setSettingsOpen = pairSettings[1];

  // 新手引导：只在「没看过」时开场弹一次；点「开始使用」写 localStorage 后不再打扰。
  // 用惰性初始化读取，避免每次渲染都去碰 localStorage。
  var pairGuide = react.useState(function () {
    try { return !LH_L1.hasSeenGuide(); } catch (e) { return false; }
  });
  var guideOpen = pairGuide[0];
  var setGuideOpen = pairGuide[1];

  var pairKeys = react.useState({});
  var keyInputs = pairKeys[0];
  var setKeyInputs = pairKeys[1];

  // 阶段 14：自定义模型的 URL / Model ID 是**非密值**，可从 /status 回显；
  // Key 仍然只上行不回显（所以 keyInputs 单独一份，重置就是清空）。
  var pairCustom = react.useState({ baseUrl: '', model: '' });
  var customInputs = pairCustom[0];
  var setCustomInputs = pairCustom[1];
  // 只有用户真的在设置里改过这两项，保存时才回写 L1 表单；否则 /status 的回显值
  // 会把用户在 L1 手填、还没保存的地址悄悄换掉（审计 P2-6）。
  var pairCustomTouched = react.useState(false);
  var customTouched = pairCustomTouched[0];
  var setCustomTouched = pairCustomTouched[1];
  // 异步竞态用 ref：/status 回来时如果用户已经在设置里改过，就别覆盖他刚敲的字。
  var customTouchedRef = react.useRef(false);

  // 阶段 14：一键清空表单。点击先弹自绘确认层，不直接抹掉整页输入（防误点）。
  var pairClearAsk = react.useState(false);
  var clearAsk = pairClearAsk[0];
  var setClearAsk = pairClearAsk[1];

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

  /** 关掉新手引导并记一笔：写失败（配额/隐私模式）也要关，不能把用户锁在遮罩后面。 */
  function closeGuide() {
    try { LH_L1.markGuideSeen(); } catch (e) { /* noop */ }
    setGuideOpen(false);
  }

  function doGenerate(mode) {
    mode = mode || 'new';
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
          // 阶段 7：「覆盖」沿用旧稿的 projectId（历史列表里还是同一条），「新建」才换新号。
          var targetId = (mode === 'overwrite' && existing && existing.project) ? existing.project : LH_L1.makeProjectId();
          doc.project = targetId;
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
    if (!LH_L1.hasConsent()) {
      setAsking(true);
      return;
    }
    proceed();
  }

  /** 已过校验与授权后的真正入口：有旧稿先让用户选「新建」还是「覆盖」，没有就直接生成。 */
  function proceed() {
    // 走到这里授权已成立；若是刚在「首次使用」面板点「同意并生成」，必须把那个面板收掉，
    // 否则在二选一弹窗里点「取消」会退回到一个已经无效的授权提示。
    setAsking(false);
    if (existing) {
      setChoose('ask');
      return;
    }
    doGenerate('new');
  }

  /** 新建：先把旧稿立即落盘（否则新稿一写完，历史列表里那份旧稿可能还是上次防抖前的旧内容），
   *  落盘失败也必须继续——旧稿保存不了不是卡住新稿的理由。 */
  function chooseNew() {
    setChoose(null);
    setNote('正在新建文稿，旧稿将保留在历史文稿中…');
    LH_L1.flushAutosave().then(function () {
      doGenerate('new');
    }, function () {
      doGenerate('new');
    });
  }

  /** 覆盖：沿用旧稿 projectId，直接开新流（进度/abort 逻辑完全复用 doGenerate）。 */
  function chooseOverwrite() {
    setChoose(null);
    doGenerate('overwrite');
  }

  function consentAndGo() {
    LH_L1.grantConsent();
    proceed();
  }

  function openImport() {
    setImportOpen(true);
    setImportText('');
    setImportErr(null);
  }

  function closeImport() {
    setImportOpen(false);
    setImportText('');
    setImportErr(null);
  }

  /**
   * 阶段 14：一键清空表单。
   * 只重置**表单**（场景/语气/模型/题目/字数/要求/素材/自定义模型两字段），
   * 不动 doc、历史文稿、Key 与 consent / guide 标记——那些不是"表单内容"。
   * 同时落 localStorage，刷新后回来仍是默认值。
   */
  function clearForm() {
    var base = LH_L1.defaults();
    setCfg(base);
    LH_L1.saveCfg(base);
    setErr(null);
    setProgress(0);
    setNote('表单已清空');
    setClearAsk(false);
  }

  /**
   * 导入是显式动作：拿到 doc 立刻 setDoc，再马上 flush 一次——不能让它「等 2 秒防抖」，
   * 否则用户导入后立刻关掉页面就丢稿。导入必然是新 projectId，旧稿自动留在历史文稿，
   * 所以**不弹「新建 / 覆盖」**二选一。
   */
  function doImport() {
    try {
      var doc = LH_L1.importDoc(importText, { model: cfg.model });
      LH_L1.setDoc(doc);
      LH_L1.flushAutosave();
      setImportOpen(false);
      setImportText('');
      setImportErr(null);
      // 直接进 L2：main 形态通知父级；旧的行内兜底形态才走 layout。
      if (wide) {
        if (typeof props.onGenerated === 'function') props.onGenerated();
      } else if (!LH_L1.openPanel()) {
        setNote('已导入。请点左侧栏「论衡」图标打开手术台。');
      }
    } catch (e) {
      setImportErr(e && e.message ? e.message : String(e));
    }
  }

  /**
   * 切到 L2 预览台。
   *
   * v20 起**不再要求先有初稿**：用户即使没生成新文章，也可能只是进来翻「历史文稿」。
   * 无稿时由 LHDocView 自己渲染空状态（左侧历史列表照常可用），所以这里不做任何拦截，
   * 也不再往 note 里写「先生成一份」——那等于把「看历史」这个正当需求挡在门外。
   */
  function switchWorkbench() {
    if (typeof props.onSwitchWorkbench === 'function') props.onSwitchWorkbench();
  }

  function openSettings() {
    setSettingsOpen(true);
    setKeyMsg(null);
    setKeyStatus(null);
    setKeyInputs({});
    setCustomTouched(false);
    customTouchedRef.current = false;
    // 打开时先用 L1 表单里已有的值回显；/status 到了再用宿主权威值覆盖。
    setCustomInputs({ baseUrl: String(cfg.customBaseUrl || ''), model: String(cfg.customModel || '') });
    LH_L1.fetchStatus().then(function (status) {
      if (!aliveRef.current) return;
      setKeyStatus(status);
      // custom 的 baseUrl/model 是用户自己填的非密值，宿主允许回显；Key 永远不在响应里。
      var custom = status && status.providers && status.providers.custom;
      if (custom && !customTouchedRef.current) {
        var hostBaseUrl = typeof custom.baseUrl === 'string' ? custom.baseUrl : '';
        var hostModel = typeof custom.model === 'string' ? custom.model : '';
        setCustomInputs({ baseUrl: hostBaseUrl, model: hostModel });
        // 表单里还空着就顺手预填：用户配好设置后回 L1 选「自定义模型」即可直接生成。
        var needBaseUrl = !String(cfg.customBaseUrl || '').trim() && hostBaseUrl;
        var needModel = !String(cfg.customModel || '').trim() && hostModel;
        if (needBaseUrl || needModel) {
          setCfg(function (old) {
            var next = Object.assign({}, old);
            if (needBaseUrl) next.customBaseUrl = hostBaseUrl;
            if (needModel) next.customModel = hostModel;
            LH_L1.saveCfg(next);
            return next;
          });
        }
      }
    }).catch(function (e) {
      if (aliveRef.current) setKeyMsg({ kind: 'err', text: '读取配置失败：' + (e && e.message ? e.message : String(e)) });
    });
  }

  function closeSettings() {
    setSettingsOpen(false);
    setKeyInputs({});
    setCustomInputs({ baseUrl: '', model: '' });
    setCustomTouched(false);
    customTouchedRef.current = false;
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

  function updateCustom(key, value) {
    setCustomInputs(function (old) {
      var next = Object.assign({}, old);
      next[key] = value;
      return next;
    });
    setCustomTouched(true);
    customTouchedRef.current = true;
    setKeyMsg(null);
  }

  /** 设置弹窗保存：预设模型只有 Key；自定义模型三个字段一起走形状 B。 */
  function saveKeySettings() {
    var updates = {};
    LH_L1.MODELS.forEach(function (m) {
      if (m.custom) return;
      var key = String(keyInputs[m.code] || '').trim();
      if (key) updates[m.code] = key;
    });
    var custom = {};
    var customKey = String(keyInputs.custom || '').trim();
    var customBaseUrl = String(customInputs.baseUrl || '').trim();
    var customModel = String(customInputs.model || '').trim();
    if (customKey) custom.apiKey = customKey;
    if (customBaseUrl) custom.baseUrl = customBaseUrl;
    if (customModel) custom.model = customModel;
    if (Object.keys(custom).length) updates.custom = custom;
    if (!Object.keys(updates).length) {
      setKeyMsg({ kind: 'err', text: '至少填写一个 Key，或填写自定义模型的 Base URL / Model ID。' });
      return;
    }
    // 明显写错的 URL 不必白跑一趟宿主；宿主侧仍会再判定一次（客户端只是预检）。
    if (customBaseUrl) {
      var urlCheck = LH_L1.checkCustomBaseUrl(customBaseUrl);
      if (!urlCheck.ok) {
        setKeyMsg({ kind: 'err', text: urlCheck.message });
        return;
      }
    }
    setKeyBusy(true);
    setKeyMsg(null);
    LH_L1.saveKeys(updates).then(function (res) {
      if (!aliveRef.current) return;
      // 清空输入框，绝不在界面上回显 Key；baseUrl / model 保留刚才的回显值。
      setKeyInputs({});
      // 设置里配好自定义模型后，L1 表单应当「保存即可用」：把非空项同步进 cfg 并落盘。
      // 但**只在用户真的改过这两项时**才回写——否则 /status 回显的旧值会盖掉用户在 L1
      // 手填、还没保存的地址（审计 P2-6）。
      if (customTouched && (customBaseUrl || customModel)) {
        setCfg(function (old) {
          var next = Object.assign({}, old);
          if (customBaseUrl) next.customBaseUrl = customBaseUrl;
          if (customModel) next.customModel = customModel;
          LH_L1.saveCfg(next);
          return next;
        });
      }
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
    var settingsUrlCheck = LH_L1.checkCustomBaseUrl(customInputs.baseUrl);
    return h('div', { style: L1S.overlay, role: 'dialog', 'aria-modal': 'true', 'aria-label': '模型与 Key 设置' },
      h('div', { style: L1S.dialog },
        h('div', { style: L1S.dialogTitle }, '⚙️ 模型与 Key 设置'),
        h('div', { style: L1S.dialogNote },
          'Key 只通过本机回环路由写入 ~/.dsh/lunheng/credentials.json；不会回显、不进日志、不进代码仓。' +
          '没有填写的那一项会保留原值。自定义模型的 Base URL 与 Model ID 是普通配置，会回显便于核对。'),
        LH_L1.MODELS.map(function (m) {
          var p = keyStatus && keyStatus.providers && keyStatus.providers[m.code];
          var shownModel = m.custom ? ((p && p.model) || 'URL 与 Model ID 由你填写') : m.model;
          return h('div', { key: m.code, style: L1S.providerCard, 'data-lh-provider-card': m.code },
            h('div', { style: L1S.providerHead },
              h('span', { style: L1S.providerName }, m.label),
              h('span', { style: L1S.small }, shownModel),
              h('span', { style: providerStatusText(m.code).indexOf('已配置') === 0 ? L1S.statusOk : L1S.statusOff },
                providerStatusText(m.code))),
            m.custom ? h('div', { style: L1S.field },
              h('span', { style: L1S.small }, 'Base URL（公网必须 https；本机回环可用 http）'),
              h('input', {
                type: 'text',
                style: L1S.keyInput,
                value: customInputs.baseUrl || '',
                placeholder: 'https://api.example.com/v1',
                maxLength: LH_L1.MAX_CUSTOM_BASE_URL,
                'aria-label': '自定义模型 Base URL',
                'data-lh-custom-base-url': '1',
                spellCheck: false,
                disabled: keyBusy,
                onChange: function (e) { updateCustom('baseUrl', e.target.value); },
              }),
              // 私网不是校验失败：宿主未开 LUNHENG_ALLOW_PRIVATE_UPSTREAM=1 时才拒，这里只做中性提示。
              (String(customInputs.baseUrl || '').trim() && settingsUrlCheck.warning)
                ? h('span', { style: L1S.note, 'data-lh-custom-url-warn': '1' }, settingsUrlCheck.warning)
                : null,
              h('span', { style: L1S.small }, 'Model ID（上游接口的 model 字段）'),
              h('input', {
                type: 'text',
                style: L1S.keyInput,
                value: customInputs.model || '',
                placeholder: '例如 my-model',
                maxLength: LH_L1.MAX_CUSTOM_MODEL,
                'aria-label': '自定义模型 Model ID',
                'data-lh-custom-model': '1',
                spellCheck: false,
                disabled: keyBusy,
                onChange: function (e) { updateCustom('model', e.target.value); },
              }),
              h('input', {
                type: 'password',
                style: L1S.keyInput,
                value: keyInputs.custom || '',
                placeholder: '粘贴自定义模型 API Key（留空 = 保留原值）',
                'aria-label': '自定义模型 API Key',
                autoComplete: 'new-password',
                spellCheck: false,
                disabled: keyBusy,
                onChange: function (e) { updateKey('custom', e.target.value); },
              })) : h('input', {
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

  if (choose === 'ask') {
    // 说明里点明两种选择对「项目号 / 历史文稿」的影响，用户不必猜「覆盖」会不会丢旧稿。
    return h('div', { style: L1S.overlay, role: 'dialog', 'aria-modal': 'true', 'aria-label': '新建或覆盖初稿' },
      h('div', { style: L1S.dialog },
        h('div', { style: L1S.dialogTitle }, '已有初稿《' + ((existing && existing.title) || '未命名') + '》'),
        h('div', { style: L1S.dialogNote },
          '新建会分配一个新的项目号，旧稿自动留在「历史文稿」里；覆盖则直接改写当前这一份。'),
        h('div', { style: L1S.dialogActions },
          h('button', { type: 'button', style: L1S.primary, onClick: chooseNew }, '新建文稿（保留旧稿）'),
          h('button', { type: 'button', style: L1S.danger, onClick: chooseOverwrite }, '覆盖当前稿'),
          h('button', { type: 'button', style: L1S.ghost, onClick: function () { setChoose(null); } }, '取消'))));
  }

  if (importOpen) {
    // 计数与块数只是**纯前端预览**：不写盘、不落文档，让用户在导入前知道自己会得到什么。
    var importChars = Array.from(importText).length;
    var importBlockCount = importChars ? LH_DOC.parseMarkdown(importText).length : 0;
    return h('div', { style: L1S.overlay, role: 'dialog', 'aria-modal': 'true', 'aria-label': '导入外部文本' },
      h('div', { style: L1S.dialog },
        h('div', { style: L1S.dialogTitle }, '导入外部文本'),
        h('div', { style: L1S.dialogNote },
          '把外部纯文本或 Markdown 粘进来。导入会分配一个新的项目号并存到本机，然后直接进入手术台，可逐段扩写 / 精简。'),
        h('textarea', {
          style: L1S.req,
          rows: 12,
          maxLength: LH_L1.MAX_IMPORT_CHARS,
          spellCheck: false,
          value: importText,
          placeholder: '在这里粘贴纯文本或 Markdown……',
          'aria-label': '待导入文本',
          onChange: function (e) { setImportText(e.target.value); setImportErr(null); },
        }),
        h('div', { style: L1S.row },
          h('span', { style: L1S.small }, importChars + ' / ' + LH_L1.MAX_IMPORT_CHARS + ' 字'),
          h('span', { style: L1S.small }, importChars ? '将解析为 ' + importBlockCount + ' 个块' : '等待输入')),
        importErr ? h('div', { style: L1S.err }, importErr) : null,
        h('div', { style: L1S.dialogActions },
          h('button', { type: 'button', style: L1S.primary, onClick: doImport, disabled: !importText.trim() }, '导入并打开'),
          h('button', { type: 'button', style: L1S.ghost, onClick: closeImport }, '取消'))));
  }

  // 阶段 14：清空表单的确认层（自绘；项目自阶段 7 起不用浏览器原生确认框）。
  if (clearAsk) {
    return h('div', { style: L1S.overlay, role: 'dialog', 'aria-modal': 'true', 'aria-label': '清空表单' },
      h('div', { style: L1S.dialog },
        h('div', { style: L1S.dialogTitle }, '清空表单'),
        h('div', { style: L1S.dialogNote }, '确定要清空当前表单吗？（不会影响历史文稿）'),
        h('div', { style: L1S.dialogActions },
          h('button', {
            type: 'button',
            style: L1S.ghost,
            onClick: function () { setClearAsk(false); },
            'data-lh-clear-cancel': '1',
          }, '取消'),
          h('button', {
            type: 'button',
            style: L1S.danger,
            onClick: clearForm,
            'data-lh-clear-confirm': '1',
          }, '确定清空'))));
  }

  if (asking) {
    var modelLabel = (LH_L1.modelByCode(cfg.model) || LH_L1.MODELS[0]).label;
    return h('div', { style: L1S.consent },
      h('div', { style: L1S.consentTitle }, '首次使用 · 请确认'),
      h('div', { style: L1S.consentText },
        '生成初稿时，你的题目、场景、语气、详细要求与真实背景素材会发送给你选择的「' + modelLabel + '」模型服务；' +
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
      // custom 没有默认 model 可展示；其余保持「标签（默认模型）」的旧口径。
      return h('option', { key: m.code, value: m.code }, m.custom ? m.label : m.label + '（' + m.model + '）');
    })),
    h('button', {
      style: L1S.ghost,
      type: 'button',
      onClick: openSettings,
      title: '设置模型 API Key（DeepSeek / Kimi / 通义千问 / 智谱 GLM / OpenAI / 自定义）',
    }, '⚙️ 设置'),
    h('button', {
      style: L1S.ghost,
      type: 'button',
      onClick: openImport,
      title: '把外部纯文本 / Markdown 粘进来，直接进入手术台',
    }, '导入文本'),
    h('button', {
      style: L1S.ghost,
      type: 'button',
      onClick: switchWorkbench,
      // 任何时候都可点：没有初稿也能进 L2 翻历史文稿（空状态由 LHDocView 兜）。
      title: '切到预览台：有稿直接编辑，没稿也能翻左侧历史文稿',
      'data-lh-switch': '1',
    }, '切换工作台')));

  // 阶段 14：选中「自定义模型」才展开这两个输入框——URL 与 Model ID 只在这一路出现。
  if (cfg.model === 'custom') {
    var customUrlCheck = LH_L1.checkCustomBaseUrl(cfg.customBaseUrl);
    kids.push(h('div', { style: L1S.row, key: 'custom-model' },
      h('div', { style: Object.assign({}, L1S.field, { flex: '1 1 280px' }) },
        h('label', { style: L1S.label }, '自定义模型 Base URL'),
        h('input', {
          style: L1S.keyInput,
          value: cfg.customBaseUrl,
          disabled: busy,
          placeholder: 'https://api.example.com/v1',
          maxLength: LH_L1.MAX_CUSTOM_BASE_URL,
          'aria-label': '自定义模型 Base URL',
          'data-lh-custom-base-url': '1',
          spellCheck: false,
          onChange: function (e) { patch('customBaseUrl', e.target.value); },
        })),
      h('div', { style: Object.assign({}, L1S.field, { flex: '1 1 200px' }) },
        h('label', { style: L1S.label }, 'Model ID'),
        h('input', {
          style: L1S.keyInput,
          value: cfg.customModel,
          disabled: busy,
          placeholder: '例如 my-model',
          maxLength: LH_L1.MAX_CUSTOM_MODEL,
          'aria-label': '自定义模型 Model ID',
          'data-lh-custom-model': '1',
          spellCheck: false,
          onChange: function (e) { patch('customModel', e.target.value); },
        }))));
    if (String(cfg.customBaseUrl || '').trim() && !customUrlCheck.ok) {
      kids.push(h('div', { style: L1S.err, key: 'custom-url-err', 'data-lh-custom-url-err': '1' }, customUrlCheck.message));
    } else if (customUrlCheck.ok && customUrlCheck.warning) {
      // 私网不是错误：宿主是否放行由 env 决定，客户端只提示。
      kids.push(h('div', { style: L1S.note, key: 'custom-url-warn', 'data-lh-custom-url-warn': '1' }, customUrlCheck.warning));
    } else {
      kids.push(h('div', { style: L1S.small, key: 'custom-url-hint' },
        '公网地址必须 https；本机回环地址（127.0.0.1 / localhost / [::1]）可用 http。'));
    }
  }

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
    }, busy ? '停止' : '生成初稿'),
    // 阶段 14：一键清空表单。与「生成初稿」同一行、紧跟其后；生成中禁用（避免清掉正在用的输入）。
    h('button', {
      style: L1S.ghost,
      type: 'button',
      onClick: function () { setClearAsk(true); },
      disabled: busy,
      title: '清空题目、要求、素材等表单内容（不影响历史文稿）',
      'data-lh-clear-form': '1',
    }, '清空表单')));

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

  // 阶段 10：真实背景/素材。与上方的「详细要求」分开——那边是「怎么写」，
  // 这里是「写什么」的事实底稿（活动流程、访谈原话、必须出现的关键词）。
  kids.push(h('div', { style: L1S.field, key: 'raw-material' },
    h('label', { style: L1S.label }, '真实背景/素材（可选）'),
    h('textarea', {
      style: sReq,
      rows: wide ? 5 : 3,
      maxLength: LH_L1.MAX_RAW_MATERIAL,
      value: cfg.rawMaterial,
      disabled: busy,
      placeholder: '粘贴真实发生的情况、活动流程、访谈原话或必须出现的关键词。模型会以这些事实为底稿，不再凭空编造。',
      'aria-label': '真实背景素材',
      'data-lh-raw-material': '1',
      onChange: function (e) { patch('rawMaterial', e.target.value); },
    }),
    h('div', { style: L1S.small }, String(cfg.rawMaterial || '').length + ' / ' + LH_L1.MAX_RAW_MATERIAL + ' 字')));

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

  // 首次运行欢迎卡片：盖在整个表单上方（fixed 遮罩），点「开始使用」后写 localStorage 不再弹。
  // 放在 kids 末尾是为了不打断上面表单的高度计算；层级由 overlay 的 position:fixed + zIndex 决定。
  if (guideOpen) {
    kids.push(h('div', {
      style: L1S.overlay,
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': '新手引导',
      'data-lh-guide': '1',
      key: 'guide',
    },
    h('div', { style: L1S.dialog },
      h('div', { style: L1S.guideTitle }, '◈ 欢迎使用论衡'),
      h('div', { style: L1S.dialogNote }, '三步就能交出一篇改得动的初稿。看完点「开始使用」，这个卡片不会再出现。'),
      h('div', { style: L1S.guideSteps }, LH_GUIDE_STEPS.map(function (step, i) {
        return h('div', { key: step.title, style: L1S.guideStep, 'data-lh-guide-step': String(i + 1) },
          h('span', { style: L1S.guideNum }, String(i + 1)),
          h('div', { style: L1S.guideStepBody },
            h('div', { style: L1S.guideStepTitle }, step.title),
            h('div', { style: L1S.guideStepText }, step.text)));
      })),
      h('div', { style: L1S.dialogActions },
        h('button', {
          type: 'button',
          style: sPrimary,
          onClick: closeGuide,
          'data-lh-guide-start': '1',
        }, '开始使用')))));
  }

  return h('div', { style: sWrap }, kids);
}
