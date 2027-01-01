import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_PROTECTED_FILES = [
  'firestore.production.rules',
  'firebase.json',
  'firebase.production-rules.json',
  'ROADMAP.md',
  'src/types.ts',
];

export const IGNORED_AGENT_PATHS = [
  '.agents/logs/',
  '.agents/reports/',
  '.agents/scratch/',
  '.agents/run-trace.json',
];

const BINARY_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.ico',
  '.woff',
  '.woff2',
  '.ttf',
  '.otf',
  '.pdf',
  '.xlsx',
  '.xls',
  '.zip',
  '.gz',
  '.mp3',
  '.mp4',
  '.wav',
]);

const TEST_FILE_RE = /\.(?:test|spec)\.[cm]?[jt]sx?$/i;
const TEST_WEAKENING_LINE_RE =
  /^\+\s*(?:(?:it|test|describe)\.(?:skip|only)\s*\(|(?:xit|xtest|xdescribe)\s*\()/;
export const BUNDLE_LEAK_RE =
  /expense_entries|expense_items|expense_categories|ExpensesPage|ExpensesReportTab|useExpenses|xlsx|DevToolsPage|ProductsPage|ReportsPage|HistoryPage|SettingsPage|CustomerOrderingOperationsPanel|subscribeProductImages|ProductImageUploadField|playNotificationBeep|confirmCustomerRequestTransaction|rejectCustomerRequestTransaction|dailyCounters/g;
export const CUSTOMER_ONLY_LEAK_RE = /StaffApp|posPreferences|staffToastBus/g;
export const FORBIDDEN_CUSTOMER_CHUNK_RE =
  /^(?:StaffApp|ExpensesPage|ExpensesReportTab|useExpenses|ProductsPage|ReportsPage|HistoryPage|SettingsPage|DevToolsPage|CustomerOrderingOperationsPanel|posPreferences|staffToastBus|reporting|xlsx|OrderDetailModal|devMode)-.*\.js$/;

const STATIC_FROM_RE =
  /(?:[}*]|(?:\b[A-Za-z_$][\w$]*)\s+)from\s*["']\.\/([^"']+\.js)["']/g;
const STATIC_SIDE_EFFECT_RE =
  /(?:^|[;,\s}])import\s*["']\.\/([^"']+\.js)["']/g;
