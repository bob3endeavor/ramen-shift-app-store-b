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
