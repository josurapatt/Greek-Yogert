import { execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_MODEL_CHAIN = [
  'opencode/deepseek-v4.1-flash-free',
  'opencode/hy4-flash-free',
  'openrouter/z-ai/glm-5.3:free',
];

export const DEFAULT_PROTECTED_FILES = [
  'firestore.production.rules',
  'firebase.json',
  'firebase.production-rules.json',
  'ROADMAP.md',
  'src/types.ts',
];

const IGNORED_AGENT_PREFIXES = [
  '.agents/logs/',
  '.agents/reports/',
  '.agents/scratch/',
  '.agents/run-trace.json',
];

const RETRYABLE_ERROR_RE =
  /429|rate[\s._-]*limit|overloaded|unavailable|free usage limit|temporarily|quota|timed?\s*out|timeout|econnreset|enotfound|502|503|504/i;

function normalizePath(p) {
  return String(p || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\//, '');
}

function parseCsv(value) {
  if (!value) return [];
  return String(value)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function isIgnoredAgentPath(filePath) {
  const norm = normalizePath(filePath);
  return IGNORED_AGENT_PREFIXES.some((prefix) =>
    prefix.endsWith('/') ? norm.startsWith(prefix) : norm === prefix,
  );
}

export function parseArgs(argv) {
  const options = {
    mode: 'code',
    allow: [],
    allowProtected: [],
    models: [],
    session: '',
    promptFile: '',
    timeout: null,
    retryAbort: 2,
    stage: '',
    task: '',
    traceFile: '.agents/run-trace.json',
    noTrace: false,
    prompt: '',
  };

  const positionals = [];
  let stopFlags = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (stopFlags) {
      positionals.push(arg);
      continue;
    }
    if (arg === '--') {
      stopFlags = true;
      continue;
    }
    if (arg === '--no-trace') {
      options.noTrace = true;
      continue;
    }

    const eqIdx = arg.indexOf('=');
    const hasEq = arg.startsWith('--') && eqIdx !== -1;
    const flag = hasEq ? arg.slice(0, eqIdx) : arg;
    const nextValue = () => {
      if (hasEq) return arg.slice(eqIdx + 1);
      if (i + 1 >= argv.length) {
        throw new Error(`Missing value for ${flag}`);
      }
      i += 1;
      return argv[i];
    };

    switch (flag) {
      case '--mode': {
        const val = nextValue().toLowerCase();
        if (val !== 'code' && val !== 'research') {
          throw new Error(`Invalid --mode "${val}". Expected "code" or "research".`);
        }
        options.mode = val;
        break;
      }
      case '--allow':
        options.allow.push(...parseCsv(nextValue()).map(normalizePath));
        break;
      case '--allow-protected':
        options.allowProtected.push(...parseCsv(nextValue()).map(normalizePath));
        break;
      case '--models':
        options.models.push(...parseCsv(nextValue()));
        break;
      case '--session':
        options.session = nextValue().trim();
        break;
      case '--prompt-file':
        options.promptFile = nextValue().trim();
        break;
      case '--timeout': {
        const parsed = Number(nextValue());
        if (!Number.isFinite(parsed) || parsed <= 0) {
          throw new Error(`Invalid --timeout "${parsed}". Must be a positive number of seconds.`);
        }
        options.timeout = parsed;
        break;
      }
      case '--retry-abort': {
        const parsed = Number(nextValue());
        if (!Number.isInteger(parsed) || parsed < 1) {
          throw new Error(`Invalid --retry-abort "${parsed}". Must be an integer >= 1.`);
        }
        options.retryAbort = parsed;
        break;
      }
      case '--stage':
        options.stage = nextValue().trim();
        break;
      case '--task':
        options.task = nextValue().trim();
        break;
      case '--trace-file':
        options.traceFile = nextValue().trim();
        break;
      default:
        if (flag.startsWith('--')) {
          throw new Error(`Unknown flag: ${flag}`);
        }
        positionals.push(arg);
        break;
    }
  }

  if (options.timeout === null) {
    options.timeout = options.mode === 'research' ? 180 : 300;
  }
  options.prompt = positionals.join(' ').trim();
  return options;
}

/**
 * @param {{ modelsOverride?: string[] | string, env?: Record<string, string | undefined> }} [options]
 */
export function resolveModelChain({ modelsOverride = [], env = process.env } = {}) {
  const base =
    Array.isArray(modelsOverride) && modelsOverride.length > 0
      ? modelsOverride.map((m) => String(m).trim()).filter(Boolean)
      : typeof modelsOverride === 'string' && modelsOverride.trim() !== ''
        ? parseCsv(modelsOverride)
        : [...DEFAULT_MODEL_CHAIN];

  const hasOpenRouterKey = Boolean(env?.OPENROUTER_API_KEY && String(env.OPENROUTER_API_KEY).trim());
  if (hasOpenRouterKey) return base;

  const filtered = base.filter((m) => !m.startsWith('openrouter/'));
  if (filtered.length > 0) return filtered;

  return DEFAULT_MODEL_CHAIN.filter((m) => !m.startsWith('openrouter/'));
}

/**
 * @param {{ mode?: string, prompt: string, allowFiles?: string[], protectedFiles?: string[], allowProtected?: string[] }} options
 */
export function buildWorkerPrompt({
  mode = 'code',
  prompt,
  allowFiles = [],
  protectedFiles = DEFAULT_PROTECTED_FILES,
  allowProtected = [],
}) {
  const allowedSet = new Set(allowProtected.map(normalizePath));
  const effectiveProtected = protectedFiles
    .map(normalizePath)
    .filter((f) => !allowedSet.has(f));

  if (mode === 'research') {
    return [
      'MODE: READ-ONLY RESEARCH (do NOT edit, create, or delete any files).',
      'Guardrails:',
      '- Never modify files or run mutating commands (no git commit/push/checkout/rm/write redirects).',
      '- Never read .env, .env.* (except *.example), service-account JSON, or secret tokens.',
      '- Return a concise structured brief (<= 40 lines) with exact file paths, line numbers, key symbols, and edge cases.',
      '',
      'Task:',
      prompt,
    ].join('\n');
  }

  const normalizedAllow = allowFiles.map(normalizePath).filter(Boolean);
  const scopeLine =
    normalizedAllow.length > 0
      ? `- Edit ONLY files inside this allowlist: ${normalizedAllow.join(', ')}`
      : '- Keep edits minimal and strictly scoped to the requested task.';

  return [
    'MODE: BOUNDED IMPLEMENTATION WORKER.',
    'Guardrails:',
    scopeLine,
    effectiveProtected.length > 0
      ? `- NEVER modify protected files: ${effectiveProtected.join(', ')}`
      : '- Respect all repository safety invariants.',
    '- Use LF (\\n) line endings only (0 CRLF). Never read or print .env* secrets.',
    '- NEVER weaken, skip (.skip/.only/xit/xdescribe), comment out, or delete tests to pass.',
    '- NEVER run git push, gh pr, firebase deploy, or git reset --hard.',
    '- Before finishing, run your self-healing verification loop (pnpm exec tsc -b, pnpm lint, and targeted vitest if relevant) and fix errors yourself (up to 2 self-fix passes).',
    '- End with a concise summary (<= 10 bullet points) listing changed files and exact verification outcomes.',
    '',
    'Task:',
    prompt,
  ].join('\n');
}

export function truncateSummary(text, { maxSummaryLines = 15, maxSummaryChars = 1200 } = {}) {
  const cleaned = String(text || '').trim();
  if (!cleaned) return '';

  const lines = cleaned.split(/\r?\n/);
  let truncated = false;
  let resultLines = lines;

  if (lines.length > maxSummaryLines) {
    resultLines = lines.slice(0, maxSummaryLines);
    truncated = true;
  }

  let output = resultLines.join('\n').trim();
  if (output.length > maxSummaryChars) {
    output = output.slice(0, maxSummaryChars).trimEnd();
    truncated = true;
  }

  if (truncated) {
    output += '\n... (truncated)';
  }
  return output;
}

function toSafeNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export function parseOpenCodeNdjson(
  rawText,
  { maxSummaryLines = 15, maxSummaryChars = 1200 } = {},
) {
  const lines = String(rawText || '').split(/\r?\n/);
  let sessionId = '';
  let inputTokens = 0;
  let outputTokens = 0;
  let reasoningTokens = 0;
  let cacheReadTokens = 0;
  let cacheWriteTokens = 0;
  let costUsd = 0;
  let retryCount = 0;
  let lastError = '';
  let retryableError = false;
  let hasToolActivity = false;

  const textByMessage = new Map();
  const messageOrder = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed.startsWith('{')) continue;

    let event;
    try {
      event = JSON.parse(trimmed);
    } catch {
      continue;
    }
    if (!event || typeof event !== 'object') continue;

    if (!sessionId) {
      sessionId = event.sessionID || event.part?.sessionID || '';
    }

    if (event.type === 'step_finish' && event.part) {
      const tokens = event.part.tokens;
      if (tokens && typeof tokens === 'object') {
        inputTokens += toSafeNumber(tokens.input);
        outputTokens += toSafeNumber(tokens.output);
        reasoningTokens += toSafeNumber(tokens.reasoning);
        cacheReadTokens += toSafeNumber(tokens.cache?.read);
        cacheWriteTokens += toSafeNumber(tokens.cache?.write);
      }
      costUsd += toSafeNumber(event.part.cost);
      continue;
    }

    if (event.type === 'text' && typeof event.part?.text === 'string') {
      const msgId = event.part.messageID || event.messageID || '__default__';
      if (!textByMessage.has(msgId)) {
        textByMessage.set(msgId, []);
        messageOrder.push(msgId);
      }
      textByMessage.get(msgId).push(event.part.text);
      continue;
    }

    if (event.type === 'tool_use' || event.type === 'tool_result' || event.part?.type === 'tool') {
      hasToolActivity = true;
      continue;
    }

    if (event.type === 'retry') {
      retryCount += 1;
      const errMsg =
        event.error?.message ||
        event.error?.response?.body ||
        event.error?.type ||
        'Retryable provider error';
      lastError = String(errMsg);
      if (
        event.error?.status === 429 ||
        event.error?.type === 'provider.rate-limit' ||
        RETRYABLE_ERROR_RE.test(lastError)
      ) {
        retryableError = true;
      }
      continue;
    }

    if (event.type === 'error') {
      const errMsg =
        event.error?.message ||
        event.message ||
        event.error?.data?.message ||
        JSON.stringify(event.error || event);
      lastError = String(errMsg);
      if (
        event.error?.status === 429 ||
        RETRYABLE_ERROR_RE.test(lastError)
      ) {
        retryableError = true;
      }
    }
  }

  let finalText = '';
  for (let i = messageOrder.length - 1; i >= 0; i -= 1) {
    const joined = textByMessage.get(messageOrder[i]).join('\n').trim();
    if (joined) {
      finalText = joined;
      break;
    }
  }

  if (!retryableError && lastError && RETRYABLE_ERROR_RE.test(lastError)) {
    retryableError = true;
  }

  return {
    sessionId,
    inputTokens,
    outputTokens,
    reasoningTokens,
    cacheReadTokens,
    cacheWriteTokens,
    costUsd,
    retryCount,
    lastError,
    retryableError,
    hasTextOutput: Boolean(finalText),
    hasToolActivity,
    finalText,
    summary: truncateSummary(finalText, { maxSummaryLines, maxSummaryChars }),
  };
}

