const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

/**
 * Apps Script 側（apps-script/*.gs）の「試算表を触らない関数」を node で確かめる。
 *
 * なぜ必要か：この層は SpreadsheetApp / LockService / PropertiesService に
 * 結合しているので丸ごとはテストできないが、見出しの日付欄の解決・祝日表・
 * 外部検証のブレーカーは純関数なのでここで確かめられる。
 *
 * 仕組み：Code.gs を1つの関数スコープに読み込み、GAS の
 * グローバルはスタブにする。**.gs に新しい GAS グローバルを top-level で
 * 使い始めたら、下の stubs に足す**（落ちたらそれが原因）。
 * Apps Script エディタ側の selfTest() と同じケースを含む（あちらは
 * 貼り直したあとの確認用、こちらは push 前の自動確認用）。
 */
const ROOT = path.join(__dirname, '..');

function loadGas() {
  const code = fs.readFileSync(path.join(ROOT, 'apps-script/Code.gs'), 'utf8');

  const stubs = `
    // 試算表とプロパティだけは「差し替えられるスタブ」にしてある。
    // 既定は今までどおり（SS は無い／プロパティは全部未設定）なので、
    // 使わないテストの見え方は変わらない。使うテストは
    // __setFakeSpreadsheet() / __props で中身を入れる。
    let __fakeSS = null;
    const SpreadsheetApp = { flush() {}, getActiveSpreadsheet: () => __fakeSS, openById: () => __fakeSS };
    // ss_() は一度引いたら __ss にキャッシュして二度と引き直さない（container-bound
    // script の前提では正しい）。テストが差し替えるたびにここで __ss と
    // monthSheet_/headerRow_/getRoster_ のキャッシュも一緒に捨てないと、
    // 前のテストの分頁が次のテストにも見え続けてしまう。
    function __setFakeSpreadsheet(ss) {
      __fakeSS = ss;
      __ss = null;
      Object.keys(__sheetCache).forEach(function (k) { delete __sheetCache[k]; });
      Object.keys(__headerCache).forEach(function (k) { delete __headerCache[k]; });
      Object.keys(__rosterCache).forEach(function (k) { delete __rosterCache[k]; });
    }
    const __props = {};
    const PropertiesService = { getScriptProperties: () => ({
      getProperty: (k) => (k in __props ? __props[k] : null),
      setProperty(k, v) { __props[k] = String(v); },
      deleteProperty(k) { delete __props[k]; },
    }) };
    const LockService = { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) };
    const UrlFetchApp = { fetch: () => ({ getResponseCode: () => 200, getContentText: () => '{}' }) };
    const CacheService = { getScriptCache: () => ({ get: () => null, put() {} }) };
    const ScriptApp = { getProjectTriggers: () => [], newTrigger: () => ({}) };
    const Session = { getScriptTimeZone: () => 'Asia/Taipei' };
    const Logger = { log() {} };
    const HtmlService = { createHtmlOutput: (s) => s };
    const ContentService = { createTextOutput: (s) => ({ setMimeType: () => s }), MimeType: { JSON: 'json' } };
    const Utilities = {
      getUuid: () => 'uuid',
      // todayISO_/tomorrowISO_ は 'yyyy-MM-dd'、通知のログは 'yyyy-MM-dd HH:mm' しか
      // 使わないので、その2トークン集合だけ honor すれば足りる（汎用フォーマッタは不要）。
      formatDate: (d, tz, fmt) => {
        const p2 = (n) => String(n).padStart(2, '0');
        return fmt
          .replace('yyyy', d.getFullYear())
          .replace('MM', p2(d.getMonth() + 1))
          .replace('dd', p2(d.getDate()))
          .replace('HH', p2(d.getHours()))
          .replace('mm', p2(d.getMinutes()));
      },
      base64EncodeWebSafe: () => '',
      newBlob: () => ({ getBytes: () => [] }),
      computeHmacSha256Signature: () => [],
      computeDigest: () => [],
      DigestAlgorithm: { SHA_256: 's' },
      MacAlgorithm: { HMAC_SHA_256: 'h' },
    };
    const MailApp = { sendEmail() {} };
    const GmailApp = {};
    const Drive = {};
  `;
  
  const exported = [
    'parseShiftCell_', 'cellColorStatus_', 'round1_', 'toMin_', 'shiftMinutes_',
    // store-b Phase 2：固定バンド・14日ブロック・年付き分頁
    'SHIFT_BANDS', 'bandsToCellValue_', 'cellValueToBands_',
    'BLOCK_ANCHOR', 'blockIndexOf_', 'blockDatesOf_',
    'monthSheet_', 'createMonthSheet_', 'parseMonthSheetName_',
    'dayShiftList_', 'dayOverlapData_', 'monthMinutesByPerson_', 'confirmedMonthEntries_',
    // store-b Phase 3：API 契約（送出排班の入力解決・ブロック情報）
    'shiftValueFromBody_', 'blockInfoFor_', 'handleSubmitShift_', 'handleBootstrap_',
    // 見出しの土日・祝日の色（データ行には付けない）まわり
    'taiwanHolidayRead_', 'holidayTableStatus_', 'refreshHeaderWeekendHolidayColors_',
    'refreshMonthHeader_', 'clearOldWeekendBg_', 'HEADER_BG',
    // 日付欄の位置は 1 行目から引く（位置で決め打ちしない）
    'monthDayColumnMap_', 'refreshHeaderDowLabels_',
    'TW_HOLIDAYS_BY_YEAR', 'TW_MAKEUP_WORKDAYS_BY_YEAR', 'WEEKEND_HEADER_BG', 'WEEKEND_HEADER_FONT',
    'OLD_SUNDAY_BG_', 'OLD_SATURDAY_BG_',
    // 外部検証のブレーカー（UrlFetch の枠を外から削られないようにする）
    'verifyBreakerOpen_', 'noteVerifyFailure_', 'VERIFY_FAIL_LIMIT', 'VERIFY_TRIP_KEY',
    // 公開の入口そのもの（未知の action を受けないことを守るため）
    'doPost', 'doGet',
    // 差し替え用のスタブ（上の stubs を参照）
    '__setFakeSpreadsheet', '__props',
  ];
  
  const factory = new Function(`
    ${stubs}
    ${code}
    return { ${exported.join(', ')} };
  `);
  
  
  return factory();
}

const g = loadGas();

/** eq(ラベル, 実際, 期待)。selfTest() と同じ並びにして見比べやすくする */
function eqDeep(label, got, want) {
  assert.deepEqual(got, want, label);
}


test('確定色が cellColorStatus_ に意図どおり判定される', () => {
  eqDeep('黄=confirmed', g.cellColorStatus_('#ffe599'), 'confirmed');
  eqDeep('緑=confirmed', g.cellColorStatus_('#b6d7a8'), 'confirmed');
  eqDeep('灰=off', g.cellColorStatus_('#d9d9d9'), 'off');
});

