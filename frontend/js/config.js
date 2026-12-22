/**
 * Ming Ramen Bar 排班意願申請 - 前端連線設定
 * -----------------------------------------------------------
 * 部署 apps-script/Code.gs 為 Web App 後，把網址與 token 貼在這裡，
 * 並填入 Google Cloud Console 建立的 OAuth 網頁用戶端 ID。
 *
 * 未設定前 (API_URL 還是 PASTE_ 開頭)，畫面會自動切換為示範模式：
 * 不需要 Google 登入，直接用 demo-data.js 的假資料模擬一位員工，
 * UI 與流程完全相同，方便還沒部署後端時開發預覽。
 */
const CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfycbz4oDXqD2sMmUobZ1w8VrueFM4M41mUivdK8FMCwrY9hbfW9w7b4nnIPcfJWnsD_tXGxw/exec',
  // Apps Script 的 setupProperties() 裡的 API_TOKEN，兩邊必須完全一致
  API_TOKEN: 'xXd31ZeHlQCLaALwMGOHdqSOOh3d7ZmjOstTj9Kxo',

  // Google Cloud Console > API 和服務 > 憑證 > OAuth 用戶端 ID（網頁應用程式）
  // Authorized JavaScript origins 需要包含 GitHub Pages 網址與本機開發網址。
  GOOGLE_CLIENT_ID: '530502316592-sj079lbdr8970a6itauna7d2t4038iu3.apps.googleusercontent.com',

  // LINE Developers > **LINE 登入頻道** > LIFF 分頁 > 新增的 LIFF App 的 LIFF ID
  // （形如 2006xxxxxx-AbCdEfGh）。必須掛在 LINE 登入頻道底下，因為後端驗證
  // id_token 時是拿 LINE_LOGIN_CHANNEL_ID 去對 aud。
  LIFF_ID: '2013342858-zzReZA3N',
};

const isConfigured = !!CONFIG.API_URL && !CONFIG.API_URL.includes('PASTE_');
const isAuthConfigured = !!CONFIG.GOOGLE_CLIENT_ID && !CONFIG.GOOGLE_CLIENT_ID.includes('PASTE_');

/** 示範模式：後端或登入尚未設定時，跳過驗證用假資料跑流程 */
const isDemoMode = !isConfigured || !isAuthConfigured;

/** LIFF 是否已設定（liff-shift.html 用） */
const isLiffConfigured = !!CONFIG.LIFF_ID && !CONFIG.LIFF_ID.includes('PASTE_');
