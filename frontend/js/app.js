/**
 * Ming Ramen Bar 排班意願申請 - 前端主邏輯（員工頁）
 * 依賴載入順序：i18n.js -> config.js -> demo-data.js -> auth.js -> pay-sim.js -> app.js
 *
 * 身分一律來自後端 whoami（Google ID Token 驗證後反查），
 * 前端不再讓使用者自己選姓名；班表畫面會拿到「自己 + 全體同事」當週的班別
 * （與自己重疊的那幾位另外標色，不是篩選條件）。
 */
(async function () {
  const DOW_ZH = ['日', '一', '二', '三', '四', '五', '六'];
  const DOW_JA = ['日', '月', '火', '水', '木', '金', '土'];
  /** 曜日の1文字表記。Q22: 画面UIは言語切替の対象（試算表・LINE通知文は対象外） */
  function dow(w) { return (I18N.getLang() === 'zh' ? DOW_ZH : DOW_JA)[w]; }

  // Q19: 固定3バンド（宣言順＝ランチ→早番→遅番）。Q15: 表示名は日本語固定。
  // 時刻は bootstrap の shiftBands（state.shiftBands）が届いたらそちらを使う
  // （Code.gs の SHIFT_BANDS と同期ズレが起きないように）。これはデモモード・
  // bootstrap 到着前の初期値としてだけ使う控え。
  const BAND_IDS = ['lunch', 'early', 'late'];
  const BAND_LABEL = { lunch: 'ランチ', early: '早番', late: '遅番' };
  const DEFAULT_SHIFT_BANDS = { lunch: ['10:00', '15:00'], early: ['17:00', '24:00'], late: ['00:00', '06:00'] };

  const state = {
    me: null,        // {name, role, email}
    days: [],        // 14 Date objects: 次期ブロック（編集対象。Q18/Q38）
    requests: {},    // "YYYY-MM-DD" -> {off, bands:[{id,start,end}], text}  (= 自己申告の現在値)
    overlaps: {},    // "YYYY-MM-DD" -> [{name, role, text, bands}]  (= 與自己重疊的同事，標色用)
    all: {},         // "YYYY-MM-DD" -> [{name, role, text, bands}]  (= 同事全員當天的班別)
    roster: [],      // [{name, role}]  (= 同事名單，矩陣的行)
    weekErrors: {},  // "YYYY-MM-DD" -> error code
    month: null,     // {hours, days, offDays, month, note, availableMonths}
    ranking: null,   // {rows, myRank, myExcludedReason, staffCount, totalHours, throughDay, note}（本月時數排名。名簿の全員が対象）
    monthChoice: null,   // 左のプルダウンで見ている月 'YYYY-MM'
    monthStale: null,    // 後端が月指定に未対応だったとき、頼んだ月
    weekChoice: 'next',  // 右のプルダウン。'next' かその週の月曜 'YYYY-MM-DD'
    weekStats: {},       // weekChoice -> {hours, days, offDays}（取得済みの週）
    openDate: null,
    sheetSelection: { bandIds: [], off: false },  // 開いているボトムシートの編集中の選択
    saving: false,
    signingIn: false,  // 登入流程進行中（避免重複觸發）
    isAdmin: false,    // 管理員兼員工（店長）のとき true
    canOpenAdmin: false,  // LIFF 版で管理頁への導線を出すか（権限ではない）
    thisDays: [],      // 14 Date objects: 今期ブロック（読み取り専用。Q38）
    shiftBands: null,  // bootstrap から届く SHIFT_BANDS（{lunch:[start,end], early:[...], late:[...]})
    block: null,       // bootstrap から届く block（{current:{dates,...}, next:{dates,...}})
    confirmed: null,   // {roster, data:{date:{name:{status,text}}}}  今期ブロックの確定シフト（色付きセルのみ）
    confirmedError: '',
    preload: null,     // bootstrap で 1 回にまとめて届いた週/月のデータ
    paySim: null,      // getPaySim の応答（§5 の形。eligible:false なら対象外）
    paySimMonth: null, // 06 のプルダウンで見ている月 'YYYY-MM'
  };

  /* ---------------- date helpers ---------------- */

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function ymd(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
  function toMin(str) { const [h, m] = str.split(':').map(Number); return h * 60 + m; }
  function fmtMD(d) { return `${d.getMonth() + 1}/${d.getDate()}`; }

  /**
   * Q18/Q23/Q27: 14日固定ブロック。デモモード（bootstrap を呼ばない）用に
   * Code.gs の BLOCK_ANCHOR を複製する——admin.js も同じ理由で複製している
   * （bootstrap を持たない）ので、ここも「今週月曜」のような代替基準にせず
   * 同じ値を使う。両ページを示範模式で見比べたときに今期/次期の日付が
   * 食い違わないようにするため（レビュー指摘）。値は Code.gs と必ず揃えること。
   */
  const BLOCK_ANCHOR = '2026-12-28';
  const BLOCK_LENGTH_DAYS = 14;

  function parseISO(s) {
    const p = String(s).split('-').map(Number);
    return new Date(p[0], p[1] - 1, p[2]);
  }
  function daysBetweenISO(aIso, bIso) {
    return Math.round((parseISO(bIso).getTime() - parseISO(aIso).getTime()) / 86400000);
  }
  function blockDatesOf(index) {
    const anchor = parseISO(BLOCK_ANCHOR);
    const dates = [];
    for (let i = 0; i < BLOCK_LENGTH_DAYS; i++) {
      dates.push(new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + index * BLOCK_LENGTH_DAYS + i));
    }
    return dates;
  }

  /** デモモード用の block（bootstrap の block 相当）。BLOCK_ANCHOR 基準で今期/次期を作る。 */
  function demoBlockInfo() {
    const index = Math.floor(daysBetweenISO(BLOCK_ANCHOR, ymd(today)) / BLOCK_LENGTH_DAYS);
    return {
      current: { dates: blockDatesOf(index).map(ymd) },
      next: { dates: blockDatesOf(index + 1).map(ymd) },
    };
  }

  /** bootstrap／デモの block（{current:{dates},next:{dates}}）を state に反映する */
  function applyBlock(block) {
    state.block = block;
    state.days = block.next.dates.map(fromYmd);
    state.thisDays = block.current.dates.map(fromYmd);
  }

  /** bootstrap 応答の shiftBands/block を state に反映する（legacy応答・非員工では無い） */
  function applyBootstrapBlock(boot) {
    if (!boot || boot.legacy) return;
    if (boot.shiftBands) state.shiftBands = boot.shiftBands;
    if (boot.block) applyBlock(boot.block);
  }

  /** 表示用のバンド時刻（bootstrap 未到着時は DEFAULT_SHIFT_BANDS を控えとして使う） */
  function shiftBandsForDisplay() { return state.shiftBands || DEFAULT_SHIFT_BANDS; }

  /**
   * 試算表から来た文字をそのまま innerHTML に差し込まないための逃がし。
   * セルの中身は時刻に読めなければ原文のまま届く仕様なので（「公休」など）、
   * 誰かが班別の欄にタグを書けたら他の同事の画面で動いてしまう。
   */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function mapRoleCls(role) {
    role = role || '';
    if (role.includes('經理') || role.includes('正職')) return 'mgr';
    if (role.includes('組長')) return 'chief';
    if (role.includes('支援')) return 'support';
    return 'pt';
  }
  /**
   * セルの生値 → {off, bands:[{id,start,end}], text}（Code.gs の
   * parseShiftCell_ と同じ形。Q19: 固定3バンド）。複数バンドを両方とも
   * 見落とさないよう、時刻は2個ずつ組にしてすべて読む（Phase 2 の最大の
   * 事故リスクと同じ落とし穴を前端側でも踏まないため）。
   * SHIFT_BANDS/BAND_LABEL はこの関数に閉じている（bootstrap を待たずに
   * デモモードや保存直後の即時表示でも使えるようにするため。Code.gs と
   * 同じ値を手で揃える＝両者の時刻定義を変えるときはここも直す必要がある）。
   */
  function parseServerValue(raw) {
    if (!raw) return null;
    const t = String(raw).trim();
    if (!t) return null;
    // Q30: 正式表記は「休み」。「排休」「day off」は後方互換として寛容に読む。
    if (t.indexOf('休み') === 0 || t.indexOf('排休') === 0 || /day\s*off/i.test(t)) {
      return { off: true, bands: [], text: '休み' };
    }
    const SHIFT_BANDS = { lunch: ['10:00', '15:00'], early: ['17:00', '24:00'], late: ['00:00', '06:00'] };
    const BAND_LABEL = { lunch: 'ランチ', early: '早番', late: '遅番' };
    const pad2 = function (n) { return n < 10 ? '0' + n : '' + n; };
    const norm = function (s) { const p = s.split(':').map(Number); return pad2(p[0]) + ':' + pad2(p[1]); };
    const rawTimes = t.match(/\d{1,2}:\d{2}/g);
    if (!rawTimes || rawTimes.length < 2) return null;
    const times = rawTimes.map(norm);
    const bands = [];
    for (let i = 0; i + 1 < times.length; i += 2) {
      const s = times[i], e = times[i + 1];
      const id = Object.keys(SHIFT_BANDS).find(function (k) { return SHIFT_BANDS[k][0] === s && SHIFT_BANDS[k][1] === e; }) || null;
      bands.push({ id: id, start: s, end: e });
    }
    const text = bands.map(function (b) { return (b.id && BAND_LABEL[b.id]) || (b.start + '-' + b.end); }).join('・');
    return { off: false, bands: bands, text: text };
  }
  /** 自分のバンドIDと相手のバンド配列に共通するものがあるか（Q39：集合積） */
  function sharesBand(myBandIds, bands) {
    return (bands || []).some(function (b) { return b.id && myBandIds.indexOf(b.id) !== -1; });
  }
  /** バンド配列の合計分数（Code.gs の shiftMinutes_ と同じ：idの有無に関わらず start/end で数える） */
  function bandsMinutes(bands) {
    return (bands || []).reduce(function (sum, b) {
      const mins = toMin(b.end) - toMin(b.start);
      return sum + (mins > 0 ? mins : 0);
    }, 0);
  }
  /** "10:00" → "10"（分が00のときだけ省略。狭い場所向けの短縮表記） */
  function shortHour(hhmm) {
    return hhmm.endsWith(':00') ? hhmm.slice(0, -3) : hhmm;
  }
  /**
   * 01（次期編集の日付カード）・02（班表反映預覽）・03（本期班表）は
   * バンド名（ランチ・早番）ではなく時刻で表示する（ユーザー指示）。
   * 休み・未提出はここでは扱わない（呼び出し側で別に出す）。
   */
  function bandsTimeLabel(bands) {
    if (!bands || !bands.length) return '';
    return bands.map(function (b) { return shortHour(b.start) + '-' + shortHour(b.end); }).join('・');
  }
  /**
   * 確定シフト（confirmedWeekData_ の text。bands を持たず、同じ時刻そのまま形式）
   * を時刻表記に揃える。parseServerValue は時刻ペアをセパレータ無関係に拾えるので、
   * そのまま通して bands を取り出せば流用できる（休み等、時刻が無い文字列は
   * そのまま返す——e.status==='off' は呼び出し側で別扱いなのでここには来ない）。
   */
  function relabelConfirmedTime(text) {
    const parsed = parseServerValue(text);
    return (parsed && !parsed.off) ? bandsTimeLabel(parsed.bands) : text;
  }

  /* ---------------- dom shortcuts ---------------- */

  const $ = function (id) { return document.getElementById(id); };
  const authGate = $('authGate');
  const bindGate = $('bindGate');
  const adminGate = $('adminGate');
  const chooseGate = $('chooseGate');
  const appMain = $('appMain');
  const submitBar = $('submitBar');
  const syncBanner = $('syncBanner');
  const tabBtnShift = $('tabBtnShift');
  const tabBtnPay = $('tabBtnPay');
  const tabShift = $('tabShift');
  const tabPay = $('tabPay');
  let activeTab = 'shift';   // 排班 / 薪資模擬タブのどちらを見ているか

  /**
   * 入口は 2 つある：
   *   'google' … index.html（Google 登入）
   *   'liff'   … liff-shift.html（LINE のリッチメニューから開く）
   * 班表まわりのロジックは共通なので、違うのは「誰であるかの確かめ方」と
   * 「どのゲート画面を持っているか」だけ。LIFF 版は Google 用のゲートを
   * 持たないので、DOM を触るところは要素が無くても落ちないようにしてある。
   */
  const AUTH_MODE = (window.APP_AUTH_MODE === 'liff') ? 'liff' : 'google';

  /** 要素が無いページでは何もしない onclick 登録 */
  function onClick(id, fn) {
    const el = $(id);
    if (el) el.onclick = fn;
  }

  /** 要素が無いページでは何もしない onchange 登録 */
  function onChange(id, fn) {
    const el = $(id);
    if (el) el.onchange = fn;
  }

  function showOnly(el) {
    [authGate, bindGate, adminGate, chooseGate, appMain].forEach(function (node) {
      if (node) node.style.display = node === el ? 'block' : 'none';
    });
    updateSubmitBar();
  }

  /**
   * 「送出班表」バーは appMain を見ていて、かつ `排班` タブのときだけ出す。
   * showOnly() とタブ切替の両方から呼ぶので、判定をここに1か所に集めてある。
   */
  function updateSubmitBar() {
    if (!submitBar) return;
    const onAppMain = !!(appMain && appMain.style.display === 'block');
    submitBar.style.display = (onAppMain && activeTab === 'shift') ? 'flex' : 'none';
  }

  /** `排班` / `薪資模擬` タブの切替。對象外の人は薪資模擬タブ自体が出ない（updatePayTabVisibility）。 */
  function switchTab(tab) {
    activeTab = tab;
    if (tabShift) tabShift.hidden = tab !== 'shift';
    if (tabPay) tabPay.hidden = tab !== 'pay';
    if (tabBtnShift) tabBtnShift.classList.toggle('is-on', tab === 'shift');
    if (tabBtnPay) tabBtnPay.classList.toggle('is-on', tab === 'pay');
    updateSubmitBar();
  }

  onClick('tabBtnShift', function () { switchTab('shift'); });
  onClick('tabBtnPay', function () { switchTab('pay'); });

  /** eligible:true を受け取って初めて薪資模擬タブのボタンを出す（既定で hidden）。 */
  function updatePayTabVisibility() {
    if (!tabBtnPay) return;
    const eligible = !!(state.paySim && state.paySim.eligible);
    tabBtnPay.hidden = !eligible;
    if (!eligible && activeTab === 'pay') switchTab('shift');
  }
  function showBanner(kind, text) {
    syncBanner.className = `sync-banner show ${kind}`;
    syncBanner.textContent = text;
  }
  function hideBanner() {
    syncBanner.className = 'sync-banner';
    syncBanner.onclick = null;
    syncBanner.style.cursor = '';
  }

  /** 失敗時は行き止まりにせず、バナー自体を押して再試行できるようにする */
  function showRetryBanner(text, retryFn) {
    showBanner('error', text + I18N.t('common.retrySuffix'));
    syncBanner.style.cursor = 'pointer';
    syncBanner.onclick = function () { hideBanner(); retryFn(); };
  }

  /* ============================================================
   * 登入流程
   * ========================================================== */

  async function boot() {
    if (isDemoMode) {
      const badge = $('demoBadge');
      if (badge) badge.style.display = 'inline-block';
      showBanner('warn', I18N.t('liff.demoWarnBanner'));
      state.me = { name: DEMO_ME.name, role: DEMO_ME.role, email: DEMO_ME.email };
      state.shiftBands = DEFAULT_SHIFT_BANDS;
      applyBlock(demoBlockInfo());
      await enterApp();
      return;
    }

    if (AUTH_MODE === 'liff') return bootLiff();

    Auth.onAuthLost = function (code) {
      state.signingIn = false;
      showOnly(authGate);
      setAuthBusy(false);
      $('authError').textContent = Auth.describeError(code);
      startSignIn();
    };

    showOnly(authGate);
    await startSignIn();
  }

  /**
   * LIFF（LINE アプリ内）での起動。
   * リッチメニューから開くと LINE 側で既にログイン済みなので、
   * 利用者は何も押さない。id_token をそのまま API に載せるだけ。
   */
  async function bootLiff() {
    if (!window.liff) {
      showBanner('error', I18N.t('liff.liffLoadFailed'));
      return;
    }
    if (typeof isLiffConfigured === 'undefined' || !isLiffConfigured) {
      showBanner('error', I18N.t('liff.liffIdMissing'));
      return;
    }

    showBanner('ok', I18N.t('liff.checkingIdentity'));
    try {
      await liff.init({ liffId: CONFIG.LIFF_ID });
    } catch (err) {
      showRetryBanner(I18N.t('liff.liffInitFailed') + ((err && err.message) || err), bootLiff);
      return;
    }

    // 一般のブラウザで開かれた場合はここで LINE のログイン画面へ飛ぶ。
    // LINE アプリ内なら isLoggedIn() は最初から true。
    if (!liff.isLoggedIn()) {
      liff.login({ redirectUri: location.href });
      return;
    }

    const idToken = liff.getIDToken();
    if (!idToken) {
      showRetryBanner(I18N.t('liff.cantGetLineToken'), bootLiff);
      return;
    }
    Auth.useLineToken(idToken);

    // LINE の id_token が切れたら、やり直す先は GSI ではなく liff.login()
    Auth.onAuthLost = function () {
      try { liff.login({ redirectUri: location.href }); } catch (err) { location.reload(); }
    };

    await routeByProfile();
  }

  /**
   * 登入處理中就把登入按鈕換成「處理中」。
   * Apps Script 第一次被叫醒要好幾秒，按鈕若一直留著，使用者會以為
   * 沒反應而再按一次 —— 那就是「要登入兩次」的來源。
   */
  function setAuthBusy(busy, text) {
    const slot = $('gsiButton');
    const busyEl = $('authBusy');
    if (slot) slot.style.display = busy ? 'none' : 'flex';
    if (busyEl) {
      busyEl.hidden = !busy;
      if (busy && text) $('authBusyText').textContent = text;
    }
  }

  async function startSignIn() {
    if (state.signingIn) return;   // 連按兩次不會跑兩套流程
    state.signingIn = true;
    $('authError').textContent = '';
    setAuthBusy(false);

    try {
      await Auth.signIn($('gsiButton'));
    } catch (err) {
      state.signingIn = false;
      setAuthBusy(false);
      $('authError').textContent = err.message;
      return;
    }

    setAuthBusy(true, I18N.t('liff.signInSuccessChecking'));
    try {
      await routeByProfile();
    } finally {
      state.signingIn = false;
    }
  }

  /**
   * 開いたときに要るもの（身分 / 週の班表 / 今月の累計）を 1 回でもらう。
   *
   * `/exec` は 1 往復 1〜2 秒かかる（リダイレクトを挟むプラットフォームの都合。
   * 処理内容とは関係なく発生する）。以前は 3 回叩いていたので、待ち時間の
   * ほとんどが往復そのものだった。
   *
   * 前端は push した瞬間に本番へ出るが、後端は手で貼り直すまで古いままなので、
   * bootstrap を知らない後端に当たったら従来の whoami に落とす。
   */
  async function fetchBootstrap() {
    const res = await Auth.get('bootstrap', {
      dates: state.days.map(ymd).join(','),
      thisDates: state.thisDays.map(ymd).join(','),
    });
    if (res.ok) {
      Auth.setProfile(res.who);
      return res;
    }
    if (res.error === 'unknown action') {
      return { ok: true, who: await Auth.whoami(), legacy: true };
    }
    // 憑證切れなどは whoami でも同じように失敗する。そのまま扱わせる。
    return { ok: false, who: res };
  }

  async function routeByProfile() {
    showBanner('ok', I18N.t('liff.signInSuccessLoading'));
    const boot = await fetchBootstrap();
    const who = boot.who;
    // 1 回で届いたぶんは enterApp で再取得しない
    state.preload = boot.legacy ? null : { week: boot.week, month: boot.month, confirmed: boot.confirmed, ranking: boot.ranking, paySim: boot.paySim };
    applyBootstrapBlock(boot);
    setAuthBusy(false);
    if (!who.ok) {
      // LIFF 版には戻る先のログイン画面が無いので、バナーで再試行させる
      if (AUTH_MODE === 'liff') {
        showRetryBanner(Auth.describeError(who.error), routeByProfile);
        return;
      }
      showOnly(authGate);
      $('authError').textContent = Auth.describeError(who.error);
      hideBanner();
      return;
    }

    // 名單に載っていない「純管理員」だけ管理頁へ誘導する。
    // 店長のように員工でもある場合は、そのまま員工頁で自分の班を出す。
    if (who.role === 'admin') {
      hideBanner();
      $('adminEmail').textContent = who.email;
      showOnly(adminGate);
      return;
    }
    if (who.role === 'unregistered') {
      hideBanner();
      // LIFF 経由は Email が無い（身分は LINE の userId）ので、その行は出さない
      const bindEmail = $('bindEmail');
      if (bindEmail) bindEmail.textContent = who.email || '';
      resetBindForm();
      showOnly(bindGate);
      return;
    }

    state.me = { name: who.name, role: who.roleTitle || '', email: who.email };
    // 後端が古く isAdmin を返さない場合も考慮（その場合 role==='admin' で来る）
    state.isAdmin = !!(who.isAdmin || who.role === 'admin');
    // LINE 連携（後端が対応していなければ両方 undefined → 導線を出さない）
    state.lineLoginReady = !!who.lineLoginReady;
    state.lineLinked = !!who.lineLinked;
    // LIFF 経由は管理員にならない代わりに、名簿の Email が ADMIN_EMAILS に
    // ある人だけ「管理頁への導線を出してよい」と後端が教えてくれる。
    // 権限ではないので、これで何かが許可されるわけではない。
    state.canOpenAdmin = !!who.canOpenAdmin;

    // 管理員兼員工なら、どちらの畫面に入るかを選んでもらう
    if (state.isAdmin || state.canOpenAdmin) {
      hideBanner();
      $('chooseName').textContent = `${state.me.name}${state.me.role ? '（' + state.me.role + '）' : ''}`;
      showOnly(chooseGate);
      return;
    }

    await enterApp();
  }

  onClick('chooseStaff', function () { enterApp(); });
  onClick('chooseSignOut', function () { Auth.signOut(); location.reload(); });

  /**
   * 管理頁は Google ログインが要る。LINE アプリの内蔵ブラウザでは
   * Google の同意画面が動かず真っ白になるので、必ず外部ブラウザで開く。
   * （index.html 版はただのリンクなので、ここは LIFF のときだけ効く）
   */
  function openAdminPage() {
    const url = new URL('admin.html', location.href).href;
    if (AUTH_MODE === 'liff' && window.liff && liff.openWindow) {
      liff.openWindow({ url: url, external: true });
      return;
    }
    location.href = url;
  }

  onClick('chooseAdmin', function () { openAdminPage(); });
  if (AUTH_MODE === 'liff') {
    onClick('toAdminLink', function (e) {
      if (e && e.preventDefault) e.preventDefault();
      openAdminPage();
    });
  }

  /* ---------------- 首次登入：綁定姓名 ---------------- */

  const bindName = $('bindName');
  const bindCode = $('bindCode');
  const bindBtn = $('bindBtn');

  /**
   * 姓名の候補は後端から来ない。この API は誰でも叩けるので、従業員の
   * 実名を一覧で返さないようにした（2026-10-18）。本人には班表どおりの
   * 姓名を打ってもらい、綁定碼で本人確認する。
   */
  function resetBindForm() {
    bindName.value = '';
    bindCode.value = '';
    bindBtn.disabled = true;
    $('bindError').textContent = '';
  }

  function syncBindBtn() {
    bindBtn.disabled = !(bindName.value.trim() && bindCode.value.trim());
  }

  bindName.oninput = syncBindBtn;
  bindCode.oninput = syncBindBtn;

  bindBtn.onclick = async function () {
    if (bindBtn.disabled) return;
    const name = bindName.value.trim();
    const code = bindCode.value.trim();
    if (!name || !code) return;

    bindBtn.disabled = true;
    bindBtn.textContent = I18N.t('liff.bindGate.binding');
    $('bindError').textContent = '';

    const res = await Auth.post({ action: 'linkAccount', name: name, code: code });

    bindBtn.textContent = I18N.t('liff.bindGate.confirmBtn');
    if (!res.ok) {
      bindBtn.disabled = false;
      // 綁定碼を間違えたときだけ、残り回数も添える
      const left = (typeof res.attemptsLeft === 'number' && res.attemptsLeft > 0)
        ? I18N.t('liff.bindGate.attemptsLeft', { n: res.attemptsLeft })
        : '';
      $('bindError').textContent = Auth.describeError(res.error) + left;
      return;
    }
    state.me = {
      name: res.name,
      role: res.roleTitle || '',
      email: (Auth.profile && Auth.profile.email) || '',
    };

    // 綁定直後の身分は「未綁定」のままなので取り直す。ついでに班表も
    // 同じ 1 回で受け取って、続く enterApp での往復を省く。
    const boot = await fetchBootstrap();
    if (boot.ok && boot.who.ok) {
      state.lineLoginReady = !!boot.who.lineLoginReady;
      state.lineLinked = !!boot.who.lineLinked;
      state.canOpenAdmin = !!boot.who.canOpenAdmin;
      state.preload = boot.legacy ? null : { week: boot.week, month: boot.month, confirmed: boot.confirmed, ranking: boot.ranking, paySim: boot.paySim };
      applyBootstrapBlock(boot);
    }

    await enterApp();
  };

  onClick('bindSignOut', function () { Auth.signOut(); location.reload(); });
  onClick('adminSignOut', function () { Auth.signOut(); location.reload(); });
  onClick('signOutBtn', function () { Auth.signOut(); location.reload(); });

  /* ============================================================
   * 主畫面
   * ========================================================== */

  async function enterApp() {
    // Phase 2/3 以降の後端（block/shiftBands を返す bootstrap）が前提。
    // 前端だけ先に Pages へ push され、後端（Apps Script）がまだ古い版のままだと
    // fetchBootstrap が legacy フォールバックに回り、state.days/thisDays が
    // 空のまま（applyBootstrapBlock が legacy 応答を無視するため）になる。
    // 14日ブロックUIはこの状態では描けないので、無言でクラッシュさせず
    // ここで止めて案内する。
    if (!isDemoMode && !state.block) {
      showOnly(appMain);
      showBanner('error', I18N.t('liff.backendOutdated'));
      return;
    }
    $('meName').textContent = state.me.name;
    $('meEmail').textContent = state.me.email || '';
    const roleChip = $('roleChip');
    if (state.me.role) {
      roleChip.style.display = 'inline-block';
      roleChip.className = `role-chip role ${mapRoleCls(state.me.role)}`;
      roleChip.textContent = state.me.role;
    } else {
      roleChip.style.display = 'none';
    }

    const adminLinkRow = $('adminLinkRow');
    if (adminLinkRow) {
      adminLinkRow.style.display = (state.isAdmin || state.canOpenAdmin) ? 'block' : 'none';
    }
    renderLineRow();

    $('weekNote').innerHTML = I18N.t('liff.weekNote', {
      start: fmtMD(state.days[0]), end: fmtMD(state.days[13]), dow1: dow(1), dow0: dow(0),
    });

    showOnly(appMain);

    // 週のプルダウンは日付だけで作れるので、通信を待たずに出しておく
    fillWeekSelect();
    fillMonthSelect();

    // 先把骨架畫出來再去要資料。Apps Script 冷啟動要好幾秒，
    // 等資料回來才第一次 render 的話，那幾秒畫面幾乎是空白的。
    renderAll();

    // bootstrap で既に届いているなら、ここでの往復は要らない
    const pre = state.preload;
    state.preload = null;
    if (pre && pre.confirmed) applyConfirmed(pre.confirmed);
    else loadConfirmed();
    if (pre && pre.ranking && pre.ranking.ok) applyRanking(pre.ranking);
    else loadRanking();
    if (pre && pre.paySim && pre.paySim.ok) applyPaySim(pre.paySim);
    else loadPaySim();

    if (pre && pre.week) {
      applyWeek(pre.week);
      renderAll();
      if (pre.month && pre.month.ok) applyMonth(pre.month);
      return;
    }

    showBanner('ok', I18N.t('liff.loadingShifts'));
    await loadWeek();
    renderAll();
    loadMonthHours();
  }

  /* ---------------- LINE 連結 ----------------
   * userId は LINE Login（同じ provider の LINE Login チャネル）から取る。
   * 自分の姓名は後端が Google ログインから割り出しているので、
   * LINE の表示名が班表の姓名と違っていても関係ない。
   */

  function renderLineRow() {
    const row = $('lineRow');
    // LIFF 版はそもそも LINE で入っているので、この導線自体を置いていない
    if (!row) return;
    if (!isDemoMode && !state.lineLoginReady) { row.style.display = 'none'; return; }
    row.style.display = 'block';

    const linked = !!state.lineLinked;
    $('lineStatus').textContent = linked ? I18N.t('liff.line.linked') : I18N.t('liff.line.notLinked');
    $('lineDesc').textContent = linked ? I18N.t('liff.line.descLinked') : I18N.t('liff.line.descNotLinked');
    $('lineBadge').className = 'line-badge' + (linked ? ' on' : '');
    $('lineLinkBtn').style.display = linked ? 'none' : 'block';
    $('lineUnlinkBtn').style.display = linked ? 'inline-block' : 'none';
    $('lineError').textContent = '';
  }

  onClick('lineLinkBtn', async function () {
    if (isDemoMode) {
      $('lineError').textContent = I18N.t('liff.line.demoCantLink');
      return;
    }
    const btn = $('lineLinkBtn');
    btn.disabled = true;
    btn.textContent = I18N.t('common.preparing');
    $('lineError').textContent = '';

    const res = await Auth.get('startLineLink');
    if (!res.ok) {
      btn.disabled = false;
      btn.textContent = I18N.t('liff.line.linkBtn');
      $('lineError').textContent = Auth.describeError(res.error);
      return;
    }
    // LINE の同意画面へ。戻り先は後端（/exec）で、そこで結果ページが出る。
    location.href = res.url;
  });

  onClick('lineUnlinkBtn', async function () {
    if (isDemoMode) return;
    if (!confirm(I18N.t('liff.line.confirmUnlink'))) return;

    const btn = $('lineUnlinkBtn');
    btn.disabled = true;
    const res = await Auth.post({ action: 'unlinkLine' });
    btn.disabled = false;

    if (!res.ok) {
      $('lineError').textContent = Auth.describeError(res.error);
      return;
    }
    state.lineLinked = false;
    renderLineRow();
  });

  /* ---------------- 套用前期的班表 ----------------
   * 毎回ほぼ同じ人には「前期と同じ」が一番速い。前期（＝いま進行中のブロック）
   * の自分の内容を、次期の**まだ空いている日**にだけ複製する（Q18: -7週→-14日）。
   *
   * ・曜日は同じ位置同士で対応させる（14日=7日×2なので state.days[i] と
   *   state.thisDays[i] は常に同じ曜日になる）
   * ・すでに自分で入れた日は上書きしない
   * ・前期が空白だった日・未知のバンド（店長の手打ちなど）を含む日は飛ばす
   * ・確認ダイアログで中身を見せてから、その場で試算表に書き込む
   *   （このページは「押したものは保存される」で統一してある）
   */

  /** getWeek は日付リストを受け取るので、前期の取得にそのまま流用できる */
  async function fetchLastBlock() {
    if (isDemoMode) {
      const mine = {};
      state.thisDays.forEach(function (d, i) { mine[ymd(d)] = DEMO_LAST_BLOCK[i % DEMO_LAST_BLOCK.length] || ''; });
      return { ok: true, mine: mine };
    }
    return Auth.get('getWeek', { dates: state.thisDays.map(ymd).join(',') });
  }

  /** 何日ぶんを、どう埋めるか。書き込む前に確認ダイアログで見せる */
  function planCopyFromLastBlock(mine) {
    const plan = [];
    state.days.forEach(function (d, i) {
      const key = ymd(d);
      if (state.requests[key]) return;                 // 既に入れた日は守る
      if (state.weekErrors[key]) return;               // 分頁が無い日は書けない
      const entry = parseServerValue(mine[ymd(state.thisDays[i])]);
      if (!entry) return;                              // 前期が空白の日は飛ばす
      if (!entry.off && entry.bands.some(function (b) { return !b.id; })) return;  // 未知のバンドは複製できない
      plan.push({ key: key, date: d, entry: entry });
    });
    return plan;
  }

  function copyPayload(key, entry) {
    if (entry.off) return { date: key, off: true };
    return { date: key, bands: entry.bands.map(function (b) { return b.id; }) };
  }

  function setCopyBusy(busy, label) {
    const btn = $('copyLastBlockBtn');
    if (!btn) return;
    btn.disabled = busy;
    btn.innerHTML = busy
      ? esc(label || I18N.t('common.processing'))
      : `<span class="i i-repeat" aria-hidden="true"></span>${esc(I18N.t('liff.copyLastBlock'))}`;
  }

  onClick('copyLastBlockBtn', async function () {
    if (state.saving) return;

    setCopyBusy(true, I18N.t('liff.copy.loadingLast'));
    const res = await fetchLastBlock();
    if (!res.ok) {
      setCopyBusy(false);
      showBanner('error', I18N.t('liff.copy.cantLoadLast') + Auth.describeError(res.error));
      return;
    }

    const plan = planCopyFromLastBlock(res.mine || {});
    setCopyBusy(false);
    if (!plan.length) {
      showBanner('warn', I18N.t('liff.copy.nothingToApply'));
      setTimeout(hideBanner, 2800);
      return;
    }

    const preview = plan.map(function (p) {
      return '・' + fmtMD(p.date) + '（' + dow(p.date.getDay()) + '） ' + p.entry.text;
    }).join('\n');
    if (!confirm(I18N.t('liff.copy.confirm', { n: plan.length, preview: preview }))) return;

    setCopyBusy(true, I18N.t('liff.copy.applying'));
    state.saving = true;
    let done = 0;
    let needRefresh = false;   // 1 日でも overlaps が返らなければ最後にまとめて取り直す
    for (let i = 0; i < plan.length; i++) {
      const p = plan[i];
      const result = await saveToServer(copyPayload(p.key, p.entry));
      if (result.ok && !applyDayOverlaps(p.key, result)) needRefresh = true;
      if (!result.ok) {
        state.saving = false;
        setCopyBusy(false);
        renderAll();
        alert(I18N.t('liff.copy.partialFail', { done: done }) + Auth.describeError(result.error));
        return;
      }
      state.requests[p.key] = p.entry;
      if (isDemoMode) {
        if (!state.demoWeek[p.key]) state.demoWeek[p.key] = {};
        state.demoWeek[p.key][state.me.name] = demoCellValue(p.entry);
      }
      done++;
    }
    state.saving = false;
    setCopyBusy(false);
    renderAll();
    // 保存のたびに重なりが返ってきていれば、取り直しは要らない
    if (needRefresh) refreshOverlaps();
    showBanner('ok', I18N.t('liff.copy.applied', { done: done }));
    setTimeout(hideBanner, 3200);
  });

  /* ---------------- 本週班表（確定シフト・表示専用） ----------------
   * 試算表のセルに色（灰＝排休／黄・緑＝確定）が付いたものだけが届く。
   * 色なしの希望は後端が返さないので、ここでは出しようがない。
   * 色は後端が読むたびに判定するので、店長が色を直せば次の読み込みで変わる。
   */

  function applyConfirmed(res) {
    state.confirmed = res && res.ok ? res : null;
    state.confirmedError = '';
    renderThisWeek();
  }

  async function loadConfirmed() {
    if (isDemoMode) {
      const data = {};
      state.thisDays.forEach(function (d, i) {
        const key = ymd(d);
        data[key] = {};
        Object.keys(DEMO_PATTERNS).forEach(function (name) {
          const raw = DEMO_PATTERNS[name][i % DEMO_PATTERNS[name].length];
          const v = parseServerValue(raw);
          if (!v) return;
          // text は raw（時刻そのまま）を渡す——real モードの confirmedWeekData_ も
          // 同じ時刻そのまま形式なので、relabelConfirmedTime が両モードとも
          // 同じように時刻へ変換できる（v.text だとバンド名になってしまい、
          // 時刻抽出できなくなる）。
          data[key][name] = v.off ? { status: 'off', text: '休' } : { status: 'confirmed', text: raw };
        });
      });
      state.confirmed = {
        ok: true,
        data: data,
        roster: DEMO_STAFF.map(function (p) { return { name: p.name, role: p.role }; }),
      };
      renderThisWeek();
      return;
    }
    const res = await Auth.get('getConfirmedWeek', { dates: state.thisDays.map(ymd).join(',') });
    if (res.ok) { applyConfirmed(res); return; }
    // 後端が未更新（貼り直し前）のときも、ここで静かに「読めない」と出すだけにする
    state.confirmed = null;
    state.confirmedError = Auth.describeError(res.error);
    renderThisWeek();
  }

  /** 7日ぶんの colleague matrix を1つの <table> に描く（本期・次期の両方で使う） */
  function fillWeekTable(table, days, data, roster, myName, todayKey) {
    table.innerHTML = '';
    const keys = days.map(ymd);
    const entryOf = function (name, key) { return (data[key] || {})[name] || null; };

    const head = document.createElement('tr');
    head.innerHTML = `<th class="name-col">${I18N.t('liff.table.staffHeader')}</th>` + days.map(function (d) {
      const w = d.getDay();
      const cls = [w === 6 ? 'sat' : (w === 0 ? 'sun' : ''), ymd(d) === todayKey ? 'today' : ''].join(' ').trim();
      return `<th class="${cls}">${fmtMD(d)}<br><span class="th-dow">${dow(w)}</span></th>`;
    }).join('');
    table.appendChild(head);

    // 自分を先頭に。確定したセルが 1 つもない同事は行ごと出さない
    const rows = (roster || []).filter(function (p) {
      return p.name === myName || keys.some(function (k) { return entryOf(p.name, k); });
    });
    rows.sort(function (a, b) { return (b.name === myName) - (a.name === myName); });

    rows.forEach(function (person) {
      const isMe = person.name === myName;
      const tr = document.createElement('tr');
      if (isMe) tr.className = 'me';
      let cells = `<td class="name-col">${esc(person.name)}${isMe ? `<span class="me-mark">${esc(I18N.t('liff.youMark'))}</span>` : ''}</td>`;
      keys.forEach(function (k) {
        const e = entryOf(person.name, k);
        const today_ = k === todayKey ? ' today' : '';
        if (!e) cells += `<td class="${today_.trim()}">　</td>`;
        else if (e.status === 'off') cells += `<td class="off-confirmed${today_}">${I18N.t('common.offShort')}</td>`;
        else cells += `<td class="confirmed${today_}">${esc(relabelConfirmedTime(e.text))}</td>`;
      });
      tr.innerHTML = cells;
      table.appendChild(tr);
    });
  }

  /**
   * Q29: 読み取り領域＝進行中ブロック（14日）。14列は1枚の表に入らないため
   * （Q26 の admin 7日×2タブと同じ理由）、週見出しを挟んで2枚の表に分ける。
   */
  function renderThisWeek() {
    const wrap = $('thisWeekWrap');
    const empty = $('thisWeekEmpty');

    function showMessage(text) {
      wrap.style.display = 'none';
      empty.style.display = 'block';
      empty.textContent = text;
    }

    if (!state.thisDays.length) { showMessage(I18N.t('common.loading')); return; }
    $('thisWeekRange').textContent = `${fmtMD(state.thisDays[0])}（${dow(1)}）〜 ${fmtMD(state.thisDays[13])}（${dow(0)}）`;

    if (!state.confirmed) {
      showMessage(state.confirmedError ? I18N.t('liff.cantLoadThisWeek') + state.confirmedError : I18N.t('common.loading'));
      return;
    }

    const data = state.confirmed.data || {};
    const keys = state.thisDays.map(ymd);
    const hasAny = keys.some(function (k) { return Object.keys(data[k] || {}).length > 0; });
    if (!hasAny) {
      showMessage(I18N.t('liff.thisWeekNotConfirmed'));
      return;
    }
    wrap.style.display = '';
    empty.style.display = 'none';

    const week1 = state.thisDays.slice(0, 7);
    const week2 = state.thisDays.slice(7, 14);
    $('thisWeekHead1').innerHTML = `${I18N.t('liff.week1')}<span class="wh-range">（${fmtMD(week1[0])}〜${fmtMD(week1[6])}）</span>`;
    $('thisWeekHead2').innerHTML = `${I18N.t('liff.week2')}<span class="wh-range">（${fmtMD(week2[0])}〜${fmtMD(week2[6])}）</span>`;

    const todayKey = ymd(today);
    const myName = state.me.name;
    const roster = state.confirmed.roster || [];
    fillWeekTable($('thisWeekTable1'), week1, data, roster, myName, todayKey);
    fillWeekTable($('thisWeekTable2'), week2, data, roster, myName, todayKey);
  }

  /* ---------------- 讀取本週資料 ---------------- */

  async function loadWeek() {
    if (isDemoMode) { loadWeekDemo(); return; }

    const res = await Auth.get('getWeek', { dates: state.days.map(ymd).join(',') });
    if (!res.ok) {
      showRetryBanner(I18N.t('liff.cantLoadWeek') + Auth.describeError(res.error), async function () {
        await loadWeek();
        renderAll();
      });
      return;
    }

    applyWeek(res);
  }

  /**
   * getWeek の応答を state に写す。
   * bootstrap で先に届いた同じ形のデータも、ここを通して同じように扱う。
   */
  function applyWeek(res) {
    state.overlaps = res.overlaps || {};
    state.all = res.all || {};
    state.roster = res.roster || [];
    state.weekErrors = res.errors || {};
    state.requests = {};
    Object.keys(res.mine || {}).forEach(function (date) {
      const parsed = parseServerValue(res.mine[date]);
      if (parsed) state.requests[date] = parsed;
    });

    const missing = Object.keys(state.weekErrors);
    if (missing.length) {
      showBanner('warn', I18N.t('liff.missingMonthSheets', { n: missing.length }));
    } else {
      hideBanner();
    }
  }

  /** 示範模式：用 DEMO_PATTERNS 在前端模擬後端的「同事全員班別」 */
  function loadWeekDemo() {
    state.demoWeek = {};
    state.days.forEach(function (d, i) {
      const key = ymd(d);
      state.demoWeek[key] = {};
      Object.keys(DEMO_PATTERNS).forEach(function (name) {
        state.demoWeek[key][name] = DEMO_PATTERNS[name][i % DEMO_PATTERNS[name].length];
      });
    });
    state.roster = DEMO_STAFF.filter(function (p) { return p.name !== state.me.name; })
      .map(function (p) { return { name: p.name, role: p.role }; });
    recomputeDemoOverlaps();
  }

  /** Q39: 「重なる」はバンドIDの集合積（Code.gs の dayOverlapData_ と同じ方針） */
  function recomputeDemoOverlaps() {
    state.overlaps = {};
    state.all = {};
    state.days.forEach(function (d) {
      const key = ymd(d);
      const mine = state.requests[key];
      const myBandIds = (mine && !mine.off) ? mine.bands.map(function (b) { return b.id; }).filter(Boolean) : null;

      const all = [];
      const matches = [];
      DEMO_STAFF.forEach(function (person) {
        if (person.name === state.me.name) return;
        const parsed = parseServerValue(state.demoWeek[key] && state.demoWeek[key][person.name]);
        all.push({ name: person.name, role: person.role, text: parsed ? parsed.text : '', bands: parsed ? parsed.bands : [] });
        if (!myBandIds || !parsed || parsed.off) return;
        if (sharesBand(myBandIds, parsed.bands)) {
          matches.push({ name: person.name, role: person.role, text: parsed.text, bands: parsed.bands });
        }
      });
      state.all[key] = all;
      if (matches.length) state.overlaps[key] = matches;
    });
  }

  /** 存檔後在背景重新整理，讓同事班別跟著更新 */
  /**
   * 保存の応答に相乗りしてきた「その日の同事全員の班別」を反映する。
   *
   * 日ごとに独立なので、変えた日だけ差し替えれば足りる。
   * これで保存のたびの getWeek（もう 1 往復＝1〜2 秒）が要らなくなる。
   * 応答に all が無い＝後端がまだ古いので、false を返して
   * 従来どおり refreshOverlaps() に任せる。
   */
  function applyDayOverlaps(key, result) {
    if (!result || !Object.prototype.hasOwnProperty.call(result, 'all')) return false;
    state.all[key] = result.all || [];
    if (result.overlaps && result.overlaps.length) state.overlaps[key] = result.overlaps;
    else delete state.overlaps[key];
    return true;
  }

  async function refreshOverlaps() {
    if (isDemoMode) { recomputeDemoOverlaps(); renderAll(); return; }
    const res = await Auth.get('getWeek', { dates: state.days.map(ymd).join(',') });
    if (!res.ok) return;
    state.overlaps = res.overlaps || {};
    state.all = res.all || {};
    state.roster = res.roster || [];
    renderAll();
  }

  /* ---------------- 工時試算 ---------------- */

  function weekSubtotal() {
    let minutes = 0, days = 0, offDays = 0;
    state.days.forEach(function (d) {
      const r = state.requests[ymd(d)];
      if (!r) return;
      if (r.off) { offDays++; return; }
      const mins = bandsMinutes(r.bands);
      if (mins > 0) { minutes += mins; days++; }
    });
    return { hours: Math.round((minutes / 60) * 10) / 10, days: days, offDays: offDays };
  }

  /* ----- 期間を選ぶプルダウン -----
   * 左（月）と右（週）で取り方が違う。
   * ・月 … 試算表を月ぶん読まないと出ないので、後端に集計してもらう
   * ・週 … 既存の getWeek が任意の日付リストを受けるので、それで
   *        自分の 7 日ぶんを取って前端で足す（後端の変更が要らない）
   * 下週だけは通信せず state.requests から計算する。編集した結果を
   * その場で反映したいので、保存済みの値を取り直す意味が無いため。
   */

  function fromYmd(s) {
    const p = String(s).split('-').map(Number);
    return new Date(p[0], p[1] - 1, p[2]);
  }

  /** 月曜の Date から、その週の 7 日ぶんを作る */
  function weekDaysFrom(monday) {
    const out = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      out.push(d);
    }
    return out;
  }

  /** getWeek の mine から時数を足す（weekSubtotal と同じ数え方） */
  function subtotalFromMine(mine, days) {
    let minutes = 0, dayCount = 0, offDays = 0;
    days.forEach(function (d) {
      const parsed = parseServerValue((mine || {})[ymd(d)]);
      if (!parsed) return;
      if (parsed.off) { offDays++; return; }
      const mins = bandsMinutes(parsed.bands);
      if (mins > 0) { minutes += mins; dayCount++; }
    });
    return { hours: Math.round((minutes / 60) * 10) / 10, days: dayCount, offDays: offDays };
  }

  /**
   * 下週（次期14日の集計）＋ 過去4週。key は 'next' かその週の月曜。
   * Q25: 今期（14日、01で常時表示）より前の週だけを7日単位で選ぶ——
   * 「本週」は今期の最初の7日と同じ日付範囲になり重複するため含めない。
   */
  function weekOptions() {
    const opts = [{ key: 'next', monday: state.days[0], label: I18N.t('liff.week.next') }];
    for (let i = 1; i <= 4; i++) {
      const mon = new Date(state.thisDays[0]);
      mon.setDate(state.thisDays[0].getDate() - i * 7);
      opts.push({ key: ymd(mon), monday: mon, label: i === 1 ? I18N.t('liff.week.last') : '' });
    }
    return opts;
  }

  /** 後端が availableMonths を返さない場合に使う、今月から遡る 6 か月 */
  function fallbackMonths() {
    const out = [];
    for (let i = 0; i <= 5; i++) {
      const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
      out.push(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`);
    }
    return out;
  }

  function monthLabel(key) {
    const parts = String(key).split('-').map(Number);
    return parts[0] === today.getFullYear() ? `${parts[1]} 月` : `${parts[0]}/${parts[1]}`;
  }

  function fillMonthSelect() {
    const sel = $('monthSelect');
    if (!sel) return;
    const fromServer = state.month && state.month.availableMonths;
    const list = (Array.isArray(fromServer) && fromServer.length)
      ? fromServer.slice() : fallbackMonths();
    const cur = state.monthChoice || list[0];
    if (list.indexOf(cur) === -1) list.push(cur);
    list.sort().reverse();   // 新しい月を上に
    sel.innerHTML = list.map(function (k) {
      return `<option value="${k}"${k === cur ? ' selected' : ''}>${monthLabel(k)}</option>`;
    }).join('');
  }

  function fillWeekSelect() {
    const sel = $('weekSelect');
    if (!sel) return;
    sel.innerHTML = weekOptions().map(function (o) {
      // 'next' は次期14日ぶんの集計（weekSubtotal が state.days 全体を見る）なので、
      // 範囲表示も7日ではなく14日で揃える（表示とhoursの不一致を防ぐ）。
      const range = (o.key === 'next')
        ? `${fmtMD(state.days[0])}–${fmtMD(state.days[13])}`
        : (function () { const days = weekDaysFrom(o.monday); return `${fmtMD(days[0])}–${fmtMD(days[6])}`; })();
      return `<option value="${o.key}"${o.key === state.weekChoice ? ' selected' : ''}>`
        + (o.label ? `${o.label} ${range}` : range) + '</option>';
    }).join('');
  }

  /** 示範模式用。月ごとに違う数字が出ればデモとしては足りる */
  function demoMonth(monthKey) {
    const cur = `${today.getFullYear()}-${pad(today.getMonth() + 1)}`;
    const key = monthKey || cur;
    const parts = key.split('-').map(Number);
    const isCur = key === cur;
    const minutes = isCur ? DEMO_MONTH_MINUTES : DEMO_MONTH_MINUTES + (parts[1] % 4) * 600 + 900;
    return {
      ok: true,
      month: key,
      hours: Math.round((minutes / 60) * 10) / 10,
      days: isCur ? DEMO_MONTH_DAYS : DEMO_MONTH_DAYS + (parts[1] % 3) + 2,
      offDays: 0,
      throughDay: isCur ? today.getDate() : new Date(parts[0], parts[1], 0).getDate(),
      availableMonths: fallbackMonths(),
    };
  }

  /**
   * 示範模式用の「本月時數排名」。DEMO_STAFF の全員を対象に、
   * DEMO_MONTH_MINUTES を基準に姓名ごとに決まった値を作る（毎回同じ結果）。
   * DEMO_ME は必ず DEMO_MONTH_MINUTES そのもの —— 04 のデモ数字と一致させるため。
   * 後端と同じく名簿に載っている全員が対象（除外は無い）。
   */
  function demoRanking() {
    const rows = DEMO_STAFF
      .map(function (s, i) {
        const minutes = (s.name === DEMO_ME.name)
          ? DEMO_MONTH_MINUTES
          : Math.max(0, DEMO_MONTH_MINUTES - i * 480 + (i % 3) * 90);
        return { name: s.name, role: s.role, minutes: minutes, days: Math.round(minutes / 240) };
      })
      .sort(function (a, b) { return b.minutes - a.minutes || (a.name < b.name ? -1 : 1); });

    let rank = 0, prevMinutes = null, totalMinutes = 0, myRank = null;
    const outRows = rows.map(function (r, i) {
      if (prevMinutes === null || r.minutes !== prevMinutes) { rank = i + 1; prevMinutes = r.minutes; }
      totalMinutes += r.minutes;
      const isMe = r.name === DEMO_ME.name;
      if (isMe) myRank = rank;
      return {
        name: r.name, role: r.role,
        hours: Math.round((r.minutes / 60) * 10) / 10,
        days: r.days, rank: rank, isMe: isMe,
      };
    });

    return {
      ok: true,
      month: `${today.getFullYear()}-${pad(today.getMonth() + 1)}`,
      isCurrentMonth: true,
      throughDay: today.getDate(),
      totalHours: Math.round((totalMinutes / 60) * 10) / 10,
      myRank: myRank,
      myExcludedReason: myRank === null ? 'staff_not_found_in_month_sheet' : null,
      staffCount: outRows.length,
      rows: outRows,
    };
  }

  async function loadMonthHours(monthKey) {
    if (isDemoMode) { applyMonth(demoMonth(monthKey), monthKey); return; }

    if (monthKey) $('monthHoursSub').textContent = I18N.t('common.loading');
    const res = await Auth.get('getMonthHours', monthKey ? { month: monthKey } : {});
    if (!res.ok) {
      $('monthHoursSub').textContent = Auth.describeError(res.error);
      return;
    }
    applyMonth(res, monthKey);
  }

  /**
   * getMonthHours の応答を state に写す（bootstrap ぶんも同じ形）。
   * asked と違う月が返ってきたら、後端がまだ month 引数を知らない版。
   * 貼り直す前でも壊れないよう、その旨だけ出して本月の数字を見せる。
   */
  function applyMonth(res, asked) {
    state.month = res;
    if (res.month) state.monthChoice = res.month;
    state.monthStale = (asked && res.month && res.month !== asked) ? asked : null;
    fillMonthSelect();
    renderHours();
  }

  async function loadRanking() {
    if (isDemoMode) { applyRanking(demoRanking()); return; }
    const noteEl = $('rankNote');
    if (noteEl) noteEl.textContent = I18N.t('common.loading');
    const res = await Auth.get('getMonthRanking', {});
    if (!res.ok) {
      if (noteEl) noteEl.textContent = Auth.describeError(res.error);
      return;
    }
    applyRanking(res);
  }

  function applyRanking(res) {
    state.ranking = res;
    renderRanking();
  }

  async function selectWeek(key) {
    state.weekChoice = key;
    if (key === 'next' || state.weekStats[key]) { renderHours(); return; }

    $('weekHours').textContent = '—';
    $('weekHoursSub').textContent = I18N.t('common.loading');
    const days = weekDaysFrom(fromYmd(key));

    if (isDemoMode) {
      const mine = {};
      days.forEach(function (d, i) { mine[ymd(d)] = DEMO_LAST_WEEK[i] || ''; });
      state.weekStats[key] = subtotalFromMine(mine, days);
      renderHours();
      return;
    }

    const res = await Auth.get('getWeek', { dates: days.map(ymd).join(',') });
    if (!res.ok) {
      // 選び直せば再試行できるので、ここでは出しっぱなしにしない
      if (state.weekChoice === key) $('weekHoursSub').textContent = Auth.describeError(res.error);
      return;
    }
    state.weekStats[key] = subtotalFromMine(res.mine, days);
    if (state.weekChoice === key) renderHours();
  }

  onChange('monthSelect', function (e) { loadMonthHours(e.target.value); });
  onChange('weekSelect', function (e) { selectWeek(e.target.value); });

  function renderHours() {
    // ---- 右：週 ----
    const wk = state.weekChoice === 'next'
      ? weekSubtotal()                    // 編集中の内容をそのまま映す
      : state.weekStats[state.weekChoice];
    if (!wk) {
      $('weekHours').textContent = '—';   // 取得中。sub は selectWeek が出している
    } else {
      $('weekHours').textContent = wk.hours;
      $('weekHoursSub').textContent = wk.days
        ? I18N.t('liff.hours.worked', { days: wk.days }) + (wk.offDays ? ` ・ ${I18N.t('liff.hours.off', { offDays: wk.offDays })}` : '')
        : (wk.offDays
            ? I18N.t('liff.hours.allOff', { offDays: wk.offDays })
            : (state.weekChoice === 'next' ? I18N.t('liff.s04.notSelected') : I18N.t('liff.hours.noShiftThisWeek')));
    }

    // ---- 左：月 ----
    const m = state.month;
    if (!m) return;

    $('monthHours').textContent = m.hours;
    if (state.monthStale) {
      $('monthHoursSub').textContent = I18N.t('liff.month.backendOld');
    } else if (m.note === 'month_sheet_not_found') {
      $('monthHoursSub').textContent = I18N.t('liff.month.sheetMissing');
    } else if (m.note === 'staff_not_found_in_month_sheet') {
      $('monthHoursSub').textContent = I18N.t('liff.month.nameNotFound');
    } else {
      $('monthHoursSub').textContent =
        I18N.t('liff.month.summary', { through: m.throughDay, days: m.days })
        + (m.offDays ? ` ・ ${I18N.t('liff.hours.off', { offDays: m.offDays })}` : '');
    }
  }

  /**
   * 本月時數排名（05）。姓名・職稱は試算表由来の文字なので必ず esc() を通す
   * （本週班表の経路で同じ事故が起きたのを塞いだのが直近のコミット e8d60c2。
   * 名簿の姓名も同じ経路なので、新規に組む HTML はここで同じく逃がす）。
   */
  function renderRanking() {
    const listEl = $('rankList');
    const subEl = $('rankSub');
    const noteEl = $('rankNote');
    if (!listEl || !subEl || !noteEl) return;
    const r = state.ranking;
    if (!r) return;

    if (r.note === 'month_sheet_not_found') {
      listEl.innerHTML = '';
      subEl.textContent = '';
      noteEl.textContent = I18N.t('liff.month.sheetMissing');
      return;
    }

    const parts = String(r.month || '').split('-').map(Number);
    subEl.textContent = (parts.length === 2 && parts[1])
      ? I18N.t('liff.rank.sub', { month: parts[1], through: r.throughDay }) : '';

    const maxHours = r.rows.reduce(function (m, row) { return Math.max(m, row.hours); }, 0) || 1;
    listEl.innerHTML = r.rows.map(function (row) {
      const pct = Math.max(2, Math.round((row.hours / maxHours) * 100));
      return `<div class="rank-row${row.isMe ? ' me' : ''}">`
        + `<span class="rank-no">${row.rank}</span>`
        + `<span class="rank-name">${esc(row.name)}`
        + (row.role ? ` <span class="role-chip role ${mapRoleCls(row.role)}">${esc(row.role)}</span>` : '')
        + `</span>`
        + `<span class="rank-bar-wrap"><span class="rank-bar" style="width:${pct}%"></span></span>`
        + `<span class="rank-hours">${row.hours}</span>`
        + `</div>`;
    }).join('');

    if (r.myRank == null) {
      noteEl.textContent = I18N.t('liff.month.nameNotFound');
    } else {
      noteEl.textContent = I18N.t('liff.rank.result', { staffCount: r.staffCount, myRank: r.myRank, totalHours: r.totalHours });
    }
  }

  /* ============================================================
   * 薪資模擬（06〜09・設定）
   * 個人の自己申告時薪・目標による見積りであり、正式な給與ではない。
   * 計算そのものは pay-sim.js（window.PaySim）に寄せてあり、ここは
   * DOM の読み書きだけを行う。
   * ========================================================== */

  function fillPaySimMonthSelect() {
    const sel = $('paySimMonth');
    if (!sel) return;
    const sim = state.paySim;
    const fromServer = sim && sim.availableMonths;
    const list = (Array.isArray(fromServer) && fromServer.length)
      ? fromServer.slice() : fallbackMonths();
    const cur = state.paySimMonth || list[0];
    if (list.indexOf(cur) === -1) list.push(cur);
    list.sort().reverse();
    sel.innerHTML = list.map(function (k) {
      return `<option value="${k}"${k === cur ? ' selected' : ''}>${monthLabel(k)}</option>`;
    }).join('');
  }

  /**
   * 示範模式用。DEMO_PAY_SIM（固定の時給・目標・確定実績）を呼ばれた月に
   * 合わせて組み立てるだけで、乱数は使わない（毎回同じ結果）。
   */
  function demoPaySim(monthKey) {
    const cur = `${today.getFullYear()}-${pad(today.getMonth() + 1)}`;
    const key = monthKey || cur;
    const isCur = key === cur;
    const parts = key.split('-').map(Number);
    const throughDay = isCur ? today.getDate() : new Date(parts[0], parts[1], 0).getDate();
    const entries = DEMO_PAY_SIM.entries.map(function (e) {
      return { date: key + '-' + pad(e.day), day: e.day, bands: e.bands, minutes: e.minutes };
    });
    const minutes = entries.reduce(function (s, e) { return s + e.minutes; }, 0);
    return {
      ok: true, eligible: true, month: key, isCurrentMonth: isCur, throughDay: throughDay,
      availableMonths: fallbackMonths(),
      hourlyWage: DEMO_PAY_SIM.hourlyWage, monthlyGoal: DEMO_PAY_SIM.monthlyGoal,
      goalInherited: false, goalFromMonth: undefined,
      entries: entries, minutes: minutes,
      hours: Math.round((minutes / 60) * 10) / 10,
      days: entries.length,
    };
  }

  async function loadPaySim(monthKey) {
    if (isDemoMode) { applyPaySim(demoPaySim(monthKey)); return; }
    const res = await Auth.get('getPaySim', monthKey ? { month: monthKey } : {});
    if (!res.ok) return;
    applyPaySim(res);
  }

  function applyPaySim(res) {
    state.paySim = res;
    if (res.month) state.paySimMonth = res.month;
    updatePayTabVisibility();
    renderPaySim();
  }

  /**
   * entries の start/end は後端の parseShiftCell_ が返した時刻文字列のみ
   * （確定色かつ時刻2つが読めた列しか confirmedMonthEntries_ は返さない）。
   * 排休や未確定セルの原文はここに来ないので esc() は不要。
   */
  function renderPaySim() {
    const ringEl = $('paySimRing');
    if (!ringEl) return;   // 薪資模擬タブを持たないページ
    const sim = state.paySim;
    if (!sim || !sim.eligible) return;

    fillPaySimMonthSelect();

    const wage = sim.hourlyWage;
    const goal = sim.monthlyGoal;
    const income = PaySim.estIncome(sim.minutes, wage);
    const pct = PaySim.progressPct(income, goal);
    const remainAmt = PaySim.remainingAmount(income, goal);
    const remainHrs = PaySim.remainingHours(remainAmt, wage);

    // ---- 06 ヒーロー（円形プログレス） ----
    const CIRC = 2 * Math.PI * 52;
    ringEl.style.strokeDasharray = CIRC.toFixed(1);
    ringEl.style.strokeDashoffset = (CIRC * (1 - pct / 100)).toFixed(1);
    $('paySimPct').textContent = pct + '%';
    $('paySimIncome').textContent = income;
    $('paySimSub').textContent = sim.note === 'month_sheet_not_found'
      ? I18N.t('liff.month.sheetMissing')
      : (sim.note === 'staff_not_found_in_month_sheet'
          ? I18N.t('liff.month.nameNotFound')
          : I18N.t('liff.paySim.sub', { through: sim.throughDay, days: sim.days }));

    // ---- 統計チップ ----
    const chipsEl = $('paySimChips');
    if (chipsEl) {
      const hoursUnit = I18N.t('common.hoursUnit');
      const daysUnit = I18N.t('common.daysUnit');
      const currencyUnit = I18N.t('common.currencyUnit');
      chipsEl.innerHTML = [
        { label: I18N.t('liff.chip.totalHours'), value: `${sim.hours} ${hoursUnit}` },
        { label: I18N.t('liff.chip.workDays'), value: `${sim.days} ${daysUnit}` },
        { label: I18N.t('liff.chip.myWage'), value: wage != null ? `${wage} ${currencyUnit}` : I18N.t('common.notSet') },
        { label: I18N.t('liff.chip.remainHours'), value: `${remainHrs} ${hoursUnit}` },
      ].map(function (c) {
        return `<div class="chip"><span class="chip-label">${c.label}</span><span class="chip-value">${c.value}</span></div>`;
      }).join('');
    }

    // ---- 07 每月收入目標 ----
    $('paySimGoalAmount').textContent = goal != null ? goal : I18N.t('common.notSet');
    $('paySimGoalSub').textContent = sim.goalInherited
      ? I18N.t('liff.s07.goalInherited', { month: sim.goalFromMonth || I18N.t('liff.s07.goalFallbackMonth') })
      : '';
    $('paySimRemainAmount').textContent = remainAmt;
    $('paySimRemainSub').textContent = (goal > 0 && pct >= 100) ? I18N.t('liff.s07.goalAchieved') : '';
    const barEl = $('paySimGoalBar');
    if (barEl) barEl.style.width = (pct > 0 ? Math.max(2, pct) : 0) + '%';
    $('paySimGoalNote').textContent = (goal > 0)
      ? I18N.t('liff.s07.goalProgress', { pct: pct, rem: Math.max(0, 100 - pct) })
      : I18N.t('liff.s07.goalNotSet');

    // ---- 設定欄の初期値（打字中・保存直後は上書きしない） ----
    const wageInput = $('paySimWageInput');
    const goalInput = $('paySimGoalInput');
    if (wageInput && document.activeElement !== wageInput && !wageInput.value) {
      wageInput.value = wage != null ? wage : '';
    }
    if (goalInput && document.activeElement !== goalInput && !goalInput.value) {
      goalInput.value = goal != null ? goal : '';
    }

    // ---- 08 還需要上幾次班？ ----
    const types = PaySim.namedBandTypes(sim.entries);
    const needGrid = $('paySimNeedGrid');
    const needEmpty = $('paySimNeedEmpty');
    if (needGrid && needEmpty) {
      if (!(wage > 0)) {
        needGrid.innerHTML = '';
        needEmpty.style.display = 'block';
        needEmpty.textContent = I18N.t('liff.s08.needWage');
      } else if (remainAmt <= 0) {
        needGrid.innerHTML = '';
        needEmpty.style.display = 'block';
        needEmpty.textContent = I18N.t('liff.s08.goalDone');
      } else if (!types.length) {
        needGrid.innerHTML = '';
        needEmpty.style.display = 'block';
        needEmpty.textContent = I18N.t('liff.s08.noConfirmed');
      } else {
        needEmpty.style.display = 'none';
        needGrid.innerHTML = types.map(function (t) {
          const perShift = PaySim.estIncome(t.minutes, wage);
          const need = PaySim.shiftsNeeded(remainAmt, perShift);
          const timeLabel = t.bands.map(function (b) { return b.start + '–' + b.end; }).join('、');
          return `<div class="need-tile">`
            + `<span class="need-name">${esc(t.name)}</span>`
            + `<span class="need-time">${timeLabel}</span>`
            + `<span class="need-count"><b>${need}</b> ${I18N.t('liff.timesUnit')}</span>`
            + `<span class="need-income">${esc(I18N.t('liff.s08.perShiftIncome', { x: perShift }))}</span>`
            + `</div>`;
        }).join('');
      }
    }

    // ---- 09 本月出勤明細 ----
    const tableEl = $('paySimTable');
    const tableEmptyEl = $('paySimTableEmpty');
    if (tableEl && tableEmptyEl) {
      if (!sim.entries.length) {
        tableEl.innerHTML = '';
        tableEmptyEl.style.display = 'block';
      } else {
        tableEmptyEl.style.display = 'none';
        // namedBandTypes と同じキー（band の組み合わせ）で突き合わせる
        const bandComboKey = function (bands) {
          return (bands || []).map(function (b) { return (b.id && BAND_LABEL[b.id]) || (b.start + '-' + b.end); }).join('+');
        };
        const nameByKey = {};
        types.forEach(function (t) { nameByKey[bandComboKey(t.bands)] = t.name; });
        const rowsHtml = sim.entries.map(function (e) {
          const name = esc(nameByKey[bandComboKey(e.bands)] || '—');
          const hrs = Math.round((e.minutes / 60) * 10) / 10;
          const inc = PaySim.estIncome(e.minutes, wage);
          return `<tr><td>${e.day}</td><td>${name}</td><td>${hrs}</td><td>${inc}</td></tr>`;
        }).join('');
        tableEl.innerHTML =
          `<tr><th>${I18N.t('liff.table.date')}</th><th>${I18N.t('liff.table.band')}</th><th>${I18N.t('liff.table.hours')}</th><th>${I18N.t('liff.table.estIncome')}</th></tr>`
          + rowsHtml
          + `<tr class="pay-total"><td colspan="2">${I18N.t('liff.table.total')}</td><td>${sim.hours}</td><td>${income}</td></tr>`;
      }
    }
  }

  onChange('paySimMonth', function (e) { loadPaySim(e.target.value); });

  const paySimSaveBtn = $('paySimSaveBtn');
  if (paySimSaveBtn) {
    paySimSaveBtn.onclick = async function () {
      const wageInput = $('paySimWageInput');
      const goalInput = $('paySimGoalInput');
      const msgEl = $('paySimSaveMsg');
      const wageVal = wageInput ? wageInput.value.trim() : '';
      const goalVal = goalInput ? goalInput.value.trim() : '';

      paySimSaveBtn.disabled = true;
      if (msgEl) { msgEl.textContent = I18N.t('common.saving'); msgEl.className = 'remind-msg'; }

      if (isDemoMode) {
        if (wageVal) DEMO_PAY_SIM.hourlyWage = Math.max(0, Math.min(10000, Math.round(Number(wageVal)) || 0));
        if (goalVal) DEMO_PAY_SIM.monthlyGoal = Math.max(0, Math.min(10000000, Math.round(Number(goalVal)) || 0));
        applyPaySim(demoPaySim(state.paySimMonth));
        paySimSaveBtn.disabled = false;
        if (msgEl) { msgEl.textContent = I18N.t('liff.savedDemo'); msgEl.className = 'remind-msg ok'; }
        return;
      }

      const body = { action: 'setPaySim' };
      if (wageVal) body.hourlyWage = wageVal;
      if (goalVal) body.monthlyGoal = goalVal;
      if (state.paySimMonth) body.month = state.paySimMonth;

      const res = await Auth.post(body);
      paySimSaveBtn.disabled = false;
      if (!res.ok) {
        if (msgEl) { msgEl.textContent = Auth.describeError(res.error); msgEl.className = 'remind-msg error'; }
        return;
      }
      applyPaySim(res);
      if (msgEl) { msgEl.textContent = I18N.t('common.saved'); msgEl.className = 'remind-msg ok'; }
    };
  }

  /* ---------------- 7-day strip ---------------- */

  /**
   * Q28: 14日を2週ぶん、週ごとに横並びの日付カードで表示する（タブにしない。
   * 両週とも常に見えるので第2週を開き忘れる事故は防げる。ユーザー指示により
   * 縦リストから既存店の日付カード風レイアウトに変更）。タップで下の
   * バンドトグルシートを開く。
   */
  /** 1週ぶん（7枚）の日付カードを .day-strip に描く */
  function renderDayStripWeek(container, days) {
    container.innerHTML = '';
    let prevMonth = null;
    days.forEach(function (d) {
      const key = ymd(d);
      const w = d.getDay();
      const r = state.requests[key];
      const hasEntry = !!r;
      // ユーザー指示：バンド名（ランチ・早番）ではなく時刻で表示する
      const markText = r ? (r.off ? '休み' : bandsTimeLabel(r.bands)) : '';

      const month = d.getMonth() + 1;
      const monthText = (prevMonth !== null && month !== prevMonth) ? `${month}月` : '';
      prevMonth = month;

      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'day-card'
        + (hasEntry ? (r.off ? ' has-off' : ' has-shift') : '')
        + (state.weekErrors[key] ? ' unavailable' : '');
      card.innerHTML =
        `<span class="dow">${dow(w)}</span><span class="mnum">${monthText}</span>`
        + `<span class="dnum">${d.getDate()}</span><span class="mark">${esc(markText)}</span>`;
      card.onclick = function () {
        if (state.weekErrors[key]) {
          alert(I18N.t('liff.sheetNotReady'));
          return;
        }
        openSheet(d);
      };
      container.appendChild(card);
    });
  }
  function renderDayList() {
    const week1 = state.days.slice(0, 7);
    const week2 = state.days.slice(7, 14);
    $('dayListHead1').innerHTML = `${I18N.t('liff.week1')}<span class="wh-range">（${fmtMD(week1[0])}〜${fmtMD(week1[6])}）</span>`;
    $('dayListHead2').innerHTML = `${I18N.t('liff.week2')}<span class="wh-range">（${fmtMD(week2[0])}〜${fmtMD(week2[6])}）</span>`;
    renderDayStripWeek($('dayStrip1'), week1);
    renderDayStripWeek($('dayStrip2'), week2);
  }

  /* ---------------- bottom sheet：バンドトグル（Q19/Q20/Q49） ---------------- */

  const overlay = $('overlay');
  const sheet = $('sheet');
  const sheetDate = $('sheetDate');
  const bandGrid = $('bandGrid');
  const bandWarnNote = $('bandWarnNote');
  const clearBtn = $('clearBtn');
  const okBtn = $('okBtn');

  /** 確認設定が押せるのは「休み」か、バンドを1つ以上選んだときだけ */
  function updateOkEnabled() {
    const sel = state.sheetSelection;
    okBtn.disabled = !sel.off && sel.bandIds.length === 0;
  }
  /** Q20/Q49: 3バンド全選択（18時間）は拒否しないが、フロントで警告だけ出す */
  function updateBandWarn() {
    const sel = state.sheetSelection;
    bandWarnNote.hidden = !(!sel.off && sel.bandIds.length === BAND_IDS.length);
  }
  function renderBandGrid() {
    const bands = shiftBandsForDisplay();
    const sel = state.sheetSelection;
    bandGrid.innerHTML = BAND_IDS.map(function (id) {
      const on = !sel.off && sel.bandIds.indexOf(id) !== -1;
      const t = bands[id] || DEFAULT_SHIFT_BANDS[id];
      return `<button type="button" class="band-btn${on ? ' is-on' : ''}" aria-pressed="${on}" data-band="${id}">`
        + `<span class="b-name">${BAND_LABEL[id]}</span><span class="b-time">${t[0]}–${t[1]}</span></button>`;
    }).join('')
      + `<button type="button" class="band-btn band-off${sel.off ? ' is-on' : ''}" aria-pressed="${sel.off}" data-band="off">`
      + `<span class="b-name">休み</span></button>`;
    updateBandWarn();
    updateOkEnabled();
  }
  bandGrid.onclick = function (ev) {
    const btn = ev.target.closest('.band-btn');
    if (!btn) return;
    const id = btn.dataset.band;
    const sel = state.sheetSelection;
    if (id === 'off') {
      sel.off = true; sel.bandIds = [];
    } else {
      sel.off = false;
      const i = sel.bandIds.indexOf(id);
      if (i === -1) sel.bandIds.push(id); else sel.bandIds.splice(i, 1);
    }
    renderBandGrid();
  };

  function openSheet(d) {
    state.openDate = d;
    sheetDate.textContent = `${d.getMonth() + 1}月${d.getDate()}日（${dow(d.getDay())}）`;

    const existing = state.requests[ymd(d)];
    if (existing && existing.off) {
      state.sheetSelection = { bandIds: [], off: true };
    } else if (existing && !existing.off) {
      state.sheetSelection = { bandIds: existing.bands.map(function (b) { return b.id; }).filter(Boolean), off: false };
    } else {
      state.sheetSelection = { bandIds: [], off: false };
    }
    renderBandGrid();

    overlay.classList.add('show');
    sheet.classList.add('show');
  }
  function closeSheet() { overlay.classList.remove('show'); sheet.classList.remove('show'); }
  overlay.onclick = closeSheet;

  /** 送出排班：只帶日期與 bands/off，姓名由後端用 ID Token 反查 */
  async function saveToServer(payload) {
    if (isDemoMode) return { ok: true };
    return Auth.post(Object.assign({ action: 'submitShift' }, payload));
  }

  function setSheetBusy(busy, label) {
    state.saving = busy;
    okBtn.disabled = busy; clearBtn.disabled = busy;
    okBtn.textContent = busy ? (label || I18N.t('common.saving')) : I18N.t('liff.sheet.confirmBtn');
  }

  /** デモモードの自分のセルを、本物の試算表と同じ改行区切り表記で作る（Q30） */
  function demoCellValue(entry) {
    if (entry.off) return '休み';
    return entry.bands.map(function (b) { return b.start + '\n' + b.end; }).join('\n');
  }

  clearBtn.onclick = async function () {
    if (state.saving) return;
    const key = ymd(state.openDate);
    setSheetBusy(true, I18N.t('liff.sheet.deleting'));
    const result = await saveToServer({ date: key, clear: true });
    setSheetBusy(false);
    if (!result.ok) { alert(I18N.t('liff.sheet.deleteFailed') + Auth.describeError(result.error)); return; }

    delete state.requests[key];
    if (isDemoMode && state.demoWeek[key]) state.demoWeek[key][state.me.name] = '';
    closeSheet();
    if (applyDayOverlaps(key, result)) renderAll();
    else { renderAll(); refreshOverlaps(); }
  };

  okBtn.onclick = async function () {
    if (state.saving) return;
    const key = ymd(state.openDate);
    const sel = state.sheetSelection;
    if (!sel.off && !sel.bandIds.length) return;   // okBtn は disabled の筈だが念のため

    let payload, entry;
    if (sel.off) {
      payload = { date: key, off: true };
      entry = { off: true, bands: [], text: '休み' };
    } else {
      const bands = shiftBandsForDisplay();
      // Q30: 書き込みは厳格。選んだ順ではなく declared 順（lunch→early→late）で並べる
      const bandObjs = BAND_IDS.filter(function (id) { return sel.bandIds.indexOf(id) !== -1; })
        .map(function (id) { const t = bands[id] || DEFAULT_SHIFT_BANDS[id]; return { id: id, start: t[0], end: t[1] }; });
      payload = { date: key, bands: bandObjs.map(function (b) { return b.id; }) };
      entry = { off: false, bands: bandObjs, text: bandObjs.map(function (b) { return BAND_LABEL[b.id]; }).join('・') };
    }

    setSheetBusy(true);
    const result = await saveToServer(payload);
    setSheetBusy(false);
    if (!result.ok) { alert(I18N.t('liff.sheet.saveFailed') + Auth.describeError(result.error)); return; }

    state.requests[key] = entry;
    if (isDemoMode) {
      if (!state.demoWeek[key]) state.demoWeek[key] = {};
      state.demoWeek[key][state.me.name] = demoCellValue(entry);
    }
    closeSheet();
    if (applyDayOverlaps(key, result)) renderAll();
    else { renderAll(); refreshOverlaps(); }
  };

  /* ---------------- 預覽矩陣（自己 + 全體同事） ---------------- */

  /** 7日ぶんの colleague matrix（自己 + 全體同事）を1つの <table> に描く */
  function fillMatrixWeekTable(table, days) {
    table.innerHTML = '';
    const colleagues = state.roster;

    const thead = document.createElement('tr');
    thead.innerHTML = `<th class="name-col">${I18N.t('liff.table.staffHeader')}</th>` +
      days.map(function (d) {
        const w = d.getDay();
        const cls = w === 6 ? 'sat' : (w === 0 ? 'sun' : '');
        return `<th class="${cls}">${fmtMD(d)}<br><span class="th-dow">${dow(w)}</span></th>`;
      }).join('');
    table.appendChild(thead);

    colleagues.forEach(function (person) {
      const tr = document.createElement('tr');
      let cells = `<td class="name-col">${esc(person.name)}</td>`;
      days.forEach(function (d) {
        const key = ymd(d);
        const entry = (state.all[key] || []).find(function (m) { return m.name === person.name; });
        const isOverlap = (state.overlaps[key] || []).some(function (m) { return m.name === person.name; });
        if (!entry || !entry.text) { cells += `<td>　</td>`; }
        else cells += `<td class="${isOverlap ? 'overlap' : ''}">${esc(entry.bands && entry.bands.length ? bandsTimeLabel(entry.bands) : entry.text)}</td>`;
      });
      tr.innerHTML = cells;
      table.appendChild(tr);
    });

    const tr = document.createElement('tr');
    tr.className = 'me';
    let cells = `<td class="name-col">${esc(state.me.name)}<span class="me-mark">${esc(I18N.t('liff.youMark'))}</span></td>`;
    days.forEach(function (d) {
      const key = ymd(d);
      const r = state.requests[key];
      const isOverlap = !!state.overlaps[key];
      if (!r) { cells += `<td>　</td>`; }
      else if (r.off) { cells += `<td class="off new">${I18N.t('common.offShort')}</td>`; }
      else { cells += `<td class="new${isOverlap ? ' overlap' : ''}">${esc(bandsTimeLabel(r.bands))}</td>`; }
    });
    tr.innerHTML = cells;
    table.appendChild(tr);
  }

  /** 14列は1枚の表に入らないため（Q26 の admin 7日×2タブと同じ理由）、週見出しを挟んで2枚に分ける */
  function renderMatrix() {
    const week1 = state.days.slice(0, 7);
    const week2 = state.days.slice(7, 14);
    $('matrixHead1').innerHTML = `${I18N.t('liff.week1')}<span class="wh-range">（${fmtMD(week1[0])}〜${fmtMD(week1[6])}）</span>`;
    $('matrixHead2').innerHTML = `${I18N.t('liff.week2')}<span class="wh-range">（${fmtMD(week2[0])}〜${fmtMD(week2[6])}）</span>`;
    fillMatrixWeekTable($('matrixTable1'), week1);
    fillMatrixWeekTable($('matrixTable2'), week2);

    renderOverlapSummary();
  }

  /**
   * Q39: 重複提示はバンドごとに分けて列挙する（「ランチ：A, B／早番：C, D」）。
   * 重なりがある日ごとに見出しを立て、その日に自分が選んだバンドのうち
   * 実際に重なりがあるものだけを .ov-band-group として並べる。
   */
  function renderOverlapSummary() {
    const box = $('overlapSummary');

    const hasAnyShift = state.days.some(function (d) {
      const r = state.requests[ymd(d)];
      return r && !r.off;
    });
    if (!hasAnyShift) { box.innerHTML = ''; return; }

    // 自分がその日に入っていなければ「重なる」も何もない。
    // 消した直後は重疊データだけ残ることがあるので、両方揃った日だけ出す
    // （requests を見ずに書くと、その日を削除した瞬間に落ちる）。
    const withOverlap = state.days.filter(function (d) {
      const k = ymd(d);
      const r = state.requests[k];
      return state.overlaps[k] && r && !r.off;
    });

    let html = `<p class="ov-title"><span class="i i-users" aria-hidden="true"></span>${esc(I18N.t('liff.overlap.title'))}</p>`;
    if (!withOverlap.length) {
      html += `<p class="ov-empty">${esc(I18N.t('liff.overlap.empty'))}</p>`;
    } else {
      const bands = shiftBandsForDisplay();
      withOverlap.forEach(function (d) {
        const key = ymd(d);
        const r = state.requests[key];
        const w = dow(d.getDay());
        const myBandIds = r.bands.map(function (b) { return b.id; }).filter(Boolean);

        html += `<div class="ov-date-block"><p class="ov-date-title">${esc(I18N.t('liff.overlap.dateTitle', { date: fmtMD(d), dow: w }))}</p>`;
        myBandIds.forEach(function (bandId) {
          const names = (state.overlaps[key] || [])
            .filter(function (m) { return (m.bands || []).some(function (b) { return b.id === bandId; }); })
            .map(function (m) { return `<b>${esc(m.name)}</b>`; });
          if (!names.length) return;
          const t = bands[bandId] || DEFAULT_SHIFT_BANDS[bandId];
          html += `<div class="ov-band-group"><p class="ov-band-label">${BAND_LABEL[bandId]} ${t[0]}–${t[1]}</p>`
            + `<div class="ov-row"><span class="ov-names">${names.join('・')}</span></div></div>`;
        });
        html += `</div>`;
      });
    }
    box.innerHTML = html;
  }

  /* ---------------- submit bar ---------------- */

  const pickedCountRow = $('pickedCountRow');
  const submitBtn = $('submitBtn');

  function updateBar() {
    const n = Object.keys(state.requests).length;
    if (pickedCountRow) {
      pickedCountRow.innerHTML = I18N.t('liff.submitBar.count', { name: esc(state.me ? state.me.name : '—'), n: n });
    }
    submitBtn.disabled = n === 0;
  }

  function renderAll() {
    renderDayList();
    renderMatrix();
    renderHours();
    renderRanking();
    renderPaySim();
    updateBar();
  }

  const stampToast = $('stampToast');
  submitBtn.onclick = async function () {
    if (submitBtn.disabled) return;
    // 每個日期在按下「確認設定」時就已即時寫入試算表；
    // 這裡重新讀取一次確認雲端已同步，並顯示完成戳章。
    submitBtn.disabled = true;
    await loadWeek();
    renderAll();
    loadMonthHours();
    stampToast.classList.add('show');
    setTimeout(function () { stampToast.classList.remove('show'); }, 1300);

    // 店長への通知。1 日ずつの書き込みでは送らず、ここでまとめて 1 通にする。
    // 変更が無ければ後端側で送らないので、二度押ししても重複しない。
    // 通知はおまけなので、失敗しても従業員には何も見せない。
    if (!isDemoMode) {
      Auth.post({
        action: 'notifySubmit',
        dates: state.days.map(ymd).join(','),
      }).catch(function () { /* 班表は既に保存済み。通知の失敗は伝えない */ });
    }
  };

  /* ---------------- init ---------------- */
  await boot();
})();
