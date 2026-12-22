const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const I18N = require('../frontend/js/i18n.js');

/**
 * frontend/*.html の data-i18n* 属性と、frontend/js/*.js の t('key') 呼び出しが、
 * 実際に i18n.js の辞書に存在するキーだけを指していることを確認する。
 *
 * なぜ必要か：キーは手打ちの文字列なので、HTML側とi18n.js側で綴りがずれても
 * 実行時は t() のフォールバック（キー自体を表示）で静かに壊れて気づけない。
 */
const ROOT = path.join(__dirname, '..');
const FRONTEND = path.join(ROOT, 'frontend');

function htmlFiles() {
  return fs.readdirSync(FRONTEND).filter((f) => f.endsWith('.html')).map((f) => path.join(FRONTEND, f));
}

function jsFiles() {
  return fs.readdirSync(path.join(FRONTEND, 'js'))
    .filter((f) => f.endsWith('.js') && f !== 'i18n.js')
    .map((f) => path.join(FRONTEND, 'js', f));
}

function keysFromHtml(src) {
  const keys = [];
  const re = /data-i18n(?:-html|-placeholder)?="([^"]+)"/g;
  let m;
  while ((m = re.exec(src))) keys.push(m[1]);
  return keys;
}

/**
 * I18N.t('key') / I18N.t('key', {...}) の形だけを拾う。
 * I18N.t('err.' + code) のような動的結合はキーが文字列リテラルで
 * 確定しないので対象外（auth.js の describeError が使う形。I18N.has() で
 * 実行時に判定しているので、ここで網羅性を問う意味が無い）。
 */
function keysFromJs(src) {
  const keys = [];
  const re = /\bI18N\.t\(\s*'([^']+)'\s*[,)]/g;
  let m;
  while ((m = re.exec(src))) keys.push(m[1]);
  return keys;
}

test('data-i18n* 属性のキーはすべて辞書に存在する', () => {
  const missing = [];
  htmlFiles().forEach((file) => {
    const src = fs.readFileSync(file, 'utf8');
    keysFromHtml(src).forEach((key) => {
      if (!I18N.has(key)) missing.push(`${path.basename(file)}: ${key}`);
    });
  });
  assert.deepEqual(missing, [], '辞書に無いキーが HTML に残っている: ' + missing.join(', '));
});

test('I18N.t(\'key\') 呼び出しのキーはすべて辞書に存在する', () => {
  const missing = [];
  jsFiles().concat(htmlFiles()).forEach((file) => {
    const src = fs.readFileSync(file, 'utf8');
    keysFromJs(src).forEach((key) => {
      if (!I18N.has(key)) missing.push(`${path.basename(file)}: ${key}`);
    });
  });
  assert.deepEqual(missing, [], '辞書に無いキーが呼び出されている: ' + missing.join(', '));
});

test('frontend/*.html は最低1箇所 data-i18n を持つ（翻訳対象から漏れた画面が無いこと）', () => {
  const pages = ['index.html', 'admin.html', 'liff-shift.html'];
  const missing = pages.filter((name) => {
    const src = fs.readFileSync(path.join(FRONTEND, name), 'utf8');
    return !/data-i18n/.test(src);
  });
  assert.deepEqual(missing, [], 'data-i18n が1つも無い画面: ' + missing.join(', '));
});

/**
 * Final review (Phase 6, range 8032dd3..8aa9f4e) Important #2 の fix。
 * <head> の致命的エラー表示は i18n.js より先に（かつ i18n.js 未着時にも）
 * 動く必要があるため、I18N が無ければ中文の既定文言へ安全側に倒れる形を
 * 固定する。
 */
test('致命的エラー表示の prefix は I18N.t 経由（フォールバック付き）で、ハードコードされた中文リテラルが残っていない', () => {
  const offenders = [];
  htmlFiles().forEach((file) => {
    const src = fs.readFileSync(file, 'utf8');
    if (/el\.textContent\s*=\s*'錯誤：'\s*\+\s*msg/.test(src)) offenders.push(path.basename(file));
  });
  assert.deepEqual(offenders, [], 'ハードコードされた錯誤：が残っている: ' + offenders.join(', '));

  // ui-kit.html はカタログ専用でこの致命的エラー処理自体を持たないため対象外
  ['index.html', 'admin.html', 'liff-shift.html'].forEach((name) => {
    const src = fs.readFileSync(path.join(FRONTEND, name), 'utf8');
    assert.match(
      src,
      /typeof I18N !== 'undefined' \? I18N\.t\('common\.errorPrefix'\) : '錯誤：'/,
      `${name} に I18N.t('common.errorPrefix') フォールバックが無い`,
    );
  });
});

/**
 * Final review (Phase 6) Important #1 の fix。
 * 旧 UI は已選擇：<b>name</b>　共 <b>n</b> 天 で姓名・日数だけ強調していた
 * （style.css の .submit-bar .count b が前提にしているルール）。
 * i18n化で <b> が辞書の値から消えると、同じ CSS ルールが死に、
 * 画面で一番見る数字の強調が静かに消える。
 */
test('liff.submitBar.count は ja/zh とも <b> で氏名と日数を強調する', () => {
  ['ja', 'zh'].forEach((lang) => {
    const v = I18N.DICT[lang]['liff.submitBar.count'];
    assert.match(v, /<b>\{name\}<\/b>/, `${lang}: {name} が <b> で囲われていない`);
    assert.match(v, /<b>\{n\}<\/b>/, `${lang}: {n} が <b> で囲われていない`);
  });
});

/**
 * Final review (Phase 6) Important #3 の fix。
 * Q22（既定=日本語）は画面UIが対象だが、<title> も含め既定表示が
 * 中文のまま残っていたのは見落とし——店名（Phase 7 の一括置換対象）は
 * そのまま残し、サフィックスだけ日本語にする。
 */
test('<title> は店名はそのまま、サフィックスは日本語既定になっている', () => {
  const expected = {
    'index.html': 'MOTONARI 夜間飛行｜シフト管理システム',
    'admin.html': 'MOTONARI 夜間飛行｜シフト管理（管理者）',
    'liff-shift.html': 'MOTONARI 夜間飛行｜シフト希望申請',
  };
  Object.keys(expected).forEach((name) => {
    const src = fs.readFileSync(path.join(FRONTEND, name), 'utf8');
    assert.match(src, new RegExp(`<title>${expected[name]}</title>`), `${name} の <title> が未修正`);
  });
});
