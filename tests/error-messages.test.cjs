const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

/**
 * frontend/js/auth.js の ERROR_TEXT と、後端が実際に返す error コードの対応。
 *
 * なぜ必要か：店長・従業員に見えるのはこの表だけなので、**後端が返さなく
 * なったコードが表に残っていても誰も気づけない**。残った文面は「その機能が
 * まだ在る」と読めてしまい、次に触る人がそれを前提に設計する
 * （store-b では AutoShift を消したあとに `too_many_dates:
 * '1回の套用は7日ぶんまでです'` が残り、14日ブロックの決定と真っ向から
 * 矛盾していた）。逆方向（後端が返すのに表に無い）は describeError が
 * 生のコードをそのまま出すだけなので、ここでは見ない。
 */
const ROOT = path.join(__dirname, '..');

/**
 * 文字列リテラルとして Code.gs に出てこないが、正しく生きているコード。
 * **増やすときは必ず理由を書くこと**（ここが緩むとこのテストの意味が消える）。
 */
const NOT_LITERAL_IN_GAS = {
  line_api_400: "handleLineApiError_ が 'line_api_' + code で組み立てる",
  line_api_401: "同上",
  line_api_403: "同上",
  line_api_429: "同上",
  // store-b に分岐する前からの余り。Google 経路が返すのは already_linked /
  // name_already_linked で、email_already_linked を返す経路は見つからない。
  // 既存店で使われている可能性を否定できないので消さずに除外しておく。
  email_already_linked: '既存店から持ち越した出所不明の1件（store-b の削除対象ではない）',
};

function errorTextKeys() {
  const src = fs.readFileSync(path.join(ROOT, 'frontend/js/auth.js'), 'utf8');
  const start = src.indexOf('const ERROR_TEXT = {');
  assert.notEqual(start, -1, 'auth.js に ERROR_TEXT が見つからない');
  const end = src.indexOf('\n  };', start);
  assert.notEqual(end, -1, 'ERROR_TEXT の終わりが見つからない');
  return src.slice(start, end).match(/^ {4}([a-z_0-9]+):/gm)
    .map((line) => line.trim().replace(':', ''));
}

test('ERROR_TEXT に、後端が返さないコードを残さない', () => {
  const gas = fs.readFileSync(path.join(ROOT, 'apps-script/Code.gs'), 'utf8');
  const orphans = errorTextKeys().filter(
    (key) => !(key in NOT_LITERAL_IN_GAS) && !gas.includes(`'${key}'`));

  assert.deepEqual(orphans, [],
    '後端が返さない error コードが auth.js の表に残っている: ' + orphans.join(', '));
});