/* ============================================================
 * 見出し（1・2 行目）の土日・祝日の色
 * データ行には色を付けないのが店長の指定。祝日はカレンダー任せなので、
 * **カレンダーが読めなかったとき**の振る舞い（土日だけ赤い＝失敗が
 * 成功に見える）をここで固定しておく。
 * ========================================================== */

/** 標準の 1 行目：A=職稱 B=姓名 C=Email、D 欄から 1..daysInMonth */
function canonicalHeaderRow(daysInMonth) {
  const row = ['職稱', '姓名', 'Email'];
  for (let d = 1; d <= daysInMonth; d++) row.push(d);
  return row;
}

/**
 * 見出しに塗られた色と、書き直された値を覚える分頁のふり。
 * headerRow を渡すと 1 行目を差し替えられる（＝ずれた版面も試せる）。
 * painted は**実際に塗った欄だけ**を数えたいので、getRange では作らない。
 */
function fakeHeaderSheet(name, headerRow) {
  const painted = {};                       // 欄番号 -> { bg, font }
  const wrote = {};                         // 行番号 -> { [欄番号]: 値 }
  const header = headerRow || canonicalHeaderRow(31);
  return {
    painted: painted,
    wrote: wrote,
    header: header,
    getName: () => name,
    getLastColumn: () => header.length,
    getRange(row, col, numRows, numCols) {
      function cell() { return painted[col] || (painted[col] = {}); }
      const api = {
        getValues: () => [header.slice(col - 1, col - 1 + (numCols || 1))],
        setBackground(bg) { cell().bg = bg; return api; },
        setFontColor(fc) { cell().font = fc; return api; },
        setNumberFormat() { return api; },
        setValues(values) {
          const line = wrote[row] || (wrote[row] = {});
          values[0].forEach(function (v, i) { line[col + i] = v; });
          return api;
        },
      };
      return api;
    },
  };
}

const FIRST_DAY_COL = 4;                    // D 欄 = 1 日
const colOf = (day) => FIRST_DAY_COL + day - 1;

test('見出しは土日と祝日だけ赤くなる（2026年12月・組み込みの祝日表）', () => {
  const sheet = fakeHeaderSheet('12月排班班表（test-holiday-ok）');
  g.refreshHeaderWeekendHolidayColors_(sheet, 2026, 12);

  // 2026/12/1 は火曜。土日は 5,6,12,13,19,20,26,27
  eqDeep('12/5（土）は赤', sheet.painted[colOf(5)].bg, g.WEEKEND_HEADER_BG);
  eqDeep('12/6（日）は赤', sheet.painted[colOf(6)].bg, g.WEEKEND_HEADER_BG);
  eqDeep('赤い見出しの字は黒', sheet.painted[colOf(6)].font, g.WEEKEND_HEADER_FONT);
  eqDeep('12/25（行憲紀念日・金）も赤', sheet.painted[colOf(25)].bg, g.WEEKEND_HEADER_BG);
  eqDeep('12/24（平日）は通常色', sheet.painted[colOf(24)].bg, g.HEADER_BG);
  eqDeep('12/1（火）は通常色', sheet.painted[colOf(1)].bg, g.HEADER_BG);
  eqDeep('通常色の見出しは字色を既定に戻す', sheet.painted[colOf(1)].font, null);
  eqDeep('月末までで止まる（31日まで）', Object.keys(sheet.painted).length, 31);
});

test('祝日表の中身（人事行政總處の辦公日曆表どおり）', () => {
  // 外部サービスを読まないので、ここが唯一の出典。年を足したら
  // このテストにも足して「入れ忘れ・打ち間違い」を止める。
  const h2026 = g.TW_HOLIDAYS_BY_YEAR[2026];
  eqDeep('2026 は 22 日', h2026.length, 22);
  eqDeep('2026 元旦', h2026.indexOf('2026-01-01') >= 0, true);
  eqDeep('2026 小年夜（2/15）', h2026.indexOf('2026-02-15') >= 0, true);
  eqDeep('2026 春節の補假（2/20）', h2026.indexOf('2026-02-20') >= 0, true);
  eqDeep('2026 和平紀念日の補假（2/27・金）', h2026.indexOf('2026-02-27') >= 0, true);
  eqDeep('2026 光復節の補假（10/26）', h2026.indexOf('2026-10-26') >= 0, true);
  eqDeep('2026 行憲紀念日（12/25）', h2026.indexOf('2026-12-25') >= 0, true);
  eqDeep('ただの土日は入れない（2026-12-12）', h2026.indexOf('2026-12-12'), -1);

  const h2027 = g.TW_HOLIDAYS_BY_YEAR[2027];
  eqDeep('2027 は 24 日', h2027.length, 24);
  eqDeep('2027 春節は 2/4 から', h2027.indexOf('2027-02-04') >= 0, true);
  eqDeep('2027 春節の補假は 2/10 まで', h2027.indexOf('2027-02-10') >= 0, true);
  eqDeep('2027 行憲紀念日は土曜なので前日が補假（12/24）', h2027.indexOf('2027-12-24') >= 0, true);
  eqDeep('2027 翌年元旦の補假（12/31）', h2027.indexOf('2027-12-31') >= 0, true);

  // 全部 YYYY-MM-DD で、その年のもので、昇順に並んでいること
  Object.keys(g.TW_HOLIDAYS_BY_YEAR).forEach((y) => {
    const list = g.TW_HOLIDAYS_BY_YEAR[y];
    list.forEach((iso) => {
      eqDeep(iso + ' は YYYY-MM-DD', /^\d{4}-\d{2}-\d{2}$/.test(iso), true);
      eqDeep(iso + ' は ' + y + ' 年', iso.slice(0, 4), String(y));
    });
    eqDeep(y + ' 年は昇順・重複なし', list, list.slice().sort().filter((v, i, a) => a.indexOf(v) === i));
  });
});

test('表に無い年は土日だけ赤くなり、status が理由を言う', () => {
  // 外部サービスに繋がないので「黙って祝日が消える」経路はこれだけ。
  // 年を足し忘れたことに気づけるよう、status と whichSpreadsheet で言う。
  const sheet = fakeHeaderSheet('12月排班班表（test-year-missing）');
  eqDeep('2035 は表に無い', !g.TW_HOLIDAYS_BY_YEAR[2035], true);
  g.refreshHeaderWeekendHolidayColors_(sheet, 2035, 12);

  // 2035/12/1 は土曜
  eqDeep('土曜は赤いまま', sheet.painted[colOf(1)].bg, g.WEEKEND_HEADER_BG);
  eqDeep('12/25（火）は塗られない', sheet.painted[colOf(25)].bg, g.HEADER_BG);

  const r = g.taiwanHolidayRead_(new Date(2035, 11, 1), new Date(2036, 0, 1));
  eqDeep('理由に年が出る', r.error.indexOf('2035') >= 0, true);
  eqDeep('祝日は空', Object.keys(r.set).length, 0);
});

