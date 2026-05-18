import { execFileSync, spawn, type SpawnOptionsWithoutStdio } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { getLabRoot } from '@/lib/server/labRoot';

export type AgentAction = 'start' | 'stop' | 'restart' | 'status';
export const AGENT_ACTIONS: readonly AgentAction[] = ['start', 'stop', 'restart', 'status'];

export type AgentRuntimeKind = 'windows-local' | 'linux-compose' | 'unsupported';

export type AgentRuntimeInfo = {
  kind: AgentRuntimeKind;
  detail: string;
  /** 對 windows-local 而言是 lab 根目錄；compose 而言是 compose 檔目錄 */
  root?: string;
};

export type AgentControlResult = {
  action: AgentAction;
  runtime: AgentRuntimeInfo;
  ok: boolean;
  /** 由腳本/容器 PID 檔判斷是否「目前在跑」 */
  running: boolean;
  pid?: number;
  message: string;
  /** 經 mask 處理的最後 N 行 log，給 UI 顯示用 */
  logTail: string;
};

const STATUS_TIMEOUT_MS = 10_000;
const ACTION_TIMEOUT_MS = 60_000;
const MAX_LOG_BYTES = 16 * 1024;
const DOCKER_CLI_CHECK_TIMEOUT_MS = 2_000;

const DOCKER_COMPOSE_UNAVAILABLE_DETAIL =
  '目前環境有 docker-compose.yml，但容器內找不到可用的 docker / docker compose CLI。' +
  ' Linux staging 請確認 deploy/linux/docker-compose.yml 已掛 /var/run/docker.sock 並執行 deploy/linux/restart.sh 重建 meet。' +
  ' 或改由 SSH 在 host 執行：docker compose -f deploy/linux/docker-compose.yml restart translator-agent';

type DockerCliCheckFn = () => boolean;
let dockerCliCheckImpl: DockerCliCheckFn = realDockerCliAvailable;

function realDockerCliAvailable(): boolean {
  try {
    execFileSync('docker', ['--version'], {
      timeout: DOCKER_CLI_CHECK_TIMEOUT_MS,
      stdio: 'ignore',
    });
    execFileSync('docker', ['compose', 'version'], {
      timeout: DOCKER_CLI_CHECK_TIMEOUT_MS,
      stdio: 'ignore',
    });
    return true;
  } catch {
    return false;
  }
}

/** 測試用：覆寫 docker CLI 可用性檢查。傳 null 還原預設。 */
export function __setDockerCliCheckForTesting(fn: DockerCliCheckFn | null): () => void {
  const prev = dockerCliCheckImpl;
  dockerCliCheckImpl = fn ?? realDockerCliAvailable;
  return () => {
    dockerCliCheckImpl = prev;
  };
}

/** 名稱以這些前綴開頭的環境變數，值都會被遮罩成 `***`。 */
const MASKED_ENV_NAMES = [
  'LIVEKIT_API_SECRET',
  'LIVEKIT_API_KEY',
  'BWS_ACCESS_TOKEN',
  'OPENAI_API_KEY',
  'MEET_OWNER_SETUP_CODE',
  'MEET_SESSION_SECRET',
  'JWT_SECRET',
  'SESSION_SECRET',
  'AWS_SECRET_ACCESS_KEY',
  'AWS_ACCESS_KEY_ID',
  'S3_KEY_SECRET',
  'S3_KEY_ID',
  'TURN_SECRET',
] as const;

const ENV_NAMES_RE = new RegExp(`(${MASKED_ENV_NAMES.join('|')})\\s*[=:]\\s*([^\\s'"]+)`, 'gi');

