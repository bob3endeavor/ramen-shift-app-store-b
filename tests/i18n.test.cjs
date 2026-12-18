const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

/**
 * frontend/js/i18n.js の中枢（辞書 ja/zh・t()・言語の保存）。
 * DOM に触る applyStatic/initLangSwitch は jsdom が無いのでここでは見ない
 * （ブラウザでの配線確認は npm run dev で行う。Phase 4/5 と同じ方針）。
 */

function fakeStorage() {
  const map = {};
  return {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null),
    setItem: (k, v) => { map[k] = String(v); },
    removeItem: (k) => { delete map[k]; },
  };
}

beforeEach(() => {
  delete require.cache[require.resolve('../frontend/js/i18n.js')];
  global.localStorage = fakeStorage();
});

test('getLang: localStorage が無ければ既定の ja', () => {
  delete global.localStorage;
  delete require.cache[require.resolve('../frontend/js/i18n.js')];
  const I18N = require('../frontend/js/i18n.js');
  assert.equal(I18N.getLang(), 'ja');
});

test('getLang: 何も保存されていなければ既定の ja', () => {
  const I18N = require('../frontend/js/i18n.js');
  assert.equal(I18N.getLang(), 'ja');
});

test('setLang/getLang: 保存した言語が読み戻る', () => {
  const I18N = require('../frontend/js/i18n.js');
  I18N.setLang('zh');
  assert.equal(I18N.getLang(), 'zh');
});

test('setLang: 未対応の言語は無視される', () => {
  const I18N = require('../frontend/js/i18n.js');
  I18N.setLang('en');
  assert.equal(I18N.getLang(), 'ja');
});

test('t: 既知キーは現在の言語の文言を返す', () => {
  const I18N = require('../frontend/js/i18n.js');
  I18N.setLang('zh');
  assert.equal(I18N.t('common.loading'), I18N.DICT.zh['common.loading']);
  I18N.setLang('ja');
  assert.equal(I18N.t('common.loading'), I18N.DICT.ja['common.loading']);
});

test('t: 未知キーはキー自体を返す（フォールバック）', () => {
  const I18N = require('../frontend/js/i18n.js');
  assert.equal(I18N.t('no.such.key'), 'no.such.key');
});

test('t: {name} のようなプレースホルダを vars で置換する', () => {
  const I18N = require('../frontend/js/i18n.js');
  I18N.DICT.ja['__test.greet'] = 'こんにちは{name}さん';
  assert.equal(I18N.t('__test.greet', { name: '太郎' }), 'こんにちは太郎さん');
  delete I18N.DICT.ja['__test.greet'];
});

test('t: vars に無いプレースホルダはそのまま残す', () => {
  const I18N = require('../frontend/js/i18n.js');
  I18N.DICT.ja['__test.greet2'] = 'こんにちは{name}さん';
  assert.equal(I18N.t('__test.greet2', {}), 'こんにちは{name}さん');
  delete I18N.DICT.ja['__test.greet2'];
});

test('has: ja/zh どちらかに存在すれば true', () => {
  const I18N = require('../frontend/js/i18n.js');
  assert.equal(I18N.has('common.loading'), true);
  assert.equal(I18N.has('no.such.key'), false);
});

test('辞書の網羅性: ja と zh は完全に同じキー集合を持つ', () => {
  const I18N = require('../frontend/js/i18n.js');
  const jaKeys = Object.keys(I18N.DICT.ja).sort();
  const zhKeys = Object.keys(I18N.DICT.zh).sort();
  assert.deepEqual(jaKeys, zhKeys);
});