export function appendTraceStep(tracePath, step, { branch = '', task = '' } = {}) {
  const absPath = path.resolve(tracePath);
  let data = null;

  if (fs.existsSync(absPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(absPath, 'utf8'));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        data = parsed;
      }
    } catch {
      data = null;
    }
  }

  if (!data) {
    data = {
      branch: branch || '-',
      task: task || '3-Model v2 Agent Execution Trace',
      generatedAt: new Date().toISOString(),
      steps: [],
    };
  }

  if (!Array.isArray(data.steps)) data.steps = [];
  if (branch && (!data.branch || data.branch === '-')) data.branch = branch;
  if (task && (!data.task || data.task === '3-Model v2 Agent Execution Trace')) data.task = task;
  data.generatedAt = new Date().toISOString();

  const entry = {
    order: step.order ?? data.steps.length + 1,
    model: step.model,
    stage: step.stage,
    status: step.status,
    durationSec: Number(toSafeNumber(step.durationSec).toFixed(2)),
    inputTokens: toSafeNumber(step.inputTokens),
    outputTokens: toSafeNumber(step.outputTokens),
    reasoningTokens: toSafeNumber(step.reasoningTokens),
    cacheReadTokens: toSafeNumber(step.cacheReadTokens),
    costUsd: toSafeNumber(step.costUsd),
    tier: step.tier || 'free',
    sessionId: step.sessionId || '',
    summary: step.summary || '',
  };

  data.steps.push(entry);
  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  fs.writeFileSync(absPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  return data;
}

