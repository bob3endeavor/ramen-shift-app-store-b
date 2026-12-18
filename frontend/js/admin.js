/**
 * Ming Ramen Bar - 管理員頁邏輯（admin.html）
 * 依賴載入順序：i18n.js -> config.js -> demo-data.js -> auth.js -> admin.js
 *
 * 管理員資格完全由後端判斷（Email 是否在 Script Properties 的
 * ADMIN_EMAILS 內），前端只是把畫面藏起來，不構成安全邊界。
 */
(async function () {
  const DOW_ZH = ['日', '一', '二', '三', '四', '五', '六'];
  const DOW_JA = ['日', '月', '火', '水', '木', '金', '土'];
  /** 曜日の1文字表記。Q22: 画面UIは言語切替の対象（試算表・LINE通知文は対象外） */
  function dow(w) { return (I18N.getLang() === 'zh' ? DOW_ZH : DOW_JA)[w]; }

  const state = {
    email: null,
    blockOffset: 1,  // 0=今期, 1=次期, -1=前期（Q26。預設看次期，也就是員工正在填的那個ブロック）
    weekTab: 0,      // 0=第1週 / 1=第2週（14日のうちどちらの7日を表に出すか。Q26）
    days: [],        // 14 Date objects（blockOffset が指すブロックぶん）
    roster: [],      // [{name, role, email}]
    data: {},        // { "YYYY-MM-DD": { name: rawCellText } }
    loading: false,
    signingIn: false,  // 登入流程進行中（避免重複觸發）
    sheetUrl: '',      // 試算表への直リンク（管理員限定で後端から届く）
  };

  /* ---------------- helpers ---------------- */

  const $ = function (id) { return document.getElementById(id); };

  /**
   * 班表の入口は LINE（LIFF）に移したので、員工向けのリンクは
   * index.html ではなく LIFF に送る。店長が自分の班を出すときも同じ。
   */
  const LIFF_URL = (typeof isLiffConfigured !== 'undefined' && isLiffConfigured)
    ? 'https://liff.line.me/' + CONFIG.LIFF_ID
    : '';

  function setLiffLink(id) {
    const el = $(id);
    if (!el) return;
    if (!LIFF_URL) { el.style.display = 'none'; return; }
    el.href = LIFF_URL;
  }

  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function ymd(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
  function fmtMD(d) { return `${d.getMonth() + 1}/${d.getDate()}`; }
  function toMin(s) { const [h, m] = s.split(':').map(Number); return h * 60 + m; }

  /**
   * セルの生値 → {off, bands:[{id,start,end}], text}（Code.gs の
   * parseShiftCell_ と同じ形。Q19: 固定3バンド。app.js の同名関数と対応）。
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
  /** バンド配列の合計分数（Code.gs の shiftMinutes_ と同じ） */
  function bandsMinutes(bands) {
    return (bands || []).reduce(function (sum, b) {
      const mins = toMin(b.end) - toMin(b.start);
      return sum + (mins > 0 ? mins : 0);
    }, 0);
  }

  /**
   * Q18/Q23/Q27: 14日固定ブロック。admin.js は bootstrap（Code.gs の
   * handleBootstrap_ が配る block）を持たないので、BLOCK_ANCHOR をここに
   * 複製する（Phase 3 ledger の forward-note「prevを足すか判断する」を
   * この時点で判断：admin.js 側に複製することにした）。値は Code.gs の
   * BLOCK_ANCHOR と必ず揃えること。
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
  function todayBlockIndex() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return Math.floor(daysBetweenISO(BLOCK_ANCHOR, ymd(today)) / BLOCK_LENGTH_DAYS);
  }
  /** blockOffset（0=今期/1=次期/-1=前期…）ぶんの14日 Date 配列 */
  function buildBlockDays(blockOffset) {
    const index = todayBlockIndex() + blockOffset;
    const anchor = parseISO(BLOCK_ANCHOR);
    const days = [];
    for (let i = 0; i < BLOCK_LENGTH_DAYS; i++) {
      days.push(new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + index * BLOCK_LENGTH_DAYS + i));
    }
    return days;
  }

  const syncBanner = $('syncBanner');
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
    syncBanner.onclick = function () {
      hideBanner();
      state.loading = false;
      retryFn();
    };
  }

  const authGate = $('authGate');
  const denyGate = $('denyGate');
  const adminMain = $('adminMain');
  function showOnly(el) {
    [authGate, denyGate, adminMain].forEach(function (node) {
      node.style.display = node === el ? 'block' : 'none';
    });
  }

  /* ============================================================
   * 登入
   * ========================================================== */

  async function boot() {
    if (isDemoMode) {
      $('demoBadge').style.display = 'inline-block';
      showBanner('warn', I18N.t('adm.demoWarnBanner'));
      state.email = DEMO_ADMIN.email;
      await enterAdmin();
      return;
    }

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
   * 登入處理中就把登入按鈕換成「處理中」。
   * Apps Script 第一次被叫醒要好幾秒，按鈕留著的話會被按第二次。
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

    setAuthBusy(true, I18N.t('adm.signInSuccessChecking'));
    showBanner('ok', I18N.t('adm.signInSuccessLoading'));
    try {
      const who = await Auth.whoami();
      setAuthBusy(false);
      if (!who.ok) {
        hideBanner();
        showOnly(authGate);
        $('authError').textContent = Auth.describeError(who.error);
        return;
      }
      // isAdmin は後端を更新してから返るフィールド。
      // 後端が古いままでも管理員が締め出されないよう role でも判定する。
      const isAdmin = !!(who.isAdmin || who.role === 'admin');
      if (!isAdmin) {
        hideBanner();
        $('denyEmail').textContent = who.email;
        setLiffLink('denyLiffBtn');
        $('denyLiffBtn').style.display = LIFF_URL ? 'block' : 'none';
        showOnly(denyGate);
        return;
      }

      state.email = who.email;
      // 員工でもある管理員（店長）には、員工畫面へ戻る導線を出す
      if (who.role === 'employee' && LIFF_URL) {
        setLiffLink('toStaffLink');
        $('toStaffLink').style.display = 'inline';
      }
      await enterAdmin();
    } finally {
      state.signingIn = false;
    }
  }

  $('denySignOut').onclick = function () { Auth.signOut(); location.reload(); };
  $('signOutBtn').onclick = function () { Auth.signOut(); location.reload(); };

  /* ============================================================
   * 主畫面
   * ========================================================== */

  async function enterAdmin() {
    $('meEmail').textContent = state.email;
    showOnly(adminMain);

    // getWeek（管理視角）は名單も試算表リンクも一緒に返すので、
    // 初期表示はこの 1 本で足りる。呼び出しが減るぶん速く、失敗点も減る。
    await loadWeek();

    // 名單が取れなかったとき（週の分頁が無い）や、sheetName を返さない
    // 古い後端のときだけ、名單を単独で取りにいく
    if (!state.roster.length || !$('rosterSheetLabel').textContent) {
      await loadRoster();
    }

    // 班表より後でよい（失敗しても班表の表示は生かしたい）
    await loadReminder();
  }

  async function loadRoster() {
    if (isDemoMode) {
      state.roster = DEMO_STAFF.map(function (s) {
        return { name: s.name, role: s.role, email: DEMO_EMAILS[s.name] || '' };
      });
      $('rosterSheetLabel').textContent = I18N.t('adm.demoDataLabel');
      renderRoster();
      // 名單は班表のあとに入るので、ここで描き直さないと行が出ない
      if (state.days.length) renderMatrix();
      return;
    }

    const res = await Auth.get('getAdminRoster');
    if (!res.ok) {
      showBanner('error', I18N.t('adm.cantLoadRoster') + Auth.describeError(res.error));
      return;
    }
    state.roster = res.roster || [];
    $('rosterSheetLabel').textContent = res.sheetName || '';
    setSheetLink(res.sheetUrl || res.spreadsheetUrl);
    renderRoster();
    if (state.days.length) renderMatrix();
  }

  /** ブロック（14日）の範囲ラベル */
  function blockRangeLabel() {
    return `${fmtMD(state.days[0])}（${dow(1)}）〜 ${fmtMD(state.days[13])}（${dow(0)}）`;
  }

  async function loadWeek() {
    if (state.loading) return;
    state.loading = true;

    state.days = buildBlockDays(state.blockOffset);
    $('weekLabel').textContent = blockRangeLabel();

    if (isDemoMode) {
      state.data = {};
      state.days.forEach(function (d, i) {
        const key = ymd(d);
        state.data[key] = {};
        Object.keys(DEMO_PATTERNS).forEach(function (name) {
          state.data[key][name] = DEMO_PATTERNS[name][i % DEMO_PATTERNS[name].length];
        });
      });
      state.loading = false;
      renderMatrix();
      return;
    }

    showBanner('ok', I18N.t('adm.loadingShifts'));
    // Q16: 一度に14日ぶん読む（employeeWeekData_/adminWeek_ は任意長の dates を受ける）
    const res = await Auth.get('getWeek', {
      dates: state.days.map(ymd).join(','),
      view: 'admin',   // 店長は員工でもあるので、管理視角だと明示する
    });
    state.loading = false;

    if (!res.ok) {
      showRetryBanner(I18N.t('adm.cantLoadShifts') + Auth.describeError(res.error), loadWeek);
      return;
    }
    if (res.roster && res.roster.length) state.roster = res.roster;
    state.data = res.data || {};
    if (res.sheetName) $('rosterSheetLabel').textContent = res.sheetName;
    if (res.sheetUrl) setSheetLink(res.sheetUrl);

    const missing = state.days.filter(function (d) {
      const cell = state.data[ymd(d)];
      return cell && cell.__error;
    });
    if (missing.length) {
      showBanner('warn', I18N.t('adm.missingMonthSheets', { n: missing.length }));
    } else {
      hideBanner();
    }
    renderMatrix();
    renderRoster();
  }

  /** 試算表へのリンクを出す。URL が無ければ（示範模式など）非表示のまま */
  function setSheetLink(url) {
    const row = $('sheetLinkRow');
    const link = $('sheetLink');
    if (!url) { row.style.display = 'none'; return; }
    state.sheetUrl = url;
    link.href = url;
    row.style.display = 'flex';
  }

  /* ---------------- ブロック切換（Q18: -7週→-14日） ---------------- */

  $('prevWeek').onclick = function () { state.blockOffset--; loadWeek(); };
  $('nextWeek').onclick = function () { state.blockOffset++; loadWeek(); };
  [...document.querySelectorAll('.quick-btn')].forEach(function (btn) {
    btn.onclick = function () {
      state.blockOffset = Number(btn.dataset.offset);
      loadWeek();
    };
  });

  /* ---------------- 第1週／第2週タブ（Q26: 14列は1枚の表に入らない） ---------------- */

  const weekTabBtns = [...document.querySelectorAll('#weekTabBar .tab-btn')];
  function setWeekTab(n) {
    state.weekTab = n;
    weekTabBtns.forEach(function (btn, i) {
      const on = i === n;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    renderMatrix();
  }
  weekTabBtns.forEach(function (btn, i) { btn.onclick = function () { setWeekTab(i); }; });

  /* ---------------- 全員班表矩陣 ---------------- */

  function renderMatrix() {
    const table = $('matrixTable');
    table.innerHTML = '';
    const days = state.days.slice(state.weekTab * 7, state.weekTab * 7 + 7);

    const thead = document.createElement('tr');
    thead.innerHTML = `<th class="name-col">${I18N.t('adm.table.staffHeader')}</th>` +
      days.map(function (d) {
        const w = d.getDay();
        const cls = w === 6 ? 'sat' : (w === 0 ? 'sun' : '');
        return `<th class="${cls}">${fmtMD(d)}<br><span class="th-dow">${dow(w)}</span></th>`;
      }).join('') +
      `<th class="total-col">${I18N.t('adm.table.hoursHeader')}</th>`;
    table.appendChild(thead);

    let grandMinutes = 0;

    state.roster.forEach(function (person) {
      const tr = document.createElement('tr');
      let cells = `<td class="name-col">${person.name}</td>`;
      let minutes = 0;

      days.forEach(function (d) {
        const dayData = state.data[ymd(d)];
        if (!dayData || dayData.__error) { cells += `<td class="na">–</td>`; return; }

        const parsed = parseServerValue(dayData[person.name]);
        if (!parsed) { cells += `<td>　</td>`; return; }
        if (parsed.off) { cells += `<td class="off">${I18N.t('common.offShort')}</td>`; return; }

        minutes += bandsMinutes(parsed.bands);
        cells += `<td>${parsed.text}</td>`;
      });

      grandMinutes += minutes;
      const hours = Math.round((minutes / 60) * 10) / 10;
      cells += `<td class="total-col">${hours ? hours : '　'}</td>`;
      tr.innerHTML = cells;
      table.appendChild(tr);
    });

    const total = Math.round((grandMinutes / 60) * 10) / 10;
    $('weekStatLabel').textContent = I18N.t('adm.roster.weekTotal', { hours: total });
  }

  /* ---------------- 員工帳號綁定狀態 ---------------- */

  function renderRoster() {
    const box = $('rosterList');
    if (!state.roster.length) { box.innerHTML = ''; return; }

    box.innerHTML = state.roster.map(function (p) {
      const bound = !!p.email;
      return `<div class="roster-row${bound ? '' : ' unbound'}">
        <span class="r-name">${p.name}</span>
        <span class="r-role">${p.role || ''}</span>
        <span class="r-email">${bound ? p.email : I18N.t('adm.notBound')}</span>
      </div>`;
    }).join('');
  }

  /* ============================================================
   * LINE 催繳提醒
   * ------------------------------------------------------------
   * 設定値（開關／星期／時段）存在 Script Properties，實際的排程是
   * Apps Script 的時間驅動觸發器。這個面板只是把它包成店長也能改的樣子，
   * 權限一樣由後端的 ADMIN_EMAILS 把關。
   * ========================================================== */

  function weekdayOptions() {
    return [1, 2, 3, 4, 5, 6, 7].map(function (v) { return { v: v, label: I18N.t('adm.weekday.' + v) }; });
  }

  function fillRemindSelects() {
    $('remindWeekday').innerHTML = weekdayOptions().map(function (o) {
      return `<option value="${o.v}">${o.label}</option>`;
    }).join('');
    let hours = '';
    for (let h = 0; h < 24; h++) hours += `<option value="${h}">${I18N.t('adm.hourSlot', { h: h })}</option>`;
    $('remindHour').innerHTML = hours;
  }

  function weekdayLabel(v) {
    const hit = weekdayOptions().find(function (o) { return o.v === Number(v); });
    return hit ? hit.label : '—';
  }

  function setRemindMsg(kind, text) {
    const el = $('remindMsg');
    el.className = 'remind-msg' + (kind ? ' ' + kind : '');
    el.textContent = text || '';
  }

  function remindBusy(busy) {
    ['remindSave', 'remindTestBtn'].forEach(function (id) { $(id).disabled = busy; });
  }

  async function loadReminder() {
    fillRemindSelects();

    if (isDemoMode) {
      renderReminder({
        config: { enabled: false, weekday: 5, hour: 12 },
        line: { tokenSet: false, targetSet: false, webhookKeySet: false, webhookUrl: '', linkedCount: 0 },
        // 「可提醒」「無法提醒」が両方出るようにしておく（UIの確認用）
        remindable: [{ name: '李小華', remindable: true }, { name: '王小明', remindable: false }],
        preview: { ok: true, count: 2, dates: state.days.map(ymd), targets: [
          { name: '李小華', missing: 7 }, { name: '王小明', missing: 2 },
        ] },
      });
      remindBusy(true);
      setRemindMsg('warn', I18N.t('adm.remind.demoNote'));
      return;
    }

    const res = await Auth.get('getReminderConfig');
    if (!res.ok) {
      // 後端がまだ古い（この機能を貼っていない）ときは責めずに案内だけ出す
      $('remindStatus').textContent = I18N.t('adm.remind.statusDisabled');
      $('remindPreview').innerHTML = '';
      $('remindSetup').innerHTML = res.error === 'unknown action'
        ? I18N.t('adm.remind.backendOutdated')
        : I18N.t('adm.cantLoadRemindConfig') + Auth.describeError(res.error);
      remindBusy(true);
      renderNotify(null);
      return;
    }
    renderReminder(res);
  }

  function renderReminder(res) {
    const cfg = res.config || {};
    const line = res.line || {};

    $('remindEnabled').checked = !!cfg.enabled;
    $('remindWeekday').value = String(cfg.weekday || 5);
    $('remindHour').value = String(cfg.hour == null ? 12 : cfg.hour);

    $('remindStatus').textContent = cfg.enabled
      ? I18N.t('adm.remind.statusEnabled', { weekday: weekdayLabel(cfg.weekday), hour: cfg.hour })
      : I18N.t('adm.remind.statusDisabled');

    renderRemindPreview(res.preview, res.remindable || []);
    renderRemindSetup(line, res);
    renderNotify(res.notify);
    remindBusy(false);
  }

  /** 現在の「未提出者」一覧（＝いま送ったら誰が名指しされるか） */
  function renderRemindPreview(preview, remindable) {
    const box = $('remindPreview');
    if (!preview) { box.innerHTML = ''; return; }

    if (!preview.ok && preview.error === 'no_month_sheet_for_next_week') {
      box.innerHTML = `<div class="remind-empty">${I18N.t('adm.remind.noNextWeekSheet')}</div>`;
      return;
    }

    const range = preview.dates && preview.dates.length
      ? `${fmtMD(new Date(preview.dates[0] + 'T00:00:00'))}〜${fmtMD(new Date(preview.dates[preview.dates.length - 1] + 'T00:00:00'))}`
      : I18N.t('adm.nextWeekWord');

    if (!preview.targets || !preview.targets.length) {
      box.innerHTML = `<div class="remind-empty">${I18N.t('adm.remind.allSubmitted', { range: range })}</div>`;
      return;
    }

    const canRemind = {};
    remindable.forEach(function (m) { canRemind[m.name] = m.remindable; });

    // 個別 DM になったので、行ごとにチェックボックスを置く。
    // 「立刻試送」はここで選んだ人にだけ送る（全員に迷惑をかけないため）。
    box.innerHTML = `<div class="remind-preview-head">${I18N.t('adm.remind.previewHead', { range: range, n: preview.targets.length })}</div>` +
      preview.targets.map(function (t) {
        const ok = canRemind[t.name];
        return `<label class="remind-row${ok ? '' : ' off'}">
          <input type="checkbox" class="rr-pick" value="${t.name}"${ok ? '' : ' disabled'}>
          <span class="rr-name">${t.name}</span>
          <span class="rr-missing">${I18N.t('adm.remind.missingDays', { n: t.missing })}</span>
          <span class="rr-mention${ok ? ' on' : ''}">${ok ? I18N.t('adm.remind.canRemind') : I18N.t('adm.remind.cannotRemind')}</span>
        </label>`;
      }).join('') +
      (preview.targets.some(function (t) { return !canRemind[t.name]; })
        ? `<div class="remind-empty">${I18N.t('adm.remind.cannotRemindNote')}</div>`
        : '');
  }

  /** 試送で選ばれている姓名 */
  function pickedForTest() {
    return [...document.querySelectorAll('#remindPreview .rr-pick:checked')]
      .map(function (el) { return el.value; });
  }

  /** LINE 側のセットアップがどこまで済んでいるかを出す */
  function renderRemindSetup(line, res) {
    // 提醒が個別 DM になったので、必須はトークンだけ。
    // 群組と Webhook は「綁定」指令と群組 ID の記録のために残っている。
    const required = [['Channel access token', line.tokenSet]];
    const done = required.every(function (r) { return r[1]; });
    const rows = required.concat([
      [I18N.t('adm.setup.liff'), !!line.loginReady],
      [I18N.t('adm.setup.lineGroup'), line.targetSet],
      [I18N.t('adm.setup.webhookKey'), line.webhookKeySet],
    ]);

    let html = rows.map(function (r) {
      return `<div class="setup-row"><span>${r[0]}</span><b class="${r[1] ? 'ok' : 'ng'}">${r[1] ? I18N.t('adm.setup.done') : I18N.t('adm.setup.notDone')}</b></div>`;
    }).join('');

    if (line.webhookUrl) {
      html += `<div class="setup-hint">${I18N.t('adm.setup.webhookUrlLabel')}<code class="wrap">${line.webhookUrl}</code></div>`;
    }
    // WEBAPP_URL の形が違うと空で返る。LINE Login が 400 になる原因なので明示する
    html += line.callbackUrl
      ? `<div class="setup-hint">${I18N.t('adm.setup.callbackUrlLabel')}<code class="wrap">${line.callbackUrl}</code></div>`
      : `<div class="setup-hint is-warn"><span class="i i-alert" aria-hidden="true"></span>${I18N.t('adm.setup.webappUrlWarn')}</div>`;
    if (!done) {
      html += `<div class="setup-hint">${I18N.t('adm.setup.stepsNote')}</div>`;
    } else {
      html += `<div class="setup-hint">
        ${I18N.t('adm.setup.remindExplain1', { n: line.linkedCount || 0 })}<br>
        ${line.loginReady ? I18N.t('adm.setup.remindExplainA') : I18N.t('adm.setup.remindExplainB')}
      </div>`;
    }
    if (res && res.lastSent) {
      html += `<div class="setup-hint">${I18N.t('adm.setup.lastSent')}${new Date(res.lastSent).toLocaleString()}</div>`;
    }
    $('remindSetup').innerHTML = html;
  }

  $('remindSave').onclick = async function () {
    remindBusy(true);
    setRemindMsg('', I18N.t('common.saving'));
    const res = await Auth.post({
      action: 'setReminderConfig',
      enabled: $('remindEnabled').checked,
      weekday: Number($('remindWeekday').value),
      hour: Number($('remindHour').value),
    });
    remindBusy(false);

    if (!res.ok) {
      setRemindMsg('error', Auth.describeError(res.error));
      return;
    }
    const cfg = res.config || {};
    $('remindStatus').textContent = cfg.enabled
      ? I18N.t('adm.remind.statusEnabled', { weekday: weekdayLabel(cfg.weekday), hour: cfg.hour })
      : I18N.t('adm.remind.statusDisabled');
    setRemindMsg('ok', cfg.enabled
      ? I18N.t('adm.remind.savedEnabled', { weekday: weekdayLabel(cfg.weekday), hour: cfg.hour })
      : I18N.t('adm.remind.savedDisabled'));
  };

  $('remindTestBtn').onclick = async function () {
    // 試送で全員に本物の催促が飛ぶと迷惑なので、勾選した人だけに送る
    const names = pickedForTest();
    if (!names.length) {
      setRemindMsg('warn', I18N.t('adm.remind.pickFirst'));
      return;
    }
    if (!confirm(I18N.t('adm.remind.confirmSend', { n: names.length, names: names.join('\n') }))) return;

    remindBusy(true);
    setRemindMsg('', I18N.t('common.sending'));
    const res = await Auth.post({ action: 'sendReminderTest', names: names });
    remindBusy(false);

    if (!res.ok) {
      setRemindMsg('error', I18N.t('adm.sendFailed') + Auth.describeError(res.error) +
        (res.detail ? `（${res.detail}）` : ''));
      return;
    }
    if (res.skipped === 'all_submitted') {
      setRemindMsg('ok', I18N.t('adm.remind.allSubmittedNoSend'));
    } else {
      // push は「友だちでない相手」にも 200 を返すので、届いたことは保証できない
      setRemindMsg('ok', I18N.t('adm.remind.sentResult', { n: (res.sentTo || []).length, names: (res.sentTo || []).join('、') }));
    }
    await loadReminder();
  };

  /* ============================================================
   * 提交通知（員工が送出したら店主の個人 LINE に届く）
   * ------------------------------------------------------------
   * 宛先は LINE Login で取った店主自身の userId。班表の姓名とは無関係
   * なので、員工の連結とは別枠（Script Properties）で持っている。
   * ========================================================== */

  function setNotifyMsg(kind, text) {
    const el = $('notifyMsg');
    el.className = 'remind-msg' + (kind ? ' ' + kind : '');
    el.textContent = text || '';
  }

  function renderNotify(notify) {
    const linked = !!(notify && notify.linked);

    $('notifyStatus').textContent = linked ? I18N.t('adm.notify.on') : I18N.t('adm.notify.notSet');
    $('notifyState').textContent = linked ? I18N.t('adm.notify.linkedState') : I18N.t('adm.notify.notLinked');
    $('notifyDesc').textContent = linked && notify.email
      ? I18N.t('adm.notify.currentAccount', { email: notify.email })
      : I18N.t('adm.notify.desc');
    $('notifyBadge').className = 'line-badge' + (linked ? ' on' : '');
    $('notifyLinkBtn').style.display = linked ? 'none' : 'block';
    $('notifyActions').style.display = linked ? 'flex' : 'none';
  }

  $('notifyLinkBtn').onclick = async function () {
    if (isDemoMode) { setNotifyMsg('warn', I18N.t('adm.notify.demoCantLink')); return; }

    const btn = $('notifyLinkBtn');
    btn.disabled = true;
    btn.textContent = I18N.t('common.preparing');
    setNotifyMsg('', '');

    const res = await Auth.get('startLineLink', { kind: 'admin' });
    if (!res.ok) {
      btn.disabled = false;
      btn.textContent = I18N.t('adm.notify.linkBtn');
      setNotifyMsg('error', Auth.describeError(res.error));
      return;
    }
    location.href = res.url;
  };

  $('notifyTestBtn').onclick = async function () {
    if (isDemoMode) return;
    $('notifyTestBtn').disabled = true;
    setNotifyMsg('', I18N.t('common.sending'));

    const res = await Auth.post({ action: 'testAdminNotify' });
    $('notifyTestBtn').disabled = false;

    if (!res.ok) {
      setNotifyMsg('error', Auth.describeError(res.error) +
        (res.detail ? `（${res.detail}）` : ''));
      return;
    }
    // push は「友だちでない相手」にも 200 を返してしまうので、
    // 送れたことではなく「実際に届いたか」を本人に確かめてもらう
    setNotifyMsg('ok', I18N.t('adm.notify.testSent'));
  };

  $('notifyUnlinkBtn').onclick = async function () {
    if (isDemoMode) return;
    if (!confirm(I18N.t('adm.notify.confirmUnlink'))) return;

    $('notifyUnlinkBtn').disabled = true;
    const res = await Auth.post({ action: 'unlinkAdminNotify' });
    $('notifyUnlinkBtn').disabled = false;

    if (!res.ok) { setNotifyMsg('error', Auth.describeError(res.error)); return; }
    renderNotify({ linked: false });
    setNotifyMsg('ok', I18N.t('adm.notify.unlinked'));
  };

  /* ---------------- init ---------------- */
  await boot();
})();
