'use client';

import Link from 'next/link';
import * as React from 'react';
import { MeetVersionFooter } from '@/components/meet/MeetVersionFooter';
import { getAuthErrorMessage } from '@/lib/authErrorMessages';
import { zhTW } from '@/lib/i18n';
import styles from '../styles/Home.module.css';

type MeUser = {
  id: string;
  username: string;
  displayName: string;
  role: 'owner' | 'member';
};

type AuthConfig = {
  defaultRoomName: string;
  agentTargetRoom: string;
};

type Bootstrap = {
  needsOwnerSetup: boolean;
};

async function readJson<T>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

export default function Page() {
  const [loading, setLoading] = React.useState(true);
  const [bootstrap, setBootstrap] = React.useState<Bootstrap | null>(null);
  const [config, setConfig] = React.useState<AuthConfig | null>(null);
  const [me, setMe] = React.useState<MeUser | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const [loginUser, setLoginUser] = React.useState('');
  const [loginPass, setLoginPass] = React.useState('');

  const [regUser, setRegUser] = React.useState('');
  const [regPass, setRegPass] = React.useState('');
  const [regName, setRegName] = React.useState('');
  const [regInvite, setRegInvite] = React.useState('');

  const [ownUser, setOwnUser] = React.useState('');
  const [ownPass, setOwnPass] = React.useState('');
  const [ownName, setOwnName] = React.useState('');
  const [ownCode, setOwnCode] = React.useState('');

  const [inviteLabel, setInviteLabel] = React.useState('');
  const [invites, setInvites] = React.useState<
    Array<{ code: string; label?: string; maxUses: number; uses: number; expiresAt?: string | null }>
  >([]);
  const [inviteBusy, setInviteBusy] = React.useState(false);

  const refreshSession = React.useCallback(async () => {
    const [bRes, cRes, mRes] = await Promise.all([
      fetch('/api/auth/bootstrap', { credentials: 'include' }),
      fetch('/api/auth/config', { credentials: 'include' }),
      fetch('/api/auth/me', { credentials: 'include' }),
    ]);
    const b = await readJson<Bootstrap>(bRes);
    const c = await readJson<AuthConfig>(cRes);
    const m = await readJson<{ user: MeUser | null }>(mRes);
    setBootstrap(b);
    setConfig(c);
    setMe(m.user);
    if (m.user?.role === 'owner') {
      const ir = await fetch('/api/auth/invite', { credentials: 'include' });
      if (ir.ok) {
        const ij = await readJson<{ invites: typeof invites }>(ir);
        setInvites(ij.invites ?? []);
      }
    } else {
      setInvites([]);
    }
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        await refreshSession();
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshSession]);

  const onLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: loginUser, password: loginPass }),
    });
    if (!res.ok) {
      const j = await readJson<{ error?: string }>(res);
      setError(getAuthErrorMessage(j.error, `登入失敗 (${res.status})`));
      return;
    }
    await refreshSession();
    setLoginPass('');
  };

  const onRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: regUser,
        password: regPass,
        displayName: regName,
        inviteCode: regInvite,
      }),
    });
    if (!res.ok) {
      const j = await readJson<{ error?: string }>(res);
      setError(getAuthErrorMessage(j.error, `註冊失敗 (${res.status})`));
      return;
    }
    await refreshSession();
    setRegPass('');
    setRegInvite('');
  };

  const onOwnerSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = await fetch('/api/auth/register-owner', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: ownUser,
        password: ownPass,
        displayName: ownName,
        ownerSetupCode: ownCode,
      }),
    });
    if (!res.ok) {
      const j = await readJson<{ error?: string }>(res);
      setError(getAuthErrorMessage(j.error, `建立房主失敗 (${res.status})`));
      return;
    }
    await refreshSession();
    setOwnPass('');
    setOwnCode('');
  };

  const onLogout = async () => {
    setError(null);
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    await refreshSession();
  };

  const onCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!me || me.role !== 'owner') return;
    setInviteBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/invite', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: inviteLabel || undefined, maxUses: 10 }),
      });
      if (!res.ok) {
        const j = await readJson<{ error?: string }>(res);
        setError(getAuthErrorMessage(j.error, '建立邀請碼失敗'));
        return;
      }
      setInviteLabel('');
      await refreshSession();
    } finally {
      setInviteBusy(false);
    }
  };

  const roomHref =
    config && me ? `/rooms/${encodeURIComponent(config.defaultRoomName)}` : '#';

  const agentHint =
    config &&
    `Translator Agent 預設只加入伺服器環境變數 TARGET_ROOM（目前建議為「${config.agentTargetRoom}」）；此站固定會議房：${config.defaultRoomName}。請確認 agent 與網頁房名一致。`;

  if (loading) {
    return (
      <main className={styles.main} data-lk-theme="default">
        <div className={styles.loadingCard}>{zhTW.common.loading}</div>
      </main>
    );
  }

  return (
    <main className={styles.main} data-lk-theme="default">
      <div className={styles.bgGlow} aria-hidden />
      <section className={styles.hero}>
        <div className={styles.brandPanel}>
          <div className={styles.brandMark} aria-hidden>
            LK
          </div>
          <p className={styles.eyebrow}>OpenClaw Interpreter Lab</p>
          <h1>
            LiveKit
            <span>AI 即時口譯會議系統</span>
          </h1>
          <p className={styles.heroCopy}>
            固定單一會議房、帳號登入後入會；房主可管理 AI 系統設定與邀請碼。未登入無法開始會議，端到端加密預設啟用。
          </p>
          {config && (
            <p style={{ fontSize: 12, opacity: 0.85, lineHeight: 1.5, marginTop: 8 }}>{agentHint}</p>
          )}
        </div>

        <div className={styles.launchPanel}>
          <div className={styles.panelTopLine}>
            <span>{me ? `已登入：${me.displayName}` : '請先登入'}</span>
            <b>{me ? (me.role === 'owner' ? '房主' : '成員') : '—'}</b>
          </div>

          {error && (
            <div className={styles.panelTopLine} style={{ color: '#fecaca', borderColor: '#7f1d1d' }}>
              {error}
            </div>
          )}

          {me && config ? (
            <div className={styles.tabContent}>
              <div className={styles.cardHeader}>
                <span className={styles.cardKicker}>會議</span>
                <h2>進入固定會議房</h2>
                <p>房名：{config.defaultRoomName}</p>
              </div>
              <Link className={styles.primaryAction} href={roomHref} style={{ textDecoration: 'none' }}>
                <span>開始會議</span>
                <span aria-hidden>→</span>
              </Link>
              {me.role === 'owner' && (
                <>
                  <div className={styles.cardHeader} style={{ marginTop: 24 }}>
                    <span className={styles.cardKicker}>邀請碼</span>
                    <h2>建立成員邀請碼</h2>
                    <p>新成員註冊時必須輸入有效邀請碼。</p>
                  </div>
                  <form onSubmit={onCreateInvite} className={styles.securityBlock}>
                    <label className={styles.inputGroup} htmlFor="invite-label">
                      <span>備註（選填）</span>
                      <input
                        id="invite-label"
                        value={inviteLabel}
                        onChange={(ev) => setInviteLabel(ev.target.value)}
                        placeholder="例如：外包團隊"
                      />
                    </label>
                    <button className={styles.primaryAction} type="submit" disabled={inviteBusy}>
                      {inviteBusy ? '建立中…' : '產生邀請碼'}
                    </button>
                  </form>
                  {invites.length > 0 && (
                    <ul style={{ listStyle: 'none', padding: 0, margin: '12px 0 0', fontSize: 13 }}>
                      {invites.map((i) => (
                        <li key={i.code} style={{ marginBottom: 8, wordBreak: 'break-all' }}>
                          <code>{i.code}</code> — 已用 {i.uses}/{i.maxUses}
                          {i.label ? `（${i.label}）` : ''}
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
              <button type="button" className={styles.primaryAction} onClick={() => void onLogout()} style={{ marginTop: 16, background: '#334155' }}>
                登出
              </button>
            </div>
          ) : (
            <>
              <div className={styles.tabContent}>
                <div className={styles.cardHeader}>
                  <span className={styles.cardKicker}>登入</span>
                  <h2>已有帳號</h2>
                </div>
                <form className={styles.securityBlock} onSubmit={onLogin}>
                  <label className={styles.inputGroup} htmlFor="lu">
                    <span>帳號</span>
                    <input id="lu" value={loginUser} onChange={(e) => setLoginUser(e.target.value)} autoComplete="username" required />
                  </label>
                  <label className={styles.inputGroup} htmlFor="lp">
                    <span>密碼</span>
                    <input
                      id="lp"
                      type="password"
                      value={loginPass}
                      onChange={(e) => setLoginPass(e.target.value)}
                      autoComplete="current-password"
                      required
                    />
                  </label>
                  <button className={styles.primaryAction} type="submit">
                    登入
                  </button>
                </form>
              </div>

              {bootstrap?.needsOwnerSetup ? (
                <div className={styles.tabContent} style={{ marginTop: 16 }}>
                  <div className={styles.cardHeader}>
                    <span className={styles.cardKicker}>首次設定</span>
                    <h2>建立房主帳號</h2>
                    <p>請輸入「第一次房主密碼」來建立唯一房主。這組密碼由部署伺服器設定，只用於第一次建立房主。</p>
                  </div>
                  <form className={styles.securityBlock} onSubmit={onOwnerSetup}>
                    <label className={styles.inputGroup} htmlFor="os-user">
                      <span>登入帳號</span>
                      <input id="os-user" value={ownUser} onChange={(e) => setOwnUser(e.target.value)} required />
                    </label>
                    <label className={styles.inputGroup} htmlFor="os-pass">
                      <span>密碼</span>
                      <input
                        id="os-pass"
                        type="password"
                        value={ownPass}
                        onChange={(e) => setOwnPass(e.target.value)}
                        required
                        minLength={8}
                      />
                    </label>
                    <label className={styles.inputGroup} htmlFor="os-name">
                      <span>顯示名稱（會議室暱稱）</span>
                      <input id="os-name" value={ownName} onChange={(e) => setOwnName(e.target.value)} required />
                    </label>
                    <label className={styles.inputGroup} htmlFor="os-code">
                      <span>第一次房主密碼</span>
                      <input id="os-code" value={ownCode} onChange={(e) => setOwnCode(e.target.value)} required autoComplete="off" />
                    </label>
                    <button className={styles.primaryAction} type="submit">
                      建立房主並登入
                    </button>
                  </form>
                </div>
              ) : (
                <div className={styles.tabContent} style={{ marginTop: 16 }}>
                  <div className={styles.cardHeader}>
                    <span className={styles.cardKicker}>註冊</span>
                    <h2>成員註冊</h2>
                    <p>需要房主提供的邀請碼。</p>
                  </div>
                  <form className={styles.securityBlock} onSubmit={onRegister}>
                    <label className={styles.inputGroup} htmlFor="ru">
                      <span>登入帳號</span>
                      <input id="ru" value={regUser} onChange={(e) => setRegUser(e.target.value)} required />
                    </label>
                    <label className={styles.inputGroup} htmlFor="rp">
                      <span>密碼</span>
                      <input
                        id="rp"
                        type="password"
                        value={regPass}
                        onChange={(e) => setRegPass(e.target.value)}
                        required
                        minLength={8}
                      />
                    </label>
                    <label className={styles.inputGroup} htmlFor="rn">
                      <span>顯示名稱</span>
                      <input id="rn" value={regName} onChange={(e) => setRegName(e.target.value)} required />
                    </label>
                    <label className={styles.inputGroup} htmlFor="ri">
                      <span>邀請碼</span>
                      <input id="ri" value={regInvite} onChange={(e) => setRegInvite(e.target.value)} required autoComplete="off" />
                    </label>
                    <button className={styles.primaryAction} type="submit">
                      註冊並登入
                    </button>
                  </form>
                </div>
              )}

              <p style={{ fontSize: 12, marginTop: 12, opacity: 0.75 }}>
                進階：若你有自備 LiveKit token，可改用{' '}
                <Link href="/custom" style={{ color: '#93c5fd' }}>
                  自訂連線
                </Link>
                。
              </p>
            </>
          )}
        </div>
      </section>

      <div
        style={{
          position: 'fixed',
          right: 16,
          bottom: 12,
          textAlign: 'right',
          maxWidth: 'min(92vw, 420px)',
          zIndex: 20,
        }}
      >
        <MeetVersionFooter />
      </div>
    </main>
  );
}