test('補班日（振替出勤の土曜）は土曜でも赤くしない', () => {
  // 2026・2027 は補班ゼロ（2025 年下半期の法改正）。制度が戻ったときに
  // 表へ足すだけで効くことを、ここで固定しておく。
  g.TW_MAKEUP_WORKDAYS_BY_YEAR[2026] = ['2026-12-05'];
  const sheet = fakeHeaderSheet('12月排班班表（test-makeup）');
  g.refreshHeaderWeekendHolidayColors_(sheet, 2026, 12);
  g.TW_MAKEUP_WORKDAYS_BY_YEAR[2026] = [];

  eqDeep('補班の 12/5（土）は通常色', sheet.painted[colOf(5)].bg, g.HEADER_BG);
  eqDeep('隣の 12/6（日）は赤いまま', sheet.painted[colOf(6)].bg, g.WEEKEND_HEADER_BG);
  eqDeep('12/25（祝日）も赤いまま', sheet.painted[colOf(25)].bg, g.WEEKEND_HEADER_BG);
});

test('祝日の読み出しは [start, end) の外を混ぜない', () => {
  // ここを間違えると色は合っていても whichSpreadsheet の
  // 「本月 N 天」が年間の数になり、確認の役に立たなくなる。
  const dec = g.taiwanHolidayRead_(new Date(2026, 11, 1), new Date(2027, 0, 1));
  eqDeep('2026年12月は 12/25 だけ', Object.keys(dec.set), ['2026-12-25']);

  const jan = g.taiwanHolidayRead_(new Date(2026, 0, 1), new Date(2026, 1, 1));
  eqDeep('2026年1月は元旦だけ', Object.keys(jan.set), ['2026-01-01']);

  // 年をまたぐ範囲（跨月の鏡像欄が年末に使う形）
  const span = g.taiwanHolidayRead_(new Date(2026, 11, 28), new Date(2027, 0, 4));
  eqDeep('12/28〜1/3 は 2027 元旦だけ', Object.keys(span.set), ['2027-01-01']);
});

test('祝日表の status（今年と来年が入っているか・本月の件数）', () => {
  const st = g.holidayTableStatus_();
  eqDeep('今年（2026）は入っている', st.ok, true);
  eqDeep('入っていればエラーなし', st.error, '');
  // 「本月」の件数（2026年12月なら行憲紀念日の 1 日だけ）
  const now = new Date();
  const thisMonth = g.taiwanHolidayRead_(
    new Date(now.getFullYear(), now.getMonth(), 1),
    new Date(now.getFullYear(), now.getMonth() + 1, 1));
  eqDeep('本月の件数が合う', st.count, Object.keys(thisMonth.set).length);
});

test('旧版が週末に塗った色だけを消す（手で塗った色は触らない・空の名簿は 0）', () => {
  const daysInMonth = 31;
  const roster = [['經理', '王小明', ''], ['內場', '張小龍', '']];
  const bgs = roster.map(() => new Array(daysInMonth).fill('#ffffff'));
  bgs[0][4] = g.OLD_SUNDAY_BG_;             // 旧版の日曜色
  bgs[1][5] = g.OLD_SATURDAY_BG_.toUpperCase();  // 大文字でも消す
  bgs[0][6] = '#ffe599';                    // 店長が手で塗った確定の黄色

  let written = null;
  const sheet = {
    getName: () => '12月排班班表（test-clear-old）',
    getLastRow: () => 2 + roster.length,
    getLastColumn: () => 3 + daysInMonth,
    getRange(row, col) {
      if (row === 1) return { getValues: () => [canonicalHeaderRow(daysInMonth)] };
      if (col === 1) return { getValues: () => roster };
      return {
        getBackgrounds: () => bgs.map((r) => r.slice()),
        setBackgrounds(next) { written = next; },
      };
    },
  };

  eqDeep('消した数を返す', g.clearOldWeekendBg_(sheet, 2026, 12), 2);
  eqDeep('旧版の日曜色は白（null）に戻る', written[0][4], null);
  eqDeep('旧版の土曜色も戻る', written[1][5], null);
  eqDeep('手で塗った黄色は残る', written[0][6], '#ffe599');

  const empty = {
    getName: () => '12月排班班表（test-clear-empty）',
    getLastRow: () => 2,                    // 名簿が 1 人もいない
    getRange() { throw new Error('名簿が空なら色は読まないはず'); },
  };
  eqDeep('名簿が空なら undefined ではなく 0', g.clearOldWeekendBg_(empty, 2026, 12), 0);
});

/* ============================================================
 * 日付欄の位置は「1 行目の見出し」だけが決める
 * ------------------------------------------------------------
 * 2026-12 の事故の再発防止。分頁に欄を 1 本挿すと「D 欄＝1 日」は崩れるが、
 * 読み書き（dayColumn_）は 1 行目を見るので壊れない。見出しのラベルと色だけ
 * が位置で決め打ちされていたため、1 行目を位置で振り直した結果、見出しと
 * データが 1 日ずれて、全員の希望が別の日の欄として読み書きされた。
 * ========================================================== */

test('標準の版面は D 欄から 1 日', () => {
  const map = g.monthDayColumnMap_(canonicalHeaderRow(31), 31);
  eqDeep('1 日は D 欄（4）', map.cols[1], 4);
  eqDeep('31 日は AH 欄（34）', map.cols[31], 34);
  eqDeep('異常なし', map.problems, []);
});

test('ずれた版面でも、日付欄は 1 行目から引く', () => {
  // D 欄に手で足した「11/30」があり、1 日は E 欄から始まる版面（本番で起きた形）
  const header = ['職稱', '姓名', 'Email', '11/30'].concat(canonicalHeaderRow(31).slice(3));
  const map = g.monthDayColumnMap_(header, 31);
  eqDeep('1 日は E 欄（5）', map.cols[1], 5);
  eqDeep('31 日は AI 欄（35）', map.cols[31], 35);
  eqDeep('ずれていること自体は異常ではない', map.problems, []);
});

test('日付の重複・欠けは黙って直さずに報告する', () => {
  const dup = canonicalHeaderRow(31).concat([31]);   // 末尾に 31 の複製（事故の残骸）
  const r1 = g.monthDayColumnMap_(dup, 31);
  eqDeep('重複しても一番左の欄を使う', r1.cols[31], 34);
  eqDeep('重複を 1 件報告する', r1.problems.length, 1);
  eqDeep('どの日かを言う', r1.problems[0].indexOf('31') >= 0, true);

  const missing = canonicalHeaderRow(31);
  missing[3 + 7 - 1] = '';                           // 7 日の見出しが消えている
  const r2 = g.monthDayColumnMap_(missing, 31);
  eqDeep('欠けた日は勝手に埋めない', r2.cols[7], undefined);
  eqDeep('欠けを報告する', r2.problems.length, 1);
  eqDeep('どの日かを言う', r2.problems[0].indexOf('7') >= 0, true);
});

