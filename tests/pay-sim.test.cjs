const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  estIncome, progressPct, remainingAmount, remainingHours, shiftsNeeded, namedBandTypes,
} = require('../frontend/js/pay-sim.js');

test('estIncome: 60分・時薪200元 -> 200元', () => {
  assert.equal(estIncome(60, 200), 200);
});

test('estIncome: 90分・時薪200元 -> 300元（四捨五入）', () => {
  assert.equal(estIncome(90, 200), 300);
});

test('estIncome: 時薪未設定（null）なら0', () => {
  assert.equal(estIncome(60, null), 0);
});

test('estIncome: 分がマイナスなら0', () => {
  assert.equal(estIncome(-30, 200), 0);
});

test('progressPct: 収入1000・目標2000 -> 50%', () => {
  assert.equal(progressPct(1000, 2000), 50);
});

test('progressPct: 収入が目標を超えたら100%で止まる', () => {
  assert.equal(progressPct(3000, 2000), 100);
});

test('progressPct: 目標未設定（null/0）なら0除算せず0', () => {
  assert.equal(progressPct(1000, 0), 0);
  assert.equal(progressPct(1000, null), 0);
});

test('remainingAmount: 目標2000・収入1200 -> 残り800', () => {
  assert.equal(remainingAmount(1200, 2000), 800);
});

test('remainingAmount: 達成済み（収入>=目標）なら0', () => {
  assert.equal(remainingAmount(2500, 2000), 0);
});

test('remainingAmount: 目標未設定（null/0）なら0', () => {
  assert.equal(remainingAmount(1200, 0), 0);
  assert.equal(remainingAmount(1200, null), 0);
});

test('remainingHours: 残り900元・時薪200元 -> 4.5時間', () => {
  assert.equal(remainingHours(900, 200), 4.5);
});

test('remainingHours: 残り0（達成済み）なら0時間', () => {
  assert.equal(remainingHours(0, 200), 0);
});

test('remainingHours: 時薪未設定（null/0）なら0除算せず0', () => {
  assert.equal(remainingHours(900, 0), 0);
  assert.equal(remainingHours(900, null), 0);
});

test('shiftsNeeded: 残り500元・1班200元 -> 3回（切り上げ）', () => {
  assert.equal(shiftsNeeded(500, 200), 3);
});

test('shiftsNeeded: 割り切れる場合はそのまま（残り400元・1班200元 -> 2回）', () => {
  assert.equal(shiftsNeeded(400, 200), 2);
});

test('shiftsNeeded: 残りが0（達成済み）なら0回', () => {
  assert.equal(shiftsNeeded(0, 200), 0);
});

test('shiftsNeeded: 1班の収入が未設定（null/0）なら0除算せず0', () => {
  assert.equal(shiftsNeeded(500, 0), 0);
  assert.equal(shiftsNeeded(500, null), 0);
});

test('shiftsNeeded: 残りがマイナスなら0', () => {
  assert.equal(shiftsNeeded(-100, 200), 0);
});

/*
 * namedBandTypes: store-b の confirmedMonthEntries_（Code.gs）が返す
 * entries は {date, day, bands:[{id,start,end}], minutes} の形（固定3バンド、
 * Q19）。旧 namedShiftTypes は {start,end} の単一範囲＋presets/dayMax 一致で
 * 名前を付けていたが、PRESET_DEFS/dayMax ごと app.js から削除したため
 * （Phase 5 項目2）、band の組み合わせ（Q39 と同じ「バンドIDの集合」）で
 * グルーピングし、固定の日本語ラベル（Q15）で名前を付ける方式に書き換えた。
 */
test('namedBandTypes: 同じバンド1個の日は複数日でも1種類にまとめ、次数を数える', () => {
  const entries = [
    { date: '2026-11-02', day: 2, bands: [{ id: 'lunch', start: '10:00', end: '15:00' }], minutes: 300 },
    { date: '2026-11-09', day: 9, bands: [{ id: 'lunch', start: '10:00', end: '15:00' }], minutes: 300 },
  ];
  const types = namedBandTypes(entries);
  assert.equal(types.length, 1);
  assert.equal(types[0].name, 'ランチ');
  assert.equal(types[0].count, 2);
  assert.deepEqual(types[0].bands, [{ id: 'lunch', start: '10:00', end: '15:00' }]);
});

test('namedBandTypes: 複数バンドの日はバンドIDの組み合わせで別種として数え、名前は「・」で連結する', () => {
  const entries = [
    {
      date: '2026-11-02', day: 2, minutes: 720,
      bands: [{ id: 'lunch', start: '10:00', end: '15:00' }, { id: 'early', start: '17:00', end: '24:00' }],
    },
  ];
  const types = namedBandTypes(entries);
  assert.equal(types.length, 1);
  assert.equal(types[0].name, 'ランチ・早番');
});

test('namedBandTypes: 未知のバンド（id:null、店長の手打ちなど）は時刻をそのまま名前にする', () => {
  const entries = [
    { date: '2026-11-02', day: 2, minutes: 180, bands: [{ id: null, start: '11:00', end: '14:00' }] },
  ];
  const types = namedBandTypes(entries);
  assert.equal(types.length, 1);
  assert.equal(types[0].name, '11:00-14:00');
});

test('namedBandTypes: 出現回数が多い順、同数なら名前の昇順', () => {
  const entries = [
    { date: '2026-11-02', day: 2, minutes: 420, bands: [{ id: 'early', start: '17:00', end: '24:00' }] },
    { date: '2026-11-03', day: 3, minutes: 300, bands: [{ id: 'lunch', start: '10:00', end: '15:00' }] },
    { date: '2026-11-09', day: 9, minutes: 300, bands: [{ id: 'lunch', start: '10:00', end: '15:00' }] },
  ];
  const types = namedBandTypes(entries);
  assert.deepEqual(types.map(function (t) { return t.name; }), ['ランチ', '早番']);
});

test('namedBandTypes: 確定実績が0件なら空配列', () => {
  assert.deepEqual(namedBandTypes([]), []);
});

test('namedBandTypes: bands が空・無い行は無視する', () => {
  assert.deepEqual(namedBandTypes([{ date: '2026-11-02', day: 2, bands: [], minutes: 0 }]), []);
  assert.deepEqual(namedBandTypes([{ date: '2026-11-02', day: 2, minutes: 0 }]), []);
});
