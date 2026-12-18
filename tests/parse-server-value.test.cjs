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
 * store-b Phase 5: Q19（固定3バンド）に合わせて、戻り値を旧 {off,text,raw}
 * （単一の start-end 文字列）から Code.gs の parseShiftCell_ と同じ形
 * {off, bands:[{id,start,end}], text} に書き換えた。2バンド目以降が
 * 計算から黙って消えるのが Phase 2 の最大の事故リスクだったのと同じ理由で、
 * 前端側のこの関数も複数バンドを見落とさないことをここで固定する。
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

['frontend/js/app.js', 'frontend/js/admin.js'].forEach(function (relPath) {
  test(relPath + ' の parseServerValue：正式表記「休み」を off と判定する', () => {
    const parseServerValue = loadParseServerValue(relPath);
    assert.deepEqual(parseServerValue('休み'), { off: true, bands: [], text: '休み' });
    assert.equal(parseServerValue('排休').off, true, '排休（後方互換）も off のはず');
  });

  test(relPath + ' の parseServerValue：単一バンド（ランチ）', () => {
    const parseServerValue = loadParseServerValue(relPath);
    const r = parseServerValue('10:00\n15:00');
    assert.equal(r.off, false);
    assert.deepEqual(r.bands, [{ id: 'lunch', start: '10:00', end: '15:00' }]);
    assert.equal(r.text, 'ランチ');
  });

  test(relPath + ' の parseServerValue：複数バンド（ランチ+早番）を両方とも見落とさない', () => {
    const parseServerValue = loadParseServerValue(relPath);
    const r = parseServerValue('10:00\n15:00\n17:00\n24:00');
    assert.equal(r.off, false);
    assert.deepEqual(r.bands, [
      { id: 'lunch', start: '10:00', end: '15:00' },
      { id: 'early', start: '17:00', end: '24:00' },
    ]);
    assert.equal(r.text, 'ランチ・早番');
  });

  test(relPath + ' の parseServerValue：遅番（24:00越え無し、00:00-06:00）', () => {
    const parseServerValue = loadParseServerValue(relPath);
    const r = parseServerValue('00:00\n06:00');
    assert.deepEqual(r.bands, [{ id: 'late', start: '00:00', end: '06:00' }]);
    assert.equal(r.text, '遅番');
  });

  test(relPath + ' の parseServerValue：SHIFT_BANDS に一致しない時刻は id:null で時刻そのものを表示', () => {
    const parseServerValue = loadParseServerValue(relPath);
    const r = parseServerValue('11:00\n14:00');
    assert.deepEqual(r.bands, [{ id: null, start: '11:00', end: '14:00' }]);
    assert.equal(r.text, '11:00-14:00');
  });

  test(relPath + ' の parseServerValue：空欄・時刻として読めない文字列は null', () => {
    const parseServerValue = loadParseServerValue(relPath);
    assert.equal(parseServerValue(''), null);
    assert.equal(parseServerValue(null), null);
    assert.equal(parseServerValue('公休'), null);
  });
});