test('日付に読めない見出しは日付欄にしない（跨月の鏡像・日付オブジェクト）', () => {
  const header = canonicalHeaderRow(30).concat(['12/1', '12/2', new Date(2026, 11, 3)]);
  const map = g.monthDayColumnMap_(header, 30);
  eqDeep('30 日ぶんだけ', Object.keys(map.cols).length, 30);
  eqDeep('1 日は D 欄のまま', map.cols[1], 4);
  eqDeep('異常なし', map.problems, []);
});

test('見出しの更新は 1 行目を書き換えない（2026-12 の事故の再発防止）', () => {
  const header = ['職稱', '姓名', 'Email', '11/30'].concat(canonicalHeaderRow(31).slice(3));
  const sheet = fakeHeaderSheet('12月排班班表（test-shifted）', header);

  const problems = g.refreshMonthHeader_(sheet, 2026, 12);

  eqDeep('異常なし', problems, []);
  eqDeep('1 行目は 1 回も書かない', sheet.wrote[1], undefined);
  eqDeep('12/1（火）の星期は E 欄', sheet.wrote[2][5], '二');
  eqDeep('12/7（月）の星期は K 欄', sheet.wrote[2][11], '一');
  eqDeep('12/31（木）の星期は AI 欄', sheet.wrote[2][35], '四');
  eqDeep('手で足した 11/30 の欄は書き換えない', sheet.wrote[2][4], undefined);
  eqDeep('12/5（土）は I 欄が赤', sheet.painted[9].bg, g.WEEKEND_HEADER_BG);
  eqDeep('12/6（日）は J 欄が赤', sheet.painted[10].bg, g.WEEKEND_HEADER_BG);
  eqDeep('12/25（祝日）は AC 欄が赤', sheet.painted[29].bg, g.WEEKEND_HEADER_BG);
  eqDeep('11/30 の欄は塗らない', sheet.painted[4], undefined);
});

test('星期ラベルは毎回その年で書き直す（年を越した分頁の使い回し）', () => {
  // 分頁名に年が無いので、去年作った分頁がそのまま今年の同じ月として使われる。
  // 2025/12/1=月、2026/12/1=火。ラベルと色は必ず同じ (year, month) から出す。
  const sheet = fakeHeaderSheet('12月排班班表（test-dow-year）');
  g.refreshMonthHeader_(sheet, 2026, 12);
  eqDeep('2026/12/1 は火曜', sheet.wrote[2][4], '二');
  eqDeep('2026/12/31 は木曜', sheet.wrote[2][34], '四');
});

test('標題列の異常は refreshMonthHeader_ が返す（呼び出し側が名指しで言う）', () => {
  const sheet = fakeHeaderSheet('12月排班班表（test-problem）',
    canonicalHeaderRow(31).concat([31]));
  const problems = g.refreshMonthHeader_(sheet, 2026, 12);
  eqDeep('報告は 1 件', problems.length, 1);
  eqDeep('重複した 31 を言う', problems[0].indexOf('31') >= 0, true);
  eqDeep('それでも星期は書く', sheet.wrote[2][4], '二');
});

/* ============================================================
 * 外部検証（tokeninfo / LINE verify）のブレーカー
 * API_TOKEN は公開されているので、ここが唯一「UrlFetch の 1 日枠を
 * 外から削られない」ための砦になる。
 * ========================================================== */

/** CacheService.getScriptCache() のふり（TTL は無視する） */
function fakeCache() {
  const store = {};
  return {
    store: store,
    get: (k) => (k in store ? store[k] : null),
    put(k, v) { store[k] = String(v); },
  };
}

test('失敗が閾値に達するまではブレーカーを開かない', () => {
  const cache = fakeCache();
  eqDeep('最初は閉じている', g.verifyBreakerOpen_(cache), false);

  for (let i = 0; i < g.VERIFY_FAIL_LIMIT - 1; i++) g.noteVerifyFailure_(cache);
  eqDeep('閾値の1回前はまだ閉じている', g.verifyBreakerOpen_(cache), false);

  g.noteVerifyFailure_(cache);
  eqDeep('閾値に達したら開く', g.verifyBreakerOpen_(cache), true);
});

test('ブレーカーは Google と LINE で同じ鍵を共有する（UrlFetch 枠は 1 つ）', () => {
  const cache = fakeCache();
  for (let i = 0; i < g.VERIFY_FAIL_LIMIT; i++) g.noteVerifyFailure_(cache);
  eqDeep('トリップの鍵が立つ', cache.get(g.VERIFY_TRIP_KEY), '1');

  // 鍵が消えた（＝TTL 切れ）ら、また外へ出られる
  delete cache.store[g.VERIFY_TRIP_KEY];
  eqDeep('TTL が切れれば閉じる', g.verifyBreakerOpen_(cache), false);
});

/* ============================================================
 * store-b Phase 2 — バックエンド基盤（固定バンド・14日ブロック・年付き分頁）
 * Q6: 24:00 は遅番の終値として通す（翌日 0 時を同日欄の終わりとして書く）。
 * ========================================================== */

test('toMin_ は 24:00 を1440分として受け入れる（isHHMM_ は Q16 で廃止）', () => {
  // Q16 で送出 API が bands 契約に一本化され、生の時刻文字列を検証していた
  // isHHMM_ の唯一の呼び出し元（handleSubmitShift_ 旧経路）が消えたため、
  // isHHMM_ 自体を削除した（死んだ関門を残さない）。toMin_ はバンドの時刻
  // （SHIFT_BANDS 由来で形が保証済み）を分に変換する経路としてまだ使う。
  eqDeep('24:00 は1440分', g.toMin_('24:00'), 1440);
  eqDeep('23:59 は1439分', g.toMin_('23:59'), 1439);
});

/* ------------------------------------------------------------
 * SHIFT_BANDS（Q19）と、API バンドID ⇔ セル文字列の変換（Q16/Q30）
 * ---------------------------------------------------------- */

test('SHIFT_BANDS は3バンド固定（ランチ・早番・遅番）', () => {
  eqDeep('ランチ 10:00-15:00', g.SHIFT_BANDS.lunch, ['10:00', '15:00']);
  eqDeep('早番 17:00-24:00', g.SHIFT_BANDS.early, ['17:00', '24:00']);
  eqDeep('遅番 00:00-06:00', g.SHIFT_BANDS.late, ['00:00', '06:00']);
  eqDeep('declared順はランチ→早番→遅番', Object.keys(g.SHIFT_BANDS), ['lunch', 'early', 'late']);
});

test('bandsToCellValue_：単一バンドはゼロ埋め2行', () => {
  eqDeep('遅番のみ', g.bandsToCellValue_(['late']), '00:00\n06:00');
});

test('bandsToCellValue_：複数バンドは declared 順（選んだ順ではない）で並べる', () => {
  eqDeep('早番→ランチの順で渡してもランチが先', g.bandsToCellValue_(['early', 'lunch']),
    '10:00\n15:00\n17:00\n24:00');
});

