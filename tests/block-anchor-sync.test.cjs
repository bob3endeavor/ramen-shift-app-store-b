const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

/**
 * BLOCK_ANCHOR（Q18/Q23/Q27: 14日ブロックの基準日）は、Code.gs が唯一の
 * 正だが、admin.js と app.js（デモモード）は bootstrap を経由できないため
 * 同じ値をそれぞれ複製している（Phase 3 ledger の forward-note、Phase 5
 * レビュー指摘を踏まえた判断）。
 *
 * なぜ必要か：複製は「同期を取り続ける」という負債を生む。Code.gs 側だけ
 * BLOCK_ANCHOR を変えて他を直し忘れると、管理頁・員工頁（示範模式）が
 * サーバーと1ブロックずれた「今期/次期」を表示する——見た目には気づきにくい
 * （カレンダーの日付として一見もっともらしいため）。この検出を人間の
 * 注意力に頼らず、3箇所のリテラルが一致することをここで固定する。
 */
const ROOT = path.join(__dirname, '..');

function extractBlockAnchor(relPath) {
  const src = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
  const m = src.match(/BLOCK_ANCHOR\s*=\s*'([^']+)'/);
  assert.notEqual(m, null, relPath + ' に BLOCK_ANCHOR が見つからない');
  return m[1];
}

test('BLOCK_ANCHOR: Code.gs・admin.js・app.js（デモモード用）が同じ値', () => {
  const gas = extractBlockAnchor('apps-script/Code.gs');
  const admin = extractBlockAnchor('frontend/js/admin.js');
  const app = extractBlockAnchor('frontend/js/app.js');

  assert.equal(admin, gas, 'admin.js の BLOCK_ANCHOR が Code.gs とずれている');
  assert.equal(app, gas, 'app.js（デモモード用）の BLOCK_ANCHOR が Code.gs とずれている');
});
