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

      'idx.h1': 'シフト管理システム',
      'idx.lead': '従業員の方は LINE からお入りください',
      'idx.staffGate.eyebrow': '従業員',
      'idx.staffGate.title': 'LINEからシフトを入力してください',
      'idx.staffGate.text': 'ログイン不要で、LINE から直接シフトを入力できます：お店の LINE 公式アカウントを開き、メニューの<b>「シフトを提出」</b>を選択してください。',
      'idx.openLiffBtn': 'LINEでシフト画面を開く',
      'idx.liffMissing': '（LINEの入口がまだ設定されていません。店長に連絡してください。）',
      'idx.toAdminBtn': '管理者です。全員のシフト表を見る',
      'idx.authGate.eyebrow': '管理者ログイン',
      'idx.authGate.title': '管理者アカウントでログインしてください',
      'idx.authGate.text': '<code>ADMIN_EMAILS</code> に登録されている Google アカウントのみ、管理ページに入ることができます。',
      'idx.signingIn': 'ログイン中…',
      'idx.backToStaffBtn': '従業員です',
      'idx.denyGate.eyebrow': '権限がありません',
      'idx.denyGate.title': '管理権限がありません',
      'idx.denyGate.text': '<b id="denyEmail"></b> は管理者名簿に登録されていません。<br>従業員の方は、LINE のメニューからシフトを入力してください。',
      'idx.denySignOut': '別の Google アカウントでログインし直す',
      'idx.signInSuccessChecking': 'ログイン成功。本人確認中…',

      'adm.eyebrowSuffix': '管理者専用',
      'adm.h1': '全員シフト一覧',
      'adm.lead': '閲覧専用画面です。変更は Google スプレッドシートで直接行ってください',
      'adm.authGate.eyebrow': '管理者ログイン',
      'adm.authGate.title': '管理者アカウントでログインしてください',
      'adm.authGate.text': '<code>ADMIN_EMAILS</code> に登録されている Google アカウントのみ、このページに入ることができます。',
      'adm.signingIn': 'ログイン中…',
      'adm.signInSuccessChecking': 'ログイン成功。本人確認中…',
      'adm.signInSuccessLoading': 'ログイン成功。データを読み込み中…',
      'adm.denyGate.eyebrow': '権限がありません',
      'adm.denyGate.title': '管理権限がありません',
      'adm.denyGate.text': '<b id="denyEmail"></b> は管理者名簿に登録されていません。<br>従業員の方は、LINE のメニューからご自身の希望シフトを入力してください。',
      'adm.openLiffBtn': 'LINEでシフト画面を開く',
      'adm.denySignOut': '別の Google アカウントでログインし直す',
      'adm.badge': '管理者',
      'adm.toStaffLink': 'LINEで自分のシフトを入力する',
      'adm.period.title': '期間を選択',
      'adm.period.prev': '前の期間',
      'adm.period.next': '次の期間',
      'adm.period.quick.prev': '前期',
      'adm.period.quick.cur': '今期',
      'adm.period.quick.next': '次期',
      'adm.roster.title': '全員シフト表',
      'adm.roster.weekTotal': '今週の合計 {hours} 時間',
      'adm.week1': '第1週',
      'adm.week2': '第2週',
      'adm.sheetLink': 'この表を Google スプレッドシートで開く',
      'adm.sheetLinkNote': 'シフト表の変更はスプレッドシートで直接行ってください',
      'adm.remind.title': 'LINE 催促リマインダー',
      'adm.remind.toggleLabel': '毎週自動で「来週分が未入力」の人に個別メッセージを送る',
      'adm.remind.weekdayLabel': '曜日',
      'adm.remind.hourLabel': '時間帯',
      'adm.remind.hint': '来週7日間のうち1日でも未入力があれば個別メッセージが届きます（「休み」と入力済みでも入力済み扱いになります）。従業員同士はお互いの状況を見ることはできません。',
      'adm.saveSettings': '設定を保存',
      'adm.remind.testBtn': 'チェックした人に試送信',
      'adm.notify.title': '提出通知',
      'adm.notify.notLinked': '未連携',
      'adm.notify.desc': '従業員が「シフトを提出」を押すと、公式アカウントからあなたの個人 LINE に通知します。',
      'adm.notify.linkBtn': '自分の LINE と連携する',
      'adm.notify.testBtn': 'テスト通知を送信',
      'adm.notify.unlink': '連携を解除',
      'adm.notify.warnNote': 'この公式アカウントを<b>友だち追加</b>していないとメッセージは届きません。友だち追加していなくても LINE 側はエラーを返さず、ただ何も届かないだけなので、連携後は必ず一度「テスト通知を送信」で確認してください。',
      'adm.roster2.title': '従業員アカウント連携状況',
      'adm.roster2.note': 'メールアドレスは従業員が初めて Google でログインしたときに自動的にスプレッドシートのC列へ書き込まれます（この列はスプレッドシート上では既定で非表示です）。「未連携」と表示されている場合、その従業員はまだ Google でログインしていないということです —— LINE から利用する従業員はメールアドレスが不要なので、空欄のままで正常です。',

      'adm.demoWarnBanner': 'バックエンド／Googleログインが未設定のため、現在デモモードです',
      'adm.demoDataLabel': 'デモデータ',
      'adm.cantLoadRoster': '従業員名簿を読み込めません：',
      'adm.loadingShifts': 'シフト表を読み込み中…',
      'adm.cantLoadShifts': 'シフト表を読み込めません：',
      'adm.missingMonthSheets': '{n} 日分の月シートがまだ作成されていません',
      'adm.table.staffHeader': '従業員',
      'adm.table.hoursHeader': '時数',
      'common.offShort': '休',
      'adm.notBound': '未連携',
      'adm.weekday.1': '月曜日',
      'adm.weekday.2': '火曜日',
      'adm.weekday.3': '水曜日',
      'adm.weekday.4': '木曜日',
      'adm.weekday.5': '金曜日',
      'adm.weekday.6': '土曜日',
      'adm.weekday.7': '日曜日',
      'adm.hourSlot': '{h}時台',
      'adm.remind.demoNote': 'デモモードでは設定は実際には保存されません。',
      'adm.remind.statusDisabled': '現在無効',
      'adm.remind.backendOutdated': 'サーバー（Apps Script）がこの機能を含むバージョンにまだ更新されていません。<code>apps-script/Code.gs</code> を貼り直し、「デプロイ &gt; デプロイを管理」で新しいバージョンを作成してください。',
      'adm.cantLoadRemindConfig': 'リマインダー設定を読み込めません：',
      'adm.remind.statusEnabled': '毎週{weekday} {hour}時台',
      'adm.remind.noNextWeekSheet': '来週分の月シートがまだ作成されていないため、未提出者の一覧を計算できません。',
      'adm.nextWeekWord': '来週',
      'adm.remind.allSubmitted': '{range}は全員入力済みのため、今週はリマインダーを送信しません。',
      'adm.remind.previewHead': '{range} 未入力：{n}人',
      'adm.remind.missingDays': '未入力が残り{n}日あります',
      'adm.remind.canRemind': '送信可能',
      'adm.remind.cannotRemind': '送信不可',
      'adm.remind.cannotRemindNote': '「送信不可」の人はまだ LINE からシフト画面を開いたことがなく、誰に送ればよいかシステムには分かりません。口頭またはグループで一度開くよう伝えてください。',
      'adm.setup.liff': 'LIFF（従業員がLINEからシフト画面を開く）',
      'adm.setup.lineGroup': 'リマインダー用 LINE グループ（紐付けコマンド用）',
      'adm.setup.webhookKey': 'Webhook シークレットキー',
      'adm.setup.done': '設定済み',
      'adm.setup.notDone': '未設定',
      'adm.setup.webhookUrlLabel': 'Webhook URL：',
      'adm.setup.callbackUrlLabel': 'LINE Login の callback URL：',
      'adm.setup.webappUrlWarn': 'Script Properties の <code>WEBAPP_URL</code> が空か形式が不正なため、LINE Login が失敗します。<code>script.google.com/macros/s/…/exec</code> の形式で入力してください（ブラウザで開いた後のアドレスバーの googleusercontent のURLではありません）。',
      'adm.setup.stepsNote': '設定手順は <code>docs/LINE-REMINDER.md</code> を参照してください。Channel access token を設定して初めて自動リマインダーを有効にできます。',
      'adm.setup.remindExplain1': 'リマインダーは1対1のメッセージのため、LIFFを使ったことがない人には届きません（名簿では「送信不可」と表示されます）。現在 {n} 人が連携済みです。',
      'adm.setup.remindExplainA': '従業員に LINE のメニューから一度シフト画面を開いてもらってください。開けば自動的に連携されます。',
      'adm.setup.remindExplainB': 'LINE Login を設定すると、従業員は自分でボタンを押すだけで連携できるようになります。それまではグループ内で「綁定 氏名」と送信してもらうしかありません。',
      'adm.setup.lastSent': '前回送信：',
      'adm.remind.savedEnabled': '設定しました：毎週{weekday} {hour}時台に自動リマインダー',
      'adm.remind.savedDisabled': '自動リマインダーを無効にしました',
      'adm.remind.pickFirst': 'まず上の名簿から1〜2名選んでテスト送信の対象にしてください。',
      'adm.remind.confirmSend': '今すぐこの{n}名にリマインダーを送信します：\n\n{names}\n\nこれはプレビューではなく実際のメッセージです。続けますか？',
      'adm.sendFailed': '送信に失敗しました：',
      'adm.remind.allSubmittedNoSend': '全員が入力済みのため、メッセージは送信されませんでした。',
      'adm.remind.sentResult': '{n}名に送信しました：{names}。実際に届いたか本人に確認してください —— 公式アカウントを友だち追加していない場合、LINE はエラーを返さず、ただメッセージが表示されないだけです。',
      'adm.notify.on': '有効',
      'adm.notify.notSet': '未設定',
      'adm.notify.linkedState': '連携済み。あなたの LINE に通知されます',
      'adm.notify.currentAccount': '現在の受信アカウント：{email}',
      'adm.notify.demoCantLink': 'デモモードでは LINE と連携できません。',
      'common.preparing': '準備中…',
      'adm.notify.testSent': '送信しました。LINE を開いて届いているか確認してください。届いていない場合は、まだこの公式アカウントを友だち追加していないということです。',
      'adm.notify.confirmUnlink': '解除すると、従業員がシフトを提出した際の通知が届かなくなります。解除しますか？',
      'adm.notify.unlinked': '解除しました。',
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

      'idx.h1': '排班系統',
      'idx.lead': '員工請從 LINE 進入',
      'idx.staffGate.eyebrow': '員工',
      'idx.staffGate.title': '請從 LINE 填班表',
      'idx.staffGate.text': '免登入，直接在 LINE 填班表：打開店家 LINE 官方帳號，點選選單裡的<b>「提交班表」</b>即可。',
      'idx.openLiffBtn': '用 LINE 開啟班表',
      'idx.liffMissing': '（系統還沒設定好 LINE 入口，請聯絡店長。）',
      'idx.toAdminBtn': '我是管理員，要看全員班表',
      'idx.authGate.eyebrow': '管理員登入',
      'idx.authGate.title': '請以管理員帳號登入',
      'idx.authGate.text': '只有登記在 <code>ADMIN_EMAILS</code> 裡的 Google 帳號可以進入管理頁。',
      'idx.signingIn': '登入中…',
      'idx.backToStaffBtn': '我是員工',
      'idx.denyGate.eyebrow': '權限不符',
      'idx.denyGate.title': '沒有管理權限',
      'idx.denyGate.text': '<b id="denyEmail"></b> 不在管理員名單內。<br>如果你是員工，請改用 LINE 的選單填班表。',
      'idx.denySignOut': '改用其他 Google 帳號登入',
      'idx.signInSuccessChecking': '登入成功，確認身分中…',

      'adm.eyebrowSuffix': '管理員專用',
      'adm.h1': '全員班表總覽',
      'adm.lead': '唯讀畫面，修改請直接在 Google 試算表操作',
      'adm.authGate.eyebrow': '管理員登入',
      'adm.authGate.title': '請以管理員帳號登入',
      'adm.authGate.text': '只有登記在 <code>ADMIN_EMAILS</code> 裡的 Google 帳號可以進入這個頁面。',
      'adm.signingIn': '登入中…',
      'adm.signInSuccessChecking': '登入成功，確認身分中…',
      'adm.signInSuccessLoading': '登入成功，讀取資料中…',
      'adm.denyGate.eyebrow': '權限不符',
      'adm.denyGate.title': '沒有管理權限',
      'adm.denyGate.text': '<b id="denyEmail"></b> 不在管理員名單內。<br>如果你是員工，請改用 LINE 的選單填寫自己的希望排班。',
      'adm.openLiffBtn': '用 LINE 開啟班表',
      'adm.denySignOut': '改用其他 Google 帳號登入',
      'adm.badge': '管理員',
      'adm.toStaffLink': '用 LINE 填自己的班表',
      'adm.period.title': '選擇期別',
      'adm.period.prev': '上一期',
      'adm.period.next': '下一期',
      'adm.period.quick.prev': '前期',
      'adm.period.quick.cur': '今期',
      'adm.period.quick.next': '次期',
      'adm.roster.title': '全員班表',
      'adm.roster.weekTotal': '本週合計 {hours} 小時',
      'adm.week1': '第1週',
      'adm.week2': '第2週',
      'adm.sheetLink': '在 Google 試算表開啟這份班表',
      'adm.sheetLinkNote': '要修改班表請直接在試算表操作',
      'adm.remind.title': 'LINE 催繳提醒',
      'adm.remind.toggleLabel': '每週自動私訊提醒「下週還沒填完」的人',
      'adm.remind.weekdayLabel': '星期',
      'adm.remind.hourLabel': '時段',
      'adm.remind.hint': '只要下週七天裡有任何一格沒填就會收到私訊（填「排休」也算填了）。同事之間看不到彼此。',
      'adm.saveSettings': '儲存設定',
      'adm.remind.testBtn': '試送給勾選的人',
      'adm.notify.title': '提交通知',
      'adm.notify.notLinked': '尚未連結',
      'adm.notify.desc': '員工按下「送出班表」時，用官方帳號通知你的個人 LINE。',
      'adm.notify.linkBtn': '連結我的 LINE',
      'adm.notify.testBtn': '發送測試通知',
      'adm.notify.unlink': '解除',
      'adm.notify.warnNote': '你必須先把這個官方帳號<b>加為好友</b>，訊息才會送到。沒加好友的話 LINE 不會報錯，只是訊息默默不會出現，所以連結完請務必按一次「發送測試通知」確認。',
      'adm.roster2.title': '員工帳號綁定狀態',
      'adm.roster2.note': 'Email 是員工第一次 Google 登入時自動寫入試算表 C 欄的（該欄在試算表上預設隱藏）。顯示「尚未綁定」代表這位員工還沒用 Google 登入過 —— 從 LINE 進來的員工不需要 Email，所以這裡空著是正常的。',

      'adm.demoWarnBanner': '尚未設定後端／Google 登入，目前為示範模式',
      'adm.demoDataLabel': '示範資料',
      'adm.cantLoadRoster': '無法讀取員工名單：',
      'adm.loadingShifts': '讀取班表中…',
      'adm.cantLoadShifts': '無法讀取班表：',
      'adm.missingMonthSheets': '有 {n} 天所屬的月份分頁尚未建立',
      'adm.table.staffHeader': '員工',
      'adm.table.hoursHeader': '時數',
      'common.offShort': '休',
      'adm.notBound': '尚未綁定',
      'adm.weekday.1': '星期一',
      'adm.weekday.2': '星期二',
      'adm.weekday.3': '星期三',
      'adm.weekday.4': '星期四',
      'adm.weekday.5': '星期五',
      'adm.weekday.6': '星期六',
      'adm.weekday.7': '星期日',
      'adm.hourSlot': '{h} 時台',
      'adm.remind.demoNote': '示範模式：設定不會真的儲存。',
      'adm.remind.statusDisabled': '目前未啟用',
      'adm.remind.backendOutdated': '後端（Apps Script）還沒更新到含有這個功能的版本。請把 <code>apps-script/Code.gs</code> 重新貼上，並「部署 &gt; 管理部署作業」建立新版本。',
      'adm.cantLoadRemindConfig': '無法讀取提醒設定：',
      'adm.remind.statusEnabled': '每{weekday} {hour} 時台',
      'adm.remind.noNextWeekSheet': '下週所屬的月份分頁還沒建立，現在無法計算未提出名單。',
      'adm.nextWeekWord': '下週',
      'adm.remind.allSubmitted': '{range} 全員都填完了，這週不會發出提醒。',
      'adm.remind.previewHead': '{range} 尚未填完：{n} 人',
      'adm.remind.missingDays': '還有 {n} 天沒填',
      'adm.remind.canRemind': '可提醒',
      'adm.remind.cannotRemind': '無法提醒',
      'adm.remind.cannotRemindNote': '「無法提醒」的人還沒用 LINE 開過排班頁，系統不知道要傳給誰。請另外用口頭或群組告知他們開一次。',
      'adm.setup.liff': 'LIFF（員工從 LINE 開班表）',
      'adm.setup.lineGroup': '提醒的 LINE 群組（綁定指令用）',
      'adm.setup.webhookKey': 'Webhook 密鑰',
      'adm.setup.done': '已設定',
      'adm.setup.notDone': '未設定',
      'adm.setup.webhookUrlLabel': 'Webhook URL：',
      'adm.setup.callbackUrlLabel': 'LINE Login 的 callback URL：',
      'adm.setup.webappUrlWarn': 'Script Properties 的 <code>WEBAPP_URL</code> 是空的或格式不對，LINE Login 會失敗。要填 <code>script.google.com/macros/s/…/exec</code>（不是在瀏覽器打開後網址列上的 googleusercontent 網址）。',
      'adm.setup.stepsNote': '設定步驟見 <code>docs/LINE-REMINDER.md</code>。Channel access token 設好之後才能打開自動提醒。',
      'adm.setup.remindExplain1': '提醒是一對一私訊，所以沒用過 LIFF 的人收不到（名單上會標「無法提醒」）。目前已連結 {n} 人。',
      'adm.setup.remindExplainA': '請員工從 LINE 的選單開一次排班頁，開過就會自動連結。',
      'adm.setup.remindExplainB': '設定 LINE Login 之後，員工就能在員工頁自己按一顆按鈕完成連結；在那之前只能請他們在群組裡傳「綁定 你的姓名」。',
      'adm.setup.lastSent': '上次送出：',
      'adm.remind.savedEnabled': '已設定：每{weekday} {hour} 時台自動提醒',
      'adm.remind.savedDisabled': '已關閉自動提醒',
      'adm.remind.pickFirst': '請先在上面的名單勾選 1～2 位當作試送對象。',
      'adm.remind.confirmSend': '現在就傳提醒給這 {n} 位：\n\n{names}\n\n這是真的私訊，不是預覽。要繼續嗎？',
      'adm.sendFailed': '傳送失敗：',
      'adm.remind.allSubmittedNoSend': '全員都填完了，所以沒有送出訊息。',
      'adm.remind.sentResult': '已傳給 {n} 位：{names}。請向對方確認真的有收到 —— 沒加官方帳號好友的話，LINE 不會報錯但訊息不會出現。',
      'adm.notify.on': '已開啟',
      'adm.notify.notSet': '未設定',
      'adm.notify.linkedState': '已連結，會通知到你的 LINE',
      'adm.notify.currentAccount': '目前的收件帳號：{email}',
      'adm.notify.demoCantLink': '示範模式無法連結 LINE。',
      'common.preparing': '準備中…',
      'adm.notify.testSent': '已送出。請打開 LINE 確認有沒有收到；沒收到的話代表還沒加這個官方帳號為好友。',
      'adm.notify.confirmUnlink': '解除後就不會再收到員工送出排班的通知。要解除嗎？',
      'adm.notify.unlinked': '已解除。',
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