test('bandsToCellValue_：未知のバンドIDや空は null（fail-closed の土台）', () => {
  eqDeep('未知のID', g.bandsToCellValue_(['lunch', 'nightowl']), null);
  eqDeep('空配列', g.bandsToCellValue_([]), null);
  eqDeep('非配列', g.bandsToCellValue_(undefined), null);
});

test('cellValueToBands_：時刻ペアをバンドIDに解決する', () => {
  eqDeep('単一バンド（ランチ）', g.cellValueToBands_('10:00\n15:00'),
    [{ id: 'lunch', start: '10:00', end: '15:00' }]);
  eqDeep('2バンド（ランチ＋早番）', g.cellValueToBands_('10:00\n15:00\n17:00\n24:00'), [
    { id: 'lunch', start: '10:00', end: '15:00' },
    { id: 'early', start: '17:00', end: '24:00' },
  ]);
  eqDeep('定義どおりでない時刻は id:null で寛容に読む', g.cellValueToBands_('9:00\n12:00'),
    [{ id: null, start: '09:00', end: '12:00' }]);
  eqDeep('空は空配列', g.cellValueToBands_(''), []);
  eqDeep('奇数個の余りは捨てる', g.cellValueToBands_('10:00\n15:00\n17:00'),
    [{ id: 'lunch', start: '10:00', end: '15:00' }]);
});

/* ------------------------------------------------------------
 * parseShiftCell_（Q7）：戻り値を {off, bands, text} に一本化
 * ---------------------------------------------------------- */

test('parseShiftCell_：単一バンド', () => {
  eqDeep('ランチだけ', g.parseShiftCell_('10:00\n15:00'),
    { off: false, bands: [{ id: 'lunch', start: '10:00', end: '15:00' }], text: '10:00 15:00' });
});

test('parseShiftCell_：複数バンド（2つ目以降が消えないことを固定する）', () => {
  const got = g.parseShiftCell_('10:00\n15:00\n17:00\n24:00');
  eqDeep('off は false', got.off, false);
  eqDeep('bands は2件（ランチ＋早番）', got.bands, [
    { id: 'lunch', start: '10:00', end: '15:00' },
    { id: 'early', start: '17:00', end: '24:00' },
  ]);
  eqDeep('text は両方を含む', got.text, '10:00 15:00 / 17:00 24:00');
});

test('parseShiftCell_：休み・空欄・読めない文字', () => {
  // Q30: セルに書く正式な形は「休み」。「排休」「day off」は後方互換として
  // 寛容に読むだけで、書き込み・表示の正は常に「休み」に揃える。
  eqDeep('休み（Q30の正式表記）', g.parseShiftCell_('休み'), { off: true, bands: [], text: '休み' });
  eqDeep('排休（後方互換）も休み扱いになる', g.parseShiftCell_('排休'), { off: true, bands: [], text: '休み' });
  eqDeep('day off（後方互換）', g.parseShiftCell_('day off').off, true);
  eqDeep('空欄は null', g.parseShiftCell_(''), null);
  eqDeep('null は null', g.parseShiftCell_(null), null);
  eqDeep('時刻として読めない文字は null', g.parseShiftCell_('公休'), null);
});

/* ------------------------------------------------------------
 * shiftMinutes_：複数バンドの合計分数（最大の事故リスク＝黙って消えること）
 * ---------------------------------------------------------- */

test('shiftMinutes_：単一バンドは従来どおり', () => {
  eqDeep('ランチ=300分', g.shiftMinutes_(g.parseShiftCell_('10:00\n15:00')), 300);
});

test('shiftMinutes_：複数バンドは合計する（2つ目以降が消えない）', () => {
  // ランチ(300) + 早番(420) = 720分。2つ目のバンドが抜け落ちると300分になる。
  eqDeep('ランチ＋早番=720分', g.shiftMinutes_(g.parseShiftCell_('10:00\n15:00\n17:00\n24:00')), 720);
  // 3バンド全選択（Q20/Q49 の18時間警告の対象）＝300+420+360=1080分
  eqDeep('3バンド全選択=1080分',
    g.shiftMinutes_(g.parseShiftCell_('10:00\n15:00\n17:00\n24:00\n00:00\n06:00')), 1080);
});

test('shiftMinutes_：排休・空は0分', () => {
  eqDeep('排休は0分', g.shiftMinutes_(g.parseShiftCell_('排休')), 0);
  eqDeep('null は0分', g.shiftMinutes_(null), 0);
});

/* ------------------------------------------------------------
 * 14日ブロック（Q18/Q23/Q27）：BLOCK_ANCHOR からの固定14日刻み。
 * ISO週の偶奇は使わない（2026-12-28 は奇週、2027-01-04 も奇週で破綻するため）。
 * ---------------------------------------------------------- */

test('BLOCK_ANCHOR は 2026-12-28（月）', () => {
  eqDeep('アンカー日', g.BLOCK_ANCHOR, '2026-12-28');
});

test('blockIndexOf_：アンカー当日と、年をまたぐ14日ぶんは同じブロック', () => {
  eqDeep('アンカー当日はブロック0', g.blockIndexOf_('2026-12-28'), 0);
  eqDeep('年またぎの1/1もブロック0', g.blockIndexOf_('2027-01-01'), 0);
  eqDeep('ブロック0の最終日(1/10)もブロック0', g.blockIndexOf_('2027-01-10'), 0);
  eqDeep('ブロック0の翌日(1/11)はブロック1', g.blockIndexOf_('2027-01-11'), 1);
  eqDeep('アンカーの前日(12/27)は前のブロック(-1)', g.blockIndexOf_('2026-12-27'), -1);
});

test('blockDatesOf_：14日ぶんを昇順で返す。年またぎでも日付が正しく解決される', () => {
  const block0 = g.blockDatesOf_(0);
  eqDeep('14日ぶん', block0.length, 14);
  eqDeep('初日はアンカー', block0[0], '2026-12-28');
  eqDeep('最終日は1/10（年またぎ）', block0[13], '2027-01-10');
  eqDeep('年またぎの中身も正しい（12/31→1/1が連続）',
    [block0[3], block0[4]], ['2026-12-31', '2027-01-01']);

  const blockMinus1 = g.blockDatesOf_(-1);
  eqDeep('前のブロックの初日', blockMinus1[0], '2026-12-14');
  eqDeep('前のブロックの最終日はアンカーの前日', blockMinus1[13], '2026-12-27');
});

test('blockIndexOf_ と blockDatesOf_ は往復する', () => {
  const dates = g.blockDatesOf_(3);
  dates.forEach(function (iso) {
    assert.equal(g.blockIndexOf_(iso), 3, iso + ' はブロック3のはず');
  });
});

/* ------------------------------------------------------------
 * 名簿＋日付欄を持つ分頁のふり（Q48 未実施なので A=職稱/B=姓名/C=Email のまま）。
 * monthSheet_ 経由で locateDate_ が見つけられるよう __setFakeSpreadsheet に登録する。
 * __sheetCache 等は g 全体で使い回しなので、テストごとに別の (year, month) /
 * 分頁名を使ってキャッシュ衝突を避ける。
 * ---------------------------------------------------------- */