const DYNAMIC_IMPORT_RE =
  /\bimport\s*\(\s*["'`]\.\/([^"'`]+\.js)["'`]\s*\)/g;
const PRELOAD_ASSET_RE = /["'`]assets\/([^"'`]+\.js)["'`]/g;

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

export function isIgnoredAgentPath(filePath) {
  const norm = normalizePath(filePath);
  return IGNORED_AGENT_PATHS.some((prefix) =>
    prefix.endsWith('/') ? norm.startsWith(prefix) : norm === prefix,
  );
}

export function parseGateArgs(argv) {
  const options = {
    base: '',
    allow: [],
    allowProtected: [],
    tests: [],
    skipTsc: false,
    skipLint: false,
    skipTests: false,
    skipBuild: false,
    allowTestDeletion: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const eqIdx = arg.indexOf('=');
    const hasEq = arg.startsWith('--') && eqIdx !== -1;
    const flag = hasEq ? arg.slice(0, eqIdx) : arg;
    const nextValue = () => {
      if (hasEq) return arg.slice(eqIdx + 1);
      if (i + 1 >= argv.length) throw new Error(`Missing value for ${flag}`);
      i += 1;
      return argv[i];
    };

    switch (flag) {
      case '--base':
        options.base = nextValue().trim();
        break;
      case '--allow':
        options.allow.push(...parseCsv(nextValue()).map(normalizePath));
        break;
      case '--allow-protected':
        options.allowProtected.push(...parseCsv(nextValue()).map(normalizePath));
        break;
      case '--tests':
        options.tests.push(...parseCsv(nextValue()).map(normalizePath));
        break;
      case '--skip-tsc':
        options.skipTsc = true;
        break;
      case '--skip-lint':
        options.skipLint = true;
        break;
      case '--skip-tests':
        options.skipTests = true;
        break;
      case '--skip-build':
        options.skipBuild = true;
        break;
      case '--allow-test-deletion':
        options.allowTestDeletion = true;
        break;
      default:
        throw new Error(`Unknown flag: ${flag}`);
    }
  }

  return options;
}

export function checkForbiddenFiles(files) {
  const violations = [];
  for (const raw of files) {
    const norm = normalizePath(raw);
    if (!norm) continue;
    const base = path.posix.basename(norm);

    const isSecretEnv =
      base === '.env' ||
      (base.startsWith('.env.') &&
        base !== '.env.example' &&
        base !== '.env.customer-uat.example');
    const isServiceAccount = /^.*-service-account.*\.json$/i.test(base);
    const isFirebaseRc = base === '.firebaserc';
    const isNodeModules = norm.startsWith('node_modules/') || norm.includes('/node_modules/');
    const isDist = norm === 'dist' || norm.startsWith('dist/');

    if (isSecretEnv || isServiceAccount || isFirebaseRc || isNodeModules || isDist) {
      violations.push(norm);
    }
  }
  return { ok: violations.length === 0, violations };
}

export function checkProtectedFiles(files, allowProtected = []) {
  const allowed = new Set(allowProtected.map(normalizePath));
  const protectedSet = new Set(DEFAULT_PROTECTED_FILES.map(normalizePath));
  const violations = files
    .map(normalizePath)
    .filter((f) => protectedSet.has(f) && !allowed.has(f));
  return { ok: violations.length === 0, violations };
}

export function checkFileScope(files, allowPatterns = []) {
  const patterns = allowPatterns.map(normalizePath).filter(Boolean);
  if (patterns.length === 0) {
    return { ok: true, outOfScope: [] };
  }
  const outOfScope = files
    .map(normalizePath)
    .filter((f) => f && !isIgnoredAgentPath(f))
    .filter(
      (f) =>
        !patterns.some((pat) => (pat.endsWith('/') ? f.startsWith(pat) : f === pat)),
    );
  return { ok: outOfScope.length === 0, outOfScope };
}

export function findCrlfFiles(files, rootDir = process.cwd()) {
  const crlfBytes = Buffer.from('\r\n');
  const offending = [];
  for (const raw of files) {
    const norm = normalizePath(raw);
    if (!norm) continue;
    const ext = path.posix.extname(norm).toLowerCase();
    if (BINARY_EXTENSIONS.has(ext)) continue;

    const absPath = path.resolve(rootDir, norm);
    if (!fs.existsSync(absPath)) continue;
    const stat = fs.statSync(absPath);
    if (!stat.isFile()) continue;
    const buf = fs.readFileSync(absPath);
    if (buf.includes(crlfBytes)) {
      offending.push(norm);
    }
  }
  return offending;
}

/**
 * @param {{ diffText?: string, deletedFiles?: string[], allowTestDeletion?: boolean }} [options]
 */
export function detectTestWeakening({
  diffText = '',
  deletedFiles = [],
  allowTestDeletion = false,
} = {}) {
  const deletedTestFiles = allowTestDeletion
    ? []
    : deletedFiles.map(normalizePath).filter((f) => TEST_FILE_RE.test(f));

  const weakenedMatches = [];
  let currentFile = '';
  for (const line of String(diffText || '').split(/\r?\n/)) {
    if (line.startsWith('+++ ')) {
      const target = line.slice(4).trim();
      currentFile = target.startsWith('b/') ? normalizePath(target.slice(2)) : '';
      continue;
    }
    if (!currentFile || !TEST_FILE_RE.test(currentFile)) continue;
    if (line.startsWith('+++')) continue;
    if (TEST_WEAKENING_LINE_RE.test(line)) {
      weakenedMatches.push({ file: currentFile, line: line.slice(1).trim() });
    }
  }

  return {
    ok: deletedTestFiles.length === 0 && weakenedMatches.length === 0,
    deletedTestFiles,
    weakenedMatches,
  };
}

function collectUniqueMatches(regex, content) {
  const matches = new Set();
  const freshRegex = new RegExp(regex.source, regex.flags);
  for (const match of String(content || '').matchAll(freshRegex)) {
    if (match[0]) matches.add(match[0]);
  }
  return matches;
}

function collectImportedChunks(regex, content) {
  const chunks = new Set();
  const freshRegex = new RegExp(regex.source, regex.flags);
  for (const match of String(content || '').matchAll(freshRegex)) {
    if (match[1]) chunks.add(match[1]);
  }
  return chunks;
}

export function checkBundleIsolation(distDir) {
  const assetsDir = path.join(distDir, 'assets');
  if (!fs.existsSync(assetsDir)) {
    return {
      ok: false,
      checkedFiles: [],
      violations: [],
      error: `Missing assets directory: ${assetsDir}`,
    };
  }

  const allAssets = fs.readdirSync(assetsDir);
  const assetSet = new Set(allAssets);
  const customerChunks = allAssets.filter((f) => /^CustomerOrderingApp-.*\.js$/.test(f));
  const indexChunks = allAssets.filter((f) => /^index-.*\.js$/.test(f));

  if (customerChunks.length === 0 || indexChunks.length === 0) {
    return {
      ok: false,
      checkedFiles: [...customerChunks, ...indexChunks].sort(),
      violations: [],
      error: `Expected CustomerOrderingApp-*.js and index-*.js in ${assetsDir}`,
    };
  }

  const visited = new Set();
  const queue = [];
  const enqueue = (file) => {
    if (!assetSet.has(file) || visited.has(file)) return;
    visited.add(file);
    queue.push(file);
  };

  for (const file of [...customerChunks, ...indexChunks]) {
    enqueue(file);
  }

  for (let i = 0; i < queue.length; i += 1) {
    const file = queue[i];
    const content = fs.readFileSync(path.join(assetsDir, file), 'utf8');
    const isIndexChunk = /^index-.*\.js$/.test(file);

    for (const dep of collectImportedChunks(STATIC_FROM_RE, content)) {
      enqueue(dep);
    }
    for (const dep of collectImportedChunks(STATIC_SIDE_EFFECT_RE, content)) {
      enqueue(dep);
    }
    if (!isIndexChunk) {
      for (const dep of collectImportedChunks(DYNAMIC_IMPORT_RE, content)) {
        enqueue(dep);
      }
      for (const dep of collectImportedChunks(PRELOAD_ASSET_RE, content)) {
        enqueue(dep);
      }
    }
  }

  const checkedFiles = Array.from(visited).sort();
  const violations = [];

  for (const file of checkedFiles) {
    const content = fs.readFileSync(path.join(assetsDir, file), 'utf8');
    const markers = new Set();

    for (const marker of collectUniqueMatches(BUNDLE_LEAK_RE, content)) {
      markers.add(marker);
    }

    if (!/^index-.*\.js$/.test(file)) {
      for (const marker of collectUniqueMatches(CUSTOMER_ONLY_LEAK_RE, content)) {
        markers.add(marker);
      }
      if (FORBIDDEN_CUSTOMER_CHUNK_RE.test(file)) {
        markers.add(`chunk:${file}`);
      }
    }

    if (markers.size > 0) {
      violations.push({ file, markers: Array.from(markers) });
    }
  }

  return { ok: violations.length === 0, checkedFiles, violations };
}

function truncateOutput(text, maxLines = 25) {
  const lines = String(text || '')
    .trim()
    .split(/\r?\n/)
    .filter((l) => l.length > 0);
  if (lines.length <= maxLines) return lines.join('\n');
  const headCount = Math.min(8, Math.floor(maxLines / 3));
  const tailCount = maxLines - headCount - 1;
  return [
    ...lines.slice(0, headCount),
    `... (${lines.length - headCount - tailCount} lines omitted) ...`,
    ...lines.slice(-tailCount),
  ].join('\n');
}

function detectBaseRef(requestedBase) {
  if (requestedBase) return requestedBase;
  const check = spawnSync('git', ['rev-parse', '--verify', '--quiet', 'origin/main'], {
    stdio: 'ignore',
  });
  return check.status === 0 ? 'origin/main' : 'HEAD';
}

export function resolveDiffBase(baseRef, rootDir = process.cwd()) {
  if (!baseRef) return baseRef;
  try {
    const mergeBase = execFileSync('git', ['merge-base', baseRef, 'HEAD'], {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return mergeBase || baseRef;
  } catch {
    return baseRef;
  }
}

function gitLines(args) {
  try {
    const out = execFileSync('git', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return out
      .split(/\r?\n/)
      .map((s) => normalizePath(s))
      .filter(Boolean);
  } catch {
    return [];
  }
}

function collectRepoChanges(baseRef) {
  const diffBase = resolveDiffBase(baseRef);
  const tracked = gitLines(['diff', '--name-only', diffBase]);
  const staged = gitLines(['diff', '--cached', '--name-only']);
  const unstaged = gitLines(['diff', '--name-only']);
  const untracked = gitLines(['ls-files', '--others', '--exclude-standard']);

  const allFiles = Array.from(
    new Set([...tracked, ...staged, ...unstaged, ...untracked]),
  )
    .filter((f) => f && !isIgnoredAgentPath(f))
    .sort();

  const deletedFiles = Array.from(
    new Set([
      ...gitLines(['diff', '--name-only', '--diff-filter=D', diffBase]),
      ...gitLines(['diff', '--cached', '--name-only', '--diff-filter=D']),
      ...gitLines(['diff', '--name-only', '--diff-filter=D']),
    ]),
  ).sort();

  let diffText = '';
  try {
    diffText = execFileSync('git', ['diff', diffBase], {
      encoding: 'utf8',
      maxBuffer: 20 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    diffText = '';
  }

  // Include untracked test files in anti-test-weakening scan
  for (const file of untracked) {
    if (!TEST_FILE_RE.test(file) || !fs.existsSync(file)) continue;
    const content = fs.readFileSync(file, 'utf8');
    diffText += `\n+++ b/${file}\n${content
      .split(/\r?\n/)
      .map((l) => `+${l}`)
      .join('\n')}\n`;
  }

  return { allFiles, deletedFiles, diffText, diffBase };
}

function runCommandGate(label, cmd, args, extraEnv = {}) {
  const started = Date.now();
  const result = spawnSync(cmd, args, {
    encoding: 'utf8',
    env: { ...process.env, ...extraEnv },
    maxBuffer: 20 * 1024 * 1024,
  });
  const sec = ((Date.now() - started) / 1000).toFixed(1);
  if (result.status === 0) {
    console.log(`[PASS] ${label} (${sec}s)`);
    return true;
  }
  console.log(`[FAIL] ${label} (${sec}s)`);
  const combined = [result.stdout, result.stderr].filter(Boolean).join('\n');
  if (combined.trim()) {
    console.log(truncateOutput(combined, 25));
  } else if (result.error) {
    console.log(result.error.message);
  }
  return false;
}

function main() {
  const options = parseGateArgs(process.argv.slice(2));
  const baseRef = detectBaseRef(options.base);
  const { allFiles, deletedFiles, diffText, diffBase } = collectRepoChanges(baseRef);
  let failed = false;

  console.log(
    diffBase && diffBase !== baseRef
      ? `check-gate base=${baseRef} diffBase=${diffBase} changedFiles=${allFiles.length}`
      : `check-gate base=${baseRef} changedFiles=${allFiles.length}`,
  );

  const forbidden = checkForbiddenFiles(allFiles);
  if (forbidden.ok) {
    console.log('[PASS] Forbidden/secret files (0 violations)');
  } else {
    failed = true;
    console.log(`[FAIL] Forbidden/secret files: ${forbidden.violations.join(', ')}`);
  }

  const protectedRes = checkProtectedFiles(allFiles, options.allowProtected);
  if (protectedRes.ok) {
    console.log('[PASS] Protected files (0 diff)');
  } else {
    failed = true;
    console.log(`[FAIL] Protected files modified: ${protectedRes.violations.join(', ')}`);
  }

  const scope = checkFileScope(allFiles, options.allow);
  if (options.allow.length === 0) {
    console.log('[PASS] File scope (no --allow filter)');
  } else if (scope.ok) {
    console.log('[PASS] File scope (within --allow)');
  } else {
    failed = true;
    console.log(`[FAIL] File scope violations: ${scope.outOfScope.join(', ')}`);
  }

  const crlf = findCrlfFiles(allFiles);
  if (crlf.length === 0) {
    console.log('[PASS] Line endings (0 CRLF)');
  } else {
    failed = true;
    console.log(`[FAIL] CRLF detected in: ${crlf.join(', ')}`);
  }

  const weakening = detectTestWeakening({
    diffText,
    deletedFiles,
    allowTestDeletion: options.allowTestDeletion,
  });
  if (weakening.ok) {
    console.log('[PASS] Anti-test-weakening (0 violations)');
  } else {
    failed = true;
    const details = [
      ...weakening.deletedTestFiles.map((f) => `deleted:${f}`),
      ...weakening.weakenedMatches.map((m) => `${m.file}: ${m.line}`),
    ];
    console.log(`[FAIL] Test weakening detected: ${details.slice(0, 8).join(' | ')}`);
  }

  if (!options.skipTsc) {
    if (!runCommandGate('Typecheck (tsc -b)', 'pnpm', ['exec', 'tsc', '-b'])) {
      failed = true;
    }
  }

  if (!options.skipLint) {
    if (!runCommandGate('Lint (oxlint)', 'pnpm', ['lint'])) {
      failed = true;
    }
  }

  if (!options.skipTests) {
    const testArgs =
      options.tests.length > 0
        ? ['exec', 'vitest', 'run', ...options.tests]
        : ['test'];
    const testLabel =
      options.tests.length > 0
        ? `Tests (${options.tests.join(', ')})`
        : 'Tests (full vitest suite)';
    if (!runCommandGate(testLabel, 'pnpm', testArgs)) {
      failed = true;
    }
  }

  if (!options.skipBuild) {
    const buildOk = runCommandGate(
      'Production build',
      'pnpm',
      ['build'],
      { VITE_APP_ENVIRONMENT: 'production', VITE_CUSTOMER_QR_ENABLED: 'true' },
    );
    if (!buildOk) {
      failed = true;
    } else {
      const appCheckOk = runCommandGate(
        'App Check bundle guard',
        'node',
        ['scripts/validateAppCheckBundle.mjs', '--mode', 'production-disabled', '--dist', 'dist'],
      );
      if (!appCheckOk) failed = true;

      const iso = checkBundleIsolation('dist');
      if (iso.ok) {
        console.log(`[PASS] Bundle isolation (${iso.checkedFiles.join(', ')})`);
      } else {
        failed = true;
        const msg =
          iso.error ||
          iso.violations.map((v) => `${v.file}: ${v.markers.join(',')}`).join(' | ');
        console.log(`[FAIL] Bundle isolation: ${msg}`);
      }
    }
  }

  if (failed) {
    console.log('GATE RESULT: FAIL');
    process.exit(1);
  }
  console.log('GATE RESULT: PASS');
}

const isEntryPoint =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntryPoint) {
  try {
    main();
  } catch (err) {
    console.error(`[FAIL] check-gate: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
