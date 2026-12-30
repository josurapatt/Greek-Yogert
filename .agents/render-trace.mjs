import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const FREE_MODEL_RE =
  /deepseek|hy4|glm|openrouter|:free|-free|opencode|particle|intellect/i;
const ZERO_TOKEN_MODEL_RE = /check-gate|0-token|zero-token|script|render-trace/i;

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getModelStyle(model = '') {
  const m = String(model || '').toLowerCase();
  // Check free-worker identifiers BEFORE flash/helium so deepseek-*-flash-free and hy4-flash-free stay emerald
  if (FREE_MODEL_RE.test(m)) {
    return { bg: '#064e3b', text: '#6ee7b7', border: '#10b981' };
  }
  if (ZERO_TOKEN_MODEL_RE.test(m)) {
    return { bg: '#164e63', text: '#67e8f9', border: '#06b6d4' };
  }
  if (m.includes('neon')) {
    return { bg: '#1e3a8a', text: '#93c5fd', border: '#3b82f6' };
  }
  if (m.includes('helium') || m.includes('flash')) {
    return { bg: '#78350f', text: '#fcd34d', border: '#f59e0b' };
  }
  return { bg: '#334155', text: '#cbd5e1', border: '#64748b' };
}

function getStatusStyle(status = '') {
  const s = String(status || '').toUpperCase();
  if (s === 'PASS') return { bg: '#052e16', text: '#4ade80', border: '#16a34a' };
  if (s === 'FAIL') return { bg: '#450a0a', text: '#f87171', border: '#dc2626' };
  return { bg: '#1e293b', text: '#94a3b8', border: '#475569' };
}

function formatTokens(value) {
  return Number(value || 0).toLocaleString('en-US');
}

function parseNonNegativeFinite(value) {
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  }
  return null;
}

export function classifyModelTier(step = {}) {
  const explicitTier = String(step?.tier || '').toLowerCase();
  const model = String(step?.model || '').toLowerCase();
  if (explicitTier === 'zero' || ZERO_TOKEN_MODEL_RE.test(model)) {
    return 'zero';
  }
  if (explicitTier === 'gemini') {
    return 'gemini';
  }
  if (explicitTier === 'free' || FREE_MODEL_RE.test(model)) {
    return 'free';
  }
  if (/gemini|neon|helium|hydrogen|carbon|argon|claude|opus|sonnet/i.test(model)) {
    return 'gemini';
  }
  return parseNonNegativeFinite(step?.costUsd) === 0 ? 'free' : 'gemini';
}

export function getTokenTotals(step) {
  const input = parseNonNegativeFinite(step?.inputTokens);
  const output = parseNonNegativeFinite(step?.outputTokens);
  const reasoning = parseNonNegativeFinite(step?.reasoningTokens);
  const cacheRead = parseNonNegativeFinite(step?.cacheReadTokens);
  if (input === null && output === null) return null;
  const safeIn = input ?? 0;
  const safeOut = output ?? 0;
  return {
    input: safeIn,
    output: safeOut,
    reasoning: reasoning ?? 0,
    cacheRead: cacheRead ?? 0,
    total: safeIn + safeOut,
  };
}