function fakeMonthSheet(name, daysInMonth, people) {
  const header = ['職稱', '姓名', 'Email'];
  for (let d = 1; d <= daysInMonth; d++) header.push(d);
  const overwritten = {};   // row -> col -> value。setValue で書いた分だけ上書きして読み戻す。

  function cellAt(row, col) {
    if ((overwritten[row] || {}).hasOwnProperty(col)) return overwritten[row][col];
    if (row === 1) return header[col - 1];
    if (row === 2) return '';
    const person = people[row - STAFF_START_ROW_];
    if (!person) return '';
    if (col === 2) return person.name;
    if (col <= 3) return '';
    const day = col - 3;
    return (person.cells && person.cells[day]) || '';
  }
  function colorAt(row, col) {
    const person = people[row - STAFF_START_ROW_];
    if (!person || col <= 3) return '#ffffff';
    const day = col - 3;
    return (person.colors && person.colors[day]) || '#ffffff';
  }
  function slice(row, col, numRows, numCols, fn) {
    const out = [];
    for (let r = 0; r < numRows; r++) {
      const line = [];
      for (let c = 0; c < numCols; c++) line.push(fn(row + r, col + c));
      out.push(line);
    }
    return out;
  }

  return {
    getName: () => name,
    getLastRow: () => STAFF_START_ROW_ - 1 + people.length,
    getLastColumn: () => header.length,
    getRange(row, col, numRows, numCols) {
      numRows = numRows || 1; numCols = numCols || 1;
      return {
        getValues: () => slice(row, col, numRows, numCols, cellAt),
        getDisplayValues: () => slice(row, col, numRows, numCols, cellAt),
        getDisplayValue: () => cellAt(row, col),
        getBackgrounds: () => slice(row, col, numRows, numCols, colorAt),
        setValue(v) { (overwritten[row] || (overwritten[row] = {}))[col] = v; },
      };
    },
  };
}
const STAFF_START_ROW_ = 3;   // Code.gs の STAFF_START_ROW と同じ値（直接は export していない）

function fakeSpreadsheetWithSheet(sheet) {
  return {
    getSheetByName: (nm) => (nm === sheet.getName() ? sheet : null),
    getSheets: () => [sheet],
    getSpreadsheetTimeZone: () => 'Asia/Taipei',
  };
}

/* ------------------------------------------------------------
 * dayShiftList_：複数バンドは1人が複数行になる（2つ目以降が消えない）
 * ---------------------------------------------------------- */

test('dayShiftList_：複数バンドの人は開始時刻ごとに別の行として出る', () => {
  const sheet = fakeMonthSheet('2027/3月排班班表', 5, [
    { name: '王大明', cells: { 2: '10:00\n15:00\n17:00\n24:00' } },  // ランチ＋早番
    { name: '李小華', cells: { 2: '17:00\n24:00' } },                  // 早番のみ
    { name: '張小龍', cells: { 2: '排休' } },
  ]);
  g.__setFakeSpreadsheet(fakeSpreadsheetWithSheet(sheet));

  const list = g.dayShiftList_('2027-03-02');
  eqDeep('排休は除外して3人ぶんにならない', list.length, 3);
  // 同じ時段（17:00-24:00）はソートが安定なので、名簿・バンドを読んだ順
  // （王大明の2つ目のバンド → 李小華）がそのまま残る。
  eqDeep('開始時刻の早い順', list.map((p) => p.name + ' ' + p.start + '-' + p.end), [
    '王大明 10:00-15:00',
    '王大明 17:00-24:00',
    '李小華 17:00-24:00',
  ]);
});

/* ------------------------------------------------------------
 * dayOverlapData_：バンドIDの集合積（rangesOverlap_ の時間区間演算を置換）
 * ---------------------------------------------------------- */

test('dayOverlapData_：2つ目のバンド（早番）だけが重なる同僚も matches に入る', () => {
  const sheet = fakeMonthSheet('2027/4月排班班表', 5, [
    { name: '本人', cells: { 2: '10:00\n15:00\n17:00\n24:00' } },  // ランチ＋早番
    { name: '早番だけ同じ', cells: { 2: '17:00\n24:00' } },          // 早番のみ→一致
    { name: 'ランチだけ同じ', cells: { 2: '10:00\n15:00' } },        // ランチのみ→一致
    { name: '遅番は重ならない', cells: { 2: '00:00\n06:00' } },      // 一致しない
    { name: '排休の人', cells: { 2: '排休' } },
  ]);
  g.__setFakeSpreadsheet(fakeSpreadsheetWithSheet(sheet));

  const day = g.dayOverlapData_({ name: '本人' }, '2027-04-02');
  const matchNames = day.matches.map((m) => m.name).sort();
  eqDeep('早番一致・ランチ一致の2人だけが matches',
    matchNames, ['ランチだけ同じ', '早番だけ同じ'].sort());
  eqDeep('all には排休の人も含めて4人（自分を除く）', day.all.length, 4);
});

/* ------------------------------------------------------------
 * confirmedMonthEntries_ / monthMinutesByPerson_：
 * 複数バンドの合計分数が消えないことを、試算表を経由した経路でも固定する
 * ---------------------------------------------------------- */

test('confirmedMonthEntries_：確定日の複数バンドが bands として残り、分数も合計される', () => {
  const sheet = fakeMonthSheet('2027/5月排班班表', 3, [
    {
      name: '本人',
      cells: { 1: '10:00\n15:00\n17:00\n24:00', 2: '排休', 3: '00:00\n06:00' },
      colors: { 1: '#ffe599', 2: '#d9d9d9', 3: '#ffffff' },  // 3日目は未確定（色なし）
    },
  ]);
  const entries = g.confirmedMonthEntries_(sheet, '本人', 3);
  eqDeep('確定した1日ぶんだけ（排休・未確定は除く）', entries.length, 1);
  eqDeep('bands に2件とも残る', entries[0].bands, [
    { id: 'lunch', start: '10:00', end: '15:00' },
    { id: 'early', start: '17:00', end: '24:00' },
  ]);
  eqDeep('分数は合計720分（300+420）', entries[0].minutes, 720);
});

/* ------------------------------------------------------------
 * monthSheet_ / parseMonthSheetName_：分頁名は西暦4桁プレフィックス固定（Q41）
 * ---------------------------------------------------------- */

test('parseMonthSheetName_：西暦4桁だけを受理し、年なし・民國年は拒否する', () => {
  eqDeep('西暦4桁は通る', g.parseMonthSheetName_('2027/1月排班班表'), { year: 2027, month: 1 });
  eqDeep('年なしは拒否（fail-fast）', g.parseMonthSheetName_('1月排班班表'), null);
  eqDeep('民國年（3桁）は拒否', g.parseMonthSheetName_('115/1月排班班表'), null);
  eqDeep('13月は拒否', g.parseMonthSheetName_('2027/13月排班班表'), null);
  eqDeep('排班班表以外は null', g.parseMonthSheetName_('工作表1'), null);
});

