const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

/**
 * app.js / admin.js の parseServerValue：セルの生値（排班セルの文字列）を
 * 画面表示用に解釈する純関数。DOM・ネットワークに触れないので、ファイルの
 * 関数定義部分だけを抜き出して Node で直接確かめる（この2ファイルは
 * トップレベル await の IIFE で、丸ごと require することはできない）。
 *
 * なぜ必要か：store-b Phase 3 で休みのセル値を「排休\nday off」から
 * 正式表記「休み」に変えたが、このレビューで見つかるまでこの2関数は
 * 「排休」しか見ていなかった——保存した休みが再読込で未提出に見える
 * 回帰だった。この関数は選択されない限り選ばれないので、読み取りは
 * 常に寛容であるべき（Code.gs の parseShiftCell_ と同じ方針）。
 */
const ROOT = path.join(__dirname, '..');

/** ソース中の `function <name>(...) { ... }` を波括弧の対応を数えて抜き出す */
function extractFunction(src, name) {
  const marker = 'function ' + name + '(';
  const start = src.indexOf(marker);
  assert.notEqual(start, -1, name + ' が見つからない');
  const bodyStart = src.indexOf('{', start);
  let depth = 0, i = bodyStart;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) break; }
  }
  return src.slice(start, i + 1);
}

function loadParseServerValue(relPath) {
  const src = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
  const fnSrc = extractFunction(src, 'parseServerValue');
  return new Function('raw', fnSrc + '\nreturn parseServerValue(raw);');
}

test('app.js の parseServerValue：正式表記「休み」を off と判定する', () => {
  const parseServerValue = loadParseServerValue('frontend/js/app.js');
  assert.equal(parseServerValue('休み').off, true, '休み は off のはず');
  assert.equal(parseServerValue('排休').off, true, '排休（後方互換）も off のはず');
});

test('admin.js の parseServerValue：正式表記「休み」を off と判定する', () => {
  const parseServerValue = loadParseServerValue('frontend/js/admin.js');
  assert.equal(parseServerValue('休み').off, true, '休み は off のはず');
  assert.equal(parseServerValue('排休').off, true, '排休（後方互換）も off のはず');
});
