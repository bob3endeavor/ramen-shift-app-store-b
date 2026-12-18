/**
 * 画面UIの多言語表示（Q22）。既定=日本語、右上の切替ボタンで中文（繁體字）に切替。
 * 選択は localStorage に保存する。試算表・LINE通知文は対象外（Code.gs は無改修、日本語固定）。
 *
 * 辞書は ja/zh の2本。キーはページ・用途ごとのプレフィックス付き
 * （err.* は auth.js の ERROR_TEXT とコードを揃えてある。common.* は複数画面で
 * 同じ文言が出る箇所のみ共有し、文脈依存の強い文言はページ別キーのままにしてある）。
 */
const I18N = (function () {
  const DEFAULT_LANG = 'ja';
  const STORAGE_KEY = 'i18nLang';

  const DICT = {
    ja: {
      'common.loading': '読み込み中…',
      'common.processing': '処理中…',
      'common.saving': '保存中…',
      'common.sending': '送信中…',
      'common.saved': '保存しました',
      'common.retrySuffix': '（タップして再試行）',
      'common.unknownError': '不明なエラー',
      'common.demoBadge': 'デモモード',
      'common.signOut': 'ログアウト',
      'common.confirm': '確認',
      'common.cancel': 'キャンセル',

      'err.missing_id_token': 'ログインしていません。もう一度 Google アカウントでログインしてください。',
      'err.invalid_token': 'ログイン情報が無効です。もう一度ログインしてください。',
      'err.token_expired': 'ログインの有効期限が切れました。もう一度ログインしてください。',
      'err.token_audience_mismatch': 'ログイン設定が一致しません（OAuthクライアントIDの不一致）。管理者に連絡してください。',
      'err.email_not_verified': 'この Google アカウントのメールアドレスが未確認のため使用できません。',
      'err.server_missing_client_id': 'サーバー側に GOOGLE_CLIENT_ID が未設定です。管理者に連絡してください。',
      'err.token_verify_failed': 'ログイン情報を確認できませんでした。しばらくしてからもう一度お試しください。',
      'err.verify_throttled': 'サーバーがログイン確認の回数を制限しています（外部からの不正なアクセスの可能性）。数分後にもう一度お試しください。',
      'err.unauthorized': 'APIキーが一致しません。config.js の API_TOKEN を確認してください。',
      'err.not_registered': 'このアカウントはまだ従業員の氏名と紐付けられていません。',
      'err.admin_only': 'このページは管理者専用です。',
      'err.employee_only': 'この機能は従業員本人専用です。',
      'err.admin_is_read_only': '管理者アカウントは読み取り専用のため、代わりにシフトを提出することはできません。',
      'err.email_already_linked': 'この Google アカウントはすでに別の氏名と紐付けられています。',
      'err.name_already_linked': 'この従業員はすでに別のアカウントと紐付けられています。店長に連絡してください。',
      'err.invalid_join_code': '紐付けコードが違います。もう一度確認してください。',
      'err.too_many_attempts': '紐付けコードの入力に何度も失敗しました。15分後にもう一度お試しいただくか、店長に連絡してください。',
      'err.join_code_not_configured': 'サーバー側に紐付けコードが未設定です。店長に連絡してください。',
      'err.bind_via_line_only': '紐付けは LINE のメニューからシフト画面を開いて行ってください。このページでは紐付けできません。',
      'err.staff_not_found': 'スプレッドシートにこの従業員が見つかりません。店長に連絡してください。',
      'err.roster_sheet_not_found': 'シフト表のシートが見つかりません。店長に連絡してください。',
      'err.sheet_or_date_not_found': 'スプレッドシートにこの日付の月のシートがまだありません。',
      'err.missing_bands': '少なくとも1つの班を選択してください（または「休み」を選択）。',
      'err.bad_band': 'システムが認識できない班が選択されました。ページを再読み込みしてからもう一度お試しください。',
      'err.busy_try_again': 'システムが混雑しています。しばらくしてからもう一度お試しください。',
      'err.line_token_missing': 'サーバー側に LINE の Channel access token が未設定です。',
      'err.line_target_missing': 'どの LINE グループに送るべきか分かっていません（まず公式アカウントをグループに招待し、グループ内で「綁定」と送信してください）。',
      'err.line_request_failed': 'LINE サーバーに接続できません。しばらくしてからもう一度お試しください。',
      'err.line_api_400': 'LINE にメッセージを拒否されました（400）：グループIDやメンション先が正しくない可能性が高いです。',
      'err.line_api_401': 'LINE の Channel access token が無効か期限切れです（401）。',
      'err.line_api_403': 'LINE に送信を拒否されました（403）：チャネルで Messaging API が有効か確認してください。',
      'err.line_api_429': '今月の LINE メッセージ送信枠を使い切りました（429）。',
      'err.no_month_sheet_for_next_week': '来週分の月シートがまだ作成されていないため、未提出者の一覧を計算できません。',
      'err.line_login_not_configured': 'サーバー側に LINE Login が未設定です。店長に連絡してください。',
      'err.admin_line_not_linked': '通知を受け取る LINE アカウントがまだ連携されていません。',
      'err.webapp_url_unknown': 'サーバーが自分自身のURLを把握していません。店長が Script Properties に WEBAPP_URL を追加してください。',
      'err.webapp_url_invalid': 'Script Properties の WEBAPP_URL の形式が正しくありません（script.google.com/macros/s/…/exec の形を使ってください。ブラウザで開いたあとのアドレスバーの googleusercontent のURLではありません）。',
      'err.bad_weekday': '曜日の設定値が正しくありません。',
      'err.bad_hour': '時間帯の設定値が正しくありません。',
      'err.bad_wage': '時給は0〜10000の範囲の整数で入力してください。',
      'err.bad_goal': '目標金額は0〜10000000の範囲の整数で入力してください。',
      'err.bad_month': '月の形式が正しくありません。',

      'auth.gsiLoadFailed': 'Googleログインの読み込みに失敗しました。ネットワークを確認するか、シークレットモードを解除してお試しください。',
      'auth.clientIdMissing': 'GOOGLE_CLIENT_ID が未設定です',
    },
    zh: {
      'common.loading': '讀取中…',
      'common.processing': '處理中…',
      'common.saving': '儲存中…',
      'common.sending': '傳送中…',
      'common.saved': '已儲存',
      'common.retrySuffix': '（點一下重試）',
      'common.unknownError': '未知的錯誤',
      'common.demoBadge': '示範模式',
      'common.signOut': '登出',
      'common.confirm': '確認',
      'common.cancel': '取消',

      'err.missing_id_token': '尚未登入，請重新使用 Google 帳號登入。',
      'err.invalid_token': '登入憑證無效，請重新登入。',
      'err.token_expired': '登入已逾時，請重新登入。',
      'err.token_audience_mismatch': '登入設定不符（OAuth 用戶端 ID 對不上），請聯絡管理員。',
      'err.email_not_verified': '這個 Google 帳號的 Email 尚未驗證，無法使用。',
      'err.server_missing_client_id': '後端尚未設定 GOOGLE_CLIENT_ID，請聯絡管理員。',
      'err.token_verify_failed': '無法驗證登入憑證，請稍後再試。',
      'err.verify_throttled': '伺服器正在限制登入驗證的次數（可能有人在外面亂打），請過幾分鐘再試一次。',
      'err.unauthorized': 'API 密鑰不符，請檢查 config.js 的 API_TOKEN。',
      'err.not_registered': '這個帳號還沒綁定員工姓名。',
      'err.admin_only': '這個頁面僅限管理員使用。',
      'err.employee_only': '這項功能僅限員工本人使用。',
      'err.admin_is_read_only': '管理員帳號為唯讀，無法代為送出排班。',
      'err.email_already_linked': '這個 Google 帳號已經綁定過其他姓名了。',
      'err.name_already_linked': '這位員工已經被其他帳號綁定了，請聯絡店長。',
      'err.invalid_join_code': '綁定碼不對，請再確認一次。',
      'err.too_many_attempts': '綁定碼錯太多次了，請等 15 分鐘後再試，或是聯絡店長。',
      'err.join_code_not_configured': '後端還沒設定綁定碼，請聯絡店長。',
      'err.bind_via_line_only': '請從 LINE 的選單進入班表來綁定，這個頁面不能綁定。',
      'err.staff_not_found': '在試算表裡找不到這位員工，請聯絡店長。',
      'err.roster_sheet_not_found': '找不到排班分頁，請聯絡店長。',
      'err.sheet_or_date_not_found': '試算表裡還沒有這個日期所屬的月份分頁。',
      'err.missing_bands': '請至少選擇一個班別（或改選休假）。',
      'err.bad_band': '選到了系統不認得的班別，請重新整理頁面後再試。',
      'err.busy_try_again': '系統忙碌中，請稍後再試一次。',
      'err.line_token_missing': '後端還沒設定 LINE 的 Channel access token。',
      'err.line_target_missing': '還不知道要發到哪個 LINE 群組（請先把官方帳號拉進群組，並在群組裡傳「綁定」）。',
      'err.line_request_failed': '連不上 LINE 伺服器，請稍後再試。',
      'err.line_api_400': 'LINE 退回了這則訊息（400）：多半是群組 ID 或 @提及 的對象不正確。',
      'err.line_api_401': 'LINE 的 Channel access token 無效或已過期（401）。',
      'err.line_api_403': 'LINE 拒絕了這次發送（403）：請確認頻道已啟用 Messaging API。',
      'err.line_api_429': '這個月的 LINE 訊息額度已用完（429）。',
      'err.no_month_sheet_for_next_week': '下週所屬的月份分頁還沒建立，無法計算未提出名單。',
      'err.line_login_not_configured': '後端還沒設定 LINE Login，請聯絡店長。',
      'err.admin_line_not_linked': '還沒連結要收通知的 LINE 帳號。',
      'err.webapp_url_unknown': '後端不知道自己的網址，請店長在 Script Properties 補上 WEBAPP_URL。',
      'err.webapp_url_invalid': 'Script Properties 的 WEBAPP_URL 格式不對（要用 script.google.com/macros/s/…/exec，不是在瀏覽器打開後網址列上的 googleusercontent 網址）。',
      'err.bad_weekday': '星期的設定值不正確。',
      'err.bad_hour': '時段的設定值不正確。',
      'err.bad_wage': '時薪請填 0〜10000 之間的整數。',
      'err.bad_goal': '目標金額請填 0〜10000000 之間的整數。',
      'err.bad_month': '月份格式不正確。',

      'auth.gsiLoadFailed': 'Google 登入元件載入失敗，請檢查網路或改用非無痕視窗。',
      'auth.clientIdMissing': '尚未設定 GOOGLE_CLIENT_ID',
    },
  };

  function isSupported(lang) {
    return Object.prototype.hasOwnProperty.call(DICT, lang);
  }

  function getLang() {
    try {
      if (typeof localStorage !== 'undefined') {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved && isSupported(saved)) return saved;
      }
    } catch (err) { /* プライベートモード等で例外になっても既定に落ちるだけでよい */ }
    return DEFAULT_LANG;
  }

  function setLang(lang) {
    if (!isSupported(lang)) return;
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, lang);
    } catch (err) { /* 同上 */ }
  }

  function has(key) {
    return Object.prototype.hasOwnProperty.call(DICT[DEFAULT_LANG], key)
      || Object.prototype.hasOwnProperty.call(DICT.zh, key);
  }

  function format(str, vars) {
    if (!vars) return str;
    return str.replace(/\{(\w+)\}/g, function (m, k) {
      return Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : m;
    });
  }

  function t(key, vars) {
    const lang = getLang();
    const dict = DICT[lang] || DICT[DEFAULT_LANG];
    const fallback = DICT[DEFAULT_LANG];
    const str = Object.prototype.hasOwnProperty.call(dict, key)
      ? dict[key]
      : (Object.prototype.hasOwnProperty.call(fallback, key) ? fallback[key] : key);
    return format(str, vars);
  }

  /** data-i18n（textContent）・data-i18n-html（innerHTML）・data-i18n-placeholder を一括反映 */
  function applyStatic(root) {
    const scope = root || (typeof document !== 'undefined' ? document : null);
    if (!scope || !scope.querySelectorAll) return;
    scope.querySelectorAll('[data-i18n]').forEach(function (el) {
      el.textContent = t(el.getAttribute('data-i18n'));
    });
    scope.querySelectorAll('[data-i18n-html]').forEach(function (el) {
      el.innerHTML = t(el.getAttribute('data-i18n-html'));
    });
    scope.querySelectorAll('[data-i18n-placeholder]').forEach(function (el) {
      el.setAttribute('placeholder', t(el.getAttribute('data-i18n-placeholder')));
    });
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.lang = getLang() === 'zh' ? 'zh-Hant' : 'ja';
    }
  }

  /**
   * 右上の .lang-switch（Phase 4b で用意済みの部品）を配線する。
   * 切替は location.reload() で全画面を作り直す——動的に生成された文言
   * （バナー・一覧など）を個別に再描画する配線を全箇所に足すより、選んだ瞬間に
   * 1回だけ起こる再読み込みのほうが見落としが無い（Phase 6 Ruling）。
   */
  function initLangSwitch(root) {
    const scope = root || (typeof document !== 'undefined' ? document : null);
    if (!scope || !scope.querySelectorAll) return;
    const current = getLang();
    scope.querySelectorAll('.lang-switch [data-lang]').forEach(function (btn) {
      const on = btn.getAttribute('data-lang') === current;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.onclick = function () {
        const next = btn.getAttribute('data-lang');
        if (next === getLang()) return;
        setLang(next);
        location.reload();
      };
    });
  }

  const api = {
    t, has, getLang, setLang, applyStatic, initLangSwitch, DICT, DEFAULT_LANG,
  };

  if (typeof module !== 'undefined') {
    module.exports = api;
  } else {
    applyStatic();
    initLangSwitch();
  }
  return api;
})();
