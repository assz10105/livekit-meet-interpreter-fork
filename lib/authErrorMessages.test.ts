import { describe, expect, it } from 'vitest';

import { getAuthErrorMessage } from '@/lib/authErrorMessages';

describe('getAuthErrorMessage', () => {
  it('translates owner setup errors into Chinese', () => {
    expect(getAuthErrorMessage('owner_setup_not_configured', 'fallback')).toContain('第一次房主密碼');
    expect(getAuthErrorMessage('invalid_owner_setup_code', 'fallback')).toBe('第一次房主密碼不正確，請確認後再輸入。');
  });

  it('falls back when the code is unknown', () => {
    expect(getAuthErrorMessage('unknown_error', '建立失敗')).toBe('建立失敗');
  });
});
