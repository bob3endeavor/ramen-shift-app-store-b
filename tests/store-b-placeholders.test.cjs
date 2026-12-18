const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

/**
 * Phase 7 レビュー指摘の再発防止（Important 3件）。
 *
 * なぜ要るのか：Q48（職稱列削除）で NAME_COL/EMAIL_COL の番号を A/B 欄へ
 * 1列ぶん繰り上げた際、GAS 側の setupProperties() にフォーク元の実際の
 * API_TOKEN/GOOGLE_CLIENT_ID が書き残っていたまま・いくつかの案内文が
 * 旧い列番号（A／B 欄・C 欄）を指したままになっていた。コメントは
 * テストで守れないが、この3つは文字列として固定できるのでここで縛る。
 */
const ROOT = path.join(__dirname, '..');
function readFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('Code.gs の setupProperties() にフォーク元の実秘密鍵が残っていない', () => {
  const src = readFile('apps-script/Code.gs');
  assert.equal(src.includes('ming-ramen-wapp'), false,
    'フォーク元の API_TOKEN 断片が残っている（PASTE_ プレースホルダにすべき）');
  assert.equal(src.includes('210207629281'), false,
    'フォーク元の GOOGLE_CLIENT_ID 断片が残っている（PASTE_ プレースホルダにすべき）');
});

test('Code.gs の月タブ作成通知は Email 欄（B欄）ではなく姓名欄（A欄）の編集だけを案内する', () => {
  const src = readFile('apps-script/Code.gs');
  assert.equal(src.includes('A／B 欄'), false,
    '人員異動の案内が A／B 欄のままだと、店長が Email 欄（B欄）に姓名を書いてしまう');
  assert.match(src, /新分頁的 A 欄調整/);
});

test('i18n.js / admin.html の Email 欄の案内が B 欄を指している（Q48で1列繰り上げ済み）', () => {
  const i18n = readFile('frontend/js/i18n.js');
  const adminHtml = readFile('frontend/admin.html');
  assert.equal(/adm\.roster2\.note[^\n]*C\s*列/.test(i18n), false,
    'i18n.js の ja 辞書が Email 欄を C 列のまま案内している');
  assert.equal(/adm\.roster2\.note[^\n]*C\s*欄/.test(i18n), false,
    'i18n.js の zh 辞書が Email 欄を C 欄のまま案内している');
  assert.equal(adminHtml.includes('スプレッドシートのC列'), false,
    'admin.html の静的文言（FOUC用）が Email 欄を C 列のまま案内している');
});
