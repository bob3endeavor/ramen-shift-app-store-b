/**
 * コードに書き込んだままの仮店名を、実店名へ一括置換する。
 *
 *   node tools/set-store-name.mjs "実際の店名"
 *
 * なぜ要るのか（Q14）：実店名はチャット上に出さない方針で開発したので、
 * コード・HTML・コメントにはプレースホルダ（フォーク元の既存店名＝
 * 「Ming Ramen Bar」/「MOTONARI台北京站店」）がそのまま残っている。
 * 開店前チェックリストの一手順として、ここで実店名に差し替える。
 *
 * 対象（Q14）：HTML・CSS・package.json・GAS 側の店名定数（STORE_NAME）。
 * 併せて、置換後も `npm test` が通るよう tests/i18n-usage.test.cjs の
 * <title> 期待値も同じパターンで更新する。
 *
 * 対象外：README.md / docs/DEPLOY.md は Phase 8 で全面書き換えするので
 * ここでは触らない（部分置換すると書き直し時に二重管理になる）。
 *
 * 実行は1回きりを想定（置換後はプレースホルダ自体がソースから消えるため、
 * 同じ名前を更に別名へ変えたい場合はこのツールではなく手で直すこと）。
 */

import { readFileSync, writeFileSync } from 'node:fs';

const TARGET_FILES = [
  'frontend/index.html',
  'frontend/admin.html',
  'frontend/liff-shift.html',
  'index.html',
  'docs/richmenu.html',
  'frontend/css/style.css',
  'frontend/js/config.js',
  'frontend/js/app.js',
  'frontend/js/admin.js',
  'frontend/js/auth.js',
  'apps-script/Code.gs',
  'package.json',
  'tests/i18n-usage.test.cjs',
];

// 置換するプレースホルダ。長い表記を先に試す（短い方が先に部分一致すると
// 後ろの空白違いの表記を見落とすため）。
const PLACEHOLDERS = ['MOTONARI 台北京站店', 'MOTONARI台北京站店', 'Ming Ramen Bar'];

function usageAndExit() {
  console.error('使い方: node tools/set-store-name.mjs "実際の店名"');
  process.exit(1);
}

const storeName = (process.argv[2] || '').trim();
if (!storeName) usageAndExit();

// 置換先は JS の単引用符リテラル（Code.gs・config.js 等）・JSON 文字列
// （package.json）・HTML（<title> 等）に直接差し込まれる。引用符や
// & < > を許すと、そのファイルの構文ごと壊れて中途半端に置換された
// 状態で止まる（元に戻すのも書き直すのも難しい一発勝負の実行なので、
// 壊れる前に拒否する）。
const FORBIDDEN = /['"&<>]/;
if (FORBIDDEN.test(storeName)) {
  console.error(`✗ 店名に使えない文字が含まれている: ${storeName}`);
  console.error("  引用符（' \") や & < > は、置換先の JS/JSON/HTML の構文を壊す。");
  console.error('  それらを含まない表記で実行し直すこと。');
  process.exit(1);
}

let totalHits = 0;
const touched = [];

for (const relPath of TARGET_FILES) {
  let text;
  try {
    text = readFileSync(relPath, 'utf8');
  } catch (err) {
    console.error(`✗ 読めない: ${relPath}（${err.message}）`);
    process.exitCode = 1;
    continue;
  }

  let fileHits = 0;
  for (const placeholder of PLACEHOLDERS) {
    const count = text.split(placeholder).length - 1;
    if (count > 0) {
      text = text.split(placeholder).join(storeName);
      fileHits += count;
    }
  }

  if (fileHits > 0) {
    writeFileSync(relPath, text, 'utf8');
    touched.push({ path: relPath, hits: fileHits });
    totalHits += fileHits;
  }
}

if (touched.length) {
  console.log(`✓ ${storeName} に置換（${totalHits} 箇所 / ${touched.length} ファイル）`);
  for (const t of touched) console.log(`    ${t.path}: ${t.hits} 箇所`);
  console.log('  次に: npm test と npm run check を実行して確認すること。');
} else {
  console.log('⚠ 置換対象が1つも見つからなかった。');
  console.log('  既に実行済みか、カレントディレクトリがリポジトリ直下でない可能性がある。');
}