export function computeTraceSummary(stepsInput = []) {
  const steps = Array.isArray(stepsInput)
    ? stepsInput.filter((s) => s && typeof s === 'object')
    : [];
  const totalSec = steps.reduce(
    (sum, s) => sum + (parseNonNegativeFinite(s.durationSec) ?? 0),
    0,
  );
  const passCount = steps.filter((s) => String(s.status).toUpperCase() === 'PASS').length;
  const failCount = steps.filter((s) => String(s.status).toUpperCase() === 'FAIL').length;

  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let freeTokens = 0;
  let geminiTokens = 0;
  let hasAnyTokens = false;
  const byModel = new Map();

  for (const step of steps) {
    const tokens = getTokenTotals(step);
    if (!tokens) continue;
    hasAnyTokens = true;
    totalInputTokens += tokens.input;
    totalOutputTokens += tokens.output;

    const tier = classifyModelTier(step);
    if (tier === 'free') {
      freeTokens += tokens.total;
    } else if (tier === 'gemini') {
      geminiTokens += tokens.total;
    }

    const modelName = step.model || 'Unknown Model';
    const prev = byModel.get(modelName) || {
      model: modelName,
      tier,
      input: 0,
      output: 0,
      total: 0,
    };
    prev.input += tokens.input;
    prev.output += tokens.output;
    prev.total += tokens.total;
    byModel.set(modelName, prev);
  }

  const totalTokens = totalInputTokens + totalOutputTokens;
  const paidPlusFree = freeTokens + geminiTokens;
  const offloadedPct = paidPlusFree > 0 ? (freeTokens / paidPlusFree) * 100 : 0;
  const modelRows = Array.from(byModel.values()).sort((a, b) => b.total - a.total);
  const maxModelTokens = modelRows.reduce((max, r) => Math.max(max, r.total), 0);

  return {
    steps,
    totalSec: Number(totalSec.toFixed(2)),
    passCount,
    failCount,
    totalInputTokens,
    totalOutputTokens,
    totalTokens,
    freeTokens,
    geminiTokens,
    offloadedPct,
    hasAnyTokens,
    modelRows,
    maxModelTokens,
  };
}