/** 從動態環境變數值動態生成「請遮罩這個字串」的清單，避免值被以 plain 形式洩漏。 */
function buildDynamicMaskList(): string[] {
  const out = new Set<string>();
  for (const name of MASKED_ENV_NAMES) {
    const v = process.env[name];
    if (v && v.trim().length >= 6) out.add(v.trim());
  }
  return Array.from(out);
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 對序列化文本做最後一道遮罩；server 端任何回 UI 的字串都應先過此。 */
export function maskSecrets(input: string): string {
  if (!input) return input;
  let out = input;
  // 已知 token 形狀
  out = out.replace(/sk-[A-Za-z0-9_\-]{6,}/g, 'sk-***');
  out = out.replace(/\bbws_[A-Za-z0-9_\-]{8,}/g, 'bws_***');
  // 名稱→值 形式
  out = out.replace(ENV_NAMES_RE, (_m, name: string) => `${name}=***`);
  // 動態：把 process.env 中的真實秘密直接替換掉
  for (const v of buildDynamicMaskList()) {
    if (!v) continue;
    out = out.replace(new RegExp(escapeRegExp(v), 'g'), '***');
  }
  // 開發 dummy secret 也順手蓋掉，避免示範 log 被外傳時引起誤會
  out = out.replace(/devsecret[A-Za-z0-9_\-]*/g, '***');
  return out;
}

function tailString(s: string, maxBytes: number): string {
  if (!s) return s;
  if (Buffer.byteLength(s, 'utf8') <= maxBytes) return s;
  // 取尾段；以行界切齊
  const buf = Buffer.from(s, 'utf8');
  const sliced = buf.subarray(buf.length - maxBytes).toString('utf8');
  const idx = sliced.indexOf('\n');
  return idx >= 0 ? sliced.slice(idx + 1) : sliced;
}

/** 偵測目前 Meet 程序所處的 runtime；讀檔不執行命令。 */
export function detectRuntime(): AgentRuntimeInfo {
  const labRoot = getLabRoot();
  const startScript = path.join(labRoot, 'scripts', 'start-translator-agent.ps1');
  const stopScript = path.join(labRoot, 'scripts', 'stop-translator-agent.ps1');
  const checkScript = path.join(labRoot, 'scripts', 'check-translator-agent.ps1');
  const composeFile = path.join(labRoot, 'deploy', 'linux', 'docker-compose.yml');

  if (
    process.platform === 'win32' &&
    existsSync(startScript) &&
    existsSync(stopScript) &&
    existsSync(checkScript)
  ) {
    return { kind: 'windows-local', detail: '本機 Windows + PowerShell 腳本', root: labRoot };
  }

  if (process.platform !== 'win32' && existsSync(composeFile)) {
    if (!dockerCliCheckImpl()) {
      return {
        kind: 'unsupported',
        detail: DOCKER_COMPOSE_UNAVAILABLE_DETAIL,
      };
    }
    return {
      kind: 'linux-compose',
      detail: 'Linux + docker compose（translator-agent service）',
      root: path.dirname(composeFile),
    };
  }

  return {
    kind: 'unsupported',
    detail:
      '目前 server 環境無法控制 translator-agent：找不到 PowerShell 腳本或 docker-compose.yml。請改由部署中心或 systemd runner 啟動。',
  };
}

function readPidFromFile(labRoot: string): { pid?: number; running: boolean } {
  const pidFile = path.join(labRoot, 'agents', 'translator', '.runtime', 'translator-agent.pid');
  if (!existsSync(pidFile)) return { running: false };
  try {
    const raw = readFileSync(pidFile, 'utf8').trim();
    const pid = Number.parseInt(raw, 10);
    if (!Number.isFinite(pid) || pid <= 0) return { running: false };
    try {
      process.kill(pid, 0);
      return { pid, running: true };
    } catch {
      return { pid, running: false };
    }
  } catch {
    return { running: false };
  }
}

function readWindowsLogTail(labRoot: string): string {
  const logOut = path.join(labRoot, 'agents', 'translator', '.runtime', 'translator-agent.log');
  const logErr = path.join(labRoot, 'agents', 'translator', '.runtime', 'translator-agent.log.err');
  let combined = '';
  for (const [label, p] of [
    ['log', logOut],
    ['log.err', logErr],
  ] as const) {
    if (!existsSync(p)) continue;
    try {
      const txt = readFileSync(p, 'utf8');
      combined += `\n=== ${label} ===\n${tailString(txt, MAX_LOG_BYTES / 2)}`;
    } catch {
      /* ignore */
    }
  }
  return tailString(combined.trim(), MAX_LOG_BYTES);
}

type SpawnResult = {
  code: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
};

type RunProcessOptions = SpawnOptionsWithoutStdio & { timeoutMs: number };
type RunProcessFn = (
  cmd: string,
  args: readonly string[],
  options: RunProcessOptions,
) => Promise<SpawnResult>;

let runProcessImpl: RunProcessFn = realRunProcess;

/** 測試用：覆寫 spawn 行為，回傳一個 reset function。傳 null 直接還原。 */
export function __setRunProcessForTesting(fn: RunProcessFn | null): () => void {
  const prev = runProcessImpl;
  runProcessImpl = fn ?? realRunProcess;
  return () => {
    runProcessImpl = prev;
  };
}

let runtimeOverride: AgentRuntimeInfo | null = null;

/** 測試用：覆寫 detectRuntime 結果。 */
export function __setRuntimeForTesting(info: AgentRuntimeInfo | null): () => void {
  const prev = runtimeOverride;
  runtimeOverride = info;
  return () => {
    runtimeOverride = prev;
  };
}

function runProcess(
  cmd: string,
  args: readonly string[],
  options: RunProcessOptions,
): Promise<SpawnResult> {
  return runProcessImpl(cmd, args, options);
}

async function realRunProcess(
  cmd: string,
  args: readonly string[],
  options: RunProcessOptions,
): Promise<SpawnResult> {
  return new Promise((resolve) => {
    const { timeoutMs, ...spawnOpts } = options;
    const child = spawn(cmd, args, { ...spawnOpts, windowsHide: true });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill('SIGTERM');
      } catch {
        /* ignore */
      }
      setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          /* ignore */
        }
      }, 1500);
    }, timeoutMs);

    child.stdout?.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
      if (stdout.length > MAX_LOG_BYTES * 4) {
        stdout = stdout.slice(-MAX_LOG_BYTES * 4);
      }
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
      if (stderr.length > MAX_LOG_BYTES * 4) {
        stderr = stderr.slice(-MAX_LOG_BYTES * 4);
      }
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({
        code: 1,
        signal: null,
        stdout,
        stderr: stderr + `\n[spawn error] ${err.message}`,
        timedOut,
      });
    });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      resolve({ code, signal, stdout, stderr, timedOut });
    });
  });
}