test('monthSheet_：年なしの分頁があっても見つけない（年付きだけを探す）', () => {
  const yearless = fakeMonthSheet('1月排班班表', 5, []);
  g.__setFakeSpreadsheet(fakeSpreadsheetWithSheet(yearless));
  eqDeep('年なし分頁は見つからない', g.monthSheet_(2027, 1), null);
});

/* ------------------------------------------------------------
 * createMonthSheet_：12月→翌年1月が同じ試算表に共存できる（Q37/Q41/Phase2項目8）
 * ---------------------------------------------------------- */

/** createMonthSheet_ が呼ぶ一通りの Range/Sheet メソッドを素通りさせる、ごく薄い分頁のふり */
function fakeChainSheet(name) {
  const wrote = {};               // row -> col -> value
  let maxCol = 0, maxRow = 0;
  function writeAt(row, col, value) {
    (wrote[row] || (wrote[row] = {}))[col] = value;
    if (col > maxCol) maxCol = col;
    if (row > maxRow) maxRow = row;
  }
  function readAt(row, col) {
    const v = (wrote[row] || {})[col];
    return v === undefined ? '' : v;
  }
  function makeRange(row, col, numRows, numCols) {
    numRows = numRows || 1; numCols = numCols || 1;
    const api = new Proxy({}, {
      get(_target, prop) {
        if (prop === 'setValue') return (v) => { writeAt(row, col, v); return api; };
        if (prop === 'setValues') return (vals) => {
          for (let r = 0; r < vals.length; r++) {
            for (let c = 0; c < vals[r].length; c++) writeAt(row + r, col + c, vals[r][c]);
          }
          return api;
        };
        if (prop === 'getValues' || prop === 'getDisplayValues') return () => {
          const out = [];
          for (let r = 0; r < numRows; r++) {
            const line = [];
            for (let c = 0; c < numCols; c++) line.push(readAt(row + r, col + c));
            out.push(line);
          }
          return out;
        };
        if (prop === 'getBackgrounds') return () =>
          Array.from({ length: numRows }, () => Array(numCols).fill(null));
        // setBackground / setFontColor / setFontWeight / setHorizontalAlignment /
        // setVerticalAlignment / setFontSize / setWrap / setNumberFormat ...
        // はすべて自分を返すだけのチェーン可能な no-op でよい（版面の確認は対象外）。
        return (..._args) => api;
      },
    });
    return api;
  }
  return {
    getName: () => name,
    getRange: (row, col, numRows, numCols) => makeRange(row, col, numRows, numCols),
    getLastColumn: () => maxCol,
    getLastRow: () => maxRow,
    getMaxColumns: () => Math.max(maxCol, 40),
    hideColumns() {}, setColumnWidth() {}, setRowHeights() {},
    setFrozenRows() {}, setFrozenColumns() {}, deleteColumns() {},
  };
}

function fakeEmptySpreadsheet() {
  const sheets = {};
  return {
    getSheetByName: (nm) => sheets[nm] || null,
    getSheets: () => Object.values(sheets),
    getSpreadsheetTimeZone: () => 'Asia/Taipei',
    insertSheet(nm) {
      const sh = fakeChainSheet(nm);
      sheets[nm] = sh;
      return sh;
    },
  };
}

test('createMonthSheet_：12月と翌年1月を同じ試算表に作っても名前が衝突しない', () => {
  const ss = fakeEmptySpreadsheet();
  g.__setFakeSpreadsheet(ss);

  const dec = g.createMonthSheet_(ss, 2026, 12);
  const jan = g.createMonthSheet_(ss, 2027, 1);
  eqDeep('12月は西暦4桁つき', dec, '2026/12月排班班表');
  eqDeep('翌年1月も西暦4桁つき（12月と別物）', jan, '2027/1月排班班表');
  eqDeep('両方とも実在する', [!!ss.getSheetByName(dec), !!ss.getSheetByName(jan)], [true, true]);
});

test('createMonthSheet_：同じ分頁が既にあれば作り直さない（冪等）', () => {
  const ss = fakeEmptySpreadsheet();
  g.__setFakeSpreadsheet(ss);
  const first = g.createMonthSheet_(ss, 2027, 2);
  const second = g.createMonthSheet_(ss, 2027, 2);
  eqDeep('1回目は名前を返す', first, '2027/2月排班班表');
  eqDeep('2回目は null（上書きしない）', second, null);
});

test('monthMinutesByPerson_：月内の複数バンド日を合計しても2つ目が消えない', () => {
  const sheet = fakeMonthSheet('2027/6月排班班表', 3, [
    { name: '本人', cells: { 1: '10:00\n15:00\n17:00\n24:00', 2: '10:00\n15:00', 3: '排休' } },
  ]);
  const rows = g.monthMinutesByPerson_(sheet, 3);
  // 1日目=720分（ランチ+早番）、2日目=300分（ランチのみ）、3日目=排休で0
  eqDeep('合計1020分（2つ目のバンドが消えていたら720分で止まる）', rows[0].minutes, 1020);
  eqDeep('出勤日数は2日', rows[0].days, 2);
  eqDeep('排休は1日', rows[0].offDays, 1);
});

/* ============================================================
 * store-b Phase 3 — API 契約（Q16）
 * フロントは {date, bands:[...]} / {date, off:true} / {date, clear:true} を送る。
 * 未知のバンドIDは bad_band で拒否（fail-closed）。
 * ========================================================== */

/* ------------------------------------------------------------
 * shiftValueFromBody_：送出 API の入力 → セルに書く値（純関数）
 * ---------------------------------------------------------- */

test('shiftValueFromBody_：bands は declared 順のセル文字列になる', () => {
  eqDeep('ランチ＋早番（選んだ順ではなく declared 順）',
    g.shiftValueFromBody_({ date: '2027-01-05', bands: ['early', 'lunch'] }),
    { ok: true, value: '10:00\n15:00\n17:00\n24:00' });
  eqDeep('遅番のみ',
    g.shiftValueFromBody_({ date: '2027-01-05', bands: ['late'] }),
    { ok: true, value: '00:00\n06:00' });
});

test('shiftValueFromBody_：未知のバンドIDは bad_band で拒否する（fail-closed）', () => {
  eqDeep('存在しないID', g.shiftValueFromBody_({ bands: ['lunch', 'nightowl'] }),
    { ok: false, error: 'bad_band' });
});

test('shiftValueFromBody_：bands が空・無指定は missing_bands', () => {
  eqDeep('空配列', g.shiftValueFromBody_({ bands: [] }), { ok: false, error: 'missing_bands' });
  eqDeep('bands キーそのものが無い', g.shiftValueFromBody_({}), { ok: false, error: 'missing_bands' });
});

test('shiftValueFromBody_：off は正式表記「休み」を書く', () => {
  eqDeep('off:true', g.shiftValueFromBody_({ off: true }), { ok: true, value: '休み' });
});

