/**
 * LINE の群組コマンド（handleLineEvent_）のテスト。
 *
 * もとは「@回報」（taipei-salesreport との API 連携）専用のテストだった。
 * store-b では @回報 を使わないので消したが、**その周りの生きている振る舞い**
 * ——招待されたときの返事と「雑談には一切反応しない」——はここでしか
 * 確かめていないので、サンドボックスごと残して対象を差し替えた。
 *
 * Code.gs は Apps Script のグローバル前提で書かれていて require できないので、
 * vm サンドボックスに GAS のグローバルを差し込んで読み込む。
 * Code.gs の top-level には GAS API を呼ぶ文が無い(宣言だけ)ので、これで評価できる。
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const CODE_PATH = path.join(__dirname, '..', 'apps-script', 'Code.gs');
const source = fs.readFileSync(CODE_PATH, 'utf8');

const LINE_REPLY_URL = 'https://api.line.me/v2/bot/message/reply';
const STORE_GROUP = 'Cgroup-store-1';
/** LINE_TARGET_ID に登録されている(排班の宛先になっている)群組 */
const REGISTERED_GROUP = 'Cgroup-registered';

/**
 * Code.gs を読み込んだサンドボックスを作る。
 *
 * opts.props … スクリプトプロパティの初期値
 */
function loadCode(opts = {}) {
  const props = Object.assign(
    {
      LINE_CHANNEL_ACCESS_TOKEN: 'line-channel-token',
      LINE_TARGET_ID: REGISTERED_GROUP,
    },
    opts.props || {},
  );

  const fetches = [];
  const cache = new Map();
  const logs = [];

  const sandbox = {
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (k in props ? props[k] : null),
        setProperty: (k, v) => {
          props[k] = v;
        },
        getProperties: () => Object.assign({}, props),
      }),
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => (cache.has(k) ? cache.get(k) : null),
        put: (k, v) => cache.set(k, v),
      }),
    },
    UrlFetchApp: {
      fetch: (url, params) => {
        fetches.push({ url, params });
        return { getResponseCode: () => 200, getContentText: () => '{}' };
      },
    },
    Utilities: { getUuid: () => 'uuid-0000' },
    console: {
      log: (...a) => logs.push(a.join(' ')),
      error: (...a) => logs.push('ERROR ' + a.join(' ')),
      warn: (...a) => logs.push('WARN ' + a.join(' ')),
    },
    Logger: { log: (...a) => logs.push(a.join(' ')) },
  };

  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'Code.gs' });
  return { ctx: sandbox, fetches, logs, props };
}

function textEvent(text, source) {
  return {
    type: 'message',
    replyToken: 'reply-token-1',
    source: source,
    message: { type: 'text', text: text },
  };
}

function groupSource(groupId) {
  return { type: 'group', groupId: groupId };
}

/** LINE の reply API 宛ての呼び出しだけを返す */
function replyCalls(fetches) {
  return fetches.filter((f) => f.url === LINE_REPLY_URL);
}

test('雑談には一切反応しない（外へ1本も出さない）', () => {
  const { ctx, fetches } = loadCode();
  ctx.handleLineEvent_(textEvent('今日もお疲れ様', groupSource(STORE_GROUP)));
  assert.equal(fetches.length, 0);
});

/**
 * store-b では @回報 を使わない（初期開発のスコープ外）。
 * Apps Script は手でコードを貼って更新する運用なので、既存店版の Code.gs を
 * 貼ってしまうと黙って復活する——ここで雑談と同じ扱いになることを固定する。
 */
test('「@回報」はただの雑談として扱う（store-b では使わない）', () => {
  const { ctx, fetches } = loadCode();
  ctx.handleLineEvent_(textEvent('@回報', groupSource(STORE_GROUP)));
  ctx.handleLineEvent_(textEvent('＠回報', groupSource(REGISTERED_GROUP)));
  assert.equal(fetches.length, 0, '外へ1本も出さない');

  // 「外に出なかった」だけでは弱い——連携先が未設定でも同じ結果になるので、
  // 経路そのものが無いことを見る（既存店版を貼り直したらここで落ちる）。
  const src = fs.readFileSync(CODE_PATH, 'utf8');
  assert.equal(src.indexOf('REPORT_CMD_RE'), -1, 'コマンドの判定が残っている');
  assert.equal(src.indexOf('handleReportCommand_'), -1, 'ハンドラが残っている');
  assert.equal(src.indexOf('takeReportCooldown_'), -1, 'クールダウンが残っている');
  assert.equal(src.indexOf('reportSummaryApiUrl_'), -1, '連携先の設定が残っている');
});

test('「@明天上班」は登録済みの群組にだけ答える', () => {
  const { ctx, fetches } = loadCode();
  ctx.handleLineEvent_(textEvent('@明天上班', groupSource(STORE_GROUP)));
  assert.equal(fetches.length, 0, '別の群組には何も言わない');
});

test('2つ目以降の群組に招待されたら、ここでは動かないと伝える', () => {
  const { ctx, fetches } = loadCode();
  ctx.handleLineEvent_({
    type: 'join',
    replyToken: 'reply-token-join',
    source: groupSource(STORE_GROUP),
  });
  const replies = replyCalls(fetches);
  assert.equal(replies.length, 1);
  const sent = JSON.parse(replies[0].params.payload);
  assert.ok(sent.messages[0].text.indexOf('另一個群組') >= 0,
    '「別の群組に綁定済み」と伝える（黙って無反応だと店長が原因を追えない）');
});

test('最初の群組への歓迎メッセージは @明天上班 を案内する', () => {
  const { ctx, fetches } = loadCode({ props: { LINE_TARGET_ID: 'PASTE_AUTO' } });
  ctx.handleLineEvent_({
    type: 'join',
    replyToken: 'reply-token-join',
    source: groupSource(STORE_GROUP),
  });
  const sent = JSON.parse(replyCalls(fetches)[0].params.payload);
  assert.ok(sent.messages[0].text.indexOf('@明天上班') >= 0);
  assert.ok(sent.messages[0].text.indexOf('回報') === -1,
    '消した機能の案内を残さない');
});

test('setupLineReminder の defaults に REPORT_SUMMARY_* を残さない', () => {
  const src = fs.readFileSync(CODE_PATH, 'utf8');
  const start = src.indexOf('function setupLineReminder()');
  const defaults = src.slice(start, src.indexOf('Object.keys(defaults)', start));
  assert.equal(defaults.indexOf('REPORT_SUMMARY_API_URL'), -1);
  assert.equal(defaults.indexOf('REPORT_SUMMARY_API_KEY'), -1);
});