function getGitBranch() {
  try {
    return execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '-';
  }
}

function parsePorcelainStatus(output) {
  const map = new Map();
  for (const line of String(output || '').split(/\r?\n/)) {
    if (!line || line.length < 4) continue;
    const status = line.slice(0, 2);
    let filePart = line.slice(3).trim();
    if (filePart.includes(' -> ')) {
      filePart = filePart.split(' -> ').pop().trim();
    }
    if (filePart.startsWith('"') && filePart.endsWith('"')) {
      filePart = filePart.slice(1, -1);
    }
    const norm = normalizePath(filePart);
    if (norm) map.set(norm, status);
  }
  return map;
}

export function computeFileDigest(absPath) {
  try {
    const stat = fs.statSync(absPath);
    if (!stat.isFile()) return '__DELETED__';
    const bytes = fs.readFileSync(absPath);
    return crypto.createHash('sha256').update(bytes).digest('hex');
  } catch {
    return '__DELETED__';
  }
}

export function getGitStatusMap() {
  try {
    const out = execFileSync('git', ['status', '--porcelain=v1', '-uall'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const statusMap = parsePorcelainStatus(out);
    const snapshot = new Map();
    for (const [filePath, status] of statusMap) {
      snapshot.set(filePath, {
        status,
        digest: computeFileDigest(path.resolve(filePath)),
      });
    }
    return snapshot;
  } catch {
    return new Map();
  }
}

function snapshotEntry(value) {
  if (value && typeof value === 'object') {
    return { status: value.status ?? '', digest: value.digest ?? '' };
  }
  return { status: typeof value === 'string' ? value : '', digest: '' };
}

export function getChangedFilesBetweenSnapshots(beforeMap, afterMap) {
  const changed = [];
  const allKeys = new Set([...beforeMap.keys(), ...afterMap.keys()]);
  for (const key of allKeys) {
    if (isIgnoredAgentPath(key)) continue;
    const before = snapshotEntry(beforeMap.get(key));
    const after = snapshotEntry(afterMap.get(key));
    if (before.status !== after.status || before.digest !== after.digest) {
      changed.push(key);
    }
  }
  return changed.sort();
}

function getGitDiffStat(maxLines = 8) {
  try {
    const out = execFileSync('git', ['diff', '--stat'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (!out) return [];
    const lines = out.split(/\r?\n/);
    if (lines.length <= maxLines) return lines;
    return [...lines.slice(0, maxLines - 1), `... (${lines.length - (maxLines - 1)} more stat lines)`];
  } catch {
    return [];
  }
}

function matchesAllowList(filePath, allowPatterns) {
  const norm = normalizePath(filePath);
  return allowPatterns.some((pattern) => {
    const pat = normalizePath(pattern);
    if (!pat) return false;
    return pat.endsWith('/') ? norm.startsWith(pat) : norm === pat;
  });
}

function isChildAlive(child) {
  return Boolean(child) && child.exitCode === null && child.signalCode === null;
}

function killProcessTree(child) {
  if (!isChildAlive(child)) return;
  const sendSignal = (signal) => {
    if (process.platform !== 'win32' && child.pid) {
      try {
        process.kill(-child.pid, signal);
        return;
      } catch {
        // fall back to direct child kill
      }
    }
    try {
      child.kill(signal);
    } catch {
      // already exited
    }
  };
  sendSignal('SIGTERM');
  setTimeout(() => {
    if (process.platform !== 'win32' && child.pid) {
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch {
        if (isChildAlive(child)) {
          try {
            child.kill('SIGKILL');
          } catch {
            // already exited
          }
        }
      }
    } else if (isChildAlive(child)) {
      try {
        child.kill('SIGKILL');
      } catch {
        // already exited
      }
    }
    try {
      child.stdout?.destroy();
    } catch {
      // stream already closed
    }
    try {
      child.stderr?.destroy();
    } catch {
      // stream already closed
    }
  }, 2000).unref();
}

function runSingleModel({ model, options, builtPrompt, logPath }) {
  return new Promise((resolve) => {
    const args = ['run', '--standalone', '--archived'];
    if (options.mode === 'research') {
      args.push('--agent', 'plan');
    } else {
      args.push('--auto');
    }
    args.push('--format', 'json', '--model', model);
    if (options.session) {
      args.push('--session', options.session);
    }
    args.push(builtPrompt);

    const startMs = Date.now();
    const logStream = fs.createWriteStream(logPath, { flags: 'w' });
    let stdoutBuf = '';
    let stderrBuf = '';
    let lineRemainder = '';
    let retryCount = 0;
    let hasProgress = false;
    let abortedForRetry = false;
    let timedOut = false;
    let spawnError = '';

    const child = spawn('opencode', args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: process.platform !== 'win32',
    });

    const timeoutTimer = setTimeout(() => {
      timedOut = true;
      killProcessTree(child);
    }, options.timeout * 1000);

    const inspectLine = (line) => {
      const trimmed = line.trim();
      if (!trimmed.startsWith('{')) return;
      let event;
      try {
        event = JSON.parse(trimmed);
      } catch {
        return;
      }
      if (!event || typeof event !== 'object') return;
      if (
        (event.type === 'text' && typeof event.part?.text === 'string' && event.part.text.trim()) ||
        event.type === 'tool_use' ||
        event.type === 'tool_result' ||
        event.part?.type === 'tool'
      ) {
        hasProgress = true;
      }
      if (event.type === 'retry') {
        retryCount += 1;
        if (!hasProgress && !abortedForRetry && retryCount >= options.retryAbort) {
          abortedForRetry = true;
          killProcessTree(child);
        }
      }
    };

    child.stdout.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      stdoutBuf += text;
      logStream.write(text);
      lineRemainder += text;
      const parts = lineRemainder.split(/\r?\n/);
      lineRemainder = parts.pop() || '';
      for (const line of parts) inspectLine(line);
    });

    child.stderr.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      stderrBuf += text;
      logStream.write(`\n[stderr] ${text}`);
    });

    child.on('error', (err) => {
      spawnError = err instanceof Error ? err.message : String(err);
    });

    child.on('close', (code) => {
      clearTimeout(timeoutTimer);
      if (lineRemainder) inspectLine(lineRemainder);
      logStream.end(() => {
        const durationSec = (Date.now() - startMs) / 1000;
        const parsed = parseOpenCodeNdjson(stdoutBuf);
        if (spawnError && !parsed.lastError) {
          parsed.lastError = spawnError;
        }
        if (timedOut) {
          parsed.retryableError = true;
          parsed.lastError = parsed.lastError || `Timed out after ${options.timeout}s`;
        }
        if (abortedForRetry) {
          parsed.retryableError = true;
          parsed.lastError = parsed.lastError || `Fast-aborted after ${retryCount} retry events`;
        }
        if (!parsed.lastError && code !== 0 && stderrBuf.trim()) {
          parsed.lastError = stderrBuf.trim().split(/\r?\n/).slice(-3).join(' | ');
          if (RETRYABLE_ERROR_RE.test(parsed.lastError)) {
            parsed.retryableError = true;
          }
        }
        resolve({
          exitCode: code ?? 1,
          durationSec,
          abortedForRetry,
          timedOut,
          spawnError,
          parsed,
        });
      });
    });
  });
}

