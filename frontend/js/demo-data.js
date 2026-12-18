/**
 * 示範模式用的假資料。
 * 僅在 CONFIG 尚未設定 API_URL / GOOGLE_CLIENT_ID 時使用，方便在還沒
 * 部署 Apps Script、也還沒申請 OAuth 用戶端之前，直接在本機開啟
 * index.html / admin.html 預覽整個流程（會跳過 Google 登入）。
 *
 * 這份名單只是示範用。正式環境的名單一律以試算表上的 A/B 欄為準，
 * 人員異動請直接改試算表，不用回來改這裡。
 *
 * store-b Phase 5: Q19（固定3バンド：ランチ10:00-15:00／早番17:00-24:00／
 * 遅番00:00-06:00）に合わせて、セルの生値は改行区切りの時刻（Code.gs の
 * bandsToCellValue_ と同じ表記）に統一。14日ブロック（Q18）に合わせて
 * 各配列も14要素にした。
 */
const DEMO_STAFF = [
  {name:"山田太郎 TARO", role:"正職"},
  {name:"張小龍", role:"內場組長"},
  {name:"陳小芳", role:"PT"},
  {name:"林小美", role:"PT"},
  {name:"黃小強", role:"PT"},
  {name:"李小華", role:"PT"},
  {name:"小玉", role:"PT"},
  {name:"美心", role:"PT"},
  {name:"小雨", role:"PT"},
  {name:"阿明", role:"PT"},
  {name:"Alex", role:""},
];
/** 14日ぶん（次期ブロックと同じ長さ）。複数バンドの日も混ぜてある（張小龍の4日目） */
const DEMO_PATTERNS = {
  "張小龍": [
    "10:00\n15:00", "休み", "10:00\n15:00", "10:00\n15:00\n17:00\n24:00", "休み",
    "10:00\n15:00", "休み",
    "休み", "17:00\n24:00", "10:00\n15:00", "休み", "17:00\n24:00", "10:00\n15:00", "休み",
  ],
  "陳小芳": [
    "休み", "休み", "休み", "休み", "10:00\n15:00", "休み", "休み",
    "休み", "10:00\n15:00", "休み", "休み", "休み", "10:00\n15:00", "休み",
  ],
  "林小美": [
    "休み", "10:00\n15:00", "10:00\n15:00", "17:00\n24:00", "00:00\n06:00", "休み", "休み",
    "10:00\n15:00", "17:00\n24:00", "休み", "10:00\n15:00", "休み", "00:00\n06:00", "休み",
  ],
};

/** 示範模式下「登入的人」是誰（對應 whoami 的回傳） */
const DEMO_ME = { name: "李小華", role: "PT", email: "demo.staff@example.com" };

/**
 * 示範模式下、過去の週（Q25: 7日單位）のどれかを選んだときに見せる
 * DEMO_ME 自己填過的內容（一〜日，共 7 天）。空字串＝那天沒填。
 */
const DEMO_LAST_WEEK = [
  "10:00\n15:00",
  "休み",
  "10:00\n15:00",
  "",
  "17:00\n24:00",
  "10:00\n15:00\n17:00\n24:00",
  "休み",
];

/**
 * 示範模式下「前期（いま進行中のブロック）」DEMO_ME 自己填過的內容
 * （14日）。「套用前期的班表」按鈕在示範模式也能走完整個流程用的。
 * 空字串＝那天沒填，按鈕會跳過不帶入。
 */
const DEMO_LAST_BLOCK = [
  "10:00\n15:00",
  "休み",
  "10:00\n15:00",
  "",
  "17:00\n24:00",
  "10:00\n15:00\n17:00\n24:00",
  "休み",
  "10:00\n15:00",
  "17:00\n24:00",
  "休み",
  "10:00\n15:00",
  "",
  "00:00\n06:00",
  "休み",
];

/** 示範模式下的管理員身分（admin.html 用） */
const DEMO_ADMIN = { email: "demo.owner@example.com" };

/** 示範模式下「本月至今」的假工時（分鐘） */
const DEMO_MONTH_MINUTES = 62 * 60 + 30;  // 62.5 小時
const DEMO_MONTH_DAYS = 13;

/** 示範模式下的 Email 對照表（admin.html 的全員名單用） */
const DEMO_EMAILS = {
  "山田太郎 TARO": "demo.owner@example.com",
  "張小龍": "demo.chief@example.com",
  "李小華": "demo.staff@example.com",
};

/** Q19 の固定3バンド。app.js のデモモード（bootstrap が無い）で使う控え */
const DEMO_SHIFT_BANDS = { lunch: ["10:00", "15:00"], early: ["17:00", "24:00"], late: ["00:00", "06:00"] };

/**
 * 示範模式下的「薪資模擬」假資料。entries は Code.gs の confirmedMonthEntries_
 * と同じ形（{day, bands:[{id,start,end}], minutes}）。固定3バンドは最短でも
 * 300分/日のため、04/05（DEMO_MONTH_MINUTES=3750分）とぴったり一致する組み
 * 合わせは作れない——この薪資模擬セクションは別の假データとして独立させた
 * （どちらも「示範模式」の表示なので、金額が完全一致しなくても実害は無い）。
 * day 只是月中的第幾天（1〜13），實際日期由呼叫端依當前年月拼出。
 */
const DEMO_PAY_SIM = {
  hourlyWage: 190,
  monthlyGoal: 15000,
  entries: [
    { day: 1, bands: [{ id: "lunch", start: "10:00", end: "15:00" }], minutes: 300 },
    { day: 2, bands: [{ id: "early", start: "17:00", end: "24:00" }], minutes: 420 },
    { day: 3, bands: [{ id: "lunch", start: "10:00", end: "15:00" }], minutes: 300 },
    {
      day: 4,
      bands: [{ id: "lunch", start: "10:00", end: "15:00" }, { id: "early", start: "17:00", end: "24:00" }],
      minutes: 720,
    },
    { day: 5, bands: [{ id: "late", start: "00:00", end: "06:00" }], minutes: 360 },
    { day: 6, bands: [{ id: "lunch", start: "10:00", end: "15:00" }], minutes: 300 },
    { day: 7, bands: [{ id: "early", start: "17:00", end: "24:00" }], minutes: 420 },
    { day: 8, bands: [{ id: "lunch", start: "10:00", end: "15:00" }], minutes: 300 },
    { day: 9, bands: [{ id: "late", start: "00:00", end: "06:00" }], minutes: 360 },
    { day: 10, bands: [{ id: "lunch", start: "10:00", end: "15:00" }], minutes: 300 },
    { day: 11, bands: [{ id: "early", start: "17:00", end: "24:00" }], minutes: 420 },
    { day: 12, bands: [{ id: "lunch", start: "10:00", end: "15:00" }], minutes: 300 },
    { day: 13, bands: [{ id: "late", start: "00:00", end: "06:00" }], minutes: 360 },
  ],
};
