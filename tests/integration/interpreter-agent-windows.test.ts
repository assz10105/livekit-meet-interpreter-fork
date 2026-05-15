import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  __setRunProcessForTesting,
  __setRuntimeForTesting,
  performAgentAction,
  type AgentRuntimeInfo,
} from '@/lib/server/interpreterAgentControl';

// 跟著 `__setRunProcessForTesting` 簽名抓 RunProcessFn / RunProcessOptions，避免在這裡硬寫
// `cwd?: string`，跟 production 端 SpawnOptionsWithoutStdio 的 `string | URL | undefined` 不相容。
type FakeRunFn = NonNullable<Parameters<typeof __setRunProcessForTesting>[0]>;
type FakeRunOptions = Parameters<FakeRunFn>[2];

type FakeCall = {
  cmd: string;
  args: readonly string[];
  cwd?: FakeRunOptions['cwd'];
  timeoutMs: number;
};

describe('interpreterAgentControl: windows-local 分支（注入版）', () => {
  let tmpLab: string;
  let runtimeInfo: AgentRuntimeInfo;
  let calls: FakeCall[];
  let resetRun: () => void;
  let resetRuntime: () => void;

  function setHandlers(handlers: Partial<Record<string, () => { stdout?: string; stderr?: string; code?: number; timedOut?: boolean }>>) {
    resetRun = __setRunProcessForTesting(async (cmd, args, options) => {
      calls.push({ cmd, args, cwd: options.cwd, timeoutMs: options.timeoutMs });
      // 用「最後一段路徑」當 key（PowerShell 啟動的 -File 引數是絕對路徑）
      const fileArg = args.find((a) => a.endsWith('.ps1'));
      const key = fileArg ? path.basename(fileArg) : `${cmd} ${args.join(' ')}`;
      const matched = Object.entries(handlers).find(([prefix]) => key.startsWith(prefix));
      const result = matched?.[1]?.() ?? {};
      return {
        code: result.code ?? 0,
        signal: null as NodeJS.Signals | null,
        stdout: result.stdout ?? '',
        stderr: result.stderr ?? '',
        timedOut: result.timedOut ?? false,
      };
    });
  }

  function writePidFile(pid: number) {
    const runtimeDir = path.join(tmpLab, 'agents', 'translator', '.runtime');
    mkdirSync(runtimeDir, { recursive: true });
    writeFileSync(path.join(runtimeDir, 'translator-agent.pid'), String(pid), 'utf8');
  }

  function writeLogFiles(stdout: string, stderr: string) {
    const runtimeDir = path.join(tmpLab, 'agents', 'translator', '.runtime');
    mkdirSync(runtimeDir, { recursive: true });
    writeFileSync(path.join(runtimeDir, 'translator-agent.log'), stdout, 'utf8');
    writeFileSync(path.join(runtimeDir, 'translator-agent.log.err'), stderr, 'utf8');
  }

  beforeEach(() => {
    tmpLab = mkdtempSync(path.join(tmpdir(), 'meet-agent-win-'));
    runtimeInfo = {
      kind: 'windows-local',
      detail: 'fake windows lab',
      root: tmpLab,
    };
    calls = [];
    resetRuntime = __setRuntimeForTesting(runtimeInfo);
  });

  afterEach(() => {
    resetRun?.();
    resetRuntime?.();
    rmSync(tmpLab, { recursive: true, force: true });
  });

  it('start 動作呼叫 start-translator-agent.ps1，cwd 為 lab 根目錄', async () => {
    setHandlers({
      'start-translator-agent.ps1': () => ({
        stdout: '啟動 translator-agent（工作目錄：...）...\ntranslator-agent 已啟動 PID=12345。',
      }),
    });
    writePidFile(process.pid);
    writeLogFiles('hello from agent log\n', '');

    const result = await performAgentAction('start');
    expect(result.ok).toBe(true);
    expect(result.runtime.kind).toBe('windows-local');
    expect(result.running).toBe(true);
    expect(result.pid).toBe(process.pid);
    expect(result.message).toContain('start-translator-agent.ps1');
    expect(result.message).toContain('hello from agent log');

    const start = calls[0];
    expect(start.cmd).toBe('powershell.exe');
    expect(start.cwd).toBe(tmpLab);
    expect(start.args).toContain('-NoProfile');
    expect(start.args).toContain('-ExecutionPolicy');
    expect(start.args).toContain('Bypass');
    const fileArg = start.args[start.args.indexOf('-File') + 1];
    expect(fileArg).toBe(path.join(tmpLab, 'scripts', 'start-translator-agent.ps1'));
  });

  it('stop 動作呼叫 stop-translator-agent.ps1', async () => {
    setHandlers({
      'stop-translator-agent.ps1': () => ({
        stdout: '已停止 translator-agent (PID=12345)',
      }),
    });
    // 沒有 PID file → running false
    writeLogFiles('shutdown ok\n', '');

    const result = await performAgentAction('stop');
    expect(result.ok).toBe(true);
    expect(result.running).toBe(false);
    expect(result.pid).toBeUndefined();
    expect(result.message).toContain('已停止 translator-agent');
    expect(calls).toHaveLength(1);
    expect(calls[0].args[calls[0].args.indexOf('-File') + 1]).toBe(
      path.join(tmpLab, 'scripts', 'stop-translator-agent.ps1'),
    );
  });

  it('restart 動作會先 stop 再 start，順序正確', async () => {
    setHandlers({
      'stop-translator-agent.ps1': () => ({ stdout: 'stopped' }),
      'start-translator-agent.ps1': () => ({ stdout: 'started PID=99999' }),
    });
    writePidFile(process.pid);
    writeLogFiles('restart cycle\n', '');

    const result = await performAgentAction('restart');
    expect(result.ok).toBe(true);
    expect(calls).toHaveLength(2);
    expect(calls[0].args[calls[0].args.indexOf('-File') + 1]).toBe(
      path.join(tmpLab, 'scripts', 'stop-translator-agent.ps1'),
    );
    expect(calls[1].args[calls[1].args.indexOf('-File') + 1]).toBe(
      path.join(tmpLab, 'scripts', 'start-translator-agent.ps1'),
    );
  });

  it('status 動作呼叫 check-translator-agent.ps1，回 PID 與 log tail', async () => {
    setHandlers({
      'check-translator-agent.ps1': () => ({
        stdout: 'agentRoot=...\nPID file: 12345\nProcess running: python',
      }),
    });
    writePidFile(process.pid);
    writeLogFiles('most recent log line\n', 'no errors\n');

    const result = await performAgentAction('status');
    expect(result.ok).toBe(true);
    expect(result.running).toBe(true);
    expect(result.pid).toBe(process.pid);
    expect(result.message).toContain('check-translator-agent.ps1');
    expect(result.logTail).toContain('most recent log line');
    expect(result.logTail).toContain('no errors');
  });

  it('PID 檔指向不存在的 process → running=false 但仍回 pid', async () => {
    setHandlers({
      'check-translator-agent.ps1': () => ({ stdout: 'check ok' }),
    });
    writePidFile(2_147_483_640); // 不太可能存在的 pid
    writeLogFiles('idle\n', '');

    const result = await performAgentAction('status');
    expect(result.running).toBe(false);
    expect(result.pid).toBe(2_147_483_640);
  });

  it('腳本 timeout 會在訊息標註並中斷後續腳本', async () => {
    setHandlers({
      'stop-translator-agent.ps1': () => ({ timedOut: true, stderr: 'killed' }),
      'start-translator-agent.ps1': () => ({ stdout: 'never reached' }),
    });
    writeLogFiles('', '');

    const result = await performAgentAction('restart');
    expect(result.ok).toBe(false);
    expect(result.message).toContain('[timeout] stop-translator-agent.ps1 執行逾時');
    expect(result.message).not.toContain('never reached');
    expect(calls).toHaveLength(1);
  });

  it('回傳訊息會經過 maskSecrets（log 內含 sk- 與 OPENAI_API_KEY）', async () => {
    setHandlers({
      'start-translator-agent.ps1': () => ({
        stdout: 'OPENAI_API_KEY=sk-secretWindowsValue1234',
      }),
    });
    writePidFile(process.pid);
    writeLogFiles('using sk-anothersecretFromLog567\n', 'failure for sk-LeakedAttempt89\n');

    const result = await performAgentAction('start');
    expect(result.message).not.toContain('sk-secretWindowsValue1234');
    expect(result.message).not.toContain('sk-anothersecretFromLog567');
    expect(result.message).not.toContain('sk-LeakedAttempt89');
    expect(result.message).toContain('sk-***');
    expect(result.logTail).not.toContain('sk-anothersecretFromLog567');
    expect(result.logTail).toContain('sk-***');
  });
});