async function controlWindowsLocal(
  action: AgentAction,
  info: AgentRuntimeInfo,
): Promise<AgentControlResult> {
  const labRoot = info.root!;
  const scriptMap: Record<AgentAction, string> = {
    start: 'start-translator-agent.ps1',
    stop: 'stop-translator-agent.ps1',
    restart: 'start-translator-agent.ps1',
    status: 'check-translator-agent.ps1',
  };
  const scripts: string[] = [];
  if (action === 'restart') scripts.push('stop-translator-agent.ps1');
  scripts.push(scriptMap[action]);

  const messageParts: string[] = [];
  let lastResult: SpawnResult | null = null;
  for (const scriptName of scripts) {
    const scriptPath = path.join(labRoot, 'scripts', scriptName);
    const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath];
    const res = await runProcess('powershell.exe', args, {
      cwd: labRoot,
      timeoutMs: action === 'status' ? STATUS_TIMEOUT_MS : ACTION_TIMEOUT_MS,
    });
    lastResult = res;
    messageParts.push(`> ${scriptName}\n${res.stdout || res.stderr || '(no output)'}`);
    if (res.timedOut) {
      messageParts.push(`[timeout] ${scriptName} 執行逾時`);
      break;
    }
  }

  const pidInfo = readPidFromFile(labRoot);
  const tail = readWindowsLogTail(labRoot);
  const stdoutBlob = messageParts.join('\n');
  const message = `${stdoutBlob}\n\n--- log tail ---\n${tail}`.trim();

  return {
    action,
    runtime: info,
    ok: !!lastResult && !lastResult.timedOut && (lastResult.code === 0 || lastResult.code === null),
    running: pidInfo.running,
    pid: pidInfo.pid,
    message: maskSecrets(message),
    logTail: maskSecrets(tail),
  };
}