test('shiftValueFromBody_：clear は空文字で消す', () => {
  eqDeep('clear:true', g.shiftValueFromBody_({ clear: true }), { ok: true, value: '' });
});

test('shiftValueFromBody_：優先順位は clear > off > bands', () => {
  eqDeep('clear と off が両方立っていたら clear が勝つ',
    g.shiftValueFromBody_({ clear: true, off: true }), { ok: true, value: '' });
  eqDeep('off と bands が両方立っていたら off が勝つ',
    g.shiftValueFromBody_({ off: true, bands: ['lunch'] }), { ok: true, value: '休み' });
});

/* ------------------------------------------------------------
 * blockInfoFor_：今期／次期ブロックの日付配列・期首日（Q38/handleBootstrap_用）
 * ---------------------------------------------------------- */

test('blockInfoFor_：今期と次期のブロックを返す（年またぎも正しい）', () => {
  const info = g.blockInfoFor_('2026-12-28');
  eqDeep('今期はブロック0', info.current.index, 0);
  eqDeep('今期の初日', info.current.start, '2026-12-28');
  eqDeep('今期は14日ぶん', info.current.dates.length, 14);
  eqDeep('次期はブロック1', info.next.index, 1);
  eqDeep('次期の初日（今期の翌日）', info.next.start, '2027-01-11');
  eqDeep('次期も14日ぶん', info.next.dates.length, 14);
});

test('blockInfoFor_：ブロックの途中の日付でも同じ今期を指す', () => {
  const info = g.blockInfoFor_('2027-01-05');
  eqDeep('ブロック0の途中でも今期はブロック0', info.current.index, 0);
  eqDeep('今期の初日は変わらずアンカー日', info.current.start, '2026-12-28');
});

/* ------------------------------------------------------------
 * handleBootstrap_：員工頁の bootstrap 応答に shiftBands・block を同梱する
 * （レビュー指摘：この同梱自体を確かめるテストが無かった）。
 * dates/thisDates を付けないので employeeWeekData_ 側（名簿）には触れず、
 * shiftBands・block だけを確かめる。
 * ---------------------------------------------------------- */

test('handleBootstrap_：員工には shiftBands とブロック情報（今期/次期）を同梱する', () => {
  g.__setFakeSpreadsheet(fakeEmptySpreadsheet());
  const result = JSON.parse(g.handleBootstrap_({ role: 'employee', name: '本人' }, {}));
  eqDeep('ok:true', result.ok, true);
  eqDeep('shiftBands は SHIFT_BANDS そのもの', result.shiftBands, g.SHIFT_BANDS);
  eqDeep('block.current/next がある', [!!result.block.current, !!result.block.next], [true, true]);
  eqDeep('block.current は14日ぶん', result.block.current.dates.length, 14);
  eqDeep('block.next は今期の翌ブロック', result.block.next.index, result.block.current.index + 1);
});

test('handleBootstrap_：dates/thisDates を省略したら block の今期/次期で代替する', () => {
  // レビュー指摘：block を配る目的は前端が BLOCK_ANCHOR を自前で持たずに
  // 済むことだが、dates/thisDates を省略したら何も返らないのでは
  // その目的を果たせない。省略時は block.next/current の日付で埋める。
  g.__setFakeSpreadsheet(fakeEmptySpreadsheet());
  const result = JSON.parse(g.handleBootstrap_({ role: 'employee', name: '本人' }, {}));
  eqDeep('dates を省略しても week が付く', 'week' in result, true);
  eqDeep('week は block.next と同じ14日ぶん', Object.keys(result.week.errors).length, 14);
  eqDeep('thisDates を省略しても confirmed が付く', 'confirmed' in result, true);
  eqDeep('confirmed は block.current と同じ14日ぶん', Object.keys(result.confirmed.errors).length, 14);
});

test('handleBootstrap_：未綁定・純管理員には shiftBands/block を付けない', () => {
  g.__setFakeSpreadsheet(fakeEmptySpreadsheet());
  const result = JSON.parse(g.handleBootstrap_({ role: 'admin' }, {}));
  eqDeep('shiftBands は無い', 'shiftBands' in result, false);
  eqDeep('block も無い', 'block' in result, false);
});

/* ------------------------------------------------------------
 * handleSubmitShift_：bad_band は拒否してセルを書き換えない（fail-closed を
 * 実際の書き込み経路で固定する）。既存の Script Lock 経路はそのまま使う。
 * ---------------------------------------------------------- */

test('handleSubmitShift_：bad_band はセルを書き換えずに拒否を返す', () => {
  const sheet = fakeMonthSheet('2027/7月排班班表', 5, [
    { name: '本人', cells: { 2: '10:00\n15:00' } },   // 既存値＝ランチ
  ]);
  g.__setFakeSpreadsheet(fakeSpreadsheetWithSheet(sheet));

  const result = JSON.parse(g.handleSubmitShift_(
    { role: 'employee', name: '本人' },
    { date: '2027-07-02', bands: ['lunch', 'nightowl'] }
  ));
  eqDeep('bad_band で拒否', result, { ok: false, error: 'bad_band' });
  eqDeep('セルは書き換わらない（既存値のまま）',
    sheet.getRange(STAFF_START_ROW_, 5).getDisplayValue(), '10:00\n15:00');
});

test('handleSubmitShift_：有効な複数バンドはdeclared順のセル文字列を書く', () => {
  const sheet = fakeMonthSheet('2027/8月排班班表', 5, [
    { name: '本人', cells: {} },
  ]);
  g.__setFakeSpreadsheet(fakeSpreadsheetWithSheet(sheet));

  const result = JSON.parse(g.handleSubmitShift_(
    { role: 'employee', name: '本人' },
    { date: '2027-08-03', bands: ['early', 'lunch'] }
  ));
  eqDeep('ok:true', result.ok, true);
  eqDeep('書き込んだ値はランチ→早番のdeclared順',
    sheet.getRange(STAFF_START_ROW_, 6).getDisplayValue(), '10:00\n15:00\n17:00\n24:00');
});

test('handleSubmitShift_：off は「休み」、clear は空文字をセルに書く', () => {
  const sheet = fakeMonthSheet('2027/9月排班班表', 5, [
    { name: '本人', cells: { 2: '10:00\n15:00' } },
  ]);
  g.__setFakeSpreadsheet(fakeSpreadsheetWithSheet(sheet));

  JSON.parse(g.handleSubmitShift_({ role: 'employee', name: '本人' }, { date: '2027-09-04', off: true }));
  eqDeep('off は「休み」', sheet.getRange(STAFF_START_ROW_, 7).getDisplayValue(), '休み');

  JSON.parse(g.handleSubmitShift_({ role: 'employee', name: '本人' }, { date: '2027-09-02', clear: true }));
  eqDeep('clear は空文字', sheet.getRange(STAFF_START_ROW_, 5).getDisplayValue(), '');
});