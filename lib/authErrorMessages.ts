const AUTH_ERROR_MESSAGES: Record<string, string> = {
  invalid_json: '送出的資料格式錯誤，請重新整理頁面後再試一次。',
  invalid_body: '送出的資料不完整，請確認欄位都有填。',
  invalid_credentials: '帳號或密碼錯誤。',
  owner_required_first: '系統尚未建立房主，請先建立第一個房主帳號。',
  owner_already_exists: '房主帳號已存在，請改用登入或請房主建立邀請碼。',
  owner_setup_not_configured: '伺服器還沒有設定「第一次房主密碼」，請先通知管理者設定後再建立房主。',
  invalid_owner_setup_code: '第一次房主密碼不正確，請確認後再輸入。',
  invalid_invite: '邀請碼不正確，請向房主索取新的邀請碼。',
  invite_expired: '邀請碼已過期，請向房主索取新的邀請碼。',
  invite_exhausted: '邀請碼已用完，請向房主索取新的邀請碼。',
  username_taken: '這個帳號已被使用，請換一個帳號。',
  invalid_username: '帳號格式不正確，請使用 3 到 32 個小寫英文、數字、點、底線或減號。',
  invalid_display_name: '顯示名稱需為 1 到 40 個字。',
  weak_password: '密碼至少需要 8 個字。',
  forbidden: '你沒有權限執行這個動作。',
  unauthorized: '請先登入。',
};

export function getAuthErrorMessage(code: string | undefined, fallback: string): string {
  if (!code) return fallback;
  return AUTH_ERROR_MESSAGES[code] ?? fallback;
}