async function controlLinuxCompose(
  action: AgentAction,
  info: AgentRuntimeInfo,
): Promise<AgentControlResult> {
  const composeDir = info.root!;
  const composeArgs = ['compose', '-f', 'docker-compose.yml'];
  const argsByAction: Record<AgentAction, string[]> = {
    start: [...composeArgs, 'up', '-d', 'translator-agent'],
    stop: [...composeArgs, 'stop', 'translator-agent'],
    restart: [...composeArgs, 'restart', 'translator-agent'],
    status: [...composeArgs, 'ps', 'translator-agent'],
  };

  const main = await runProcess('docker', argsByAction[action], {
    cwd: composeDir,
    timeoutMs: action === 'status' ? STATUS_TIMEOUT_MS : ACTION_TIMEOUT_MS,
  });
  const ps = await runProcess(
    'docker',
    [...composeArgs, 'ps', '--format', 'json', 'translator-agent'],
    {
      cwd: composeDir,
      timeoutMs: STATUS_TIMEOUT_MS,
    },
  );
  const logs = await runProcess(
    'docker',
    [...composeArgs, 'logs', '--tail', '80', 'translator-agent'],
    {
      cwd: composeDir,
      timeoutMs: STATUS_TIMEOUT_MS,
    },
  );

  let running = false;
  try {
    const trimmed = ps.stdout.trim();
    if (trimmed) {
      const lines = trimmed.split(/\r?\n/).filter(Boolean);
      for (const line of lines) {
        try {
          const obj = JSON.parse(line) as { State?: string; Status?: string };
          const state = (obj.State || obj.Status || '').toLowerCase();
          if (state.includes('running') || state.includes('up')) {
            running = true;
            break;
          }
        } catch {
          if (/running|up\s/i.test(line)) {
            running = true;
            break;
          }
        }
      }
    }
  } catch {
    /* ignore */
  }

  const tail = (logs.stdout || logs.stderr).trim();
  const message = [
    `> docker ${argsByAction[action].join(' ')}`,
    main.stdout || main.stderr || '(no output)',
    main.timedOut ? '[timeout] docker 動作逾時' : '',
    '',
    '--- ps ---',
    ps.stdout || ps.stderr,
    '',
    '--- logs (tail 80) ---',
    tailString(tail, MAX_LOG_BYTES),
  ]
    .filter(Boolean)
    .join('\n')
    .trim();

  return {
    action,
    runtime: info,
    ok: !main.timedOut && (main.code === 0 || main.code === null),
    running,
    message: maskSecrets(message),
    logTail: maskSecrets(tailString(tail, MAX_LOG_BYTES)),
  };
}

/** 統一入口：依 runtime 派發 action。 */
export async function performAgentAction(action: AgentAction): Promise<AgentControlResult> {
  if (!AGENT_ACTIONS.includes(action)) {
    throw new Error(`unknown_action:${action}`);
  }
  const runtime = runtimeOverride ?? detectRuntime();
  if (runtime.kind === 'unsupported') {
    return {
      action,
      runtime,
      ok: false,
      running: false,
      message: runtime.detail,
      logTail: '',
    };
  }
  if (runtime.kind === 'windows-local') {
    return controlWindowsLocal(action, runtime);
  }
  return controlLinuxCompose(action, runtime);
}
