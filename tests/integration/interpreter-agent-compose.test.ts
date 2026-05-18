import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  __setDockerCliCheckForTesting,
  __setRunProcessForTesting,
  __setRuntimeForTesting,
  detectRuntime,
  performAgentAction,
  type AgentAction,
  type AgentRuntimeInfo,
} from '@/lib/server/interpreterAgentControl';

// 跟著 `__setRunProcessForTesting` 簽名抓 RunProcessFn / RunProcessOptions，
// 避免在這裡硬寫 `cwd?: string`，跟 production 端 SpawnOptionsWithoutStdio 的
// `string | URL | undefined` 不相容。
type FakeRunFn = NonNullable<Parameters<typeof __setRunProcessForTesting>[0]>;
type FakeRunOptions = Parameters<FakeRunFn>[2];

type FakeCall = {
  cmd: string;
  args: readonly string[];
  cwd?: FakeRunOptions['cwd'];
  timeoutMs: number;
};

const COMPOSE_RUNTIME: AgentRuntimeInfo = {
  kind: 'linux-compose',
  detail: 'fake compose',
  root: '/tmp/fake-deploy/linux',
};

describe('interpreterAgentControl: linux-compose 分支', () => {
  let calls: FakeCall[];
  let resetRun: () => void;
  let resetRuntime: () => void;

  function buildFakeRun(
    handlers: Partial<
      Record<string, () => { stdout?: string; stderr?: string; code?: number; timedOut?: boolean }>
    >,
  ): FakeRunFn {
    return async (cmd, args, options) => {
      calls.push({ cmd, args, cwd: options.cwd, timeoutMs: options.timeoutMs });
      const key = `${cmd} ${args.join(' ')}`;
      const matched = Object.entries(handlers).find(([prefix]) => key.startsWith(prefix));
      const result = matched?.[1]?.() ?? {};
      return {
        code: result.code ?? 0,
        signal: null as NodeJS.Signals | null,
        stdout: result.stdout ?? '',
        stderr: result.stderr ?? '',
        timedOut: result.timedOut ?? false,
      };
    };
  }

  beforeEach(() => {
    calls = [];
    resetRuntime = __setRuntimeForTesting(COMPOSE_RUNTIME);
  });

  afterEach(() => {
    resetRun?.();
    resetRuntime?.();
  });

  function setHandlers(handlers: Parameters<typeof buildFakeRun>[0]) {
    resetRun = __setRunProcessForTesting(buildFakeRun(handlers));
  }

  it('start 動作會 docker compose up -d translator-agent，cwd 在 compose 目錄', async () => {
    setHandlers({
      'docker compose -f docker-compose.yml up -d translator-agent': () => ({
        stdout: 'Container translator-agent  Started',
      }),
      'docker compose -f docker-compose.yml ps --format json translator-agent': () => ({
        stdout: '{"State":"running","Status":"Up 2 seconds"}\n',
      }),
      'docker compose -f docker-compose.yml logs --tail 80 translator-agent': () => ({
        stdout: '[info] connected to ws://livekit:7880\n',
      }),
    });

    const result = await performAgentAction('start');
    expect(result.ok).toBe(true);
    expect(result.running).toBe(true);
    expect(result.runtime.kind).toBe('linux-compose');
    expect(result.message).toContain('docker compose -f docker-compose.yml up -d translator-agent');
    expect(result.message).toContain('Container translator-agent  Started');
    expect(result.logTail).toContain('connected to ws://livekit:7880');

    const start = calls[0];
    expect(start.cmd).toBe('docker');
    expect(start.args.join(' ')).toBe('compose -f docker-compose.yml up -d translator-agent');
    expect(start.cwd).toBe(COMPOSE_RUNTIME.root);
  });

  it('stop 動作會 docker compose stop translator-agent', async () => {
    setHandlers({
      'docker compose -f docker-compose.yml stop translator-agent': () => ({
        stdout: 'Container translator-agent  Stopped',
      }),
      'docker compose -f docker-compose.yml ps --format json translator-agent': () => ({
        stdout: '{"State":"exited","Status":"Exited (0)"}\n',
      }),
      'docker compose -f docker-compose.yml logs --tail 80 translator-agent': () => ({
        stdout: 'graceful shutdown\n',
      }),
    });

    const result = await performAgentAction('stop');
    expect(result.ok).toBe(true);
    expect(result.running).toBe(false);
    expect(result.message).toContain('Container translator-agent  Stopped');
  });

  it('restart 動作會 docker compose restart translator-agent', async () => {
    setHandlers({
      'docker compose -f docker-compose.yml restart translator-agent': () => ({
        stdout: 'Container translator-agent  Restarted',
      }),
      'docker compose -f docker-compose.yml ps --format json translator-agent': () => ({
        stdout: '{"State":"running","Status":"Up 1 second"}\n',
      }),
      'docker compose -f docker-compose.yml logs --tail 80 translator-agent': () => ({
        stdout: 'restarted\n',
      }),
    });

    const result = await performAgentAction('restart');
    expect(result.ok).toBe(true);
    expect(result.running).toBe(true);
    const cmds = calls.map((c) => c.args.join(' '));
    expect(cmds).toContain('compose -f docker-compose.yml restart translator-agent');
  });

  it('status 解析 ps 非 JSON 行也能判斷 Up 為 running', async () => {
    setHandlers({
      'docker compose -f docker-compose.yml ps --format json translator-agent': () => ({
        stdout: 'translator-agent   Up 5 minutes\n',
      }),
      'docker compose -f docker-compose.yml logs --tail 80 translator-agent': () => ({
        stdout: '',
        stderr: 'no logs',
      }),
    });

    const result = await performAgentAction('status');
    expect(result.ok).toBe(true);
    expect(result.running).toBe(true);
  });

  it('status 沒有 ps 結果 → running=false', async () => {
    setHandlers({
      'docker compose -f docker-compose.yml ps translator-agent': () => ({
        stdout: 'NAME  IMAGE  STATUS\n',
      }),
      'docker compose -f docker-compose.yml ps --format json translator-agent': () => ({
        stdout: '',
      }),
      'docker compose -f docker-compose.yml logs --tail 80 translator-agent': () => ({
        stdout: '',
      }),
    });

    const result = await performAgentAction('status');
    expect(result.ok).toBe(true);
    expect(result.running).toBe(false);
  });

  it('docker 主動作 timeout → ok=false 並標註 timeout', async () => {
    setHandlers({
      'docker compose -f docker-compose.yml up -d translator-agent': () => ({
        timedOut: true,
        stderr: 'killed',
      }),
      'docker compose -f docker-compose.yml ps --format json translator-agent': () => ({
        stdout: '',
      }),
      'docker compose -f docker-compose.yml logs --tail 80 translator-agent': () => ({
        stdout: '',
      }),
    });

    const result = await performAgentAction('start');
    expect(result.ok).toBe(false);
    expect(result.message).toContain('[timeout] docker 動作逾時');
  });

  it('回傳訊息會經過 maskSecrets', async () => {
    setHandlers({
      'docker compose -f docker-compose.yml up -d translator-agent': () => ({
        stdout: 'OPENAI_API_KEY=sk-realsecretvalue123\n',
      }),
      'docker compose -f docker-compose.yml ps --format json translator-agent': () => ({
        stdout: '{"State":"running"}\n',
      }),
      'docker compose -f docker-compose.yml logs --tail 80 translator-agent': () => ({
        stdout: 'using sk-anothersecret456 token\n',
      }),
    });

    const result = await performAgentAction('start');
    expect(result.message).not.toContain('sk-realsecretvalue123');
    expect(result.message).not.toContain('sk-anothersecret456');
    expect(result.message).toContain('sk-***');
  });

  it('未知 action 應丟錯', async () => {
    await expect(performAgentAction('boom' as AgentAction)).rejects.toThrow(/unknown_action/);
  });

  // #110：Meet 跑在 container 內、若沒掛 docker.sock + 裝 docker CLI，spawn('docker')
  // 會回 ENOENT。realRunProcess 對 child.on('error') 會把錯誤塞進 stderr 並 code=1，
  // 這條 negative test 確保使用者按重啟時 UI 仍能拿到非 200 結果（ok=false、訊息含
  // ENOENT），而不是 silent 假裝成功。
  it('docker CLI 不存在（ENOENT）→ ok=false、訊息保留 spawn error 給 UI 顯示', async () => {
    setHandlers({
      'docker compose -f docker-compose.yml restart translator-agent': () => ({
        code: 1,
        stderr: '\n[spawn error] spawn docker ENOENT',
      }),
      'docker compose -f docker-compose.yml ps --format json translator-agent': () => ({
        code: 1,
        stderr: '\n[spawn error] spawn docker ENOENT',
      }),
      'docker compose -f docker-compose.yml logs --tail 80 translator-agent': () => ({
        code: 1,
        stderr: '\n[spawn error] spawn docker ENOENT',
      }),
    });

    const result = await performAgentAction('restart');
    expect(result.ok).toBe(false);
    expect(result.running).toBe(false);
    expect(result.runtime.kind).toBe('linux-compose');
    expect(result.message).toContain('docker compose -f docker-compose.yml restart translator-agent');
    expect(result.message).toContain('spawn docker ENOENT');
    expect(result.logTail).toContain('spawn docker ENOENT');
  });
});