function formatCompactReport({ status, mode, model, durationSec, parsed, logPath, notes = [], statLines = [] }) {
  const lines = [];
  lines.push(`[${status}] run-worker (${mode}) | model=${model} | ${durationSec.toFixed(1)}s`);
  lines.push(
    `tokens: in=${parsed.inputTokens} out=${parsed.outputTokens} reasoning=${parsed.reasoningTokens} cache=${parsed.cacheReadTokens} cost=$${parsed.costUsd}`,
  );
  lines.push(`session: ${parsed.sessionId || '-'} | log: ${logPath}`);

  for (const note of notes.slice(0, 4)) {
    lines.push(note);
  }
  for (const stat of statLines.slice(0, 5)) {
    lines.push(`diff: ${stat}`);
  }

  const remainingBudget = Math.max(1, 25 - lines.length - 1);
  const body = parsed.summary || parsed.lastError || '(no output)';
  const bodyLines = body.split(/\r?\n/);
  lines.push('summary:');
  if (bodyLines.length <= remainingBudget) {
    lines.push(...bodyLines);
  } else {
    lines.push(...bodyLines.slice(0, Math.max(1, remainingBudget - 1)), '... (see log)');
  }
  return `${lines.slice(0, 25).join('\n')}\n`;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  let promptText = options.prompt;
  if (options.promptFile) {
    const fileContent = fs.readFileSync(path.resolve(options.promptFile), 'utf8').trim();
    promptText = promptText ? `${fileContent}\n\n${promptText}` : fileContent;
  }
  if (!promptText) {
    throw new Error('Prompt is required. Pass a positional prompt or --prompt-file <path>.');
  }

  const modelChain = resolveModelChain({ modelsOverride: options.models, env: process.env });
  const branch = getGitBranch();
  const stageName = options.stage || (options.mode === 'research' ? 'Research (Read-Only)' : 'Implement (Free Worker)');
  const logsDir = path.resolve('.agents/logs');
  fs.mkdirSync(logsDir, { recursive: true });

  const builtPrompt = buildWorkerPrompt({
    mode: options.mode,
    prompt: promptText,
    allowFiles: options.allow,
    allowProtected: options.allowProtected,
  });

  const initialBeforeStatus = getGitStatusMap();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  let lastReport = null;
  let lastExitCode = 1;

  for (let idx = 0; idx < modelChain.length; idx += 1) {
    const model = modelChain[idx];
    const relLogPath = `.agents/logs/worker-${stamp}-${idx + 1}.ndjson`;
    const absLogPath = path.resolve(relLogPath);

    const attemptBeforeStatus = getGitStatusMap();
    const run = await runSingleModel({
      model,
      options,
      builtPrompt,
      logPath: absLogPath,
    });

    const afterStatus = getGitStatusMap();
    const attemptTouchedFiles = getChangedFilesBetweenSnapshots(attemptBeforeStatus, afterStatus);
    const cumulativeTouchedFiles = getChangedFilesBetweenSnapshots(initialBeforeStatus, afterStatus);
    const notes = [];
    let hardViolation = false;

    if (options.mode === 'research' && attemptTouchedFiles.length > 0) {
      hardViolation = true;
      notes.push(
        `ERROR: read-only research modified files: ${attemptTouchedFiles.slice(0, 5).join(', ')}`,
      );
    } else if (options.mode === 'code') {
      const protectedViolations = cumulativeTouchedFiles.filter(
        (f) => DEFAULT_PROTECTED_FILES.includes(f) && !options.allowProtected.includes(f),
      );
      if (protectedViolations.length > 0) {
        hardViolation = true;
        notes.push(`ERROR: protected file modified: ${protectedViolations.join(', ')}`);
      }
      if (options.allow.length > 0) {
        const outOfScope = cumulativeTouchedFiles.filter((f) => !matchesAllowList(f, options.allow));
        if (outOfScope.length > 0) {
          notes.push(`WARN: outside --allow scope: ${outOfScope.slice(0, 5).join(', ')}`);
        }
      }
    }

    const touchedFiles = cumulativeTouchedFiles;

    const succeeded =
      run.exitCode === 0 &&
      !run.spawnError &&
      !run.timedOut &&
      !run.abortedForRetry &&
      !hardViolation &&
      (run.parsed.hasTextOutput || touchedFiles.length > 0);

    const status = succeeded ? 'PASS' : 'FAIL';
    const traceSummary = run.parsed.summary || run.parsed.lastError || (succeeded ? 'Completed' : 'Worker failed');

    if (!options.noTrace) {
      appendTraceStep(
        options.traceFile,
        {
          model,
          stage: idx === 0 ? stageName : `${stageName} (fallback #${idx + 1})`,
          status,
          durationSec: run.durationSec,
          inputTokens: run.parsed.inputTokens,
          outputTokens: run.parsed.outputTokens,
          reasoningTokens: run.parsed.reasoningTokens,
          cacheReadTokens: run.parsed.cacheReadTokens,
          costUsd: run.parsed.costUsd,
          tier: 'free',
          sessionId: run.parsed.sessionId,
          summary: traceSummary,
        },
        { branch, task: options.task },
      );
    }

    const statLines = options.mode === 'code' ? getGitDiffStat(5) : [];
    lastReport = formatCompactReport({
      status,
      mode: options.mode,
      model,
      durationSec: run.durationSec,
      parsed: run.parsed,
      logPath: relLogPath,
      notes,
      statLines,
    });
    lastExitCode = succeeded ? 0 : 1;

    if (succeeded) {
      process.stdout.write(lastReport);
      process.exit(0);
    }

    const canFailover =
      !hardViolation &&
      !run.spawnError &&
      idx + 1 < modelChain.length &&
      (run.abortedForRetry || run.timedOut || run.parsed.retryableError);

    if (!canFailover) {
      process.stdout.write(lastReport);
      process.exit(lastExitCode);
    }
  }

  if (lastReport) {
    process.stdout.write(lastReport);
  }
  process.exit(lastExitCode);
}

const isEntryPoint =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntryPoint) {
  main().catch((err) => {
    console.error(`[FAIL] run-worker: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