export function renderHtml(data = {}) {
  const {
    steps,
    totalSec,
    passCount,
    failCount,
    totalTokens,
    freeTokens,
    geminiTokens,
    offloadedPct,
    hasAnyTokens,
    modelRows,
    maxModelTokens,
  } = computeTraceSummary(data.steps);

  const geminiPct = freeTokens + geminiTokens > 0 ? 100 - offloadedPct : 0;

  const tokenSummaryHtml = hasAnyTokens
    ? `
    <section class="token-panel">
      <div class="token-panel-head">
        <h2>Tokens by Model</h2>
        <span class="offload-badge">Offloaded to Free: ${offloadedPct.toFixed(1)}%</span>
      </div>
      <div class="split-bar" title="Free Worker vs Gemini tokens">
        <div class="split-free" style="width:${offloadedPct.toFixed(1)}%"></div>
        <div class="split-gemini" style="width:${geminiPct.toFixed(1)}%"></div>
      </div>
      <div class="split-legend">
        <span><i class="dot" style="background:#10b981"></i>Free Worker: <strong>${formatTokens(freeTokens)}</strong></span>
        <span><i class="dot" style="background:#f59e0b"></i>Gemini: <strong>${formatTokens(geminiTokens)}</strong></span>
      </div>
      ${modelRows
        .map((row) => {
          const mStyle = getModelStyle(row.model);
          const pct = maxModelTokens > 0 ? Math.max(2, (row.total / maxModelTokens) * 100) : 0;
          return `
        <div class="token-row">
          <div class="token-row-head">
            <span class="badge" style="background:${mStyle.bg};color:${mStyle.text};border-color:${mStyle.border}">
              ${escapeHtml(row.model)}
            </span>
            <span class="token-numbers">
              <strong>${formatTokens(row.total)}</strong>
              <span class="muted">(${formatTokens(row.input)} in / ${formatTokens(row.output)} out)</span>
            </span>
          </div>
          <div class="token-bar-bg">
            <div class="token-bar-fill" style="width:${pct.toFixed(1)}%;background:${mStyle.border}"></div>
          </div>
        </div>`;
        })
        .join('\n')}
    </section>`
    : '';

  const timelineItems = steps
    .map((step, idx) => {
      const mStyle = getModelStyle(step.model);
      const sStyle = getStatusStyle(step.status);
      const order = step.order ?? idx + 1;
      const parsedDuration = parseNonNegativeFinite(step.durationSec);
      const duration = parsedDuration !== null ? `${parsedDuration}s` : '-';
      const tokens = getTokenTotals(step);
      const extraParts = [];
      if (tokens?.reasoning > 0) extraParts.push(`${formatTokens(tokens.reasoning)} rsn`);
      if (tokens?.cacheRead > 0) extraParts.push(`${formatTokens(tokens.cacheRead)} cache`);
      const extraText = extraParts.length > 0 ? `, ${extraParts.join(', ')}` : '';
      const tokenPill = tokens
        ? `<span class="tokens">${formatTokens(tokens.total)} tok (${formatTokens(tokens.input)} in / ${formatTokens(tokens.output)} out${extraText})</span>`
        : '';

      return `
      <div class="step">
        <div class="step-dot" style="background:${mStyle.border}"></div>
        <div class="card">
          <div class="card-header">
            <div class="left">
              <span class="order">#${escapeHtml(order)}</span>
              <span class="badge" style="background:${mStyle.bg};color:${mStyle.text};border-color:${mStyle.border}">
                ${escapeHtml(step.model || 'Unknown Model')}
              </span>
              <span class="stage">${escapeHtml(step.stage || 'Step')}</span>
            </div>
            <div class="right">
              ${tokenPill}
              <span class="duration">${escapeHtml(duration)}</span>
              <span class="pill" style="background:${sStyle.bg};color:${sStyle.text};border-color:${sStyle.border}">
                ${escapeHtml(String(step.status || 'SKIP').toUpperCase())}
              </span>
            </div>
          </div>
          <p class="summary">${escapeHtml(step.summary || '')}</p>
        </div>
      </div>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="th">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Agent Trace — ${escapeHtml(data.branch || 'latest')}</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0; padding: 32px 20px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #0b1120; color: #e2e8f0; line-height: 1.5;
    }
    .container { max-width: 860px; margin: 0 auto; }
    header {
      background: #111827; border: 1px solid #1f2937; border-radius: 12px;
      padding: 20px 24px; margin-bottom: 20px;
    }
    h1 { margin: 0 0 8px; font-size: 20px; color: #f8fafc; }
    h2 { margin: 0; font-size: 14px; color: #cbd5e1; }
    .meta { display: flex; flex-wrap: wrap; gap: 12px; font-size: 13px; color: #94a3b8; }
    .meta code { background: #1e293b; color: #38bdf8; padding: 2px 6px; border-radius: 4px; }
    .stats { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 14px; font-size: 13px; }
    .stat { background: #0f172a; border: 1px solid #1e293b; padding: 6px 12px; border-radius: 8px; }
    .token-panel {
      background: #111827; border: 1px solid #1f2937; border-radius: 12px;
      padding: 16px 24px; margin-bottom: 24px;
    }
    .token-panel-head {
      display: flex; justify-content: space-between; align-items: center;
      flex-wrap: wrap; gap: 8px; margin-bottom: 10px;
    }
    .offload-badge {
      font-size: 12px; font-weight: 600; color: #6ee7b7;
      background: #064e3b; border: 1px solid #10b981; padding: 2px 10px; border-radius: 999px;
    }
    .split-bar {
      display: flex; height: 10px; width: 100%; background: #0f172a;
      border: 1px solid #1e293b; border-radius: 999px; overflow: hidden; margin-bottom: 8px;
    }
    .split-free { background: #10b981; height: 100%; }
    .split-gemini { background: #f59e0b; height: 100%; }
    .split-legend {
      display: flex; flex-wrap: wrap; gap: 16px; font-size: 12px; color: #94a3b8; margin-bottom: 14px;
    }
    .dot {
      display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 6px;
    }
    .token-row { margin-bottom: 12px; }
    .token-row:last-child { margin-bottom: 0; }
    .token-row-head {
      display: flex; justify-content: space-between; align-items: center;
      flex-wrap: wrap; gap: 8px; margin-bottom: 6px; font-size: 13px;
    }
    .token-numbers { font-family: monospace; color: #e2e8f0; }
    .token-numbers .muted { color: #94a3b8; font-size: 12px; }
    .token-bar-bg {
      height: 8px; width: 100%; background: #0f172a; border: 1px solid #1e293b;
      border-radius: 999px; overflow: hidden;
    }
    .token-bar-fill { height: 100%; border-radius: 999px; }
    .timeline { position: relative; padding-left: 28px; }
    .timeline::before {
      content: ""; position: absolute; left: 9px; top: 8px; bottom: 8px;
      width: 2px; background: #1e293b;
    }
    .step { position: relative; margin-bottom: 16px; }
    .step-dot {
      position: absolute; left: -24px; top: 18px;
      width: 12px; height: 12px; border-radius: 50%; border: 2px solid #0b1120;
    }
    .card {
      background: #111827; border: 1px solid #1f2937; border-radius: 10px; padding: 14px 18px;
    }
    .card-header {
      display: flex; justify-content: space-between; align-items: center;
      flex-wrap: wrap; gap: 8px; margin-bottom: 8px;
    }
    .left, .right { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .order { font-size: 12px; color: #64748b; font-weight: 600; }
    .badge, .pill {
      font-size: 12px; font-weight: 600; padding: 2px 8px;
      border-radius: 999px; border: 1px solid;
    }
    .stage { font-weight: 600; color: #f1f5f9; font-size: 14px; }
    .tokens {
      font-size: 12px; color: #cbd5e1; font-family: monospace;
      background: #0f172a; border: 1px solid #1e293b; padding: 2px 8px; border-radius: 6px;
    }
    .duration { font-size: 12px; color: #94a3b8; font-family: monospace; }
    .summary { margin: 0; font-size: 14px; color: #cbd5e1; white-space: pre-wrap; }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <h1>${escapeHtml(data.task || '3-Model v2 Agent Execution Trace')}</h1>
      <div class="meta">
        <span>Branch: <code>${escapeHtml(data.branch || '-')}</code></span>
        <span>Generated: ${escapeHtml(data.generatedAt || new Date().toISOString())}</span>
      </div>
      <div class="stats">
        <div class="stat">Steps: <strong>${steps.length}</strong></div>
        <div class="stat">PASS: <strong style="color:#4ade80">${passCount}</strong></div>
        <div class="stat">FAIL: <strong style="color:#f87171">${failCount}</strong></div>
        <div class="stat">Total: <strong>${totalSec}s</strong></div>
        ${
          hasAnyTokens
            ? `<div class="stat">Tokens: <strong>${formatTokens(totalTokens)}</strong></div>
        <div class="stat">Free Worker: <strong style="color:#6ee7b7">${formatTokens(freeTokens)}</strong></div>
        <div class="stat">Gemini: <strong style="color:#fcd34d">${formatTokens(geminiTokens)}</strong></div>
        <div class="stat">Offloaded: <strong style="color:#6ee7b7">${offloadedPct.toFixed(1)}%</strong></div>`
            : ''
        }
      </div>
    </header>
    ${tokenSummaryHtml}
    <main class="timeline">
      ${timelineItems || '<p style="color:#94a3b8">No steps recorded.</p>'}
    </main>
  </div>
</body>
</html>`;
}

const isEntryPoint =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntryPoint) {
  const INPUT_PATH = process.argv[2] || path.resolve('.agents/run-trace.json');
  const OUTPUT_DIR = path.resolve('.agents/reports');
  const OUTPUT_PATH = path.join(OUTPUT_DIR, 'latest-trace.html');

  if (!fs.existsSync(INPUT_PATH)) {
    console.error(`Trace file not found: ${INPUT_PATH}`);
    process.exit(1);
  }

  let data;
  try {
    const raw = fs.readFileSync(INPUT_PATH, 'utf8');
    data = JSON.parse(raw);
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error('Root trace JSON must be an object');
    }
  } catch (error) {
    console.error(`Failed to read/parse trace file ${INPUT_PATH}: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }

  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, renderHtml(data), 'utf8');
  console.log(`Generated trace report: ${OUTPUT_PATH}`);
}