describe('interpreterAgentControl: detectRuntime docker CLI smoke (#110)', () => {
  let tmpLab: string;
  const prevEnv: Record<string, string | undefined> = {};
  let resetDockerCheck: (() => void) | undefined;
  let platformSpy: ReturnType<typeof vi.spyOn> | undefined;

  function setEnv(key: string, value: string) {
    if (!(key in prevEnv)) prevEnv[key] = process.env[key];
    process.env[key] = value;
  }

  beforeEach(() => {
    platformSpy = vi.spyOn(process, 'platform', 'get').mockReturnValue('linux');
    tmpLab = mkdtempSync(path.join(tmpdir(), 'meet-agent-docker-check-'));
    setEnv('LIVEKIT_INTERPRETER_LAB_ROOT', tmpLab);
    const composeDir = path.join(tmpLab, 'deploy', 'linux');
    mkdirSync(composeDir, { recursive: true });
    writeFileSync(path.join(composeDir, 'docker-compose.yml'), 'services: {}\n', 'utf8');
  });

  afterEach(() => {
    platformSpy?.mockRestore();
    platformSpy = undefined;
    resetDockerCheck?.();
    resetDockerCheck = undefined;
    rmSync(tmpLab, { recursive: true, force: true });
    for (const [key, value] of Object.entries(prevEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('compose 存在但 docker CLI 不可用 → detectRuntime 為 unsupported', () => {
    resetDockerCheck = __setDockerCliCheckForTesting(() => false);
    const runtime = detectRuntime();
    expect(runtime.kind).toBe('unsupported');
    expect(runtime.detail).toContain('docker / docker compose CLI');
  });

  it('compose 存在但 docker CLI 不可用 → performAgentAction 不呼叫 runProcess', async () => {
    resetDockerCheck = __setDockerCliCheckForTesting(() => false);
    let called = false;
    const runReset = __setRunProcessForTesting(async () => {
      called = true;
      return { code: 0, signal: null, stdout: '', stderr: '', timedOut: false };
    });
    try {
      const result = await performAgentAction('restart');
      expect(result.ok).toBe(false);
      expect(result.runtime.kind).toBe('unsupported');
      expect(result.message).toContain('docker / docker compose CLI');
      expect(called).toBe(false);
    } finally {
      runReset();
    }
  });

  it('docker CLI 可用（mock）→ detectRuntime 為 linux-compose', () => {
    resetDockerCheck = __setDockerCliCheckForTesting(() => true);
    const runtime = detectRuntime();
    expect(runtime.kind).toBe('linux-compose');
    expect(runtime.root).toBe(path.join(tmpLab, 'deploy', 'linux'));
  });
});

describe('interpreterAgentControl: runtime override', () => {
  it('unsupported runtime 不會呼叫 runProcess', async () => {
    const unsupportedReset = __setRuntimeForTesting({
      kind: 'unsupported',
      detail: 'fake unsupported',
    });
    let called = false;
    const runReset = __setRunProcessForTesting(async () => {
      called = true;
      return { code: 0, signal: null, stdout: '', stderr: '', timedOut: false };
    });
    try {
      const result = await performAgentAction('start');
      expect(result.ok).toBe(false);
      expect(result.runtime.kind).toBe('unsupported');
      expect(result.message).toBe('fake unsupported');
      expect(called).toBe(false);
    } finally {
      runReset();
      unsupportedReset();
    }
  });
});
